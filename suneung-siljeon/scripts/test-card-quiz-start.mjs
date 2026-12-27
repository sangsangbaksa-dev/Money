// 빠른 퀴즈를 시작하지 못할 때 실제로 풀 수 있는 방향과 덱만 안내합니다.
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
  // 실제 출제 함수로 넘기되 시작 화면에서 몇 번 호출했는지만 셉니다.
  await ctx.route(base + 'js/domain/cardquiz.js', route => route.fulfill({
    contentType: 'text/javascript', body: `
      export * from './cardquiz.js?original';
      import { makeQuiz as draw } from './cardquiz.js?original';
      export function makeQuiz(...args) { window.draws++; return draw(...args); }
    `,
  }));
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
  const pairs = n => Array.from({ length: n }, (_, i) => ['단어 ' + i, '뜻 ' + i]);
  const saved = () => p.evaluate(() => [localStorage.getItem('md.cards'), localStorage.getItem('md.cardQuiz')]);
  async function start(rows, { dir = 'back', other, names = ['문학', '독서'] } = {}) {
    const before = await p.evaluate(async ({ rows, dir, other, names }) => {
      const { render } = await import('/js/core/router.js');
      render('home');
      const decks = other ? names.map((name, i) => ({ id: i ? 'b' : 'a', name })) : [];
      const cards = rows.concat(other || []).map(([front, back, id], i) => ({
        id: id ?? String(i), deck: other ? (i < rows.length ? 'a' : 'b') : '', front, back, due: '2026-12-27',
      }));
      const data = JSON.stringify({ decks, cards }), quiz = JSON.stringify({ dir, sec: 0, days: {} });
      localStorage.setItem('md.cards', data);
      localStorage.setItem('md.cardQuiz', quiz);
      render('cards');
      if (other) {
        const select = document.querySelector('#fcdecksel');
        if (select) { select.value = 'a'; select.dispatchEvent(new Event('change')); }
        else document.querySelector('[data-dk="a"]').click();
      }
      document.querySelector('[data-ft=quiz]').click();
      window.draws = 0;
      render('cards');
      return [data, quiz];
    }, { rows, dir, other, names });
    assert.deepEqual(await saved(), before);
    const state = await p.evaluate(() => ({
      help: document.querySelector('.fqstart p').innerText,
      go: document.querySelector('#fqgo')?.innerText,
      count: document.querySelector('#fqadd') && document.querySelector('.fqstart p:last-of-type').innerText,
      dir: document.querySelector('[data-fq=dir][aria-pressed=true]').dataset.v,
      deck: document.querySelector('#fcdecksel')?.value ?? document.querySelector('[data-dk].on').dataset.dk,
      draws: window.draws, overflow: document.documentElement.scrollWidth - innerWidth,
    }));
    assert.equal(state.dir, dir);
    assert.equal(state.deck, other ? 'a' : '');
    assert.ok(state.help.split('.').length <= 3);
    assert.equal(state.overflow, 0);
    return state;
  }
  async function tap(selector) {
    const pos = await p.locator(selector).boundingBox();
    assert.ok(pos.y >= 0 && pos.y + pos.height < (await p.locator('#tabs').boundingBox()).y);
    await p.touchscreen.tap(pos.x + pos.width / 2, pos.y + pos.height / 2);
  }
  async function begin(n) {
    assert.equal(await p.locator('#fqgo').innerText(), n + '문제 시작');
    await p.locator('#fqgo').focus();
    await p.keyboard.press('Enter');
    assert.equal(await p.locator('[data-pick]').count(), 4);
  }
  for (const n of [0, 1, 3]) {
    const s = await start(pairs(n));
    assert.equal(s.count, '출제 가능한 문제 0개');
    assert.match(s.help, /4/);
    if (n) assert.ok(s.help.includes((4 - n) + '장 더'));
    assert.equal(s.draws, 0);
  }
  for (const n of [4, 10, 2000]) {
    const s = await start(pairs(n));
    assert.equal(s.go, Math.min(n, 10) + '문제 시작');
    assert.match(s.help, /최대 10문제/);
    assert.equal(s.draws, 1);
  }
  const shared = [['ㄱ', '하나'], ['ㄴ', '둘'], ['ㄷ', '셋'], ['ㄹ', '하나']];
  const flip = list => list.map(([a, b]) => [b, a]);
  assert.match((await start(shared)).help, /뜻이 3개/);
  assert.match((await start(flip(shared))).help, /앞면/);
  assert.match((await start(flip(shared), { dir: 'front' })).help, /단어가 3개/);
  const multi = [['A','1'], ['A','2'], ['B','3'], ['B','4'], ['C','1'], ['C','2'], ['D','3'], ['D','4']];
  const limited = await start(multi);
  assert.equal(limited.count, '출제 가능한 문제 0개');
  assert.match(limited.help, /질문.*4개/);
  assert.match(limited.help, /보기 3개/);
  // 다른 덱에서 같은 질문에 새 뜻만 추가해도 원래 오답인 보기를 쓸 수 없게 됩니다.
  const another = await start(pairs(4), { other: [['단어 0', '뜻 1']] });
  assert.equal(another.count, '출제 가능한 문제 3개');
  assert.match(another.help, /보기 3개/);
  assert.equal(another.draws, 2, '전체로 바꿔도 질문이 같으면 다시 추첨하지 않습니다.');
  assert.match((await start([...pairs(3), ['**단어 0**', '뜻 3']])).help, /앞면/);
  assert.match((await start([...pairs(3), ['단어 3', '\u200B']])).help, /빈 카드/);
  assert.match((await start([...pairs(2), ['질문', '세 번째', 'x'], ['추가', '네 번째', 'x']])).help, /중복된 2장/);
  const few = await start(pairs(2000).map(([q], i) => [q, '뜻 ' + i % 3]));
  assert.equal(few.draws, 1);
  assert.match(few.help, /뜻이 3개/);

  // 전체로 바꿔도 가능하지만 같은 덱을 유지하는 반대 방향을 먼저 알립니다.
  for (const dir of ['front', 'back']) {
    const reverse = dir === 'front';
    const s = await start(reverse ? shared : flip(shared), { dir, other: reverse ? [['바깥', '넷']] : [['넷', '바깥']] });
    assert.equal(s.count, '출제 가능한 문제 3개');
    assert.ok(s.help.includes(reverse ? '뜻 고르기' : '단어 고르기'));
    assert.equal(s.draws, 2);
    const before = await saved();
    await tap(reverse ? '[data-v=back]' : '[data-v=front]');
    await begin(4);
    assert.ok((await p.locator('[data-pick] span').allInnerTexts()).includes('넷'));
    assert.equal((await saved())[0], before[0]);
  }

  // 선택 덱에 질문이 부족해도 다른 덱의 카드를 포함하면 시작할 수 있습니다.
  for (const n of [0, 1, 3]) {
    const names = n === 3 ? ['기출 어휘 정리 11월 복습 자료', '독서'] : ['문학', '문학'];
    const s = await start(pairs(n), { other: pairs(6).slice(n), names });
    assert.equal(s.count, '출제 가능한 문제 ' + n + '개');
    assert.match(s.help, /전체.*6문제/);
    assert.equal(s.draws, n ? 2 : 1);
    const before = await saved();
    if (await p.locator('#fcdecksel').count()) await p.selectOption('#fcdecksel', '');
    else await tap('[data-dk=""]');
    await begin(6);
    assert.deepEqual(await saved(), before);
  }
  await p.setViewportSize({ width: 1280, height: 900 });
  const s = await start(pairs(3), { other: pairs(2000).slice(3) });
  assert.equal(s.draws, 2);
  assert.match(s.help, /전체.*10문제/);
  await start(pairs(1), { other: pairs(3).slice(1) });
  await p.locator('#fqadd').focus();
  await p.keyboard.press('Enter');
  assert.equal(await p.locator('#fcadd select').inputValue(), 'a');
  assert.deepEqual(errors, []);
  console.log('퀴즈 시작 안내 통과 · 0~2천 장, 중복·빈 카드, 오답 보기, 반대 방향, 전체 선택, 원문 보존');
} finally {
  await browser.close();
  server.close();
}
