// 예시 정답표 실습. 가상 반으로만 성적표·학부모 리포트·사진 채점·재시험을 대조한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: 'block', offline: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(7500);
  const errors = [];
  let enteringSignup = false;
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin === 'https://cdn.jsdelivr.net' && route.request().resourceType() === 'stylesheet')
      return route.fulfill({ contentType: 'text/css', body: '' });
    if (u.origin === 'https://esm.sh' && route.request().resourceType() === 'script')
      return route.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': base },
        body: 'export const createClient = () => ({ auth: { onAuthStateChange() {}, async getSession() { return { data: { session: null } }; } } });' });
    if (enteringSignup && u.origin === 'https://fixture.invalid' && u.pathname === '/auth/v1/settings')
      return route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': base }, body: '{}' });
    if (u.origin !== base || route.request().method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push('외부 또는 서버 요청 ' + u.pathname);
      return route.abort();
    }
    if (u.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: "export const CONFIG={SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'test'};" });
    const file = path.resolve(root, u.pathname === '/' ? 'index.html' : '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.addInitScript(() => { window.calls = 0; window.print = () => {
    window.calls++;
    window.numberRows = [...document.querySelectorAll('.acrd-paper tbody tr')].map(row => [...row.children].map(c => c.textContent));
  }; });
  await page.setViewportSize({ width: 320, height: 640 });

  await page.goto(base + '/?demo=key#acdemo');
  const opened = '#acdemo > #acdemo-key[open]:first-child';
  await page.waitForSelector(opened);
  const scores = () => page.locator('#acbk tbody tr').evaluateAll(rows => Object.fromEntries(rows.map(row =>
    [row.querySelector('button').dataset.bkpr, [...row.children].slice(1, 4).map(c => c.textContent)])));
  const latest = table => Array.from({ length: 8 }, (_, i) => table['demo-s' + (i + 1)][2]);
  const choose = n => page.check('#acdemo-key input[value="' + n + '"]');
  const impact = () => page.innerText('#acdemo-impact');
  const storage = () => page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  const saved = await storage(), initial = await scores();
  assert.deepEqual(latest(initial), ['95', '70', '85', '35', '기록 없음', '30', '80', '70']);
  assert.equal(await page.locator('#acrd[open], #acfollow[open], #acdemo-key input:not([type=radio])').count(), 0);
  assert.equal(await page.locator('#acdemo-key input').count(), 5);
  assert.equal(await page.isDisabled('#acdemo-apply'), true);
  assert.equal(await page.isVisible('#acdemo-retake'), false);
  assert.match(await impact(), /현재 정답 ① · 오답 3명/);

  // 미리보기에서는 점수와 리포트가 바뀌지 않는다. 선택 취소와 키보드 사용도 확인한다.
  await choose(5);
  await page.click('#acdemo-reset');
  assert.equal(await page.isChecked('#acdemo-key input[value="1"]'), true);
  await page.keyboard.press('ArrowRight');
  assert.match(await impact(), /미리보기 · ① → ②\s+오답 3명 → 4명\s+점수 상승 3명 · 하락 4명 · 그대로 0명/);
  assert.deepEqual(await scores(), initial);
  const fits = async () => {
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 780 });
      await page.emulateMedia({ colorScheme: width === 360 ? 'dark' : 'light' });
      const overflow = await page.evaluate(() => [...document.querySelectorAll('html, #acdemo-key, #acdemo-key :is(legend,summary,p,div)')]
        .filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.id || el.tagName));
      assert.deepEqual(overflow, [], width + 'px 정답표 가로 넘침');
    }
  };
  await fits();
  await page.click('#acdemo-apply');
  assert.match(await impact(), /다시 채점한 결과 · ① → ②/);
  const updated = await scores();
  assert.deepEqual(latest(updated), ['90', '65', '90', '40', '기록 없음', '35', '75', '65']);
  for (const id of Object.keys(initial)) assert.deepEqual(updated[id].slice(0, 2), initial[id].slice(0, 2));
  await fits();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.click('#acdemo-retake');
  const item = '#acrd[open] #acrd-list input[value="8"]';
  await page.waitForSelector(item + ':focus');
  assert.match(await page.locator(item).locator('..').innerText(), /8번 · 7명 중 4명 오답/);
  assert.equal(await page.locator('#acrd-list input:checked').count(), 0);
  await page.check(item);
  await page.click('#acrd-preview');
  assert.deepEqual(await page.locator('#acrd-review tbody tr > *').allTextContents(), ['1번', '8번', '2', '5', '어법']);
  assert.equal(await page.locator('#acrd-save').count(), 0);
  assert.equal(await page.evaluate(() => window.calls), 0);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.isVisible('#acdemo-key'), false);
  await page.emulateMedia({ media: 'screen' });
  await page.click('#acrd-numbers');
  await page.waitForFunction(() => window.calls === 1);
  assert.deepEqual(await page.evaluate(() => window.numberRows), [['1', '8']]);

  await page.click('[data-demotab=parent]');
  await page.click('[data-pr=demo-s1]');
  assert.match(await page.innerText('#acpr1'), /3주차 모의고사\s+90\/100/);
  await page.click('#acback');
  await page.click('[data-demotab=book]');
  assert.equal(await page.locator('#acdemo-key[open]').count(), 0);
  assert.deepEqual(await scores(), updated);
  await page.click('#acdemo-key summary');
  await page.click('#acdemo-reset');
  assert.deepEqual(await scores(), initial);
  assert.equal(await page.locator('#acrd[open]').count(), 0);

  // 연이어 정답을 바꿔도 결과와 직전 미리보기의 비교 기준은 일치한다.
  for (const n of [3, 4, 5, 1]) {
    await choose(n);
    const preview = await impact();
    if (n > 3) assert.match(preview, /오답 7명 → 7명\s+점수 상승 0명 · 하락 0명 · 그대로 7명/);
    await page.click('#acdemo-apply');
    assert.equal(await impact(), preview.replace('변경 전후 미리보기', '다시 채점한 결과'));
  }
  assert.deepEqual(await scores(), initial);

  // 정답표와 별개로 사진에서 고친 학생 답은 정답표 복원 뒤에도 유지한다.
  await choose(2);
  await page.click('#acdemo-apply');
  await page.click('[data-demotab=scan]');
  await page.click('#acscansave');
  await page.click('[data-set="8"][data-v="2"]');
  await page.click('[data-set="15"][data-v="0"]');
  await page.click('#acscansave');
  await page.click('[data-set="12"][data-v="0"]');
  await page.click('#acscansave');
  await page.waitForSelector('.acdemo-summary');
  assert.deepEqual(latest(await scores()).slice(0, 3), ['90', '70', '85']);
  await page.click('#acdemo-key summary');
  assert.match(await impact(), /오답 4명 → 3명\s+점수 상승 4명 · 하락 3명/);
  await page.click('#acdemo-reset');
  assert.match(await impact(), /현재 정답 ① · 오답 4명/);
  assert.deepEqual(latest(await scores()).slice(0, 3), ['95', '65', '80']);
  assert.equal(await storage(), saved);
  await page.reload();
  await page.waitForSelector(opened);
  assert.deepEqual(await scores(), initial);
  assert.equal(await page.locator('.acdemo-summary').count(), 0);
  enteringSignup = true;
  await page.click('#acdemoback');
  await page.waitForSelector('#auth [name=kind][value=academy]:checked', { state: 'attached' });
  assert.equal(new URL(page.url()).searchParams.has('demo'), false);
  assert.deepEqual(errors, []);
  console.log('예시 정답표 · 미리보기, 7명 재채점, 리포트, 재시험 번호표, 사진 확인과 복원, 학원 가입, 320~1280px 통과');
} finally { await browser.close(); }
