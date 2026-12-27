// 학생의 이용 범위 화면. 가상 계정만 사용하고 결제·AI 요청은 보내지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { FAKE } from './fake-account.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const origin = 'https://student.test';
const fixture = FAKE.replace('maybeSingle: async () => ({ data: null, error: null })',
  'maybeSingle: async () => ({ data: window.testProfile || null, error: null })');
const errors = [];
try {
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 760 }, timezoneId: 'Asia/Seoul', serviceWorkers: 'block', reducedMotion: 'no-preference',
  });
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    const js = body => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body });
    if (u.hostname === 'esm.sh') return js(fixture);
    if (u.origin !== origin || u.pathname.startsWith('/api/')) {
      if (!['cdn.jsdelivr.net', 'fake.supabase.co'].includes(u.hostname)) errors.push(u.origin + u.pathname);
      return r.abort();
    }
    if (u.pathname === '/js/config.js') return js("export const CONFIG={ SUPABASE_URL:'https://fake.supabase.co', SUPABASE_ANON_KEY:'test' };");
    const path = u.pathname === '/' ? '/index.html' : u.pathname;
    return r.fulfill({ path: fileURLToPath(new URL('../public' + path, import.meta.url)) }).catch(() => r.abort());
  });
  await ctx.addInitScript(() => {
    const user = { id: 'student', user_metadata: { kind: 'student' } };
    localStorage.setItem('fake.user', JSON.stringify(user));
    localStorage.setItem('sb-fake-auth-token', JSON.stringify({ user }));
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  await p.clock.install({ time: new Date('2026-12-27T23:57:00+09:00') });
  await p.clock.pauseAt(new Date('2026-12-27T23:59:50+09:00'));
  await p.goto(origin + '/#account');
  await p.waitForSelector('#app [data-go=plus]', { state: 'attached' });
  const show = (data = {}, sub = false) => p.evaluate(async ({ data, sub }) => {
    if (sub) {
      const { CONFIG } = await import('./js/config.js');
      Object.assign(CONFIG, { CHECKOUT_URL: 'https://pay.test/buy', PORTAL_URL: 'https://pay.test/manage', PRICE_LABEL: '월 구독 <테스트>' });
      window.testProfile = { plan: 'pro', pro_until: new Date(Date.now() + 5000).toISOString() };
      await (await import('./js/lib/account.js')).refreshProfile();
    }
    for (const [k, v] of Object.entries(data)) localStorage.setItem('md.' + k, JSON.stringify(v));
    (await import('./js/core/router.js')).go('plus');
  }, { data, sub });
  const exam = { id: '국어1', date: '2026-12-20', subject: '국어', max: 100, score: 70 };
  const study = [{ date: '2026-12-20', sec: 7200 }, { date: '2026-12-21', sec: 3900 }, { date: '2026-12-27', sec: 600 }];
  const aiUse = { d: '2026-12-27', n: 3 };
  await show({ records: [exam], study, aiUse });
  const plan = p.locator('.plan');
  const motion = () => plan.evaluate(el => el.getAnimations({ subtree: true }).map(a => a.animationName));
  const main = () => plan.locator('.pri').getAttribute('data-go');
  assert.equal(await main(), 'report');
  assert.equal(await plan.locator('#buy, #paid, #portal').count(), 0);
  assert.match(await plan.innerText(), /이번 주 1시간 15분/);
  assert.match(await plan.innerText(), /오늘 7회/);
  assert.ok((await motion()).includes('planInk'), '첫 진입 시 답안지의 표시만 한 번 그립니다.');
  assert.equal(await plan.locator('.planart').getAttribute('aria-hidden'), 'true');
  const entry = () => p.locator('.planpage').evaluate(el => getComputedStyle(el).animationName);
  assert.equal(await entry(), 'planEnter');
  await p.clock.fastForward(1650);
  assert.equal(await p.locator('#app.enter').count(), 0);
  assert.equal(await entry(), 'none', '진입 효과가 끝나도 화면이 다시 깜박이지 않습니다.');
  await show();
  assert.deepEqual(await motion(), [], '화면을 다시 그릴 때 모션을 반복하지 않습니다.');

  const other = await ctx.newPage();
  await other.goto(origin + '/terms.html');
  await plan.locator('[data-go=ai]').focus();
  await other.evaluate(u => localStorage.setItem('md.aiUse', JSON.stringify(u)), { ...aiUse, n: 10 });
  await plan.getByText(/오늘 10회를 모두/).waitFor({ timeout: 5000 });
  assert.equal(await plan.locator('[data-go=ai]').count(), 0);
  assert.equal(await p.evaluate(() => document.activeElement.tagName), 'H1');
  await other.evaluate(() => localStorage.setItem('md.records', '[]'));
  await plan.locator('[data-go=setup]').waitFor({ timeout: 5000 });
  assert.equal(await entry(), 'none', '다른 탭에서 기록이 바뀌어도 깜박이지 않습니다.');
  assert.deepEqual(await motion(), []);
  await other.close();
  await show({ records: [exam], aiUse });

  await show({ statSkip: { '국어1': true }, study: [{ date: '2026-12-27', sec: -1 }] });
  assert.equal(await main(), 'records', '통계에서 뺀 시험을 미응시로 간주하지 않습니다.');
  assert.doesNotMatch(await plan.innerText(), /이번 주 0분|PDF 저장 가능/);
  await show({ records: [{ ...exam, score: null }] });
  assert.equal(await main(), 'records');
  await show({ records: [], study: [], aiUse: { ...aiUse, n: 10 } });
  assert.equal(await main(), 'setup');
  assert.equal(await plan.locator('[data-go=ai]').count(), 0);
  await p.clock.fastForward(11000);
  assert.match(await plan.innerText(), /오늘 10회 남음/, '탭을 그대로 둔 채 자정을 지나도 횟수가 바뀝니다.');
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.evaluate(async () => (await import('./js/core/router.js')).go('account'));
  await show({ records: [exam], study }, true);
  assert.deepEqual(await motion(), [], '동작 줄이기');
  assert.doesNotMatch(await plan.innerText(), /이번 주 1시간 15분/, '월요일에는 지난주 공부 시간을 합산하지 않습니다.');
  assert.equal(await plan.locator('#portal').count(), 1);
  await plan.locator('summary').focus();
  await p.keyboard.press('Enter');
  assert.equal(await plan.locator('details').evaluate(d => d.open), true);
  await show();
  assert.equal(await plan.locator('details').evaluate(d => d.open), true);
  assert.equal(await p.evaluate(() => document.activeElement.tagName), 'SUMMARY');
  await p.clock.fastForward(6000);
  assert.equal(await plan.locator('#portal').count(), 0, '이 화면에서도 구독 기한을 확인합니다.');
  assert.equal(await plan.locator('#buy').count(), 0, '만료 후 서버 확인 전에는 결제를 제안하지 않습니다.');
  assert.equal(await plan.locator('#paid').count(), 1);
  assert.equal(await plan.locator('#paid').innerText(), '구독 다시 확인');
  assert.notEqual(await p.evaluate(() => document.activeElement.id), 'portal');
  assert.notEqual(await p.evaluate(() => document.activeElement.id), 'buy', '결제 버튼으로 초점을 옮기지 않습니다.');
  for (const width of [195, 320, 360, 768, 1280]) {
    await p.setViewportSize({ width, height: width <= 360 ? 640 : 900 });
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.planpage a,.planpage button')].every(b => b.offsetHeight >= 44 && b.scrollWidth <= b.clientWidth + 1)), true, width + 'px');
  }
  // 이용 안내에서 시험 기록으로 옮긴 직후 과목을 골라도 전체 카드가 다시 움직이지 않습니다.
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await p.evaluate(async exam => {
    localStorage.setItem('md.records', JSON.stringify([exam, { ...exam, id: '수학1', subject: '수학' }]));
    (await import('./js/core/router.js')).go('records');
  }, exam);
  const names = () => p.locator('#app > *').evaluateAll(nodes => nodes.map(n => getComputedStyle(n).animationName));
  assert.ok((await names()).includes('mdRise'), '처음 도착할 때만 카드가 나타납니다.');
  await p.locator('#app [data-s][aria-pressed=false]').first().evaluate(b => b.click());
  assert.equal(await p.locator('#app.enter').count(), 1);
  assert.ok(!(await names()).includes('mdRise'), '과목만 바꾸면 즉시 보입니다.');
  await p.clock.fastForward(1650);
  assert.ok(!(await names()).includes('viewfade'), '진입 종료 후에도 깜박이지 않습니다.');
  assert.deepEqual(errors, []);
  console.log('STUDENT PLAN OK · 주간 기록, 통계 제외, 자정, 구독 만료, 초점 복원, 모션과 작은 화면');
} finally { await browser.close(); }
