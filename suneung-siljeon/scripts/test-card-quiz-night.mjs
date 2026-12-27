// 합성 카드로 일반 퀴즈와 오답 재연습을 구분합니다.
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
    const name = new URL(req.url, 'http://local').pathname;
    const file = join(root, name === '/' ? 'index.html' : name);
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end(); }
});
const browser = await chromium.launch();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port + '/';
const day = '2026-12-27';
const cards = Array.from({ length: 7 }, (_, i) => ({
  id: String(i), deck: i < 5 ? 'a' : 'b', front: '단어' + i, back: '뜻' + i,
  due: day, ivl: 4, ease: 2.5, reps: 2, lapses: 0,
}));
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'Asia/Seoul' });
  const p = await context.newPage();
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(8000);
  await context.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
  await localMode(context);
  await p.clock.install({ time: new Date(day + 'T10:00:00+09:00') });
  await p.addInitScript(({ cards }) => {
    localStorage.setItem('md.seenWelcome', 'true');
    localStorage.setItem('md.mig', '1');
    localStorage.setItem('md.cards', JSON.stringify({ decks: [{ id: 'a', name: '영어' }, { id: 'b', name: '기타' }], cards }));
    localStorage.setItem('md.cardQuiz', JSON.stringify({ days: { '2026-12-26': 2 }, dir: 'front', sec: 10 }));
  }, { cards });
  await p.goto(base + '#cards');
  await p.waitForSelector('[data-dk="a"]');
  await p.clock.pauseAt(new Date(day + 'T10:05:00+09:00'));
  const click = selector => p.locator(selector).evaluate(b => b.click());
  const render = view => p.evaluate(async v => (await import('/js/core/router.js')).render(v), view);
  const newDeck = p.locator('#fcnew');
  const saved = () => p.evaluate(() => [JSON.parse(localStorage.getItem('md.cards')), JSON.parse(localStorage.getItem('md.cardQuiz'))]);
  const question = () => p.locator('.fqask .fcq').textContent();
  async function choice(correct) {
    const ask = await question(), choices = await p.locator('[data-pick] span').allTextContents();
    const index = choices.findIndex(t => t.slice(-1) === ask.slice(-1));
    assert.equal(new Set(choices).size, 4);
    assert.notEqual(index, -1);
    return { ask, key: String(1 + (index + (correct ? 0 : 1)) % 4) };
  }
  async function answer(correct) {
    const { ask, key } = await choice(correct);
    await p.keyboard.press(key);
    assert.equal(await p.locator(correct ? '.fqres .ok' : '.fqres .no').count(), 1);
    await click('#fqnext');
    return ask;
  }
  await click('[data-dk="a"]');
  await click('[data-ft="quiz"]');
  assert.ok(await newDeck.isEnabled());
  assert.match(await p.locator('#fqgo').textContent(), /5문제/);
  await click('#fqgo');
  const first = await question();
  assert.match(first, /^뜻[0-4]$/);
  assert.ok(await newDeck.isDisabled(), '퀴즈 중에는 새 덱 대화상자를 열지 않습니다.');
  await click('#fcnew');
  assert.equal(await p.locator('.dlg').count(), 0);
  await p.clock.runFor(10200);
  assert.match(await p.locator('.fqres .no').textContent(), /시간/);
  await click('#fqnext');
  // Enter를 길게 눌러도 오답 설명을 건너뛰거나 다음 문항을 채점하지 않습니다.
  const { ask: second, key } = await choice(false);
  await p.locator(`[data-pick="${Number(key) - 1}"]`).focus();
  await p.keyboard.down('Enter');
  await p.keyboard.down('Enter');
  await p.keyboard.up('Enter');
  assert.equal(await question(), second);
  assert.equal(await p.locator('.fqres .no').count(), 1);
  await p.keyboard.press('Enter');
  for (let i = 0; i < 3; i++) await answer(true);
  const original = await saved();
  assert.deepEqual(original[1].days, { '2026-12-26': 2, [day]: 1 });
  assert.deepEqual(original[0].cards.slice(5), cards.slice(5));
  assert.equal(original[0].cards.filter(c => c.lapses === 1).length, 2);
  assert.ok(await newDeck.isEnabled());
  assert.equal(await p.locator('#fqretry').count(), 1, '시간 초과와 오답만 다시 풀 수 있어야 합니다.');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await click('#fqretry');
  assert.ok(await newDeck.isDisabled());
  assert.equal(await p.locator('#fqleft').textContent(), '10초');
  const again = await answer(false);
  assert.deepEqual([again, await answer(true)].sort(), [first, second].sort());
  assert.deepEqual(await saved(), original, '오답 재연습 때 간격과 복습 횟수를 중복 반영하지 않습니다.');
  await p.setViewportSize({ width: 1280, height: 860 });
  await click('#fqretry');
  assert.equal(await answer(true), again, '한 장만 남아도 오답을 다시 풉니다.');
  assert.equal(await p.locator('#fqretry').count(), 0);
  assert.deepEqual(await saved(), original);

  // 정규 퀴즈는 그대로 다시 시작할 수 있고, 중단한 오답 연습은 저장하지 않습니다.
  await click('#fqgo');
  for (let i = 0; i < 5; i++) await answer(false);
  const beforeStop = await saved();
  assert.equal(beforeStop[1].days[day], 2);
  await click('#fqretry');
  await answer(true);
  await click('#fqstop');
  assert.ok(await newDeck.isEnabled());
  assert.deepEqual(await saved(), beforeStop);
  assert.equal(await p.locator('.fqstart').count(), 1);

  // 다른 탭에서 바뀐 카드는 다시 출제하거나 과거 상태로 되돌리지 않습니다.
  await click('[data-fq="dir"][data-v="back"]');
  await click('[data-fq="sec"][data-v="0"]');
  await click('#fqgo');
  const wrong = [await answer(false), await answer(false), await answer(false)];
  await answer(true);
  await answer(true);
  const changed = await saved();
  const data = changed[0];
  data.cards = data.cards.filter(c => c.front !== wrong[0]);
  data.cards.find(c => c.front === wrong[1]).back = '수정한 뜻';
  const replace = value => p.evaluate(v => localStorage.setItem('md.cards', JSON.stringify(v)), value);
  await replace(data);
  await click('#fqretry');
  assert.equal(await p.locator('#fqleft').count(), 0);
  assert.equal(await answer(false), wrong[2]);
  assert.equal(await p.locator('.fqend').count(), 1);
  assert.deepEqual(await saved(), changed);
  data.cards = data.cards.filter(c => c.front !== wrong[2]);
  await replace(data);
  await click('#fqretry');
  assert.equal(await p.locator('.fqstart').count(), 1);
  assert.equal(await p.locator('#fqadd').count(), 1);
  assert.deepEqual(await saved(), changed);

  // 긴 보기 네 개를 끝까지 읽은 뒤에도 다음 문제의 질문부터 보여야 합니다.
  await p.setViewportSize({ width: 360, height: 740 });
  await replace({ decks: data.decks, cards: cards.map(c => ({ ...c, back: '보기 '.repeat(130) + c.id })) });
  await render('cards');
  await click('#fqgo');
  for (const automatic of [false, true]) {
    const ask = await question();
    const pos = await p.locator('[data-pick] span').evaluateAll((options, id) => {
      options.at(-1).scrollIntoView({ block: 'end' });
      return options.findIndex(el => el.textContent.endsWith(id));
    }, ask.slice(-1));
    assert.ok(pos >= 0);
    assert.ok(await p.locator('.fqask').evaluate(el => el.getBoundingClientRect().bottom < 0));
    await p.keyboard.press(String(1 + (pos + (automatic ? 0 : 1)) % 4));
    if (automatic) await p.clock.runFor(950);
    else await p.locator('#fqnext').evaluate(el => { el.scrollIntoView(); el.click(); });
    assert.notEqual(await question(), ask);
    assert.ok(await p.locator('.fqask').evaluate(el => {
      const r = el.getBoundingClientRect();
      return document.activeElement === el && r.top >= 0 && r.bottom < innerHeight;
    }), '다음 질문이 화면 안에 보이고 키보드 초점이 이동해야 합니다.');
  }
  await click('#fqstop');
  await replace({ decks: data.decks, cards });
  await render('cards');
  await click('#fqgo');
  const held = await choice(true);
  await p.keyboard.down(held.key);
  assert.ok(await newDeck.isDisabled(), '정답 뒤 자동 이동 중에도 새 덱 만들기를 막습니다.');
  await p.clock.runFor(950);
  assert.notEqual(await question(), held.ask);
  const afterFirst = await saved();
  await p.keyboard.down(held.key);
  await p.keyboard.up(held.key);
  assert.equal(await p.locator('#fqnext').count(), 0, '숫자키를 누른 채 다음 문제에 답이 입력되지 않습니다.');
  assert.deepEqual(await saved(), afterFirst);

  // 다른 탭에서 남은 문제의 복습 간격을 바꾼 뒤 이전 화면에서 마지막 문제에 답합니다.
  for (let i = 0; i < 3; i++) await answer(true);
  const last = await choice(false);
  const peer = await context.newPage();
  await peer.goto(base + '#home');
  await peer.evaluate(front => {
    const d = JSON.parse(localStorage.getItem('md.cards'));
    Object.assign(d.cards.find(c => c.front === front), { due: '2027-02-17', ivl: 52, reps: 7 });
    localStorage.setItem('md.cards', JSON.stringify(d));
  }, last.ask);
  const afterPeer = await saved();
  await p.keyboard.press(last.key);
  assert.deepEqual(await saved(), afterPeer, '다른 탭의 복습 간격과 하루 목표 횟수를 덮어쓰지 않습니다.');
  assert.equal(await p.locator('.fqstart').count(), 1);

  // 같은 화면을 다시 그리는 동기화는 이탈이 아닙니다. 점수·답과 남은 시간을 유지합니다.
  const hidden = flag => p.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, flag);
  await click('[data-fq="sec"][data-v="10"]');
  await click('#fqgo');
  await answer(true);
  const pending = await question(), partial = await saved();
  await p.clock.runFor(4200);
  await click('[data-ft="quiz"]');
  await click('[data-dk="a"]');
  assert.equal(await question(), pending, '같은 탭·덱을 눌러도 풀던 문제가 유지됩니다.');
  await render('cards');
  assert.ok(await newDeck.isDisabled());
  assert.equal(await p.locator('#fqleft').count(), 1, '같은 계정의 동기화로 퀴즈가 중단되면 안 됩니다.');
  assert.equal(await question(), pending);
  assert.equal(await p.locator('#fqleft').textContent(), '6초');
  assert.match(await p.locator('#fq .ch').textContent(), /2 \/ 5 · 맞힘 1/);
  await hidden(true);
  await p.clock.runFor(12750);
  await hidden(false);
  await p.clock.runFor(5600);
  assert.equal(await p.locator('#fqleft').textContent(), '1초');
  assert.deepEqual(await saved(), partial);
  await p.clock.runFor(400);
  assert.match(await p.locator('.fqres .no').textContent(), /시간/);
  const expired = await saved();
  await render('cards');
  assert.match(await p.locator('.fqres .no').textContent(), /시간/);
  await click('#fqnext');
  await render('home');
  await p.clock.runFor(12000);
  await render('cards');
  assert.equal(await p.locator('.fqstart').count(), 1);
  assert.deepEqual(await saved(), expired, '화면을 떠난 뒤에는 타이머가 종료되어야 합니다.');

  // 아직 복습일이 오지 않은 카드는 정답이어도 날짜와 간격을 바꾸지 않습니다.
  await replace({ decks: [...data.decks, { id: 'c', name: '수학' }], source: 'fixture', cards: cards.map(c => ({ ...c, due: '2027-01-20' })) });
  await render('cards');
  await click('#fqgo');
  const scheduled = await saved(), future = await choice(true);
  await p.focus('#fcdecksel');
  await p.keyboard.press('1');
  await p.dispatchEvent('#fcdecksel', 'change');
  assert.equal(await question(), future.ask, '선택 상자에서 같은 덱을 골라도 풀던 문제가 유지됩니다.');
  await p.focus('.fqask');
  await p.evaluate(key => document.dispatchEvent(new KeyboardEvent('keydown', { key, isComposing: true })), future.key);
  assert.equal(await p.locator('#fqnext').count(), 0, '한글을 조합하는 키는 정답 입력이 아닙니다.');
  await answer(true);
  await click('#fqstop');
  assert.deepEqual(await saved(), scheduled);
  assert.match(await p.locator('.toast').last().textContent(), /1문제 중 1문제/);

  // 마지막 답을 채점한 직후 여러 번 다시 그려도 횟수는 한 번만 늘어납니다.
  await click('#fqgo');
  for (let i = 0; i < 4; i++) await answer(true);
  await p.keyboard.press((await choice(true)).key);
  assert.equal(await p.locator('#fqstop').count(), 0);
  await render('cards');
  await p.clock.runFor(1000);
  await render('cards');
  assert.equal(await p.locator('.fqend h3').first().textContent(), '5문제 중 5문제 정답');
  const finished = await saved();
  assert.equal(finished[1].days[day], scheduled[1].days[day] + 1);
  assert.deepEqual(finished[0], scheduled[0]);
  await click('#fqset');

  // 다음 계정에 같은 카드가 있어도 이전 계정의 제한 시간 만료를 반영하면 안 됩니다.
  await click('[data-fq="sec"][data-v="10"]');
  await click('#fqgo');
  for (let i = 0; i < 4; i++) await answer(false);
  const lastAccount = await saved();
  await p.evaluate(() => localStorage.setItem('md.owner', '"synthetic-B"'));
  await p.clock.runFor(10400);
  assert.deepEqual(await saved(), lastAccount);
  assert.equal(await p.locator('#fq, .fcdeck, [data-pick]').count(), 0);
  assert.equal(await p.locator('#fc-account-changed #fc-reload').count(), 1);

  // 같은 계정으로 다시 로그인했거나 다른 탭에서 계정을 바꿔도 이전 문제는 닫습니다.
  for (const event of ['md-user', 'md-wipe', 'storage']) {
    await p.reload();
    await p.waitForSelector('[data-ft="quiz"]');
    await click('[data-ft="quiz"]');
    await click('#fqgo');
    const old = await saved();
    if (event === 'storage') await peer.evaluate(() => localStorage.setItem('md.owner', '"synthetic-C"'));
    else await p.evaluate(name => dispatchEvent(new Event(name)), event);
    await p.locator('.fqask').waitFor({ state: 'detached' });
    assert.equal(await p.locator('#fq, .fcdeck, [data-pick]').count(), 0);
    assert.equal(await p.locator('#fc-account-changed #fc-reload').count(), 1);
    await p.keyboard.press('1');
    await p.clock.runFor(10400);
    assert.deepEqual(await saved(), old);
  }
  await peer.close();
  assert.deepEqual(errors, []);
  console.log('카드 퀴즈 통과 · 오답 재연습, 제한 시간, 동기화, 점수·간격 보존, 중단, 삭제·수정, 긴 보기, 조합·반복 키, 동시 채점, 계정 전환, 덱 잠금과 재선택');
} finally {
  await browser.close();
  server.close();
}
