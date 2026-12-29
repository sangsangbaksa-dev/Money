// 앱 인쇄와 브라우저 인쇄(Ctrl+P) 모두 학부모에게 보낼 카드만 남깁니다.
// 로컬의 예시 반을 사용하며, 연락처·메모·문자를 외부로 보내지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const p = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' }), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== base) return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, u.pathname === '/' ? 'index.html' : '.' + u.pathname);
    return file.startsWith(root) ? r.fulfill({ path: file }).catch(() => r.abort()) : r.abort();
  });
  await p.addInitScript(() => { window.printCalls = 0; window.print = () => window.printCalls++; });
  await p.goto(base + '/?demo=parent#acdemo');
  await p.locator('[data-pr]').first().waitFor();

  // 예시 반의 원본을 건드리지 않고 같은 화면 모듈로 전체 인쇄와 연락처 표시까지 재현합니다.
  const show = dense => p.evaluate(async dense => {
    const { demoClass } = await import('/js/domain/academy-demo.js');
    const { parentListHtml, wireParent } = await import('/js/views/academy-parent.js');
    const { org, cls, roster, data } = demoClass();
    if (dense) {
      // 예시 반의 누락 행도 채워 8명 모두 시험 8회·유형 8개를 인쇄합니다.
      const exam = data.exams[0], rows = Object.assign({}, ...Object.values(data.results));
      const tags = ['순서 배열', '빈칸 추론', '요지', '제목', '어법', '어휘', '삽입 문장', '장문 독해'];
      data.exams = Array.from({ length: 8 }, (_, i) => ({
        ...exam, id: 'x' + i, exam_date: '2026-12-' + (10 + i),
        title: i === 0 ? '학원내신맞춤준비점검'.repeat(6) : '제' + (i + 1) + '회 수능 모의고사',
        tags: exam.tags.map((_, j) => tags[j % tags.length])
      }));
      data.results = Object.fromEntries(data.exams.map(x => [x.id, rows]));
    }
    for (const student of roster) student.parent_contact = 'TEST-CONTACT';
    document.getElementById('app').innerHTML = parentListHtml(roster, data);
    wireParent({ org, cls, teacher: 'TEST-TEACHER' }, roster, data, () => {});
    return roster.length;
  }, dense);
  let calls = 0;
  for (const [width, colorScheme, dense] of [[360, 'dark', false], [1280, 'light', false], [360, 'dark', true]]) {
    await p.setViewportSize({ width, height: 840 });
    await p.emulateMedia({ media: 'screen', colorScheme });
    for (const all of [false, true]) {
      const size = await show(dense), count = all ? size : 1;
      await p.locator(all ? '#acprall' : '[data-pr="demo-s3"]').click();
      const target = all ? '#acall' : '#acpr1';
      const ink = p.locator(target);
      await ink.waitFor();
      const note = dense ? '공유지도내용'.repeat(50) : '공유할 한마디입니다.';
      if (dense) {
        assert.equal(await ink.locator('.actable tbody tr').count(), count * 8);
        assert.equal(await ink.locator('.actype').count(), count * 8);
      }
      if (all) assert.match(await p.locator('#app').innerText(), /원장님 보고용/);
      else {
        assert.match(await p.locator('#app').innerText(), /선생님 전용[\s\S]+TEST-CONTACT/);
        await p.locator('#acnote').fill(note);
        assert.equal(await p.locator('#acnoteout').innerText(), note);
      }

      for (const viaApp of [false, true]) {
        const label = `${width} ${colorScheme} ${dense ? '8회' : '예시'} · ${target} · ${viaApp ? '앱' : '브라우저'}`;
        await p.evaluate(async () => (await import('/js/core/ui.js')).toast('TEST-TOAST'));
        if (viaApp) {
          await p.locator('#acprp').click();
          await p.waitForFunction(n => window.printCalls === n, ++calls);
        }
        await p.emulateMedia({ media: 'print' });
        assert.equal(await p.locator(`#app > :visible:not(${target}), #tabs:visible, .toast:visible, textarea:visible`).count(), 0, label);
        assert.equal(await p.locator('#app .acone:visible').count(), count, label);
        const text = await p.locator('body').innerText();
        assert.doesNotMatch(text, /TEST-|상담 때 이야기|선생님 전용|원장님 보고용|반 요약|학부모 연락처|글 복사|다음 학생/, label);
        assert.match(text, /학습 리포트[\s\S]*점수 흐름[\s\S]*다음 4주 계획/, label);
        assert.equal(text.includes(note), !all, label);
        assert.equal(await ink.evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(255, 255, 255)', label);
        const pdf = (await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
        assert.equal((pdf.match(/\/Type\s*\/Page\b/g) || []).length, count, label);
        const boxes = [...pdf.matchAll(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/g)];
        assert.equal(boxes.length, count, label);
        assert.ok(boxes.every(([, w, h]) => Math.abs(w - 595) < 2 && Math.abs(h - 842) < 2), label + ' A4 세로');
        await p.emulateMedia({ media: 'screen' });
        await p.evaluate(() => dispatchEvent(new Event('afterprint')));
        assert.equal(await p.evaluate(() => window.printCalls), calls, label);
        assert.ok(await p.locator('#acprp').isVisible(), label);
        if (!all) assert.equal(await p.locator('#acnote').inputValue(), note, label);
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log('ACADEMY PARENT PRINT OK · 앱·브라우저 인쇄 12건, 학생별 세로 A4, 상담 힌트·연락처·반 요약 제외');
} finally {
  await browser.close();
}
