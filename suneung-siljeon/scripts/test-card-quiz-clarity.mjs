// 카드의 원문·정답이 뒤바뀌지 않고 채점 안내와 다음 버튼을 바로 볼 수 있어야 합니다.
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
  const context = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true,
    reducedMotion: 'reduce', timezoneId: 'Asia/Seoul', serviceWorkers: 'block' });
  await context.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
  await localMode(context);
  const p = await context.newPage();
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
  const click = selector => p.locator(selector).evaluate(el => el.click());
  const faces = () => p.locator('.fqopts button span').allInnerTexts();
  const ask = () => p.locator('.fqask .fcq').innerText();
  async function open(rows, dir = 'back', sec = 0) {
    await p.evaluate(async ({ rows, dir, sec }) => {
      const { render } = await import('/js/core/router.js');
      render('home');
      // 첫 카드를 오답 우선순위에 두어 보기의 무작위 순서와 무관하게 검사합니다.
      const cards = rows.map(([front, back], i) => ({ id: String(i), deck: '', front, back,
        due: '2026-12-27', ivl: i ? 4 : 0, reps: i ? 1 : 0, lapses: i ? 0 : 1 }));
      localStorage.setItem('md.cards', JSON.stringify({ decks: [], cards }));
      localStorage.setItem('md.cardQuiz', JSON.stringify({ dir, sec, days: {} }));
      render('cards');
    }, { rows, dir, sec });
  }
  async function start(rows, dir, sec) {
    await open(rows, dir, sec);
    await click('[data-ft="quiz"]');
    await click('#fqgo');
  }
  async function gradeWrong(correct, touch = false) {
    const options = await faces();
    assert.equal(new Set(options).size, 4);
    assert.ok(options.includes(correct));
    const i = options.findIndex(option => option !== correct);
    if (touch) {
      const point = await p.locator('[data-pick]').nth(i).evaluate(el => {
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      });
      await p.clock.runFor(450);
      await p.touchscreen.tap(...point);
    } else await p.keyboard.press(String(1 + i));
    assert.equal(await p.locator('.fqok span').innerText(), correct);
  }

  // 수식과 줄바꿈은 그대로, 강조 표기만 굵게 표시합니다. HTML처럼 생긴 글도 텍스트입니다.
  const front = 'x**2 + y**2 ≤ 9\nx < y & <em>조건</em>';
  const back = '**반지름**\n√(x**2 + y**2)';
  const shown = '반지름\n√(x**2 + y**2)';
  const formula = [[front, back], ['식 2', 'x2 + y2'], ['식 3', 'x² + y²'], ['식 4', 'x**2 + y**2']];
  await open(formula);
  assert.equal(await p.locator('#fcflip .fcq').innerText(), front);
  await click('#fcflip');
  assert.equal(await p.locator('#fcflip .fca').innerText(), shown);
  assert.equal(await p.locator('#fcflip .fca b').innerText(), '반지름');
  await click('[data-ft="quiz"]');
  await click('#fqgo');
  assert.equal(await ask(), front);
  assert.equal(await p.locator('.fcq em').count(), 0);
  await gradeWrong(shown);
  await click('#fqnext');
  for (let i = 0; i < 3; i++) {
    await p.keyboard.press('1');
    await click('#fqnext');
  }
  const first = p.locator('.fqend .fclist li').first();
  assert.equal(await first.locator('div > b').innerText(), front);
  assert.equal(await first.locator('div > span').innerText(), shown);
  assert.equal(await first.locator('em').count(), 0);
  assert.equal(await first.locator('span b').innerText(), '반지름');
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('md.cards')).cards.map(c => [c.front, c.back])), formula);

  // 눈에 보이는 답과 질문이 같으면 오답 보기로 나오지 않습니다.
  const other = [['도시 가', '부산'], ['도시 나', '인천'], ['도시 다', '강릉']];
  for (const alt of ['서울\u200B', '서울'.normalize('NFD'), '**서울**']) {
    await start([['강북구', '서울'], ['강남구', alt], ...other]);
    const options = await faces();
    assert.equal(options.filter(t => t.normalize('NFC').replace(/\u200B/g, '') === '서울').length, 1);
    await gradeWrong('서울');
  }
  await start([['사과', 'apple'], ['**사과**', 'apology'], ['포도', 'grape'], ['배', 'pear'], ['참외', 'melon']]);
  assert.equal(await ask(), '사과');
  assert.ok(!(await faces()).includes('apology'));
  await gradeWrong('apple');

  // 질문도 답도 네 종류지만 각 질문에 허용되는 오답이 두 가지뿐입니다.
  await open([['A', '1'], ['A', '2'], ['B', '3'], ['B', '4'], ['C', '1'], ['C', '2'], ['D', '3'], ['D', '4']]);
  assert.equal(await p.locator('#fqgo').count(), 0);
  assert.match(await p.locator('.fqstart').innerText(), /질문.*4개/);
  assert.match(await p.locator('.fqstart').innerText(), /보기 3개/);
  assert.match(await p.locator('.fqstart').innerText(), /0개/);
  await open([['A', '1'], ['A', '2'], ['B', '3'], ['C', '4']]);
  assert.match(await p.locator('.fqstart').innerText(), /문제 2개/);
  await open([['A', '\u200B'], ['B', '\u200C'], ['C', '\u200D'], ['D', '\u2060']]);
  assert.equal(await p.locator('#fqadd').count(), 1);

  // 실제 다음 버튼 중앙을 누릅니다. 자동 스크롤이 있는 locator.click()으로 가림을 숨기지 않습니다.
  async function nextVisible() {
    const point = await p.evaluate(() => {
      const rect = s => document.querySelector(s).getBoundingClientRect();
      const bottom = rect('#tabs').top || innerHeight, n = rect('#fqnext'), msg = rect('.fqres');
      const x = (n.left + n.right) / 2, y = (n.top + n.bottom) / 2;
      return { x, y, inView: msg.top >= 0 && msg.bottom <= bottom && n.top >= 0 && n.bottom <= bottom,
        hit: document.elementFromPoint(x, y)?.closest('button')?.id, focus: document.activeElement.id,
        overflow: document.documentElement.scrollWidth - innerWidth };
    });
    assert.ok(point.inView, JSON.stringify(point));
    assert.equal(point.hit, 'fqnext');
    assert.equal(point.focus, 'fqnext');
    assert.equal(point.overflow, 0);
    await p.clock.runFor(450);
    await p.touchscreen.tap(point.x, point.y);
    assert.equal(await p.locator('#fqnext').count(), 0);
    assert.ok(await p.locator('.fqask').evaluate(s => {
      const { top } = s.getBoundingClientRect();
      return top >= 0 && top < (document.querySelector('#tabs').getBoundingClientRect().top || innerHeight);
    }));
  }
  const short = [['1', '가'], ['2', '나'], ['3', '다'], ['4', '라']];
  await start(short);
  await gradeWrong('가');
  const resultId = await p.locator('.fqres').getAttribute('id');
  assert.ok(resultId);
  assert.equal(await p.locator('#fqnext').getAttribute('aria-describedby'), resultId);
  await nextVisible();
  await start(short);
  await p.keyboard.press(String(1 + (await faces()).indexOf('가')));
  assert.equal(await p.locator('.fqres .ok').count(), 1);
  await nextVisible();
  await start(short, 'back', 10);
  await p.clock.runFor(10200);
  assert.match(await p.locator('.fqres').innerText(), /시간/);
  await nextVisible();

  const long = ['A', 'B', 'C', 'D'].map(c => ['X'.repeat(199) + c, '가'.repeat(398) + '\n' + c]);
  for (const [width, height] of [[320, 568], [360, 640], [1280, 900]]) {
    await p.setViewportSize({ width, height });
    for (const dir of ['back', 'front']) for (const touch of [false, true]) {
      await start(long, dir);
      const index = dir === 'back' ? 1 : 0;
      assert.equal(await ask(), long[0][1 - index]);
      assert.deepEqual((await faces()).sort(), long.map(row => row[index]).sort());
      await gradeWrong(long[0][index], touch);
      await nextVisible();
    }
  }

  // 계정 동기화로 같은 화면을 다시 그려도 방금 보던 채점 결과가 화면 밖으로 밀리지 않아야 합니다.
  await p.setViewportSize({ width: 320, height: 568 });
  await start(long);
  await gradeWrong(long[0][1]);
  await p.evaluate(async () => (await import('/js/core/router.js')).render('cards'));
  await p.clock.runFor(40);
  await nextVisible();

  // 다른 탭에서 새 뜻을 추가해 이미 나온 보기도 정답이 된 경우만 중단합니다.
  const rows = [['배', 'pear'], ['선박', 'ship'], ['차', 'tea'], ['강', 'river']];
  const peer = await context.newPage();
  peer.on('pageerror', e => errors.push(e.message));
  peer.setDefaultTimeout(8000);
  await peer.goto(base + '#cards');
  await peer.locator('.seg [data-ft="manage"]').evaluate(el => el.click());
  await p.bringToFront();
  const saved = () => p.evaluate(() => [localStorage.getItem('md.cards'), localStorage.getItem('md.cardQuiz')]);
  async function add(front, back) {
    await peer.fill('#fcadd [name=front]', front);
    await peer.fill('#fcadd [name=back]', back);
    await peer.locator('#fcadd').evaluate(form => form.requestSubmit());
    await p.bringToFront();
    const row = JSON.parse((await saved())[0]).cards.at(-1);
    assert.deepEqual([row.front, row.back], [front, back]);
  }
  async function answer(text) {
    const i = (await faces()).indexOf(text);
    assert.ok(i >= 0);
    await p.keyboard.press(String(i + 1));
  }
  async function conflict(action) {
    const before = await saved();
    await action();
    assert.deepEqual(await saved(), before, '정답이 둘인 문제로 복습 간격이나 완료 횟수를 바꾸면 안 됩니다.');
    assert.equal(await p.locator('.fqstart').count(), 1);
    assert.equal(await p.locator('.fqres').count(), 0);
  }
  async function correctNext() {
    const prompt = await ask();
    await answer(rows.find(([f]) => f === prompt)[1]);
    assert.equal(await p.locator('.fqres .ok').count(), 1);
    await click('#fqnext');
  }
  await start(rows);
  assert.equal(await ask(), '배');
  await add('배', 'ship');
  await conflict(() => answer('ship'));

  await start(rows, 'front', 10);
  assert.equal(await ask(), 'pear');
  await add('**선박**', 'pear\u200B');
  await conflict(() => p.clock.runFor(10200));

  // 마지막 문제의 원래 정답을 골라도 앞선 세 문제만 기록에 남겨야 합니다.
  await start(rows);
  for (let i = 0; i < 3; i++) await correctNext();
  const last = await ask();
  await add(last, rows.find(([f]) => f !== last)[1]);
  await conflict(() => answer(rows.find(([f]) => f === last)[1]));

  await start(rows);
  await gradeWrong('pear');
  await click('#fqnext');
  for (let i = 0; i < 3; i++) await correctNext();
  await click('#fqretry');
  assert.equal(await ask(), '배');
  await add('배', 'ship');
  await conflict(() => answer('ship'));

  // 무관한 카드나 보기에 없는 뜻은 그대로 두고 정상 채점합니다.
  await start(rows);
  await add('별', 'star');
  await add('배', 'belly');
  await correctNext();
  const { cards } = JSON.parse((await saved())[0]);
  assert.deepEqual(cards.slice(-2).map(c => c.back), ['star', 'belly']);
  assert.equal(cards[0].reps, 1);

  // 이전 백업의 ID 없는 카드 배열도 같은 문제로 인식합니다.
  await open(rows);
  await p.evaluate(async rows => {
    localStorage.setItem('md.cards', JSON.stringify(rows.map(([front, back]) => ({ front, back }))));
    (await import('/js/core/router.js')).render('cards');
  }, rows);
  await click('#fqgo');
  await correctNext();
  assert.deepEqual(JSON.parse((await saved())[0]).cards.map(c => [c.front, c.back]), rows);
  await peer.close();
  assert.deepEqual(errors, []);
  console.log('카드 문구·보기·채점 통과 · 수식, 줄바꿈, 200/400자 양방향, 키보드와 터치, 두 탭의 정답 변경, 이전 백업');
} finally {
  await browser.close();
  server.close();
}
