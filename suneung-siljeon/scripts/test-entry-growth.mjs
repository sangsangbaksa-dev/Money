// 설치형 첫 화면에서 고른 과목, 가입 폼과 간편 로그인. 외부 계정 요청은 보내지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SUBJECTS28 } from '../public/js/domain/data.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({args: ['--mute-audio']});
try {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [], headers = { 'Access-Control-Allow-Origin': base, 'Access-Control-Allow-Headers': 'apikey' };
  const js = body => ({ contentType: 'application/javascript', headers, body });
  let external = { google: true, kakao: false }, local = false;
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin === 'https://fixture.invalid' && pathname === '/auth/v1/settings')
      return route.fulfill({ headers, json: { external } });
    if (origin === 'https://esm.sh') return route.fulfill(js(`export const createClient = () => ({
      auth: { onAuthStateChange() {}, async getSession() { return { data: { session: null } }; } }
    });`));
    if (origin !== base) return route.abort();
    if (pathname === '/js/config.js') return route.fulfill(js(local ? 'export const CONFIG = {};' :
      "export const CONFIG = { SUPABASE_URL: 'https://fixture.invalid', SUPABASE_ANON_KEY: 'fixture' };"));
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }) : route.abort();
  });
  const fit = async sel => {
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: width < 400 ? 640 : 900 });
      assert.ok(await page.locator(sel).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight), sel + ' ' + width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '가로 넘침 ' + width);
    }
  };
  const pick = page.locator('#install-subject'), setup = page.locator('#install-setup'), login = page.locator('#install-login');
  await page.goto(base + '/#welcome');
  await fit('#install-setup');
  for (const key of [...Object.keys(SUBJECTS28), 'day', 'day5', 'fourth']) {
    await pick.selectOption(key);
    const s = SUBJECTS28[key];
    assert.equal(await page.textContent('#install-spec'), s ? `${s.q}문항 · ${s.min}분` : '');
    for (const link of [setup, login]) {
      const dest = new URL(await link.getAttribute('href'), base);
      assert.equal(dest.searchParams.get('practice'), key);
      assert.equal(dest.hash, '#setup');
    }
  }
  await pick.selectOption('');
  assert.equal(await setup.getAttribute('data-go'), 'setup');
  assert.equal(await login.getAttribute('href'), './?auth=login#home');
  await pick.selectOption('tam1');
  await setup.press('Enter');
  await page.waitForSelector('[data-social=google]');
  assert.equal(await page.locator('[data-social]').count(), 1);
  assert.match(await page.innerText('#auth'), /통합사회/);
  await page.goBack();
  await pick.waitFor();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  assert.equal(await pick.inputValue(), 'tam1');
  assert.equal(await setup.getAttribute('href'), './?practice=tam1#setup');
  assert.match(await page.textContent('#install-spec'), /25문항/);
  await setup.click();
  await page.waitForSelector('[data-social=google]');
  assert.match(await page.innerText('#auth'), /통합사회/);
  await fit('#auth [type=submit]');
  await page.click('[data-social=google]');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'agree');
  assert.deepEqual(await page.locator('#auth input:not([type=radio])').evaluateAll(es => es.map(e => e.name)), ['email', 'pw', 'pw2', 'name', 'agree']);
  await page.check('[value=academy]');
  await page.fill('[name=email]', 'student@example.invalid');
  for (const field of ['pw', 'pw2', 'name']) await page.fill(`[name=${field}]`, 'local-example');
  await page.check('[name=agree]');
  await page.press('#tab-up', 'ArrowRight');
  assert.equal(await page.inputValue('[name=pw]'), '');
  assert.equal(await page.getAttribute('.access-sample', 'href'), 'academy.html');
  // 로그인 탭에서도 간편 로그인은 체크를 먼저 받습니다.
  await page.waitForSelector('[data-social=google]');
  assert.ok(!await page.isChecked('[name=agree]'));
  await page.click('[data-social=google]');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'agree');
  assert.match(await page.innerText('#autherr'), /약관/);
  assert.equal(new URL(page.url()).origin, base);
  await page.press('#tab-in', 'ArrowLeft');
  assert.ok(await page.isChecked('[value=academy]'));
  assert.equal(await page.inputValue('[name=email]'), 'student@example.invalid');
  for (const field of ['pw', 'pw2', 'name']) assert.equal(await page.inputValue(`[name=${field}]`), '');
  assert.ok(!await page.isChecked('[name=agree]'));
  external = {};
  await page.goto(base + '/#welcome');
  await pick.selectOption('lang2');
  await login.click();
  await page.waitForSelector('#tab-in[aria-selected=true]');
  assert.match(await page.innerText('#auth'), /제2외국어/);
  assert.ok(await page.locator('.access-social').isHidden());
  local = true;
  await page.goto(base + '/#welcome');
  await pick.selectOption('math');
  await setup.click();
  assert.equal(await page.inputValue('#f [name=subject]'), 'math');
  assert.deepEqual(errors, []);
  console.log('설치형 과목 선택·가입·로그인·로컬 설정 확인');
} finally { await browser.close(); }
