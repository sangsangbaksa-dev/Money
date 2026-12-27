// 단건 추가와 편집에서 긴 원문·백업 형식·다른 탭의 변경이 보존되는지 확인합니다.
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
  const edit = '.fcedit form', add = '#fcadd';
  const field = (form, name) => form + ' [name=' + name + ']';
  const focused = sel => p.evaluate(s => document.activeElement.matches(s), sel);
  const fieldVisible = sel => p.locator(sel).evaluate(el => {
    const bottom = document.querySelector('#tabs').getBoundingClientRect().top || innerHeight;
    const note = document.getElementById(el.getAttribute('aria-describedby'));
    return el.getBoundingClientRect().top >= 0 && note.getBoundingClientRect().bottom <= bottom;
  });
  const insert = async (sel, text) => {
    const el = p.locator(sel);
    await el.focus(); await el.selectText();
    await p.keyboard.insertText(text);
  };
  const fits = async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const startEdit = async (data, id = 'c0') => {
    await setup(data);
    await p.click('[data-ed="' + id + '"]');
  };
  const fill = (name, value) => p.fill(field(edit, name), value);
  const save = () => p.click(edit + ' .pri');
  const front = '앞'.repeat(199) + '🙂', back = '뒤'.repeat(399) + '🙂';
  // 멀티 문자 입력을 한 번에 보냅니다. 실제 시스템 클립보드는 사용하지 않습니다.
  for (const width of [320, 1280]) {
    await p.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    for (const form of [add, edit]) {
      const data = make(['영어', '국어'], 10);
      if (form === edit) await startEdit(data); else await setup(data);
      const fr = field(form, 'front'), bk = field(form, 'back');
      const button = form + ' .pri', old = await writes();
      const compose = type => p.locator(fr).evaluate((el, t) => {
        el.dispatchEvent(new CompositionEvent(t, { bubbles: true }));
      }, type);
      await compose('compositionstart');
      await insert(fr, '조합 중');
      await p.fill(bk, '작성 중');
      await p.locator(form).evaluate(f => f.requestSubmit());
      assert.equal(await writes(), old);
      await compose('compositionend');
      await insert(fr, '\u200b\u00ad\ufe0f');
      await p.click(button);
      assert.equal(await writes(), old); assert.ok(await focused(fr));
      assert.match(await p.textContent(form + ' .fcfield-error'), /앞면/);
      await insert(fr, front + '끝'); await insert(bk, back + '끝');
      for (const [sel, value] of [[fr, front], [bk, back]]) {
        assert.equal(await p.inputValue(sel), value + '끝');
        assert.equal(await p.getAttribute(sel, 'aria-invalid'), 'true');
        const note = await p.getAttribute(sel, 'aria-describedby');
        assert.match(await p.textContent('#' + note), sel === fr ? /200/ : /400/);
      }
      await fits(); await p.click(button); assert.ok(await focused(fr));
      assert.ok(await fieldVisible(fr));
      await p.click('[data-ft=study]'); await p.click('[data-ft=manage]');
      assert.equal(await p.inputValue(fr), front + '끝'); assert.equal(await p.inputValue(bk), back + '끝');
      await p.click('#tabs [data-go="study"]'); await p.click('.fcentry [data-go="cards"]');
      assert.equal(await p.inputValue(fr), front + '끝'); assert.equal(await p.inputValue(bk), back + '끝');
      assert.equal(await p.locator(form + ' .fcfield-error').count(), 2);
      await insert(fr, '가'.repeat(200)); await p.click(button);
      assert.ok(await focused(bk)); assert.equal(await writes(), old); assert.deepEqual(await read(), data);
      assert.ok(await fieldVisible(bk));
      await insert(bk, '나'.repeat(400));
      assert.equal(await p.locator(form + ' .fcfield-error').count(), 0);
      await p.click(button);
      assert.equal(await writes(), old + 1);
      const after = await read();
      assert.equal(after.cards.length, form === edit ? data.cards.length : data.cards.length + 1);
      assert.ok(after.cards.some(c => c.front === '가'.repeat(200) && c.back === '나'.repeat(400)));
    }
    console.log('  ok   ' + width + 'px 새 카드·편집 초과 안내, 조합 중 저장 방지, 초안 복구와 200/400자 저장');
  }

  const legacy = make(['영어', '국어'], 2000);
  const last = legacy.cards.at(-1);
  Object.assign(last, { id: 0, front: '\r\n' + front + '\r\n글  ', back: '\n \t' + back + '\r' });
  legacy.cards[0].due = null; delete legacy.cards[1].id;
  legacy.cards.splice(9, 0, 0, '비정상 항목', null, [], false);
  await startEdit(legacy, '0');
  const visible = last.front.replace(/\r\n?/g, '\n');
  assert.equal(await p.inputValue(field(edit, 'front')), visible);
  assert.equal(await p.locator(edit + ' .fcfield-error').count(), 0);
  const start = await writes();
  await fill('front', visible + '임시');
  assert.equal(await p.locator(edit + ' .fcfield-error').count(), 1);
  await fill('front', visible); await save();
  assert.equal(await writes(), start);
  assert.deepEqual(await read(), legacy);
  await p.click('[data-ed="0"]'); await p.selectOption(edit + ' select', '2');
  await save();
  const moved = structuredClone(legacy); moved.cards.at(-1).deck = '2';
  assert.deepEqual(await read(), moved);
  await p.click('[data-ed="0"]'); await fill('front', '  한쪽만 수정  ');
  const latest = structuredClone(moved);
  latest.cards.at(-1).ivl = 50; latest.extra = { v: 3 }; latest.cards.reverse();
  await update(latest); await save();
  latest.cards[0].front = '한쪽만 수정';
  assert.deepEqual(await read(), latest);
  console.log('  ok   2천 장, 빈 첫 줄·줄바꿈·공백·이모지·숫자 ID·원본의 잘못된 항목·타 탭 복습 기록 보존');

  const array = [null, { front: '\r\n  원문  \r\n', back: back + '끝', due: null, info: [1] }];
  await startEdit(array, 'i0'); await fill('back', '한글'); await save();
  assert.deepEqual(await read(), [null, { ...array[1], back: '한글' }]);
  for (const change of ['text', 'deck', 'duplicate', 'remove']) {
    const data = make(['독해', '영어']);
    await startEdit(data);
    await fill('front', '메모'); await p.selectOption(edit + ' select', '2');
    if (change === 'text') data.cards[0].front = '옆 탭에서 작성';
    if (change === 'deck') data.decks.pop();
    if (change === 'duplicate') data.cards.push({ ...data.cards[0] });
    if (change === 'remove') data.cards.shift();
    await update(data);
    const old = await writes(); await save();
    assert.equal(await writes(), old); assert.equal(await p.inputValue(field(edit, 'front')), '메모');
    assert.deepEqual(await read(), data);
  }
  assert.deepEqual(errors, []);
  console.log('  ok   구형 배열의 ID 없는 카드, 타 탭의 변경·삭제·ID 충돌과 대상 덱 삭제 시 저장 차단');
} finally {
  await browser.close();
  server.close();
}
