// 가입 전 예시 반의 재시험 비교. 실제 학원 계정이나 서버를 사용하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({ args: ['--disable-background-networking'] });
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(9000);
  const issues = [];
  page.on('pageerror', error => issues.push(error.message));
  await page.route('**/*', route => {
    const req = route.request(), { origin, pathname } = new URL(req.url());
    if (origin === 'https://cdn.jsdelivr.net' && req.resourceType() === 'stylesheet')
      return route.fulfill({ contentType: 'text/css', body: '' });
    if (origin === 'https://esm.sh' && req.resourceType() === 'script')
      return route.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': base },
        body: 'export const createClient = () => ({ auth: { onAuthStateChange() {}, async getSession() { return { data: { session: null } }; } } });' });
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (origin !== base || !file.startsWith(root) || req.method() !== 'GET' || pathname.startsWith('/api/')) {
      issues.push('외부 또는 서버 요청 ' + pathname);
      return route.abort();
    }
    if (pathname === '/js/config.js')
      return route.fulfill({ contentType: 'text/javascript', body: "export const CONFIG = { SUPABASE_URL: 'https://fixture.invalid', SUPABASE_ANON_KEY: 'test' };" });
    return route.fulfill({ path: file }).catch(() => route.abort());
  });
  await page.goto(base + '/?demo=followup#acdemo');
  await page.locator('#acdemo > #acfollow[open] + #acmany:not([open]) > summary').click();
  const storage = () => page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  const before = await storage();
  const panel = page.locator('#acmany'), report = panel.locator('#acmany-report');
  const first = panel.locator('#acmany-base'), action = panel.locator('#acmany-go');
  const choose = async name => first.selectOption(await first.getByRole('option', { name }).getAttribute('value'));
  const pair = page.locator('#acfollow [role=status]');
  assert.match(await pair.innerText(), /7명 중 4명/);
  assert.match(await panel.innerText(), /1주차.*2·3주차/);
  await choose(/1주차/);
  assert.equal(await first.locator('option:checked').textContent(), '영어 · 1주차 모의고사');
  assert.ok(await action.isDisabled());
  await panel.getByRole('button', { name: '전체 선택' }).click();
  await action.click();
  await report.getByText('보강할 유형').waitFor();
  assert.match(await report.getByRole('status').innerText(), /비교 7명 · 반복 오답 7명 · 제외 1명/);
  const row = name => report.locator('li').filter({ hasText: name });
  assert.match(await row('김민준').innerText(), /3주차 모의고사 · 2회 중 1회 반영/);
  assert.match(await row('정우진').innerText(), /2주차 모의고사/);
  await report.getByText('비교에서 제외한 학생 1명').click();
  assert.match(await row('한예린').innerText(), /본시험 기록 없음/);
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      assert.deepEqual(await panel.evaluate(el => [document.documentElement, el, ...el.querySelectorAll('summary,p,button,label,li')]
        .filter(x => x.scrollWidth > x.clientWidth + 2).map(x => x.tagName)), [], width + 'px ' + colorScheme);
    }
  }
  await panel.getByRole('checkbox', { name: /2주차/ }).uncheck();
  assert.equal(await report.innerText(), '');
  await action.click();
  await report.getByText('비교에서 제외한 학생 2명').click();
  assert.match(await row('정우진').innerText(), /재시험 기록 없음/);
  await choose(/2주차/);
  assert.equal(await report.innerText(), '');
  assert.equal(await panel.getByRole('checkbox').count(), 1);
  await panel.getByRole('checkbox', { name: /3주차/ }).check();
  await action.click();
  await report.getByText('보강할 유형').waitFor();
  assert.match(await report.getByRole('status').innerText(), /비교 7명 · 반복 오답 4명/);
  assert.match(await pair.innerText(), /7명 중 4명/);
  assert.equal(await storage(), before, '재시험 선택과 성적은 브라우저에 저장하지 않음');
  await page.click('[data-demotab=parent]');
  assert.equal(await panel.count(), 0);
  await page.click('[data-demotab=book]');
  assert.equal(await panel.count(), 1);
  assert.equal(await first.inputValue(), '');
  assert.deepEqual(issues, []);
  console.log('가입 전 예시 반 · 360/768/1280px, 결시·본시험 누락·최신 재시험, 두 시험 비교와 분리 통과');
} finally { await browser.close(); }
