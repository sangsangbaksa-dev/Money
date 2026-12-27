// 학생 계정에서 안내한 범위와 실제 이동한 화면이 일치해야 합니다. 외부 요청과 결제는 막습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { FAKE } from './fake-account.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'https://practice.test', browser = await chromium.launch(), errors = [];
const fixture = FAKE.replace('maybeSingle: async () => ({ data: null, error: null })',
  `maybeSingle: async () => {
    if (t === 'profiles' && window.delay) await new Promise(resolve => window.finish = resolve);
    return { data: window.profile, error: null };
  }`);
const checkout = { PORTAL_URL: 'https://pay.test/manage', CHECKOUT_URL: 'https://pay.test/buy', PRICE_LABEL: '테스트' };
const pro = { plan: 'pro', pro_until: '2099-01-01T00:00:00Z' };
async function check(name, { kind = 'student', billing = {}, profile = { plan: 'free' }, label, action }) {
  const local = kind === 'local', guest = kind === 'guest';
  const config = local ? {} : { SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_ANON_KEY: 'test', ...billing };
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'esm.sh') return route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fixture });
    if (url.hostname === 'pay.test' || url.pathname.startsWith('/api/')) errors.push('뜻하지 않은 결제·API 요청');
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG = ' + JSON.stringify(config) });
    const file = url.pathname === '/' ? '/index.html' : url.pathname;
    await route.fulfill({ path: fileURLToPath(new URL('../public' + file, import.meta.url)) }).catch(() => route.abort());
  });
  if (!local && !guest) await ctx.addInitScript(({ kind, profile, delay }) => {
    const user = { id: 'learner', user_metadata: { kind } };
    window.profile = profile;
    if (delay) {
      window.delay = true;
      localStorage.setItem('md.owner', JSON.stringify(user.id));
      localStorage.setItem('md.proCache', 'true');
    }
    localStorage.setItem('fake.user', JSON.stringify(user));
    localStorage.setItem('sb-fake-auth-token', JSON.stringify({ user }));
  }, { kind, profile, delay: name === 'delayed' });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  if (name.startsWith('expiry')) await page.clock.install({ time: new Date('2098-12-31T23:00:00Z') });
  if (name === 'delayed') {
    await page.goto(base + '/#home');
    await page.waitForFunction(() => !!window.finish);
    await page.evaluate(async () => (await import('./js/core/router.js')).go('account'));
    assert.doesNotMatch(await page.locator('#app').innerText(), /플러스 이용 중/);
    await page.evaluate(() => { window.delay = false; window.finish(); });
    await page.waitForFunction(want => document.querySelector('#app [data-go=plus]')?.innerText === want, label);
  } else await page.goto(base + '/#account');
  await page.waitForSelector(local ? '#app [data-go=records]' : guest ? '#auth' : '#logout');
  const link = page.locator('#app [data-go=plus]');
  assert.equal(await link.count(), label ? 1 : 0, name);
  if (label) {
    assert.equal(await link.innerText(), label, name);
    if (kind !== 'local') {
      const badge = await page.locator('.auth-person').innerText();
      assert.equal(badge.includes('플러스 이용 중'), profile === pro, name);
    }
    assert.equal(await link.getAttribute('href'), '#plus');
    assert.equal(await page.locator('#app a[href^="https://pay.test"]').count(), 0);
    if (local) assert.equal(await page.locator('#app [data-go=records]').count(), 1);
    for (const width of [195, 360, 768, 1280]) for (const colorScheme of ['light', 'dark']) {
      await page.setViewportSize({ width, height: 850 });
      await page.emulateMedia({ colorScheme });
      assert.ok(await link.evaluate(a => a.offsetHeight >= 44 && a.scrollWidth <= a.clientWidth + 1 &&
        document.documentElement.scrollWidth <= innerWidth), name + ' ' + width + ' ' + colorScheme);
      if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/' + name + '-' + width + '-' + colorScheme + '.png', fullPage: true });
    }
    if (name.startsWith('expiry')) {
      await link.focus();
      if (name === 'expiry') await page.clock.fastForward(3600000);
      else {
        await page.clock.setFixedTime(new Date(pro.pro_until));
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      }
      assert.doesNotMatch(await page.locator('.auth-person').innerText(), /플러스 이용 중/);
      assert.ok(await link.evaluate(a => a === document.activeElement));
      label = action ? '무료·플러스 비교' : '무료 이용 범위';
      assert.equal(await link.innerText(), label);
    }
    if (name === 'pro') {
      // 두 창이 함께 보이면 visibilitychange 없이 다른 창의 구독 정보만 바뀝니다.
      await link.focus();
      for (const next of [{ plan: 'free' }, pro, { plan: 'pro', pro_until: '2020-01-01' }, pro]) {
        await page.evaluate(value => {
          const key = 'md.proCache', newValue = JSON.stringify(value);
          localStorage.setItem(key, newValue);
          window.dispatchEvent(new StorageEvent('storage', { key, newValue, storageArea: localStorage }));
        }, next);
        assert.equal(await link.innerText(), next === pro ? label : '무료 이용 범위');
        assert.equal((await page.locator('.auth-person').innerText()).includes('플러스 이용 중'), next === pro);
        assert.ok(await link.evaluate(a => a === document.activeElement));
      }
    }
    await link.press('Enter');
    await page.waitForSelector('.plan');
    const actions = () => page.locator('.plan #portal,.plan #buy').evaluateAll(els => els.map(e => e.id));
    if (action === 'recheck') {
      assert.deepEqual(await actions(), [], name);
      const paid = page.locator('.plan #paid');
      assert.equal(await paid.count(), 1);
      assert.equal(await paid.innerText(), '구독 다시 확인');
      await page.evaluate(() => { window.profile = { plan: 'free' }; });
      await paid.click();
      await page.waitForSelector('.plan #buy');
      assert.deepEqual(await actions(), ['buy'], '구독이 무료로 확인된 뒤에만 구매 가능');
    } else assert.deepEqual(await actions(), action ? [action] : [], name);
    await page.click('#app [data-go=account]');
    await page.waitForSelector('#app [data-go=plus]');
    assert.equal(await link.innerText(), label);
  } else if (kind === 'academy') assert.equal(await page.locator('#app [data-go=academy]').count(), 1);
  await ctx.close();
}
try {
  await check('local', { kind: 'local', label: '무료 이용 범위' });
  await check('open', { label: '무료 이용 범위' });
  await check('partial', { billing: { ...checkout, PRICE_LABEL: ' ' }, label: '무료 이용 범위' });
  await check('free', { billing: checkout, label: '무료·플러스 비교', action: 'buy' });
  await check('expired', { billing: checkout, profile: { plan: 'pro', pro_until: '2020-01-01' }, label: '무료·플러스 비교', action: 'recheck' });
  await check('pro', { billing: { PORTAL_URL: checkout.PORTAL_URL }, profile: pro, label: '이용 범위·구독 관리', action: 'portal' });
  await check('no-portal', { billing: { ...checkout, PORTAL_URL: '' }, profile: pro, label: '플러스 이용 범위' });
  await check('expiry', { billing: checkout, profile: pro, label: '이용 범위·구독 관리', action: 'recheck' });
  await check('expiry-open', { billing: { PORTAL_URL: checkout.PORTAL_URL }, profile: pro, label: '이용 범위·구독 관리' });
  await check('undated', { billing: checkout, profile: { plan: 'pro' }, label: '플러스·구독 관리', action: 'portal' });
  await check('delayed', { billing: checkout, profile: { plan: 'pro', pro_until: '2020-01-01' }, label: '무료·플러스 비교', action: 'recheck' });
  await check('legacy', { kind: '', label: '무료 이용 범위' });
  await check('academy', { kind: 'academy', billing: checkout, profile: pro });
  await check('guest', { kind: 'guest', billing: checkout });
  assert.deepEqual(errors, []);
  console.log('계정에서 이용 범위 확인 및 복귀, 14개 조건 통과');
} finally { await browser.close(); }
