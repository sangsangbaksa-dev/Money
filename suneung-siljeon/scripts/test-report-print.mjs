// 합성 시험과 로컬 앱으로 종합 리포트의 A4 방향, 빈 장, 알림 노출을 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const subjects = ['국어', '수학', '영어', '한국사', '사회탐구', '과학탐구', '생활과 윤리', '물리학Ⅰ', '동아시아사', '화학Ⅰ', '한국지리', '사회·문화'];
const exam = i => ({
  id: 'r' + i, type: 'suneung', sys: 'y28', date: '2026-12-18', subject: subjects[i] || '과목' + i,
  title: 'TEST-TITLE', name: 'TEST-NAME', memo: 'TEST-MEMO', max: 100, score: 85, total: 30,
  used: 4799, limit: 4800, mis: [{ lost: 3 }], wrong: [1, 2, 8, 14, 19, 25].map(q => ({ q, a: '2', k: '3' }))
});
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Seoul' });
  const p = await context.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, u.pathname === '/' ? 'index.html' : '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await p.addInitScript(() => {
    localStorage.setItem('md.mig', '1');
    localStorage.setItem('md.seenWelcome', 'true');
    window.printCalls = 0;
    window.print = () => window.printCalls++;
  });
  await p.goto(base + '/#report');
  await p.locator('#app h1').waitFor();

  let calls = 0;
  for (const [width, colorScheme, count, mixed] of [
    [1280, 'light', 6], [360, 'dark', 6], [768, 'light', 12], [360, 'dark', 6, true], [1280, 'dark', 40]
  ]) {
    const label = `${width} ${colorScheme} · ${count}과목${mixed ? ' 혼합' : ''}`;
    const records = Array.from({ length: count }, (_, i) => exam(i));
    if (mixed) records.push(...records.map(r => ({ ...r, id: r.id + 'b', date: '2026-12-19', max: 90, total: 35 })),
      { ...exam(50), score: null }, exam(51));
    await p.setViewportSize({ width, height: 840 });
    await p.emulateMedia({ media: 'screen', colorScheme });
    await p.evaluate(async rows => {
      const data = { records: rows, statSkip: { r51: true }, goals: { targets: { 국어: 90 } }, notes: { 'r0:1': { status: 'done' } } };
      for (const [k, v] of Object.entries(data)) localStorage.setItem('md.' + k, JSON.stringify(v));
      (await import('/js/core/router.js')).go('report');
    }, records);
    const print = p.locator('#rpprint');
    await print.waitFor();
    // 상담표를 펴 둔 상태에서도 종합 리포트만 인쇄합니다.
    if (mixed) {
      await p.locator('#cs-open').click();
      await p.locator('#cs-paper .cs-sheet').waitFor();
    }
    // 인쇄를 누르는 순간 보이는 연결 안내는 종이에 남기지 않습니다.
    await p.evaluate(async () => (await import('/js/core/ui.js')).toast('TEST-TOAST'));
    assert.ok(await p.locator('.toast').filter({ hasText: 'TEST-TOAST' }).isVisible(), label);
    await print.click();
    assert.equal(await p.evaluate(() => window.printCalls), ++calls, label);
    await p.emulateMedia({ media: 'print' });
    assert.equal(await p.locator('.toast:visible, #tabs:visible, #app > :visible:not(.rprint), .rprint button:visible').count(), 0, label);
    assert.equal(await p.locator('.rptable tbody tr:visible').count(), count, label);
    const text = await p.locator('body').innerText();
    assert.doesNotMatch(text, /TEST-|과목50|과목51/, label);
    assert.match(text, /과목별 점수[\s\S]*자주 틀리는 구간[\s\S]*실수로 잃은 점수[\s\S]*다음 시험까지 할 일[\s\S]*종합 성적 리포트/, label);
    const pdf = (await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
    const pages = (pdf.match(/\/Type\s*\/Page\b/g) || []).length;
    const boxes = [...pdf.matchAll(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/g)];
    assert.equal(pages, count === 40 ? 2 : 1, label);
    assert.equal(boxes.length, pages, label);
    assert.ok(boxes.every(([, w, h]) => Math.abs(w - 595) < 2 && Math.abs(h - 842) < 2), label + ' A4 세로');
    await p.emulateMedia({ media: 'screen' });
    await p.evaluate(() => dispatchEvent(new Event('afterprint')));
    assert.ok(await print.isVisible(), label);
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('md.records'))), records, label);
  }
  // 다른 탭에서 마지막 기록을 통계에서 제외한 뒤에는 이전 점수를 인쇄하지 않습니다.
  await p.evaluate(async row => {
    localStorage.setItem('md.records', JSON.stringify([row]));
    (await import('/js/core/router.js')).go('report');
  }, exam(0));
  await p.locator('#rpprint').waitFor();
  const other = await context.newPage();
  other.on('pageerror', e => errors.push(e.message));
  await other.goto(base + '/#records');
  await other.locator('.card.rec summary').click();
  await other.locator('.card.rec [data-skip="r0"]').click();
  await other.locator('.skipped').waitFor();
  await p.bringToFront();
  await p.locator('#rpprint').click();
  assert.equal(await p.evaluate(() => window.printCalls), calls);
  assert.equal(await p.locator('#rpprint, .rptable').count(), 0);
  assert.match(await p.locator('#app').innerText(), /통계에서 제외/);
  assert.deepEqual(errors, []);
  console.log('REPORT PRINT OK · A4 세로 5건, 6·12과목 및 혼합 한 장, 40과목 두 장, 알림·개인 메모 제외, 다른 탭의 통계 제외 반영');
} finally {
  await browser.close();
}
