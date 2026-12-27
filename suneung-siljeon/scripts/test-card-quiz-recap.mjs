// 오답 목록에서 그 문제의 정답과 고른 답을 구분하고 선택 정보는 이번 퀴즈에서만 씁니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cardParts, quizCard } from '../public/js/domain/cardquiz.js';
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
  const rows = Array.from({ length: 10 }, (_, i) => ['개념 ' + i, '뜻 ' + i + ' <em>예시</em> & 비교']);
  const long = rows.map(([a, b]) => [a, '**' + b + '**\n' + '본문에서 근거를 찾습니다. '.repeat(23).trim()]);
  const reverse = rows.map(([a, b]) => [a + '\n두 번째 줄', b]);
  const shown = value => cardParts(value).map(part => part.text).join('');
  const saved = () => p.evaluate(() => ({
    cards: JSON.parse(localStorage.getItem('md.cards')), quiz: JSON.parse(localStorage.getItem('md.cardQuiz')),
    keys: Object.keys(localStorage).sort(), session: JSON.stringify(sessionStorage),
  }));
  const render = name => p.evaluate(async name => (await import('/js/core/router.js')).render(name), name);
  async function start(pairs, dir = 'back') {
    await p.evaluate(async ({ pairs, dir, day }) => {
      const { render } = await import('/js/core/router.js');
      render('home');
      const cards = pairs.map(([front, back], i) => ({ id: String(i), deck: '', front, back, due: day, reps: 1, ivl: 3, lapses: 0 }));
      const { store } = await import('/js/core/store.js');
      store.set('cards', { decks: [], cards });
      store.set('cardQuiz', { dir, sec: 10, days: {} });
      render('cards');
      document.querySelector('[data-ft=quiz]').click();
      // 문제와 보기를 매번 같은 난수열로 섞어 1번 보기를 고른 오답도 빠짐없이 검사합니다.
      const random = Math.random;
      let seed = 97;
      Math.random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
      try { document.querySelector('#fqgo').click(); } finally { Math.random = random; }
    }, { pairs, dir, day });
  }
  async function play(count, wrong, timeout = -1, previous = []) {
    const before = await saved(), { cards } = before.cards, dir = before.quiz.dir;
    const expected = [], positions = new Set();
    for (let i = 0; i < count; i++) {
      const ask = await p.locator('.fqask .fcq').innerText();
      const options = await p.locator('[data-pick] span').allInnerTexts();
      const index = cards.findIndex(c => shown(c[dir === 'back' ? 'front' : 'back']) === ask);
      assert.ok(index >= 0);
      const correct = shown(cards[index][dir]), ans = options.indexOf(correct);
      assert.ok(ans >= 0);
      positions.add(ans);
      const prior = previous.find(item => item.ask === ask)?.choice;
      const pick = i === timeout ? -1 : i < wrong ? options.findIndex(s => s !== correct && s !== prior) : ans;
      if (pick < 0) await p.clock.runFor(10200);
      else await p.keyboard.press(String(pick + 1));
      if (pick !== ans) expected.push({ ask, correct, choice: options[pick] ?? null, pick });
      if (!previous.length) cards[index] = quizCard(cards[index], pick === ans, day);
      await p.keyboard.press('Enter');
    }
    if (!previous.length) {
      before.quiz.days[day] = 1;
      assert.ok(positions.size > 1);
    }
    assert.deepEqual(await saved(), before, '선택한 보기나 펼침 상태가 학습 기록에 추가되지 않습니다.');
    await checkRows(expected);
    return expected;
  }
  async function checkRows(expected) {
    const actual = await p.locator('.fqend li').evaluateAll(items => items.map(item => {
      // 닫힌 details 안의 줄바꿈도 그대로 비교합니다.
      function text(selector) {
        const el = item.querySelector(selector)?.cloneNode(true);
        if (!el) return null;
        el.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        return el.textContent;
      }
      return { ask: text('div > b'), correct: text('div > span'), choice: text('p'),
        timed: text('.fqtimeout'), key: text('.fqright'), folded: !!item.querySelector('details') };
    }));
    assert.deepEqual(actual, expected.map(({ ask, correct, choice }) => ({
      ask, correct, choice, timed: choice === null ? '시간 초과' : null, key: '정답',
      folded: !!choice && (choice.length > 60 || choice.includes('\n')),
    })));
    assert.equal(await p.locator('.fqend em').count(), 0);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  }

  const summary = p.locator('.fqend summary').first();
  async function openByTouch() {
    await summary.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const box = await summary.boundingBox();
    assert.ok(box.height >= 44);
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await p.locator('.fqend details[open]').count(), 1);
  }
  async function retry() {
    await p.locator('#fqretry').focus();
    await p.keyboard.press('Enter');
    assert.equal(await p.locator('.fqend').count(), 0);
  }

  await start(rows);
  const short = await play(10, 10, 2);
  assert.ok(short.some(row => row.pick === 0));
  assert.equal(await p.locator('.fqend details').count(), 0);
  await render('cards');
  await checkRows(short);

  await start(long);
  const missed = await play(10, 10);
  assert.equal(await p.locator('.fqend summary').count(), 10);
  assert.equal(await p.locator('.fqend details[open]').count(), 0);
  await openByTouch();
  await summary.focus();
  await p.keyboard.press('Space');
  assert.equal(await p.locator('.fqend details[open]').count(), 0);
  await p.locator('#fqretry').focus();
  await p.keyboard.press('Tab');
  assert.ok(await summary.evaluate(el => el === document.activeElement));
  await p.keyboard.press('Enter');
  const before = await saved(), y = await p.evaluate(() => scrollY);
  await render('cards');
  assert.equal(await p.locator('.fqend details[open]').count(), 1);
  assert.ok(await summary.evaluate(el => el === document.activeElement));
  assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 2);
  await checkRows(missed);
  assert.deepEqual(await saved(), before);

  await retry();
  const one = await play(10, 1, -1, missed);
  assert.equal(await p.locator('.fqend details[open]').count(), 0);
  assert.notEqual(one[0].choice, missed.find(row => row.ask === one[0].ask).choice);
  await retry();
  await play(1, 0, -1, one);
  assert.equal(await p.locator('#fqretry, .fqend li').count(), 0);

  await p.setViewportSize({ width: 1280, height: 900 });
  await start(reverse, 'front');
  const timed = await play(10, 1, 0);
  assert.equal(await p.locator('.fqend details, .fqend li p').count(), 0);
  await retry();
  await play(1, 1, -1, timed);
  await openByTouch();
  await render('home');
  await render('cards');
  assert.equal(await p.locator('.fqend').count(), 0);

  // 초기화와 재로그인, 다른 탭의 계정 변경 뒤 같은 카드가 있어도 이전 결과는 닫힙니다.
  for (const type of ['md-wipe', 'md-user', 'storage']) {
    await start(long);
    await play(10, 1);
    await openByTouch();
    if (type === 'storage') {
      const peer = await ctx.newPage();
      await peer.goto(base + '#cards');
      await peer.evaluate(() => localStorage.setItem('md.owner', JSON.stringify('synthetic-recap')));
      await p.locator('#fq').waitFor({ state: 'detached' });
      await peer.close();
    } else await p.evaluate(type => dispatchEvent(new Event(type)), type);
    assert.equal(await p.locator('#fq, .fqend').count(), 0);
    await p.reload();
    await p.waitForSelector('[data-ft="quiz"]');
    await p.locator('[data-ft=quiz]').evaluate(el => el.click());
    assert.equal(await p.locator('.fqend').count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log('퀴즈 오답 목록 통과 · 고른 답과 시간 초과, 펼치기, 동기화, 재연습, 계정 초기화, 저장 형식');
} finally {
  await browser.close();
  server.close();
}
