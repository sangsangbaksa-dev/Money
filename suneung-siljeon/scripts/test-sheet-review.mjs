// 답안 검토가 답을 바꾸지 않는지, 실제 시험 종료와 옮겨 적기 기록에 맞는지 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { cleanRecord } from '../public/js/lib/clean-record.js';
import { fillCandidate } from './candidate-fixture.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  const p = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== 'http://localhost') return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'application/javascript', body: 'export const CONFIG={};' });
    const f = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    return f.startsWith(root) ? r.fulfill({ path: f }).catch(() => r.fulfill({ status: 404, body: '' })) : r.abort();
  });
  await p.goto('http://localhost/#setup');
  await p.waitForSelector('#f');
  const start = omr => p.evaluate(async omr => {
    const { startRun } = await import('/js/exam/session.js');
    startRun('suneung', { sys:'y28', scope:'one', subject:'math', mathLayout:'sample28', prep:'0', omr, noise:'off', voice:'off' });
  }, omr);
  const open = () => p.click('#review-sheet');
  await start('digital');
  await p.waitForSelector('#omr .sheet');
  await p.evaluate(() => {
    const mark = (q, v) => document.querySelector(`#omr .b[data-q="${q}"][data-v="${v}"]`).click();
    for (let q = 1; q <= 21; q++) if (![4, 9, 20].includes(q)) mark(q, q % 5 + 1);
    mark('22_2', 0); mark('23_0', 2); mark('23_2', 3);
    mark('24_0', 1); mark('24_1', 2); mark('24_2', 3);
  });
  const marks = () => p.evaluate(async () => JSON.stringify((await import('/js/core/state.js')).S.curSess.marks));
  const before = await marks();
  for (const width of [360, 768, 1280]) for (const theme of ['light', 'dark']) {
    await p.setViewportSize({ width, height: width === 360 ? 740 : 900 });
    await p.emulateMedia({ colorScheme: theme });
    await open();
    assert.equal(await p.locator('.review-grid button').count(), 30);
    assert.equal(await p.locator('.review-grid [data-j="22"] b').textContent(), '0');
    assert.equal(await p.locator('.review-grid [data-j="23"] b').textContent(), '오류');
    assert.equal(await p.locator('.review-grid [data-j="24"] b').textContent(), '123');
    assert.match(await p.locator('.review-count').textContent(), /마킹 20 \/ 30빈칸 9오류 1/);
    assert.ok(await p.evaluate(() => ['.sheet-review','.review-grid','.review-grid button'].every(sel => {
      const e = document.querySelector(sel); return e.scrollWidth <= e.clientWidth + 1;
    })), '답안 검토 가로 넘침');
    if (process.env.REVIEW_SHOTS) await p.screenshot({ path: path.join(process.env.REVIEW_SHOTS, `review-${width}-${theme}.png`) });
    await p.click('.review-filter');
    assert.equal(await p.locator('.review-grid button:visible').count(), 10);
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'review-sheet');
  }
  await open(); await p.click('.review-grid [data-j="4"]');
  assert.ok(await p.locator('#omr .r.cur [data-q="4"]:focus').count());
  await p.keyboard.press('r'); await p.waitForSelector('.sheet-review');
  await p.keyboard.press('Escape');
  assert.ok(await p.locator('#omr .r.cur [data-q="4"]:focus').count());
  await p.keyboard.press('r'); await p.click('.review-grid [data-j="23"]');
  assert.ok(await p.locator('#omr .sq.cur:focus #o23').count());
  assert.equal(await marks(), before);
  await open();
  await p.evaluate(() => { const end = Date.now() + 101 * 60000; Date.now = () => end; });
  await p.waitForSelector('#paste');
  assert.equal(await p.locator('.sheet-review').count(), 0);
  assert.equal(await p.evaluate(async () => (await import('/js/core/state.js')).S.run.done.length), 1);

  await start('transfer');
  assert.ok(await p.locator('#review-sheet').isHidden());
  await p.click('#strip .sb[data-q="1"][data-v="1"]');
  await p.click('#strip .sb[data-q="2"][data-v="2"]');
  await p.fill('#strip .si[data-q="22"]', '003');
  await p.click('#tstart'); await fillCandidate(p);
  await p.evaluate(() => {
    const mark = (q, v) => document.querySelector(`#omr .b[data-q="${q}"][data-v="${v}"]`).click();
    mark('form', 1);
    for (let q = 1; q <= 21; q++) mark(q, q === 1 ? 2 : 1);
    for (let q = 22; q <= 30; q++) mark(q + '_2', 3);
  });
  await open();
  assert.equal(await p.locator('.review-grid .different').count(), 2);
  await p.click('[data-close]');
  await p.click('#submit');
  assert.equal(await p.locator('.comparisons button').count(), 2);
  await p.click('.comparisons [data-j="2"]');
  assert.ok(await p.locator('#omr .r.cur [data-q="2"]:focus').count());
  await p.click('#submit'); await p.click('.dlg [data-a="1"]');
  await p.fill('#paste', '1'.repeat(21) + ' ' + Array(9).fill('3').join(' '));
  await p.fill('#kt [data-p="1"]', '2.5'); await p.fill('#kt [data-p="2"]', '3.25');
  await p.click('#grade-btn');
  assert.match(await p.locator('.dlg').textContent(), /배점 합계/);
  await p.click('.dlg [data-a="1"]'); await p.waitForSelector('.scorebig');
  assert.match(await p.locator('.transres').textContent(), /놓친 점수 2.5점 · 고쳐서 얻은 점수 3.25점/);
  const rec = await p.evaluate(() => JSON.parse(localStorage.getItem('md.records')).at(-1));
  assert.equal(rec.right, 29);
  assert.equal(cleanRecord(rec).mis.find(m => m.q === 2).gained, 3.25);
  rec.mis[0].gained = 1;
  assert.equal(cleanRecord(rec).mis[0].gained, undefined);
  assert.deepEqual(errors, []);
  console.log('SHEET REVIEW OK · layouts, answers, focus, expiry, comparison and score');
} finally { await browser.close(); }
