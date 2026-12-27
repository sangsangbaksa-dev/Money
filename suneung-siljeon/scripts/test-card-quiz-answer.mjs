// 긴 보기 아래서도 정답을 읽고 다음 문제로 바로 갈 수 있어야 합니다.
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
  const short = ['가', '나', '다', '라'];
  const lines = Array.from({ length: 21 }, (_, i) => (i + 1) + '행').join('\n');
  const tall = short.map(c => '**풀이 ' + c + '**\na < b & <em>조건</em>\n' + lines);
  const saved = () => p.evaluate(() => [localStorage.getItem('md.cards'), localStorage.getItem('md.cardQuiz')]);
  async function start(answers, { dir = 'back', sec = 0, last = false } = {}) {
    await p.evaluate(async ({ answers, dir, sec, last }) => {
      const { render } = await import('/js/core/router.js');
      render('home');
      const cards = answers.map((text, i) => ({
        id: String(i), deck: '', [dir]: text, [dir === 'front' ? 'back' : 'front']: '조건을 확인합니다. '.repeat(16) + i,
        due: '2026-12-27', ivl: i ? 4 : 0, reps: i ? 1 : 0, lapses: i ? 0 : 1,
      }));
      localStorage.setItem('md.cards', JSON.stringify({ decks: [], cards }));
      localStorage.setItem('md.cardQuiz', JSON.stringify({ dir, sec, days: {} }));
      render('cards');
      document.querySelector('[data-ft=quiz]').click();
      // 오답 이력이 있는 첫 카드의 정답을 첫 보기 또는 마지막 보기에 고정합니다.
      const random = Math.random;
      Math.random = () => last ? 0 : .999;
      try { document.querySelector('#fqgo').click(); } finally { Math.random = random; }
    }, { answers, dir, sec, last });
  }
  async function resize(width, height) {
    await p.evaluate(() => {
      window.resized = false;
      addEventListener('resize', () => { window.resized = true; }, { once: true });
    });
    await p.setViewportSize({ width, height });
    await p.waitForFunction(() => window.resized);
    await p.clock.runFor(50);
  }
  // Playwright의 자동 스크롤 없이 화면에 보이는 버튼 중앙을 누릅니다.
  async function tap(selector) {
    await p.clock.runFor(450);
    const r = await p.locator(selector).boundingBox();
    await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
  }
  async function checkAnswer(long, end = false) {
    const info = await p.evaluate(() => {
      const el = s => document.querySelector(s), rect = s => el(s).getBoundingClientRect();
      const n = rect('#fqnext'), a = rect('#fqanswer'), msg = rect('#fqresult'), foot = el('.fqfoot');
      const nav = rect('#tabs').top, limit = (nav || innerHeight) - (nav && document.body.classList.contains('offline') ? 36 : 10);
      return {
        top: a.top, bottom: a.bottom, msg: msg.top, btnTop: n.top, btnBottom: n.bottom, limit,
        hit: document.elementFromPoint(n.x + n.width / 2, n.y + n.height / 2)?.closest('button')?.id,
        focus: document.activeElement.id, overflow: document.documentElement.scrollWidth - innerWidth,
        same: el('.fqok span').innerHTML === el('#fqanswer').innerHTML,
        hidden: el('#fqanswer').getAttribute('aria-hidden'), desc: el('#fqnext').getAttribute('aria-describedby'),
        long: foot.classList.contains('islong'), inset: foot.style.getPropertyValue('--fq-bottom'),
        expected: innerHeight - limit + 'px', count: document.querySelectorAll('#fqanswer').length,
      };
    });
    const detail = JSON.stringify(info);
    assert.equal(info.count, 1);
    assert.ok(info.same && info.hidden === 'true' && info.desc === 'fqresult', detail);
    assert.equal(info.long, long, detail);
    assert.equal(info.inset, long ? info.expected : '', detail);
    assert.ok(info.btnTop > 0 && info.btnBottom <= info.limit + 1, detail);
    assert.ok(info.hit === 'fqnext' && info.focus === 'fqnext' && info.overflow === 0, detail);
    if (!end) assert.ok(info.msg >= 0 && info.top >= 0 && info.top < info.btnTop, detail);
    if (end || !long) assert.ok(info.bottom <= info.btnTop - 8, detail);
    return info;
  }
  async function readLast() {
    const { bottom, btnTop } = await checkAnswer(true);
    await p.evaluate(dy => scrollBy({ top: dy, behavior: 'instant' }), bottom - btnTop + 12);
    const end = await checkAnswer(true, true);
    assert.ok(end.bottom > 0);
  }
  async function next() {
    await tap('#fqnext');
    assert.equal(await p.locator('#fqanswer, #fqnext').count(), 0);
    assert.equal(await p.locator('.fqask').count(), 1);
  }

  // 정답이 보이는 동안에는 한 번만 표시합니다. 맞힌 문제도 별도 정답 없이 넘어갑니다.
  await start(short);
  await p.keyboard.press('3');
  assert.equal(await p.locator('#fqanswer').count(), 0);
  assert.ok((await p.locator('.fqok span').boundingBox()).y >= 0);
  await resize(568, 320);
  await checkAnswer(false);
  assert.equal(await p.locator('#fqanswer').innerText(), '가');
  await next();
  await resize(320, 568);
  await start(tall);
  await p.keyboard.press('1');
  assert.equal(await p.locator('#fqanswer').count(), 0);
  assert.equal(await p.locator('.fqres .ok').count(), 1);
  await p.clock.runFor(950);
  assert.equal(await p.locator('#fqnext').count(), 0);

  // 짧은 정답도 채점 직후부터 오프라인 안내와 버튼이 겹치지 않아야 합니다.
  await start(short);
  await ctx.setOffline(true);
  await p.waitForSelector('body.offline');
  await p.clock.runFor(5000);
  await p.keyboard.press('4');
  assert.equal(await p.locator('#fqanswer').count(), 0);
  assert.ok(await p.evaluate(() => {
    const nav = document.querySelector('#tabs').getBoundingClientRect().top;
    return document.querySelector('#fqnext').getBoundingClientRect().bottom <= nav - 35;
  }));
  await next();
  await ctx.setOffline(false);
  await p.waitForSelector('body:not(.offline)');

  // 정답이 한 글자여도 다른 보기에 밀려 보이지 않으면 채점 안내 바로 아래에 표시합니다.
  await start(['가', ...tall.slice(1)]);
  await p.locator('[data-pick="3"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
  await tap('[data-pick="3"]');
  await checkAnswer(false);
  assert.equal(await p.locator('#fqanswer').innerText(), '가');
  assert.ok((await p.locator('.fqok span').boundingBox()).y < 0);
  await next();

  // 마지막 보기의 첫 줄만 화면 밖으로 나가도 정답 전체를 다시 볼 수 있어야 합니다.
  await start(tall, { last: true, dir: 'front', sec: 10 });
  await p.clock.runFor(10200);
  assert.match(await p.locator('#fqresult').innerText(), /시간이 지났습니다.*4번/s);
  assert.equal(await p.locator('#fqanswer b').innerText(), '풀이 가');
  assert.equal(await p.locator('#fqanswer em').count(), 0);
  const before = await saved();
  await readLast();
  // 폭이 그대로일 때는 주소창 높이가 달라져도 읽던 줄을 첫 줄로 되돌리지 않습니다.
  await resize(320, 520);
  const position = await p.locator('#fqanswer').boundingBox();
  assert.ok(position.y < 0);
  await resize(640, 320);
  await readLast();
  await resize(1280, 900);
  await checkAnswer(false);
  await p.evaluate(async () => (await import('/js/core/router.js')).render('cards'));
  await checkAnswer(false);
  await resize(360, 640);
  await ctx.setOffline(true);
  await p.waitForSelector('body.offline');
  await p.clock.runFor(5000);
  await readLast();
  await ctx.setOffline(false);
  await p.waitForSelector('body:not(.offline)');
  await p.clock.runFor(50);
  await checkAnswer(true, true);
  assert.deepEqual(await saved(), before);
  await next();

  // 데스크톱에서 키보드로 끝까지 진행하고, 오답 목록과 재연습에서도 원문과 기록을 확인합니다.
  await resize(1280, 900);
  await start(tall);
  for (let i = 0; i < 4; i++) {
    await p.keyboard.press('2');
    await checkAnswer(false);
    await p.keyboard.press('Enter');
  }
  assert.equal(await p.locator('.fqend li').count(), 4);
  assert.equal(await p.locator('.fqend li').first().locator('div > span').innerText(), tall[0].replaceAll('**', ''));
  const complete = await saved();
  await resize(320, 568);
  await p.locator('#fqretry').focus();
  await p.keyboard.press('Enter');
  const index = Number((await p.locator('.fqask .fcq').innerText()).slice(-1));
  const correct = '풀이 ' + short[index];
  await p.keyboard.press((await p.locator('[data-pick] b').first().innerText()) === correct ? '2' : '1');
  assert.equal(await p.locator('#fqanswer b').innerText(), correct);
  await readLast();
  assert.deepEqual(await saved(), complete);
  assert.deepEqual(errors, []);
  console.log('퀴즈 정답 확인 통과 · 정답 가림, 양방향, 시간 만료, 회전, 동기화, 오프라인, 터치와 키보드');
} finally {
  await browser.close();
  server.close();
}
