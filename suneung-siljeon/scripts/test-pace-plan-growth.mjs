// 시간 배분표는 실제 계정 없이 같은 브라우저의 두 탭과 합성 계획으로 검증합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const base = 'http://localhost/', errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin + '/' !== base) return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    return file.startsWith(root) ? route.fulfill({ path: file }) : route.abort();
  });
  const open = async () => {
    const p = await ctx.newPage();
    await p.goto(base + '#ex-pace');
    await p.waitForSelector('#exp-name');
    return p;
  };
  const p = await open();
  const get = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.ex.pace'))?.plans || []);
  const save = async (page, name) => {
    await page.fill('#exp-name', name);
    await page.click('#exp-save');
  };
  for (const event of ['md-user', 'md-wipe']) {
    await p.fill('#exp-name', '이전 초안');
    await p.evaluate(event => dispatchEvent(new Event(event)), event);
    await p.click('#exp-save');
    assert.equal((await get()).length, 0);
    await p.goto(base + '#home');
    await p.waitForSelector('#quick-go');
    await p.goto(base + '#ex-pace');
    assert.notEqual(await p.inputValue('#exp-name'), '이전 초안', event);
  }
  await save(p, '처음');
  const [first] = await get();
  const other = await open();
  await other.click('[data-load]');
  await save(other, '다른 탭 수정');
  await save(p, '원래 탭 수정');
  const [copy, latest] = await get();
  assert.equal(latest.id, first.id);
  assert.equal(latest.name, '다른 탭 수정');
  assert.notEqual(copy.id, first.id);
  assert.equal(copy.name, '원래 탭 수정');
  await p.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('md.ex.pace'));
    data.plans[0] = Object.fromEntries(Object.entries(data.plans[0]).reverse());
    localStorage.setItem('md.ex.pace', JSON.stringify(data));
  });
  await save(p, '사본 수정');
  assert.equal((await get()).length, 2, '사본을 다시 저장해도 계획은 두 개입니다');
  await p.click(`[data-pdel="${first.id}"]`);
  await p.waitForSelector('.dlg');
  await save(other, '확인 중 수정');
  await p.click('.dlg [data-a="1"]');
  await p.waitForSelector('.dlg', { state: 'detached' });
  assert.deepEqual((await get()).map(x => x.name), ['사본 수정', '확인 중 수정']);

  await p.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'md.ex.pace') throw new DOMException('synthetic', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await save(p, '공간 부족');
  await p.locator('.toast').filter({ hasText: '저장 공간' }).waitFor();
  assert.equal(await p.inputValue('#exp-name'), '공간 부족');
  assert.equal((await get())[0].name, '사본 수정');
  await p.reload();
  await p.waitForSelector('#exp-name');
  const full = Array.from({ length: 30 }, (_, i) => ({ ...first, id: String(i) }));
  await p.evaluate(plans => localStorage.setItem('md.ex.pace', JSON.stringify({ plans })), full);
  await save(p, '새 계획');
  assert.deepEqual(await get(), full, '저장 한도에서 기존 계획을 버리지 않습니다');
  assert.deepEqual(errors, []);
  console.log('PACE PLAN OK · 계정 변경, 동시 저장·삭제, 저장 실패 및 기존 계획 보존');
} finally {
  await browser.close();
}
