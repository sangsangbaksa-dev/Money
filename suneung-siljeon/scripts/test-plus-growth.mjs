// 결제·계정 서버에 연결하지 않고 실제 앱에서 이용 범위와 구독 복귀를 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { FAKE } from './fake-account.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch(), base = 'https://practice.test', errors = [];
const fixture = FAKE.replace('maybeSingle: async () => ({ data: null, error: null })', `maybeSingle: async () => {
  window.checks = (window.checks || 0) + 1;
  if (window.defer) await new Promise(resolve => window.resumeCheck = resolve);
  return { data: { plan: window.plan || 'free' } };
}`);
try {
  const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'esm.sh') return route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fixture });
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: "export const CONFIG = { SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_ANON_KEY: 'test' };" });
    const file = url.pathname === '/' ? '/index.html' : url.pathname;
    await route.fulfill({ path: fileURLToPath(new URL('../public' + file, import.meta.url)) }).catch(() => route.abort());
  });
  await context.addInitScript(() => {
    const user = { id: 'student', user_metadata: { kind: 'student' } };
    localStorage.setItem('fake.user', JSON.stringify(user));
    localStorage.setItem('sb-fake-auth-token', JSON.stringify({ user }));
  });
  const p = await context.newPage();
  p.on('pageerror', e => errors.push(e.message));
  const open = (config = {}, data = {}) => p.evaluate(async ({ config, data }) => {
    const { CONFIG } = await import('./js/config.js');
    Object.assign(CONFIG, config);
    for (const [key, value] of Object.entries(data)) localStorage.setItem('md.' + key, JSON.stringify(value));
    (await import('./js/core/router.js')).go('plus');
  }, { config, data });
  const layout = async state => {
    for (const width of [195, 360, 768, 1280]) for (const colorScheme of ['light', 'dark']) {
      await p.setViewportSize({ width, height: 850 });
      await p.emulateMedia({ colorScheme });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('.plan .btn')].every(b => b.offsetHeight >= 44 && b.scrollWidth <= b.clientWidth + 1)), true, `${state} ${width} ${colorScheme}`);
      if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}/plus-${state}-${width}-${colorScheme}.png`, fullPage: true });
    }
  };
  await p.goto(base + '/#account');
  await p.click('#app [data-go=plus]');
  await p.waitForSelector('.plan');
  assert.equal(await p.locator('#buy,#paid,#portal').count(), 0);
  assert.equal(await p.locator('.plan .pri').getAttribute('data-go'), 'setup');
  await layout('open');
  await p.click('.plan .pri');
  await p.waitForSelector('body[data-view=setup]');

  const now = new Date(2026, 11, 27, 12);
  await p.clock.setFixedTime(now);
  const d = await p.evaluate(() => new Date().toLocaleDateString('sv'));
  const test = { id: 'a', subject: '국어', date: d, score: 80, max: 100 };
  await open({}, { records: [test, { ...test, id: 'b' }, { ...test, id: 'c', score: null }], statSkip: { b: true }, aiUse: { d, n: 3 } });
  const plan = p.locator('.plan');
  assert.match(await plan.innerText(), /시험 1회/);
  assert.match(await plan.innerText(), /오늘 7회/);
  await p.click('.plan [data-go=report]');
  await p.waitForSelector('#rpprint');
  await open({}, { aiUse: { d, n: 10 } });
  assert.equal(await plan.locator('[data-go=ai]').count(), 0);
  await p.clock.setFixedTime(new Date(+now + 864e5));
  await p.evaluate(() => window.dispatchEvent(new Event('focus')));
  await p.waitForSelector('.plan [data-go=ai]');
  await p.clock.setFixedTime(now);
  await p.click('.plan [data-go=ai]');
  await p.waitForSelector('body[data-view=ai]');
  await open();
  await p.click('.plan [data-go=st-report]');
  await p.waitForSelector('body[data-view=st-report]');
  await open({ CHECKOUT_URL: '잘못된 주소' });
  assert.equal(await p.locator('#buy').count(), 0);
  const checkout = { CHECKOUT_URL: 'https://pay.test/subscription', PORTAL_URL: 'https://pay.test/manage', PRICE_LABEL: '월 구독 <테스트>' };
  const access = () => p.evaluate(async () => {
    const account = await import('./js/lib/account.js'), ai = await import('./js/services/ai.js');
    return [ai.plusState(), ai.isPlus(), ai.aiCap(), account.hasCheckout(), account.checkoutUrl()];
  });
  // 결제 준비가 덜 된 동안 PDF와 주간 비교는 열어 두되 실전쌤의 무료 한도는 유지합니다.
  const badUrls = [undefined, '', 'http://pay.test/path', '잘못된 주소', 'https://', 'https:///pay.test', 'https://pay.test/a b'];
  for (const [key, values] of [['PRICE_LABEL', [undefined, '', '  \t ', 100]], ['CHECKOUT_URL', badUrls], ['PORTAL_URL', badUrls]]) {
    for (const value of values) {
      await open({ ...checkout, [key]: value });
      assert.deepEqual(await access(), ['open', true, 10, false, null], key + ' 설정 오류');
      assert.equal(await plan.locator('#buy,#paid,#portal').count(), 0);
      assert.equal(await plan.locator('[data-go=report],[data-go=st-report]').count(), 2);
    }
  }
  await p.click('.plan [data-go=report]');
  await p.waitForSelector('#rpprint.pri');
  await open(checkout);
  // 결과 화면에는 실제로 질문 한도가 늘어날 때만 현재 요금과 무료 기능을 나란히 표시합니다.
  const resultOffer = async (n, size, overrides = {}) => p.evaluate(async ({ n, size, test, overrides }) => {
    const { resultView } = await import('./js/exam/score.js');
    const { S } = await import('./js/core/state.js');
    const { go } = await import('./js/core/router.js');
    const acct = await import('./js/lib/account.js');
    go('records');
    const rec = { ...test, type: 'suneung', used: 1300, title: '국어', total: 45, right: 44, wrong: [{ q: 3, a: '2', k: '3' }] };
    const rows = Array.from({ length: size }, (_, i) => ({ ...rec, id: String(i+1), score: overrides.invalid && i === 0 ? null : rec.score }));
    localStorage.setItem('md.records', JSON.stringify(rows));
    localStorage.setItem('md.aiUse', JSON.stringify({ d: test.date, n, ...overrides.quota }));
    acct.holdCheckout(!!overrides.wait);
    const before = S.run;
    try {
      if (overrides.next) S.run = { done: [{ saved: false }] };
      resultView(overrides.allCorrect ? { ...rec, wrong: [], right: 45 } : rec);
      return document.querySelector('#rplus')?.textContent ?? '';
    } finally { S.run = before; }
  }, { n, size, test, overrides });
  assert.equal(await resultOffer(2, 2), '');
  assert.equal(await resultOffer(0, 3, { invalid: true }), '');
  assert.equal(await resultOffer(40, 3), '');
  assert.equal(await resultOffer(5, 3, { quota: { cap: 5, forPlan: 'free' } }), '');
  assert.equal(await resultOffer(10, 3, { next: true }), '');
  assert.equal(await resultOffer(10, 3, { allCorrect: true }), '');
  assert.equal(await resultOffer(10, 3, { wait: true }), '');
  assert.match(await resultOffer(10, 1), /무료는 하루 10회.*플러스는 하루 40회.*복습은 계속 무료/s);
  assert.match(await resultOffer(3, 3), /월 구독 <테스트>/);
  assert.equal(await p.locator('#rplus a').count(), 0);
  await p.click('#rplusx');
  assert.equal(await resultOffer(10, 3), '');
  await p.evaluate(() => { localStorage.removeItem('md.resPlusHide'); });
  await open(checkout, { plusAsk: { k: 'weekly', at: +now + 864e5 } });
  assert.equal(await plan.locator('.now').count(), 0);
  await open({}, { plusAsk: { k: 'report', at: +now } });
  assert.match(await plan.locator('.now').innerText(), /종합 성적/);
  assert.equal(new URL(await p.getAttribute('#buy', 'href')).searchParams.get('client_reference_id'), 'student');
  assert.match(await p.innerText('#buy'), /<테스트>/);
  await layout('free');
  // 실제 창은 열지 않고, 연결이 끊긴 첫 클릭이 결제 대기로 기록되지 않는지만 확인합니다.
  await context.setOffline(true);
  await p.waitForFunction(() => !navigator.onLine);
  const warning = await p.evaluate(() => {
    const buy = document.querySelector('#buy');
    let blocked = false;
    buy.addEventListener('click', e => { blocked = e.defaultPrevented; e.preventDefault(); }, { once: true });
    buy.focus();
    buy.click();
    return [blocked, sessionStorage.getItem('ss.checkoutWait'), document.activeElement.id];
  });
  assert.deepEqual(warning, [true, null, 'buy']);
  assert.equal(await p.evaluate(() => {
    const buy = document.querySelector('#buy');
    buy.addEventListener('click', e => e.preventDefault(), { once: true });
    buy.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 }));
    return sessionStorage.getItem('ss.checkoutWait');
  }), null, '오프라인에서 빠른 두 번 누르기는 결제 대기로 기록하지 않습니다.');
  assert.match(await p.locator('.plan [role=status]').innerText(), /결제창을 열지 않았습니다/);
  await context.setOffline(false);
  await p.waitForFunction(() => navigator.onLine && !document.querySelector('.plan [role=status]').textContent.includes('오프라인'));
  assert.equal(await p.evaluate(() => document.activeElement.id), 'buy');
  assert.equal(await p.evaluate(() => {
    const owner = localStorage.getItem('md.owner'), buy = document.querySelector('#buy');
    localStorage.setItem('md.owner', '"other"');
    let blocked = false;
    buy.addEventListener('click', e => { blocked = e.defaultPrevented; e.preventDefault(); }, { once: true });
    buy.click();
    localStorage.setItem('md.owner', owner);
    return blocked;
  }), true);
  await p.click('#paid');
  await p.waitForFunction(() => document.querySelector('.plan [role=status]')?.textContent.includes('다시 결제하지'));
  // 결제를 완료하지 않고 돌아와도 학생이 확인할 때까지 구매를 다시 제안하지 않습니다.
  await p.evaluate(() => {
    const link = document.querySelector('#buy');
    link.addEventListener('click', e => e.preventDefault(), { once: true });
    link.click();
    window.dispatchEvent(new Event('focus'));
  });
  await p.waitForSelector('#notPaid');
  assert.equal(await p.locator('#buy').count(), 0);
  await layout('waiting');
  await p.click('#notPaid');
  await p.waitForSelector('#buy');
  // 결제 페이지를 열지 않고 복귀 이벤트만 재현합니다.
  const { before, launches } = await p.evaluate(() => {
    window.defer = true;
    const button = document.querySelector('#buy'), before = window.checks;
    let launches = 0;
    button.addEventListener('click', e => { if (!e.defaultPrevented) launches++; e.preventDefault(); });
    button.click(); button.click();
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    document.querySelector('#paid').click();
    button.click();
    return { before, launches };
  });
  assert.equal(launches, 1);
  assert.equal(await p.isDisabled('#paid'), true);
  await p.waitForFunction(() => !!window.resumeCheck);
  assert.equal(await p.evaluate(() => window.checks), before + 1);
  await p.evaluate(async () => (await import('./js/core/router.js')).render('plus'));
  assert.equal(await p.isDisabled('#paid'), true, '동기화로 화면을 갱신해도 결제 확인은 유지');
  await p.evaluate(() => { window.plan = 'pro'; window.resumeCheck(); });
  await p.waitForSelector('#portal');
  assert.equal(await p.locator('#buy').count(), 0);
  assert.equal(await p.locator('.plan .pri').getAttribute('data-go'), 'report');
  assert.match(await plan.innerText(), /오늘 30회/);
  await layout('pro');
  // 신규 판매를 중지해도 기존 구독자는 관리할 수 있고, 관리 주소 오류로 권한이 사라지지 않습니다.
  await open({ CHECKOUT_URL: '', PRICE_LABEL: '' });
  assert.deepEqual(await access(), ['pro', true, 40, false, null]);
  assert.equal(await p.getAttribute('#portal', 'href'), checkout.PORTAL_URL);
  for (const value of badUrls) {
    await open({ ...checkout, PORTAL_URL: value });
    assert.deepEqual(await access(), ['pro', true, 40, false, null]);
    assert.equal(await plan.locator('#buy,#paid,#portal').count(), 0);
    assert.match(await plan.innerText(), /구독 관리 페이지를 열 수 없습니다/);
  }
  await open(checkout);
  await p.click('.plan .pri');
  await p.waitForSelector('#rpprint.pri');
  await open();
  await p.evaluate(() => {
    window.defer = false;
    window.plan = 'free';
    const portal = document.querySelector('#portal');
    portal.addEventListener('click', e => e.preventDefault());
    portal.click();
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.waitForSelector('#buy');
  await p.evaluate(() => { window.defer = true; window.resumeCheck = null; });
  await p.click('#paid');
  await p.waitForFunction(() => !!window.resumeCheck);
  await p.click('.planaca [data-go=account]');
  await p.evaluate(() => { window.plan = 'pro'; window.resumeCheck(); });
  await p.waitForSelector('body[data-view=account] #logout');
  assert.equal(await p.locator('.plan').count(), 0);
  assert.deepEqual(errors, []);
  console.log('PLUS OK · 무료 이용, 기록 범위, 남은 횟수, 부분 설정, 결제 복귀, 중복 확인 방지, 구독 관리 및 32개 화면');
} finally { await browser.close(); }
