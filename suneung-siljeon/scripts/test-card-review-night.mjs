// 같은 브라우저의 두 탭에서 새 카드 한도와 복습 순서가 바뀌는 상황을 재현합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localMode } from './mobile.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const name = new URL(req.url, 'http://local').pathname;
    const file = path.join(root, name === '/' ? 'index.html' : name);
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
const browser = await chromium.launch();
const day = '2026-12-27', tomorrow = '2026-12-28', errors = [];
const card = (id, deck = 'a', extra = {}) => ({
  id, deck, front: '앞면 ' + id, back: '뒷면 ' + id, due: day, reps: 0, lapses: 0, ivl: 0, ease: 2.5, ...extra
});
const seen = n => Array.from({ length: n }, (_, i) => card('seen' + i, 'b', { first: day, due: tomorrow, reps: 1, ivl: 1 }));
try {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, timezoneId: 'Asia/Seoul',
    serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
  await localMode(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('md.seenWelcome', 'true');
    localStorage.setItem('md.mig', '1');
  });
  const a = await ctx.newPage(), b = await ctx.newPage();
  const when = d => new Date(d + 'T12:00:00+09:00');
  for (const p of [a, b]) {
    p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(e.message));
    await p.clock.setFixedTime(when(day));
    await p.goto(base + '#cards'); await p.waitForSelector('#fcnew');
  }
  const read = () => a.evaluate(() => JSON.parse(localStorage.getItem('md.cards')));
  const put = async (key, data) => {
    const pair = [key, JSON.stringify(data)];
    await b.evaluate(([k, v]) => localStorage.setItem(k, v), pair);
    await a.waitForFunction(([k, v]) => localStorage.getItem(k) === v, pair);
  };
  const write = data => put('md.cards', data);
  const cap = limit => put('md.cardNew', limit);
  const start = async (cards, limit = 10) => {
    await write({ decks: [{ id: 'a', name: '영어' }, { id: 'b', name: '국어' }], cards });
    await cap(limit);
    for (const [p, deck] of [[a, 'a'], [b, 'b']]) {
      await p.evaluate(async () => (await import('/js/core/router.js')).render('cards'));
      await p.click('[data-ft="study"]');
      await p.click(`[data-dk="${deck}"]`);
    }
  };
  const open = p => p.press('#fcflip', 'Space');
  const grade = p => p.keyboard.press('3');
  const noAnswer = async () => assert.equal(await a.locator('.fca, [data-g]').count(), 0);
  const focused = async selector => assert.equal(await a.locator(selector + ':focus').count(), 1, selector);
  const later = card('later', 'a', { due: '2027-01-01', reps: 1, ivl: 5 });

  for (const answerOpen of [false, true]) {
    const action = answerOpen ? grade : open;
    await start([...seen(9), card('A'), later, card('B', 'b')]);
    if (answerOpen) await open(a);
    await open(b); await grade(b);
    await a.waitForFunction(d => JSON.parse(localStorage.getItem('md.cards')).cards.at(-1).first === d, day);
    const tenth = await read();
    assert.equal(tenth.cards.filter(c => c.first === day).length, 10);
    await action(a);
    assert.deepEqual(await read(), tenth);
    await noAnswer();
    assert.equal(await a.locator('#fcflip').count(), 0);
    assert.match(await a.textContent('.fcquota'), /새 카드 1장은 내일부터/);
    assert.doesNotMatch(await a.textContent('.fcdone'), /다음 복습|5일 뒤/);
    await focused('.fcdone h3');

    await start([...seen(10), card('A')], 20);
    if (answerOpen) await open(a);
    await cap(10);
    await action(a);
    await noAnswer();
    assert.equal((await read()).cards.at(-1).first, undefined);
    assert.equal(await a.inputValue('#fcquota'), '10');

    for (const change of ['move', 'edit', 'remove', 'duplicate', 'remove-deck']) {
      await start([card('A'), card('next')]);
      if (answerOpen) await open(a);
      const data = await read();
      if (change === 'move') data.cards[0].deck = 'b';
      if (change === 'edit') data.cards[0].front = '수정한 앞면';
      if (change === 'remove') data.cards.shift();
      if (change === 'duplicate') data.cards.push(card('A', 'b'));
      if (change === 'remove-deck') data.decks.shift();
      await write(data);
      await action(a);
      await noAnswer();
      const expected = { edit: '수정한 앞면', 'remove-deck': '앞면 A' };
      assert.equal(await a.textContent('.fcq'), expected[change] || '앞면 next');
      assert.deepEqual(await read(), data);
    }
    await start([card('A')]);
    if (answerOpen) await open(a);
    await a.clock.setFixedTime(when(tomorrow));
    await action(a);
    await noAnswer();
    assert.deepEqual((await read()).cards, [card('A')]);
    await a.clock.setFixedTime(when(day));
  }
  console.log('  ok   답 열기·채점 직전 다른 덱의 마지막 한 장, 한도 변경, 이동·수정·삭제·중복과 자정 경계');

  await start([later]);
  assert.match(await a.textContent('.fcdone'), /다음 복습은 .*5일 뒤/);
  await start([card('A'), card('next')]);
  await open(a); await grade(a);
  const changed = await read();
  changed.cards[0].back = '다른 탭에서 고친 답';
  await write(changed); await a.press('#fcundo', 'Enter');
  await focused('#fcflip');
  assert.equal(await a.textContent('.fcq'), '앞면 next');
  assert.deepEqual(await read(), changed);
  changed.cards[1].deck = 'b';
  changed.cards[0].deck = 'b';
  await write(changed); await open(a);
  await focused('#fcstatus');
  assert.match(await a.textContent('#fcstatus'), /이 덱에 카드가 아직 없습니다/);
  console.log('  ok   내일부터 볼 새 카드와 다음 복습 날짜 구분, 되돌리기 충돌 시 다음 앞면에 초점');

  await start([card('same'), card('same', 'b'), card('A')]);
  assert.match(await a.textContent('#fcblocked'), /1장/);
  assert.equal(await a.textContent('.fcq'), '앞면 A');
  await a.click('[data-dk=""]');
  assert.match(await a.textContent('#fcblocked'), /2장/);
  await a.click('[data-ft="manage"]');
  assert.equal(await a.locator('.fclist small').filter({ hasText: '번호 중복으로 복습 제외' }).count(), 2);
  await a.click('[data-ft="study"]');
  await open(a); await grade(a);
  assert.match(await a.textContent('.fcdone'), /오늘 복습 완료 1장/);
  await focused('#fcundo');
  const duplicate = await read();
  duplicate.cards.push(card('A', 'b'));
  await write(duplicate); await a.press('#fcundo', 'Enter');
  assert.deepEqual(await read(), duplicate);
  assert.equal(await a.locator('#fcflip').count(), 0);
  await focused('.fcdone h3');
  console.log('  ok   선택 덱과 전체의 중복 안내, 원문 보존, 모호한 되돌리기 차단');

  await start([...seen(9), card('A'), card('next')]);
  await open(a); await cap(20); await grade(a);
  assert.match(await a.textContent('.fcdone'), /오늘 복습 1장 남음/);
  await focused('#fcagain');
  await a.click('#fcagain');
  assert.equal(await a.textContent('.fcq'), '앞면 next');
  await open(a);
  const unrelated = await read();
  unrelated.cards[0].back = '별개 카드 수정';
  await write(unrelated);
  await a.keyboard.press('1');
  assert.equal((await read()).cards.at(-1).lapses, 1);
  await a.click('#fcundo');
  assert.deepEqual(await read(), unrelated);
  assert.equal(await a.textContent('.fca'), '뒷면 next');
  await a.keyboard.press('1'); await open(a); await grade(a);
  assert.match(await a.textContent('.fcdone'), /오늘 복습 완료 1장/);
  const done = await read();
  assert.equal(done.cards[0].back, '별개 카드 수정');
  assert.equal(done.cards.at(-1).due, tomorrow);
  console.log('  ok   남은 카드, 무관한 수정 유지, 다시·되돌리기·반복·키보드 및 완료');

  await start([card('A')]);
  await open(a);
  const before = await read();
  await b.evaluate(() => localStorage.setItem('md.owner', 'synthetic-next'));
  await a.waitForSelector('#fc-account-changed');
  await grade(a);
  assert.deepEqual(await read(), before);
  assert.deepEqual(errors, []);
  console.log('  ok   계정 변경 뒤 이전 카드 채점 차단');
} finally {
  await browser.close();
  server.close();
}
