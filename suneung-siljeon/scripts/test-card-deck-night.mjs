// 덱의 이름만 바꿀 때 저장 원문, 복습 간격, 다른 탭의 변경과 편집 초안이 유지되는지 확인합니다.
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
const make = (names, n = 2) => ({
  note: '다른 도구에서 작성한 필드',
  decks: names.map((name, i) => ({ id: i + 1, name, meta: i })),
  cards: Array.from({ length: n }, (_, i) => ({ id: 'c' + i, deck: 1, front: '문제 ' + i,
    back: '정답 ' + i, first: '2026-12-12', due: '2027-03-02', reps: 3, ivl: 9, ease: 2.35, lapses: 1, source: i }))
});
const browser = await chromium.launch();
try {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`, errors = [];
  const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true,
    serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.route('**/*', r => r.request().url().startsWith(url) ? r.continue() : r.abort());
  await localMode(ctx);
  await ctx.addInitScript(() => {
    localStorage.setItem('md.seenWelcome', 'true'); localStorage.setItem('md.mig', '1');
    window.cardWrites = 0;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'md.cards') window.cardWrites++;
      return set.call(this, key, value);
    };
  });
  const p = await ctx.newPage(), peer = await ctx.newPage();
  for (const page of [p, peer]) {
    page.setDefaultTimeout(12000); page.on('pageerror', e => errors.push(e.message));
    await page.goto(url + '#cards'); await page.waitForSelector('#fcnew');
  }
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.cards')));
  const writes = () => p.evaluate(() => window.cardWrites);
  const update = async data => {
    const raw = JSON.stringify(data);
    await peer.evaluate(x => localStorage.setItem('md.cards', x), raw);
    await p.waitForFunction(x => localStorage.getItem('md.cards') === x, raw);
  };
  const setup = async data => {
    await update(data); await p.reload(); await p.click('[data-ft="manage"]');
    assert.equal(await p.locator('#fcrename, .fcdeckname').count(), 0);
  };
  const input = '.dlg input[name=n]', error = '#fcname-error', edit = '.fcedit [name=back]';
  const focused = s => p.evaluate(sel => document.activeElement.matches(sel), s);
  const submit = async text => { await p.fill(input, text); await p.press(input, 'Enter'); };
  const reject = async text => {
    const count = await writes(); await submit(text);
    assert.ok(await p.isVisible(error) && await focused(input));
    assert.equal(await p.inputValue(input), text);
    assert.equal(await writes(), count);
  };
  const options = sel => p.locator(sel + ' option').allTextContents();
  const selected = sel => p.textContent(sel + ' option:checked');
  const fits = async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const data = make(['연어', '국어', ...Array.from({ length: 48 }, (_, i) => '과목 ' + i)], 2000);
  for (const card of data.cards) card.due = '2020-01-01';
  data.cards[1].front = '  문제 1  '; data.cards[1].back = '첫째\r\n둘째';
  data.cards[2].due = null; delete data.cards[3].id;
  await setup(data); await p.selectOption('#fcdecksel', '1'); await fits();
  assert.equal(await p.textContent('.fcdeckname > span'), '연어');
  await p.tap('#fcnew'); await reject('단어장'); await p.keyboard.press('Escape');
  assert.ok(await focused('#fcnew'));
  await p.fill('#fcadd [name=front]', '단건 초안'); await p.fill('#fcbulk textarea', '일괄 초안');
  await p.fill('#fcfind', '문제'); await p.selectOption('#fcpage', '39');
  await p.click('[data-ed="c0"]'); await p.fill(edit, '편집 초안');
  await p.press('#fcrename', 'Enter');
  assert.equal(await p.textContent('#fcnewh'), '덱 이름 변경');
  assert.ok(await focused(input)); assert.equal(await p.inputValue(input), '연어');
  const count = await writes();
  await p.press(input, 'Enter'); assert.ok(await focused('#fcrename')); assert.equal(await writes(), count);
  await p.tap('#fcrename');
  for (const invalid of [' ', '\u00ad', '\ufe0f', '기본', '전체', '국어'.normalize('NFD'),
    '국\u00ad어', '국어'.normalize('NFD').replace('ᄀ', 'ᄀ\u200b'), '과목    1', '가'.repeat(21)]) await reject(invalid);
  await p.fill(input, '영어');
  await p.locator(input).evaluate(el => {
    el.dispatchEvent(new CompositionEvent('compositionstart'));
    el.form.requestSubmit();
    el.dispatchEvent(new CompositionEvent('compositionend'));
  });
  assert.ok(await focused(input)); assert.equal(await writes(), count);
  const peerData = structuredClone(data);
  peerData.extra = { source: ['이전 백업', 2] };
  peerData.cards[0].ivl = 30; peerData.cards[4].front = '문제 4 수정'; peerData.decks[1].name = '국어 독해';
  await update(peerData); await p.click('.dlg .pri'); await fits();
  const expected = structuredClone(peerData); expected.decks[0].name = '영어';
  assert.deepEqual(await read(), expected);
  assert.equal(await writes(), count + 1);
  assert.ok(await focused('#fcrename'));
  assert.equal(await p.inputValue('#fcfind'), '문제');
  assert.equal(await p.inputValue('#fcpage'), '39');
  assert.equal(await p.inputValue('#fcadd [name=front]'), '단건 초안');
  assert.equal(await p.inputValue('#fcbulk textarea'), '일괄 초안');
  assert.equal(await p.inputValue(edit), '편집 초안');
  for (const sel of ['#fcdecksel', '#fcadd select', '#fcbulk select', '.fcedit select']) assert.equal(await selected(sel), '영어');
  await p.click('.fcedit .pri');
  const changed = await read();
  const edited = structuredClone(expected); edited.cards[0].back = '편집 초안';
  assert.deepEqual(changed, edited);
  assert.deepEqual(changed.extra, peerData.extra); assert.equal(changed.note, data.note);
  assert.equal(changed.cards[0].back, '편집 초안');
  assert.equal(changed.cards[0].ivl, 30); assert.equal(changed.cards[4].front, '문제 4 수정');
  console.log('  ok   50개 덱과 2천 장, 원문·기록·초안·검색 위치, 한글 조합과 입력 오류, 기존 이름 무저장');

  // 모두 오늘까지 복습할 카드이므로 어느 보기를 골라도 한 장이 채점됩니다.
  await p.click('[data-ft=quiz]'); await p.press('#fqgo', 'Enter');
  const beforePick = await writes();
  await p.press('[data-pick="0"]', '1');
  const graded = await read();
  assert.equal(await writes(), beforePick + 1);
  assert.equal(graded.cards.filter((c, i) => c.reps !== changed.cards[i].reps).length, 1);
  assert.deepEqual(graded.extra, peerData.extra); assert.equal(graded.note, data.note);
  // 채점과 구형 배열 읽기에서는 기존처럼 숫자 ID를 문자열로 정규화합니다.
  assert.deepEqual(graded.decks, changed.decks.map(d => ({ ...d, id: String(d.id) })));
  const oldCards = changed.cards.slice(0, 2);
  await setup(oldCards);
  const normalized = await p.evaluate(async () => (await import('/js/views/cards.js')).fcData());
  assert.deepEqual(normalized, { decks: [], cards: oldCards.map(c => ({ ...c, deck: String(c.deck) })) });
  console.log('  ok   덱 이름 변경 후 카드 편집·퀴즈 채점까지 추가 필드 보존, 구형 카드 배열 읽기');

  await p.setViewportSize({ width: 360, height: 760 });
  await p.emulateMedia({ colorScheme: 'dark' });
  const legacy = make(['영어', '영어', '전체', '기본', '  ']);
  await setup(legacy);
  const bar = await options('#fcdecksel'), labels = bar.slice(1);
  assert.equal(new Set(['기본', ...bar]).size, 7);
  assert.ok(labels.every(name => name.trim()));
  for (const sel of ['#fcadd select', '#fcbulk select']) assert.deepEqual(await options(sel), ['기본', ...labels]);
  await p.click('[data-ft=ai]'); assert.deepEqual(await options('#fcaideck'), ['기본', ...labels]);
  await p.click('[data-ft=manage]'); await p.selectOption('#fcdecksel', '1');
  assert.equal(await p.textContent('.fcdeckname > span'), labels[0]);
  assert.ok((await p.textContent('.fclist li:first-child small')).includes(labels[0]));
  await p.click('#fcdeldeck'); assert.ok((await p.textContent('.dlg')).includes(labels[0]));
  await p.keyboard.press('Escape'); await p.tap('#fcrename'); assert.equal(await p.inputValue(input), '영어');
  await p.keyboard.press('Escape'); assert.ok(await focused('#fcrename'));
  await p.click('[data-ed=c0]'); await p.fill(edit, '편집 중');
  await p.tap('#fcrename'); await submit('독해'); await fits();
  assert.equal(await selected('.fcedit select'), '독해');
  assert.equal((await options('.fcedit select'))[2], (await options('#fcdecksel'))[2]);
  assert.equal((await read()).decks[1].name, '영어');
  await p.click('[data-cx]'); await p.tap('#fcnew');
  await reject('독해'); await reject('ㅅ'.repeat(21)); await submit('어휘');
  assert.ok(await focused('#fcnew')); assert.equal(await selected('#fcdecksel'), '어휘');
  console.log('  ok   기존 동명·빈 이름·기본·전체 구분, 입력과 삭제 확인, 생성·변경 후 초점 복귀');

  await p.setViewportSize({ width: 1280, height: 900 });
  const multiline = make(['수능\r\n영어', '국어']);
  await setup(multiline);
  await p.click('[data-dk="1"]');
  await p.click('#fcrename');
  const priorWrites = await writes();
  await p.click('.dlg .pri');
  assert.equal(await writes(), priorWrites);
  assert.deepEqual(await read(), multiline);

  const pair = make(['영어', '영어']);
  await setup(pair);
  const chips = await p.locator('[data-dk]').allTextContents();
  assert.equal(new Set(chips).size, 3);
  await p.click('[data-dk="1"]'); await p.click('[data-ed=c0]'); await p.fill(edit, '다시 수정');
  await p.click('#fcrename');
  const conflict = structuredClone(pair); conflict.decks[0].name = '다른 탭 수정';
  await update(conflict); await reject('고전'); await p.keyboard.press('Escape');
  await p.evaluate(async () => (await import('/js/core/router.js')).render('cards'));
  await p.click('#fcrename'); await submit('어휘');
  conflict.decks[0].name = '어휘';
  await p.click('.fcedit .pri');
  assert.deepEqual(await read(), conflict); assert.equal(await p.inputValue(edit), '다시 수정');
  await p.click('[data-cx]'); await p.click('#fcrename');
  await p.evaluate(async () => {
    const form = document.querySelector('.dlg form');
    form.elements.n.value = '분리된 창';
    (await import('/js/core/router.js')).render('cards');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
  });
  assert.deepEqual(await read(), conflict);
  const duplicate = make(['영어', '국어']); duplicate.decks[1].id = '1';
  await setup(duplicate); await p.locator('[data-dk="1"]').first().click();
  await update(pair); await p.click('#fcrename'); assert.equal(await p.locator('.dlg').count(), 0);
  await setup(pair); await p.click('[data-dk="1"]'); await p.click('#fcrename');
  await update(duplicate); await reject('독해'); assert.deepEqual(await read(), duplicate);
  await p.keyboard.press('Escape');
  await setup(pair); await p.click('[data-dk="1"]'); await p.click('#fcrename');
  await p.fill(input, '입력 중');
  await peer.evaluate(() => localStorage.setItem('md.owner', JSON.stringify('synthetic-owner')));
  await p.waitForSelector('#fc-account-changed');
  assert.equal(await p.locator('.dlg').count(), 0); assert.deepEqual(await read(), pair);
  assert.deepEqual(errors, []);
  console.log('  ok   다른 탭 변경·분리된 창·중복 ID 저장 차단, 오래된 편집 기준 유지, 계정 전환');
} finally {
  await browser.close();
  server.close();
}
