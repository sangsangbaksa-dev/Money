// 브라우저가 글꼴을 키운 경우에도 상담표와 검토서, 학생별 리포트는 각각 A4 한 장입니다.
// 합성 기록만 사용하고 인쇄 창과 외부 요청을 모두 막습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';

async function checkPrint(page, { target, print, width, content, count = 1 }) {
  const calls = await page.evaluate(() => window.calls);
  await page.click(print);
  await page.waitForFunction(n => window.calls === n + 1, calls);
  await page.emulateMedia({ media: 'print' });
  // 화면에 표시하는 인쇄 미리보기 폭도 A4에서 좌우 여백을 뺀 폭으로 맞춥니다.
  await page.setViewportSize({ width, height: 1123 });
  const text = await page.locator('body').innerText();
  assert.match(text, content);
  assert.doesNotMatch(text, /TEST-|선생님 전용|학부모 연락처|원장님 보고용|검토서 인쇄|우리 학원에 맞나요/);
  const cards = page.locator(target);
  assert.equal(await cards.count(), count, target);
  for (const card of await cards.all()) {
    const size = await card.evaluate(box => {
      const nodes = [...box.querySelectorAll('td, th, h3, p, .actype, em, dd, li')].filter(e => e.clientWidth);
      const clipped = nodes.filter(e => e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2);
      const fonts = nodes.map(e => parseFloat(getComputedStyle(e).fontSize) * (e.currentCSSZoom ?? 1));
      return { overflow: clipped.map(e => e.tagName), smallest: Math.min(...fonts), samples: fonts.length };
    });
    assert.deepEqual(size.overflow, [], target);
    assert.ok(size.samples && size.smallest >= 15, target + ' 본문 글자를 과도하게 축소함');
  }
  const pdf = (await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true })).toString('latin1');
  assert.equal((pdf.match(/\/Type\s*\/Page\b/g) || []).length, count, target);
  await page.emulateMedia({ media: null });
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  await page.setViewportSize({ width: 360, height: 800 });
}

async function check(minimumFontSize) {
  const browser = await chromium.launch({ args: ['--blink-settings=minimumFontSize=' + minimumFontSize] });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 360, height: 800 },
      colorScheme: minimumFontSize === 28 ? 'dark' : 'light', reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== base || route.request().method() !== 'GET') return route.abort();
      if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
      const file = path.resolve(root, url.pathname === '/' ? 'index.html' : '.' + url.pathname);
      return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
    });
    await page.addInitScript(() => {
      localStorage.setItem('md.mig', '1');
      localStorage.setItem('md.seenWelcome', 'true');
      const exams = Array.from({ length: 4 }, (_, i) => ({
        id: 'c' + i, date: '2026-11-' + (10 + i), title: 'TEST-PRIVATE', type: 'suneung', sys: 'y28', subject: '국어',
        total: 45, max: 100, score: 81.25 + i, right: 44, used: 4590, wrong: [{ q: 16 + i, a: '1', k: '2' }]
      }));
      localStorage.setItem('md.records', JSON.stringify(exams));
      window.calls = 0;
      window.print = () => { window.calls++; dispatchEvent(new Event('beforeprint')); };
    });

    await page.goto(base + '/#report');
    await page.click('#cs-open');
    await checkPrint(page, { target: '#cs-paper', print: '#cs-print', width: 665, content: /국어 상담표.*다시 풀 날짜/s });

    await page.goto(base + '/academy.html#time');
    await page.check('[name=basis][value=sample]');
    await page.fill('[name=seconds]', '90');
    await page.fill('[name=prep]', '15');
    await checkPrint(page, { target: '.review.ready', print: '[data-print]', width: 793, content: /검토서.*5시간 덜 걸립니다.*demo=scan/s });

    await page.goto(base + '/?demo=parent#acdemo');
    await page.waitForSelector('[data-pr]');
    const prepare = count => page.evaluate(async count => {
      const { demoClass } = await import('/js/domain/academy-demo.js');
      const { parentListHtml, wireParent } = await import('/js/views/academy-parent.js');
      const { org, cls, roster, data } = demoClass();
      const students = roster.slice(0, 3), rows = Object.assign({}, ...Object.values(data.results));
      const exam = data.exams[0], tags = ['순서 배열', '빈칸 추론', '요지', '제목', '어법', '어휘', '삽입 문장', '장문 독해'];
      data.exams = Array.from({ length: count }, (_, i) => ({
        ...exam, id: 'e' + i, title: i ? '수능 모의고사 ' + i : '학원내신맞춤준비점검'.repeat(6),
        exam_date: '2026-12-' + (10 + i), tags: exam.tags.map((_, j) => tags[j % 8])
      }));
      if (count === 8) rows['demo-s3'].answers = exam.answers.map(k => +k % 5 + 1);
      data.results = Object.fromEntries(data.exams.map(x => [x.id, rows]));
      for (const s of students) s.parent_contact = 'TEST-CONTACT';
      document.getElementById('app').innerHTML = parentListHtml(students, data);
      wireParent({ org, cls, teacher: 'TEST-TEACHER' }, students, data, () => {});
    }, count);
    const note = '공유지도내용'.repeat(50);
    for (const n of [5, 8]) {
      await prepare(n);
      await page.click('[data-pr="demo-s3"]');
      if (n === 8) assert.equal(await page.locator('#acpr1 .acwarn').count(), 1);
      await page.fill('#acnote', note);
      await checkPrint(page, { target: '#acpr1', print: '#acprp', width: 718, content: new RegExp('다음 4주 계획.*' + note, 's') });
    }
    await prepare(8);
    await page.click('#acprall');
    await checkPrint(page, { target: '#acall .acone', print: '#acprp', width: 718, content: /유형별 정답률.*다음 4주 계획/s, count: 3 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}

for (const size of [16, 18, 28]) await check(size);
console.log('ACADEMY PRINT OK · 최소 글꼴 16·18·28px, 상담표·검토서·개인 리포트·반 전체 A4');
