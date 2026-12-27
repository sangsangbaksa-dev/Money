// 퀴즈 화면을 같은 계정에서 다시 그려도 읽던 문제와 키보드 위치가 유지됩니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localMode } from './mobile.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://local').pathname;
    const file = join(root, path === '/' ? 'index.html' : path);
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end(); }
});
const browser = await chromium.launch();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port + '/';
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true,
    reducedMotion: 'reduce', timezoneId: 'Asia/Seoul', serviceWorkers: 'block' });
  await ctx.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
  await localMode(ctx);
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(8000);
  await p.clock.install({ time: new Date('2026-12-27T09:00:00+09:00') });
  await p.addInitScript(() => {
    localStorage.setItem('md.seenWelcome', 'true');
    localStorage.setItem('md.mig', '1');
  });
  await p.goto(base + '#cards');
  await p.waitForSelector('[data-ft="quiz"]');
  await p.clock.pauseAt(new Date('2026-12-27T09:05:00+09:00'));
  const day = '2026-12-27';
  const press = key => p.keyboard.press(key);
  const saved = () => p.evaluate(() => [localStorage.getItem('md.cards'), localStorage.getItem('md.cardQuiz')]);
  const focused = async selector => assert.equal(await p.locator(selector + ':focus').count(), 1, selector);
  const question = () => p.locator('.fqask .fcq').textContent();
  // 시계가 그대로 보이더라도 동기화 때 타이머를 또 시작한 것은 아닌지 확인합니다.
  await p.evaluate(() => {
    const run = window.setInterval;
    window.quizTimers = 0;
    window.setInterval = (fn, ms, ...args) => {
      if (ms === 200) window.quizTimers++;
      return run(fn, ms, ...args);
    };
  });
  async function setup() {
    await p.evaluate(async day => {
      const { render } = await import('/js/core/router.js');
      render('home');
      const cards = Array.from({ length: 4 }, (_, i) => ({
        id: String(i), front: '질문 ' + i, back: '답 ' + i, deck: '', due: day, reps: 1, ivl: 2, lapses: 0,
      }));
      localStorage.setItem('md.cards', JSON.stringify({ decks: [], cards }));
      localStorage.setItem('md.cardQuiz', JSON.stringify({ dir: 'back', sec: 0, days: {} }));
      render('cards');
      window.quizTimers = 0;
    }, day);
    await p.locator('[data-ft=quiz]').focus();
    await press('Enter');
    await focused('[data-ft=quiz]');
    await p.clock.runFor(500);
  }
  async function tap(selector) {
    const el = p.locator(selector);
    await el.evaluate(b => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const r = await el.boundingBox();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    assert.ok(await el.evaluate((b, [x, y]) => b.contains(document.elementFromPoint(x, y)), [x, y]), selector);
    await p.touchscreen.tap(x, y);
  }
  async function refresh(selector, twice = false) {
    await focused(selector);
    const before = await saved();
    const place = () => p.evaluate(() => [scrollY, document.querySelector('#fq')?.innerText, window.quizTimers]);
    const start = await place();
    await p.evaluate(async twice => {
      const { render } = await import('/js/core/router.js');
      render('cards');
      if (twice) render('cards');
    }, twice);
    await focused(selector);
    assert.deepEqual(await place(), start);
    assert.deepEqual(await saved(), before);
  }
  async function choose(correct) {
    const choices = await p.locator('[data-pick] span').allTextContents(), q = await question();
    const i = choices.findIndex(t => t.at(-1) === q.at(-1));
    assert.ok(i >= 0);
    await press(String(1 + (correct ? i : (i + 1) % 4)));
    await focused('#fqnext');
  }
  for (const [width, height] of [[320, 568], [1280, 800]]) {
    await p.setViewportSize({ width, height });
    await setup();
    await tap('[data-fq="sec"][data-v="10"]');
    await p.clock.runFor(180);
    await tap('#fqgo');
    await refresh('.fqask');
    assert.equal(await p.evaluate(() => window.quizTimers), 1);
    const first = await question(), before = await saved();
    await p.clock.runFor(3700);
    for (let i = 0; i < 4; i++) await press('Tab');
    await refresh('[data-pick="3"]', true);
    assert.equal(await p.locator('#fqleft').textContent(), '7초');
    await p.clock.runFor(6200);
    assert.equal(await p.locator('#fqleft').textContent(), '1초');
    assert.deepEqual(await saved(), before);
    await p.clock.runFor(200);
    assert.match(await p.locator('#fqresult').innerText(), /시간/);
    await focused('#fqnext');
    const timed = await saved();
    await p.clock.runFor(500);
    await tap('#fqnext');
    assert.notEqual(await question(), first);
    await p.clock.runFor(160);
    await tap('[data-pick="0"]');
    assert.equal(await p.locator('#fqnext').count(), 0);
    assert.deepEqual(await saved(), timed);
    await choose(true);
    const graded = await saved();
    await p.clock.runFor(500);
    await refresh('#fqnext');
    await p.clock.runFor(450);
    await focused('.fqask');
    assert.equal(await p.evaluate(() => window.quizTimers), 3);
    assert.deepEqual(await saved(), graded);
    await choose(false);
    await press('Space');
    await choose(false);
    await press('Enter');
    await refresh('.fqend h3');
    const finished = await saved();
    assert.deepEqual(JSON.parse(finished[1]).days, { [day]: 1 });
    await press('Tab');
    await refresh('#fqretry');
    await p.clock.runFor(500);
    await tap('#fqretry');
    await refresh('.fqask');
    await p.clock.runFor(180);
    await tap('[data-pick="1"]');
    assert.equal(await p.locator('#fqnext').count(), 0);
    await press('Space');
    await focused('#fqnext');
    await p.locator('#fqstop').focus();
    await press('Enter');
    await focused('.fqstart h3');
    assert.deepEqual(await saved(), finished);
    await p.clock.runFor(3600); // 중단 점수 알림이 사라진 뒤 다음 사례를 시작합니다.

    await setup();
    await tap('[data-fq="dir"][data-v="front"]');
    await p.clock.runFor(280);
    await tap('#fqgo');
    assert.match(await question(), /^답 /);
    await refresh('.fqask');
    await press('Tab');
    await refresh('[data-pick="0"]');
    await press('Enter');
    await focused('#fqnext');
    await press('Enter');
    for (let i = 1; i < 4; i++) { await choose(false); await press('Space'); }
    assert.equal(await p.evaluate(() => window.quizTimers), 0);
    await p.locator('#fqset').focus();
    await press('Space');
    await focused('.fqstart h3');
    await press('Tab');
    await focused('[data-fq="dir"][data-v="back"]');
  }
  // 화면을 바꾼 뒤 예약한 복원이 뒤늦게 계정 경고를 가리거나 채점을 이어 가면 안 됩니다.
  await setup();
  await tap('[data-fq="sec"][data-v="10"]');
  await p.locator('#fqgo').focus();
  await press('Enter');
  await press('Tab');
  const prior = await saved();
  await p.evaluate(async () => {
    const { render } = await import('/js/core/router.js');
    render('cards');
    localStorage.setItem('md.owner', '"synthetic-B"');
  });
  assert.equal(await p.locator('#fc-account-changed').count(), 1);
  await p.clock.runFor(11000);
  assert.deepEqual(await saved(), prior);
  assert.deepEqual(errors, []);
  console.log('OK 카드 퀴즈 동기화·키보드·터치·계정 전환');
} finally {
  await browser.close();
  server.close();
}
