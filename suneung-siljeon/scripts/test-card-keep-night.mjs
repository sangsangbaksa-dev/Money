// 카드와 덱을 지우거나 편집 초안을 버릴 때 기본 선택, 저장 보호, 초점 복귀를 확인합니다.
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
  const edit = '.fcedit [name=front]', one = '#fcadd [name=front]', bulk = '#fcbulk textarea';
  const ok = '.dlg [data-a="1"]', keep = '.dlg [data-a="0"]';
  const focus = selector => p.evaluate(s => document.activeElement.matches(s), selector);
  const discard = async () => {
    assert.ok(await focus(keep), '처음 초점은 취소 또는 계속 수정');
    await p.keyboard.press('Tab');
    assert.ok(await focus(ok));
    await p.keyboard.press('Enter');
    await p.waitForSelector('.dlg', { state: 'detached' });
  };
  const pair = make(['영어', '국어'], 4);
  pair.cards[2].deck = '2'; pair.cards[3].deck = '2';
  const start = async () => {
    await setup(pair); await p.click('[data-dk="1"]');
    await p.fill(one, '단건 초안'); await p.fill(bulk, '한 번에 추가할 초안');
    await p.click('[data-ed=c0]'); await p.fill(edit, '수정 중');
  };
  const checkDrafts = async () => {
    assert.equal(await p.inputValue(one), '단건 초안');
    assert.equal(await p.inputValue(bulk), '한 번에 추가할 초안');
  };
  for (const width of [320, 1280]) {
    await p.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    await start();
    for (const trigger of ['[data-del=c1]', '#fcdeldeck', '[data-ed=c1]']) {
      for (const repeat of [true, false]) {
        await p.focus(trigger);
        const before = await writes();
        if (repeat) {
          await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.keyboard.up('Enter');
        } else {
          await p.keyboard.press('Enter'); assert.ok(await focus(keep)); await p.keyboard.press('Enter');
        }
        assert.equal(await writes(), before, trigger + '에서 Enter가 반복돼도 저장하지 않음');
        assert.ok(await focus(trigger)); assert.deepEqual(await read(), pair);
        assert.equal(await p.inputValue(edit), '수정 중'); await checkDrafts();
      }
      await p.press(trigger, 'Space'); assert.ok(await focus(keep)); await p.keyboard.press('Escape');
      assert.ok(await focus(trigger)); assert.equal(await p.inputValue(edit), '수정 중');
    }
    await p.tap('[data-del=c1]'); await p.tap(keep);
    assert.deepEqual(await read(), pair); await checkDrafts();
    await p.click('[data-ed=c1]'); await discard();
    assert.equal(await p.inputValue(edit), '문제 1');
    await p.click('[data-del=c0]'); await discard();
    assert.deepEqual((await read()).cards.map(c => c.id), ['c1', 'c2', 'c3']);
    await p.click('#fcdeldeck'); await discard();
    assert.deepEqual((await read()).cards.map(c => c.id), ['c2', 'c3']);
    assert.deepEqual((await read()).decks.map(d => d.name), ['국어']);
  }
  assert.deepEqual(errors, []);
  console.log('  ok   작은 화면과 큰 화면에서 카드·덱 지우기와 다른 카드 수정, Enter 반복·취소·명시 선택');
} finally { await browser.close(); server.close(); }
