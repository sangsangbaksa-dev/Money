// 다른 면을 고치거나 덱만 옮겨도 가져온 카드의 원문을 자르지 않아야 합니다.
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
  };
  const front = '.fcedit [name="front"]', back = '.fcedit [name="back"]';
  const save = () => p.click('.fcedit .pri');
  const original = { id: 'c0', front: '  옛 원문\r\n' + '가'.repeat(210), back: '  뜻\r\n' + '나'.repeat(410) + '  ', deck: '1', reps: 4 };
  const saved = async () => (await read()).cards[0];
  for (const width of [320, 1280]) {
    await p.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    const edit = async () => {
      const old = make(['단어', '예문'], 1); old.cards[0] = original;
      await setup(old); await p.click('[data-ed=c0]');
    };
    await edit(); await p.fill(front, '  고친 단어 '); await save();
    assert.equal((await saved()).front, '고친 단어');
    assert.equal((await saved()).back, original.back);
    await edit(); await p.fill(back, '다른 뜻'); await save();
    assert.equal((await saved()).front, original.front);
    assert.equal((await saved()).back, '다른 뜻');
    await edit(); await p.selectOption('.fcedit [name=deck]', '2'); await save();
    assert.equal((await saved()).deck, '2');
    assert.equal((await saved()).front, original.front);
    assert.equal((await saved()).back, original.back);
    await edit(); const count = await writes(); await save();
    assert.equal(await writes(), count);
    assert.deepEqual(await saved(), original);
    await edit(); await p.focus(back); await p.keyboard.press('End'); await p.keyboard.press('Backspace');
    const long = await p.inputValue(back); assert.ok(long.length > 400);
    const before = await writes(); await save();
    assert.equal(await writes(), before); assert.deepEqual(await saved(), original);
    assert.equal(await p.inputValue(back), long);
    await p.fill(back, '정리한 뜻');
    const newer = await read(); newer.cards[0].reps = 5; newer.cards[0].ivl = 19;
    await update(newer); await save();
    assert.equal((await saved()).back, '정리한 뜻');
    assert.equal((await saved()).front, original.front);
    assert.equal((await saved()).reps, 5); assert.equal((await saved()).ivl, 19);
  }
  assert.deepEqual(errors, []);
  console.log('  ok   두 화면에서 긴 앞뒷면과 줄바꿈, 덱 이동, 무수정, 초과 입력, 타 탭 복습 이력 보존');
} finally { await browser.close(); server.close(); }
