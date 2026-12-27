// 오래된 카드 탐색과 편집 중 검색. 합성 카드와 격리된 로컬 브라우저만 사용합니다.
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
    const pathname = new URL(req.url, 'http://local').pathname;
    const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
const browser = await chromium.launch();
try {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 360, height: 800 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
  await localMode(ctx);
  const initial = {
    decks: [{ id: 'd1', name: '물리' }, { id: 'd2', name: '화학' }],
    cards: Array.from({ length: 201 }, (_, i) => ({
      id: 'c' + i, deck: 'd1', front: '개념 ' + i, back: i ? '설명 ' + i : '가속도', due: '2027-02-01', reps: 2, ivl: 6
    }))
  };
  await ctx.addInitScript(data => {
    localStorage.setItem('md.seenWelcome', 'true');
    localStorage.setItem('md.mig', '1');
    localStorage.setItem('md.cards', JSON.stringify(data));
  }, initial);
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.setDefaultTimeout(8000);
  await p.goto(`http://127.0.0.1:${server.address().port}/#cards`);
  await p.click('[data-ft="manage"]');
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.cards')));
  const visible = () => p.locator('.fclist [data-ed]').evaluateAll(els => els.map(el => el.dataset.ed));
  const seen = [];
  for (let i = 0; i < 5; i++) {
    await p.selectOption('#fcpage', String(i));
    seen.push(...await visible());
  }
  assert.deepEqual(seen, initial.cards.map(c => c.id).reverse());
  assert.ok(await p.isDisabled('[data-step="1"]'));
  await p.click('[data-step="-1"]');
  assert.equal(await p.inputValue('#fcpage'), '3');
  assert.ok(await p.evaluate(() => document.activeElement.id === 'fcpage'));
  await p.click('[data-step="1"]');
  assert.deepEqual(await visible(), ['c0']);
  await p.fill('#fcadd [name=front]', '추가 중');
  await p.fill('#fcfind', '가속도');
  await p.press('[data-ed="c0"]', 'Enter');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-sv] [name=front]')));
  await p.keyboard.press('Tab');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-sv] [name=back]')));
  await p.press('[data-cx]', 'Enter');
  assert.ok(await p.evaluate(() => document.activeElement.dataset.ed === 'c0'));
  await p.click('[data-ed="c0"]');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-sv] [name=front]')));
  await p.fill('[data-sv] [name=front]', '운동');
  await p.fill('[data-sv] [name=back]', '속력과 방향');
  await p.selectOption('[data-sv] select', 'd2');
  await p.fill('#fcfind', '다른 단어');
  assert.equal(await p.textContent('#fccount'), '검색 결과 0장');
  assert.match(await p.textContent('#fcmore'), /검색/);
  assert.ok(await p.isHidden('#fcpage'));
  await p.fill('#fcfind', '  설명 ');
  assert.equal(await p.textContent('#fccount'), '검색 결과 200장');
  assert.equal(await p.locator('#fcpage option').count(), 4);
  await p.fill('#fcfind', '');
  assert.equal(await p.inputValue('#fcpage'), '0');
  await p.selectOption('#fcpage', '4');
  assert.equal(await p.locator('[data-sv]').count(), 1);
  assert.equal(await p.inputValue('[data-sv] [name=front]'), '운동');
  assert.equal(await p.inputValue('[data-sv] [name=back]'), '속력과 방향');
  assert.equal(await p.inputValue('[data-sv] select'), 'd2');
  assert.deepEqual(await saved(), initial);
  await p.click('[data-sv] .pri');
  assert.ok(await p.evaluate(() => document.activeElement.dataset.ed === 'c0'));
  const edited = { ...initial.cards[0], front: '운동', back: '속력과 방향', deck: 'd2' };
  assert.deepEqual(await saved(), { ...initial, cards: [edited, ...initial.cards.slice(1)] });
  assert.equal(await p.inputValue('#fcadd [name=front]'), '추가 중');
  assert.equal(await p.inputValue('#fcpage'), '4');
  await p.click('[data-dk="d1"]');
  assert.equal(await p.inputValue('#fcpage'), '0');
  await p.click('[data-dk="d2"]');
  assert.deepEqual(await visible(), ['c0']);
  assert.ok(await p.isHidden('#fcpage'));
  await p.evaluate(() => {
    const cards = Array.from({ length: 2000 }, (_, i) => ({ id: 'm' + i, front: '질문 ' + i, back: '답 ' + i, deck: '' }));
    localStorage.setItem('md.cards', JSON.stringify({ cards, decks: [{ id: 'empty', name: '새 단원' }] }));
  });
  await p.click('[data-dk=""]');
  assert.equal(await p.locator('#fcpage option').count(), 40);
  await p.selectOption('#fcpage', '39');
  assert.equal(await p.textContent('#fcpage option:checked'), '1951~2000');
  assert.equal((await visible()).at(-1), 'm0');
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.click('[data-ed="m0"]');
  assert.ok(await p.evaluate(() => document.activeElement.matches('[data-sv] [name=front]')));
  await p.click('[data-cx]');
  await p.click('[data-dk="empty"]');
  assert.equal(await p.textContent('#fcmore'), '아직 카드가 없습니다.');
  assert.deepEqual(await visible(), []);
  assert.deepEqual(errors, []);
  console.log('  ok   카드 201장 전체 탐색, 검색·편집 초안과 복습 기록 보존, 2천 장과 빈 덱');
} finally {
  await browser.close();
  server.close();
}
