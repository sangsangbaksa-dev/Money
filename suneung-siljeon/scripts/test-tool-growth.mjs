// 별도 브라우저에서 합성 자료만 사용하고 계정·외부 요청은 차단합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
try {
  const p = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: true, viewport: { width: 360, height: 760 } });
  p.setDefaultTimeout(5000);
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== 'http://localhost') return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    return file.startsWith(root) ? r.fulfill({ path: file }).catch(() => r.fulfill({ status: 404, body: '' })) : r.abort();
  });
  const q = p.locator('#toolq'), hits = p.locator('#toolhits .qa');
  const recent = () => p.locator('#toolrecent [data-tool]').evaluateAll(l => l.map(b => b.dataset.tool));
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.toolsRecent')));
  const view = name => p.locator('body[data-view="' + name + '"]').waitFor();
  const back = async () => { await p.goBack(); await view('tools'); };
  const layout = async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll('#app button')].every(b => !b.offsetWidth || b.scrollWidth <= b.clientWidth + 1)));

  await p.goto('http://localhost/#tools');
  await q.waitFor();
  assert.deepEqual(await recent(), []);
  assert.equal(await p.evaluate(async () => (await import('/js/lib/account.js')).isSyncKey('toolsRecent')), false);
  await q.fill('oMr');
  assert.equal(await hits.first().getAttribute('data-go'), 'omrscan');
  await q.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await view('tools');
  await q.fill('   ');
  await q.press('Enter');
  await view('tools');
  assert.equal(await hits.count(), 0);
  await q.fill('복습 백지');
  assert.equal(await hits.first().getAttribute('data-go'), 'st-blank');
  await q.press('Escape');
  assert.equal(await q.inputValue(), '');
  await q.fill('없는기능이름');
  await q.press('Enter');
  await view('tools');
  assert.ok(await p.locator('#toolhits .quick').isHidden());
  await p.locator('#toolclear').click();
  assert.ok(await q.evaluate(el => document.activeElement === el));
  assert.equal(await saved(), null);

  await p.locator('#toolall [data-tool="cards"] b').tap();
  await view('cards');
  await back();
  assert.deepEqual(await recent(), ['cards']);
  await q.fill('시험장 소리');
  assert.ok(await p.locator('#toolrecent').isHidden());
  await q.press('Enter');
  await view('noise');
  await back();
  assert.deepEqual(await recent(), ['noise', 'cards']);
  await p.locator('#toolrecent [data-tool="cards"]').click();
  await view('cards');
  await back();
  assert.deepEqual(await saved(), ['cards', 'noise']);
  await q.fill('오답노트');
  await q.press('Enter');
  await view('notes');
  await back();
  assert.deepEqual(await saved(), ['cards', 'noise']);

  // 이전 버전의 중복·폐기 ID와 형식이 잘못된 목록은 화면을 깨뜨리지 않습니다.
  const previous = ['st-words', 'unknown', 'omrscan', 'omrscan', 'lf-backup', 'course', 'st-plan', 'print', 'goals', 'report', 'exams', 'ex-pace'];
  const seed = async ids => {
    await p.evaluate(ids => localStorage.setItem('md.toolsRecent', JSON.stringify(ids)), ids);
    await p.reload();
    await q.waitFor();
  };
  await seed({ old: true });
  assert.deepEqual(await recent(), []);
  await seed(previous);
  assert.deepEqual(await recent(), ['omrscan', 'course', 'st-plan']);
  assert.deepEqual(await saved(), previous);
  assert.equal(await p.locator('#toolall .tooldata [data-tool="lf-backup"]').count(), 1);
  for (const width of [320, 360, 768, 1280]) for (const colorScheme of ['light', 'dark']) {
    await p.setViewportSize({ width, height: 820 });
    await p.emulateMedia({ colorScheme });
    await layout();
    await q.fill('채점');
    await layout();
    await q.fill('');
    await q.press('Enter');
    await view('tools');
  }
  await p.locator('#toolall [data-tool="cards"]').click();
  await view('cards');
  await back();
  assert.deepEqual(await saved(), ['cards', 'omrscan', 'course', 'st-plan', 'print', 'goals', 'report', 'exams']);
  const otherData = () => p.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k !== 'md.toolsRecent')));
  const before = await otherData();
  await p.locator('#toolforget').click();
  assert.deepEqual(await saved(), []);
  assert.deepEqual(await recent(), []);
  assert.deepEqual(await otherData(), before);
  assert.ok(await q.evaluate(el => document.activeElement === el));
  assert.deepEqual(errors, []);
  console.log('도구 검색·재진입·기기 전용 목록 및 320/360/768/1280 밝은·어두운 화면 통과');
} finally {
  await browser.close();
}
