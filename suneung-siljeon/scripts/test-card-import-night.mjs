// 합성 카드로 저장 한도, 원문 보존, 반복 제출과 덱 선택을 확인합니다.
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
const errors = [];
try {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const ctx = await browser.newContext({
    viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', serviceWorkers: 'block'
  });
  await ctx.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
  await localMode(ctx);
  const seed = {
    decks: [{ id: 'a', name: '물리' }, { id: 'b', name: '화학' }],
    cards: Array.from({ length: 1999 }, (_, i) => ({
      id: 'c' + i, front: '단어 ' + i, back: '뜻 ' + i, deck: i ? 'a' : 'b', due: '2026-11-15', reps: 7, ivl: 14
    }))
  };
  await ctx.addInitScript(data => {
    localStorage.setItem('md.seenWelcome', 'true');
    localStorage.setItem('md.mig', '1');
    if (!localStorage.getItem('md.cards')) localStorage.setItem('md.cards', JSON.stringify(data));
  }, seed);
  const p = await ctx.newPage(), other = await ctx.newPage();
  for (const page of [p, other]) {
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + '#cards');
  }
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.cards')));
  const input = p.locator('#fcbulk textarea'), target = p.locator('#fcbulk select');
  const submit = async () => {
    await p.click('#fcbulk button');
    return p.innerText('#fcbulk-result');
  };
  const drop = async count => other.evaluate(n => {
    const data = JSON.parse(localStorage.getItem('md.cards'));
    data.cards.splice(1, n); // 합성 자료 중 일부만 덜어 자리를 확보합니다.
    localStorage.setItem('md.cards', JSON.stringify(data));
  }, count);
  await p.click('[data-ft="manage"]');
  await p.click('[data-dk="a"]');
  await p.fill('#fcadd [name=front]', '직접 추가 중');
  await p.click('[data-ed="c1998"]');
  await p.fill('[data-sv] [name=back]', '고치는 중');
  await target.selectOption('b');
  const tooLong = ['가'.repeat(201) + '|긴 앞면', '긴 뒷면\t' + '나'.repeat(401)];
  const invalid = ['  구분자 없음  ', '  |빈 앞면', '뒷면 없음\t ', '\t'];
  const pending = ['  두 번째\t  하나\t둘  ', ' 세 번째 | C|D  '];
  const original = [
    '단어 0|뜻 0', '  FIRST  | A  ', tooLong[0], invalid[0], pending[0], 'first\ta',
    invalid[1], pending[1], invalid[2], tooLong[1], invalid[3]
  ].join('\n');
  await input.fill(original);
  const first = await submit();
  assert.match(first, /1장 추가 · 중복 2줄 제외 · 8줄 미저장/);
  assert.match(first, /저장 한도 초과 2줄/);
  assert.match(first, /길이 초과 2줄/);
  assert.match(first, /내용 누락 4줄/);
  const rest = [tooLong[0], invalid[0], pending[0], invalid[1], pending[1], invalid[2], tooLong[1], invalid[3]].join('\n');
  assert.equal(await input.inputValue(), rest);
  assert.equal(await target.inputValue(), 'b');
  assert.equal(await p.inputValue('#fcadd [name=front]'), '직접 추가 중');
  assert.equal(await p.inputValue('[data-sv] [name=back]'), '고치는 중');
  assert.ok(await p.isVisible('[data-dk="a"][aria-pressed="true"]'));
  assert.ok(await p.evaluate(() => {
    const r = document.querySelector('#fcbulk-result').getBoundingClientRect();
    return r.top >= 0 && r.bottom <= document.querySelector('#tabs').getBoundingClientRect().top && document.documentElement.scrollWidth <= innerWidth;
  }), '작은 화면에서 처리 결과가 메뉴에 가리지 않습니다.');
  const full = await saved();
  assert.equal(full.cards.length, 2000);
  assert.deepEqual(full.cards.slice(0, -1), seed.cards);
  const inserted = full.cards.at(-1);
  assert.deepEqual([inserted.front, inserted.back, inserted.deck], ['FIRST', 'A', 'b']);
  assert.ok(!('raw' in inserted));
  assert.match(await submit(), /0장 추가 · 8줄 미저장/);
  assert.equal(await input.inputValue(), rest);
  assert.deepEqual(await saved(), full);
  console.log('  ok   1,999장 혼합 입력, 저장 한도·형식·길이별 결과, 덱·다른 초안·원문·기존 자료 유지');

  await p.click('[data-ft="study"]'); await p.click('[data-ft="manage"]');
  assert.equal(await input.inputValue(), rest);
  assert.equal(await target.inputValue(), 'b');
  await drop(2);
  assert.match(await submit(), /2장 추가 · 6줄 미저장/);
  const retried = await saved();
  assert.equal(retried.cards.length, 2000);
  assert.equal(retried.cards.filter(c => c.front === 'FIRST').length, 1);
  assert.deepEqual(retried.cards.slice(-2).map(c => [c.front, c.back, c.deck]), [
    ['두 번째', '하나 둘', 'b'], ['세 번째', 'C|D', 'b']
  ]);
  assert.equal(await input.inputValue(), [tooLong[0], invalid[0], invalid[1], invalid[2], tooLong[1], invalid[3]].join('\n'));
  await input.fill(original);
  assert.match(await submit(), /0장 추가 · 중복 5줄 제외 · 6줄 미저장/);
  assert.deepEqual(await saved(), retried);
  console.log('  ok   다른 탭에서 자리를 확보한 뒤 재시도, 원문 재제출 시 중복 방지');

  await drop(5);
  const front = '가'.repeat(200), back = '나'.repeat(400);
  const excess = [front + 'A|' + back, front + 'B|' + back, front + '|' + back + 'C'].join('\n');
  await input.fill(excess + '\n' + front + '|' + back);
  assert.match(await submit(), /1장 추가 · 3줄 미저장/);
  const boundary = await saved();
  assert.equal(boundary.cards.length, 1996);
  assert.equal(boundary.cards.at(-1).front, front);
  assert.equal(boundary.cards.at(-1).back, back);
  assert.equal(await input.inputValue(), excess);
  assert.match(await submit(), /길이 초과 3줄/);
  assert.deepEqual(await saved(), boundary);
  const huge = (front + '|' + back + '\n').repeat(50);
  await input.fill('');
  await p.keyboard.insertText(huge);
  assert.equal(await input.inputValue(), huge);
  const limit = await submit();
  assert.match(limit, /0장 추가 · 50줄 미저장/);
  assert.match(limit, /30,000자/);
  assert.equal(await input.inputValue(), huge);
  assert.deepEqual(await saved(), boundary);
  // 수천 줄을 키 입력으로 하나씩 보내지 않고, 입력이 끝난 뒤의 제출 동작을 검증합니다.
  const many = 'A|B\n'.repeat(7500) + 'C|D';
  await input.evaluate((el, text) => {
    el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, many);
  assert.ok(await p.isHidden('#fcbulk-result'));
  assert.match(await submit(), /0장 추가 · 7501줄 미저장/);
  assert.equal(await input.inputValue(), many);
  assert.deepEqual(await saved(), boundary);
  await other.evaluate(() => localStorage.setItem('md.owner', 'synthetic-new-owner'));
  await p.waitForSelector('#fc-account-changed');
  assert.equal(await p.locator('#fcbulk, #fcbulk-result, .dlg').count(), 0);
  assert.deepEqual(await saved(), boundary);
  assert.deepEqual(errors, []);
  console.log('  ok   200/400자 경계, 긴 줄 잘림·중복 방지, 3만 자 초과 원문 보존, 계정 전환');
} finally {
  await browser.close();
  server.close();
}
