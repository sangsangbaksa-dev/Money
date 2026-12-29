// 가상 계정 한 명의 무료 시험과 구독 전환을 재현합니다. 실제 계정·결제·AI 요청은 보내지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buffer } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { FAKE } from './fake-account.mjs';
import { fillCandidate } from './candidate-fixture.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const site = 'https://membership.test';
const config = {
  SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_ANON_KEY: 'test',
  PRICE_LABEL: '모의 월 요금', CHECKOUT_URL: 'https://checkout.test/start', PORTAL_URL: 'https://portal.test/manage',
};
const client = FAKE.replace('maybeSingle: async () => ({ data: null, error: null })',
  "maybeSingle: async () => t === 'profiles' ? window.readTestPlan() : { data: null, error: null }");
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const context = await browser.newContext({ timezoneId: 'Asia/Seoul', serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [], unexpected = [];
  const freePlan = { data: { plan: 'free', pro_until: null } };
  const unavailable = { error: { message: '가상 네트워크 오류' } };
  let reply = freePlan, profileReads = 0;
  await context.exposeFunction('readTestPlan', () => { profileReads++; return reply; });
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.hostname === 'esm.sh') return route.fulfill({
      contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: client,
    });
    // 로그아웃 뒤 가입 화면은 간편 로그인 제공 목록을 확인합니다.
    if (u.href === config.SUPABASE_URL + '/auth/v1/settings' && route.request().method() === 'GET') {
      return route.fulfill({ headers: { 'access-control-allow-origin': site }, json: { external: {} } });
    }
    if (['checkout.test', 'portal.test', 'fake.supabase.co'].includes(u.hostname) || u.pathname.startsWith('/api/')) {
      unexpected.push(u.hostname);
      return route.abort();
    }
    if (u.origin !== site) return route.abort();
    if (u.pathname === '/js/config.js') return route.fulfill({
      contentType: 'text/javascript', body: 'export const CONFIG = ' + JSON.stringify(config),
    });
    const file = u.pathname === '/' ? '/index.html' : u.pathname;
    return route.fulfill({ path: fileURLToPath(new URL('../public' + file, import.meta.url)) }).catch(() => route.abort());
  });
  await context.addInitScript(() => {
    if (sessionStorage.seeded) return;
    const user = { id: 'student', email: 'sample@example.test', user_metadata: { kind: 'student', name: '가상학생' } };
    localStorage.setItem('fake.user', JSON.stringify(user));
    localStorage.setItem('sb-fake-auth-token', JSON.stringify({ user }));
    sessionStorage.seeded = '1';
  });
  await context.route('**/js/services/ai-notice.js', r => r.fulfill({ contentType:'text/javascript', body:'export const aiNotice = { confirm: async () => true };' }));
  const p = await context.newPage();
  p.on('pageerror', e => errors.push(e.message));
  const noon = Date.parse('2026-12-28T12:00:00+09:00'), end = noon + 3600e3;
  const pro = until => ({ data: { plan: 'pro', pro_until: new Date(until).toISOString() } });
  await p.clock.setFixedTime(new Date(noon));
  const go = async view => {
    await p.evaluate(async view => (await import('/js/core/router.js')).go(view), view);
    await p.waitForSelector('body[data-view="' + view + '"] #app > *');
  };
  const state = () => p.evaluate(async () => {
    const ai = await import('/js/services/ai.js');
    return [ai.plusState(), ai.aiCap(), ai.aiLeft()];
  });
  const refresh = () => p.evaluate(async () => (await import('/js/lib/account.js')).refreshProfile());
  const records = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.records')));
  const review = async () => {
    await go('notes');
    // 채점한 당일은 다음 복습일 전이므로 미해결 탭에서 방금 틀린 문제를 확인합니다.
    await p.click('[data-st="open"]');
    await p.waitForSelector('.note');
  };
  const sales = p.locator('#app :is(#buy,#paid,#portal,[data-go="plus"],[data-plusk])');
  await p.goto(site + '/#plus');
  await p.waitForSelector('#buy');
  assert.deepEqual(await state(), ['free', 10, 10]);

  // 판매 설정이 모두 있어도 무료 학생은 시험·답안 복구·채점·오답·인쇄를 이용할 수 있습니다.
  await go('setup');
  await p.evaluate(async () => (await import('/js/exam/session.js')).startRun('suneung', {
    sys: 'y28', scope: 'one', subject: 'kor', korC: 0, prep: '0', omr: 'digital', noise: 'off', voice: 'off', events: 'off',
  }));
  const bubble = '#omr .r .b[data-q="1"][data-v="2"]';
  await p.click(bubble);
  assert.equal(await sales.count(), 0, '시험 중 구독 안내');
  await p.reload();
  await p.waitForSelector(bubble + '.on');
  assert.equal(await sales.count(), 0, '응시 복구 중 구독 안내');
  await fillCandidate(p);
  await p.click('#submit');
  await p.click('.dlg [data-a="1"]');
  await p.fill('#paste', '1'.repeat(45));
  await p.click('#grade-btn');
  await p.waitForSelector('.scorebig');
  await p.click('#next');
  const graded = await records();
  assert.equal(graded.length, 1);
  assert.ok(graded[0].wrong.some(w => w.q === 1));
  assert.doesNotMatch(JSON.stringify(graded), /가상수험생|가상 필적확인 문구|12345618/);
  await review();
  await go('print');
  await p.waitForSelector('[data-pk=kor]');
  await go('plus');
  const link = new URL(await p.getAttribute('#buy', 'href'));
  assert.equal(link.origin, 'https://checkout.test');
  assert.deepEqual([...link.searchParams], [['client_reference_id', 'student']]);
  assert.doesNotMatch(decodeURIComponent(link.search), /sample@example\.test|가상수험생|가상학생|가상 필적확인 문구|12345618|국어/);
  // 설정에 남은 일반·고정 이메일과 중복값도 지우고, 결제에 필요한 기존 옵션과 참조값은 유지합니다.
  const preset = await p.evaluate(async () => {
    const { CONFIG } = await import('/js/config.js');
    const { checkoutUrl } = await import('/js/lib/account.js');
    const base = CONFIG.CHECKOUT_URL;
    try {
      CONFIG.CHECKOUT_URL += '?locale=ko&prefilled_email=a%40example.test&client_reference_id=default'
        + '&locked_prefilled_email=b%40example.test&prefilled_email=c%40example.test&source=trial#review';
      return checkoutUrl();
    } finally {
      CONFIG.CHECKOUT_URL = base;
    }
  });
  const options = new URL(preset);
  assert.equal(options.hash, '#review');
  assert.deepEqual([...options.searchParams].sort(), [['client_reference_id', 'student'], ['locale', 'ko'], ['source', 'trial']]);

  // 실제 결제 창은 열지 않습니다. 1.2초가 지나도 복귀 전에는 중복으로 열리지 않아야 합니다.
  await p.evaluate(() => {
    const link = document.querySelector('#buy');
    window.testLaunches = 0;
    link.addEventListener('click', e => { if (!e.defaultPrevented) window.testLaunches++; e.preventDefault(); });
    link.click();
  });
  await p.clock.setFixedTime(new Date(noon + 2000));
  assert.equal(await p.evaluate(() => {
    document.querySelector('#buy').click();
    window.dispatchEvent(new Event('focus'));
    return window.testLaunches;
  }), 1);
  const held = async () => {
    await p.waitForSelector('#notPaid:not([disabled])');
    assert.equal(await p.locator('#buy,#portal').count(), 0);
    assert.match(await p.innerText('.plan [role=status]'), /다시 결제하지/);
  };
  await held();
  assert.deepEqual(await p.evaluate(() => [sessionStorage.getItem('ss.checkoutWait'), localStorage.getItem('ss.checkoutWait')]), ['1', null]);
  await p.reload();
  await held();
  await go('account');
  await go('plus');
  await held();
  reply = unavailable;
  await p.click('#paid');
  await held();
  reply = freePlan;
  await p.click('#notPaid');
  await p.waitForSelector('#buy');
  await p.clock.setFixedTime(new Date(noon));

  // 다른 탭에서 구독을 확인하면 먼저 열어 둔 탭의 구매 링크도 닫습니다.
  const other = await context.newPage();
  other.on('pageerror', e => errors.push(e.message));
  await other.clock.setFixedTime(new Date(noon));
  await other.goto(site + '/#plus');
  await other.waitForSelector('#buy');
  reply = pro(end);
  await other.click('#paid');
  await other.waitForSelector('#portal');
  await p.bringToFront();
  await p.waitForSelector('#portal');
  assert.equal(await p.locator('#buy').count(), 0);
  reply = freePlan;
  await other.evaluate(async () => (await import('/js/lib/account.js')).refreshProfile());
  await other.close();
  await p.waitForSelector('#paid');
  assert.equal(await p.locator('#buy').count(), 0);
  await p.click('#paid');
  await p.waitForSelector('#buy');

  // 만료 시각은 포함하지 않습니다. 구독이 바뀌어도 같은 날 사용한 횟수는 유지합니다.
  await p.evaluate(async () => {
    const { store } = await import('/js/core/store.js');
    store.set('aiUse', { d: '2026-12-28', n: 4 });
  });
  reply = pro(noon);
  assert.equal(await refresh(), false);
  assert.deepEqual(await state(), ['free', 10, 6]);
  reply = pro(end);
  await p.click('#paid');
  await p.waitForSelector('#portal');
  assert.equal(await p.getAttribute('#portal', 'href'), config.PORTAL_URL);
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('md.proCache'))), pro(end).data);
  assert.deepEqual(await state(), ['pro', 40, 36]);
  await go('report');
  await p.waitForSelector('#rpprint');
  assert.equal(await p.locator('.rpgate').count(), 0);
  await go('st-report');
  assert.equal(await p.locator('[data-plusk="weekly"]').count(), 0);

  // 일시적인 조회 오류로 기간 안의 구독을 잃거나, 만료 시 기록을 잃으면 안 됩니다.
  reply = unavailable;
  assert.equal(await refresh(), true);
  await go('plus');
  await p.reload();
  await p.waitForSelector('#portal');
  assert.deepEqual(await state(), ['pro', 40, 36], '기한 안에 다시 연 앱은 최근 확인한 이용 범위를 유지합니다.');
  assert.equal(await p.evaluate(async () => (await import('/js/lib/account.js')).proUntil()), pro(end).data.pro_until);
  // 확인한 기한이 지나면 권한은 무료로 돌아가고, 갱신 여부를 모르는 동안은 새 결제를 권하지 않습니다.
  await p.clock.setFixedTime(new Date(end));
  await p.evaluate(() => window.dispatchEvent(new Event('focus')));
  const recheck = async () => {
    await p.waitForSelector('#paid:not([disabled])');
    assert.equal(await p.innerText('#paid'), '구독 다시 확인');
    assert.equal(await p.locator('#buy,#portal').count(), 0);
    assert.deepEqual(await state(), ['free', 10, 6]);
  };
  await recheck();
  await p.reload();
  await recheck();
  reply = pro(end);
  assert.equal(await refresh(), false);
  await go('plus');
  await recheck();
  reply = freePlan;
  await p.click('#paid');
  await p.waitForSelector('#buy');
  assert.deepEqual(await state(), ['free', 10, 6]);
  await go('records');
  await p.waitForSelector('details.rec');
  await review();
  assert.deepEqual(await records(), graded);
  reply = pro(end + 86400e3);
  await go('plus');
  await p.click('#paid');
  await p.waitForSelector('#portal');
  await p.reload();
  await p.waitForSelector('#portal');
  assert.deepEqual(await state(), ['pro', 40, 36]);
  assert.deepEqual(await records(), graded);

  // 새 구독 확인 뒤에 도착한 이전 무료 응답은 구매를 다시 열거나 기한을 지우면 안 됩니다.
  const result = await p.evaluate(async next => {
    const acct = await import('/js/lib/account.js'), read = window.readTestPlan;
    try {
      let release;
      window.readTestPlan = () => new Promise(ok => { release = ok; });
      const previous = acct.refreshProfile();
      window.readTestPlan = async () => next;
      await acct.refreshProfile();
      release({ data: { plan: 'free', pro_until: null } });
      return [await previous, acct.proUntil(), acct.checkoutUrl()];
    } finally { window.readTestPlan = read; }
  }, reply);
  assert.deepEqual(result, [true, reply.data.pro_until, null]);
  reply = { data: null, error: null };
  assert.equal(await refresh(), false, '정상 조회한 빈 프로필에 이전 구독이 남지 않아야 합니다.');
  await go('plus');
  await recheck();
  reply = pro(end + 86400e3);
  await p.click('#paid');
  await p.waitForSelector('#portal');

  // 백업과 기기 간 동기화에는 학습 자료만 남기고 구독 상태와 사용량을 옮기지 않습니다.
  await go('lf-backup');
  const [download] = await Promise.all([p.waitForEvent('download'), p.click('#lfbExport')]);
  const backup = JSON.parse((await buffer(await download.createReadStream())).toString());
  assert.deepEqual(JSON.parse(backup.data['md.records']), graded);
  for (const k of ['owner', 'proCache', 'aiUse', 'aiCapHits', 'plusTrial', 'plusTrialUsed']) {
    assert.equal(Object.hasOwn(backup.data, 'md.' + k), false, '백업 제외 키 ' + k);
    assert.equal(await p.evaluate(async k => (await import('/js/lib/account.js')).isSyncKey(k), k), false);
  }
  assert.doesNotMatch(JSON.stringify(backup.data), /sample@example\.test|가상수험생|가상 필적확인 문구|12345618/);
  // 고정 응답만 사용합니다. 화면을 떠나지 않아도 두 안내와 입력 내용이 맞아야 합니다.
  const endpoint = site + '/api/ai', renewed = pro(end + 86400e3);
  const checkLeft = async left => {
    assert.equal(await p.innerText('.ptitle p'), '오늘 ' + left + '번 남음');
    const hint = left ? '오늘 ' + left + '번 남음' : '오늘 횟수를 모두 사용했습니다';
    assert.ok((await p.innerText('.aifollow small')).startsWith(hint));
  };
  reply = freePlan;
  await refresh();
  await go('ai');
  await p.evaluate(() => { window.MK_THINK_MS = 0; });
  await p.route(endpoint, route => route.fulfill({ json: { text: '가상 풀이' } }), { times: 1 });
  await p.fill('#askq', '가상 질문');
  await p.click('#aiask');
  await p.waitForSelector('.aifollow small');
  await checkLeft(5);
  await p.click('#aiask');
  await p.waitForSelector('#aiask:not([disabled])');
  await checkLeft(5); // 같은 답을 다시 보면 횟수를 쓰지 않습니다.

  const pending = [];
  await p.route(endpoint, async route => {
    const hold = pending.shift();
    assert.ok(hold, '예정하지 않은 요청이 없어야 합니다.');
    await route.fulfill(await hold);
  });
  const deferReply = async (button, result) => {
    let resume;
    pending.push(new Promise(ok => { resume = () => ok(result); }));
    await Promise.all([p.waitForRequest(endpoint), p.click(button)]);
    return async () => { resume(); await p.waitForSelector(button + ':not([disabled])'); };
  };
  const limitDuringChange = async (cap, next, left) => {
    const text = '이용 횟수 확인 ' + cap;
    await p.fill('#askq', text);
    const finish = await deferReply('#aiask', { status: 429, json: { reason: 'user', cap, error: '가상 한도' } });
    reply = next;
    await refresh();
    await finish();
    await checkLeft(left);
    assert.equal(await p.inputValue('#askq'), text);
    assert.equal(await p.locator('.dlg').count(), 0);
  };
  // 일반 한도보다 낮은 서버 한도는 같은 이용 기간에 적용하고, 갱신하면 실제 사용량만 이어받습니다.
  await limitDuringChange(6, freePlan, 0);
  assert.deepEqual(await state(), ['free', 6, 0]);
  await p.click('#aiask'); // 소진한 뒤에는 추가 요청이나 구독 권유를 보내지 않습니다.
  await p.waitForSelector('#aiask:not([disabled])');
  assert.equal(await p.locator('.dlg').count(), 0);
  // 결제 확인을 연달아 누른 뒤 다른 화면에서 질문을 쓰는 동안 구독이 활성화됩니다.
  await go('plus');
  const readsBefore = profileReads;
  let confirmPlan;
  reply = new Promise(ok => { confirmPlan = ok; });
  await p.evaluate(() => {
    window.planEvents = [];
    addEventListener('md-plan', e => window.planEvents.push(e.constructor === Event && !('detail' in e)));
  });
  await p.dblclick('#paid');
  await p.waitForSelector('#paid:disabled');
  await go('ai');
  await p.fill('#askq', '확인 중인 질문');
  await p.fill('.aifollow input', '이어 묻던 질문');
  await checkLeft(0);
  confirmPlan(renewed);
  await p.waitForFunction(() => document.querySelector('[data-ai-left]')?.textContent === '34');
  await checkLeft(34);
  assert.equal(await p.inputValue('#askq'), '확인 중인 질문');
  assert.equal(await p.inputValue('.aifollow input'), '이어 묻던 질문');
  assert.ok(await p.locator('.aifollow input').evaluate(el => el === document.activeElement));
  assert.equal(profileReads, readsBefore + 1, '중복 클릭해도 구독 상태는 한 번만 조회합니다.');
  assert.deepEqual(await p.evaluate(() => window.planEvents), [true], '내용 없는 이벤트 한 번으로 갱신합니다.');
  reply = renewed;
  assert.deepEqual(await state(), ['pro', 40, 34]);
  await limitDuringChange(10, renewed, 0);
  reply = pro(end + 2 * 86400e3);
  await refresh();
  assert.deepEqual(await state(), ['pro', 40, 30]);
  reply = freePlan;
  await refresh();
  // 마지막 한 건의 성공보다 다음 요청의 한도 안내가 먼저 와도 중복 집계하지 않습니다.
  await p.evaluate(() => localStorage.setItem('md.aiUse', JSON.stringify({ d: '2026-12-28', n: 9 })));
  await p.fill('.aifollow input', '가상 추가 질문');
  const finishLast = await deferReply('.aifollow button', { json: { text: '가상 마지막 풀이' } });
  await limitDuringChange(10, renewed, 30);
  await finishLast();
  await p.waitForSelector('.aifqa');
  await checkLeft(30);
  await limitDuringChange(40, freePlan, 0);
  reply = renewed;
  await refresh();
  assert.deepEqual(await state(), ['pro', 40, 0], '구독을 복원해도 이미 쓴 40회를 되돌리지 않습니다.');

  await p.evaluate(async () => (await import('/js/lib/account.js')).signOut());
  assert.ok(await p.evaluate(async () => {
    const acct = await import('/js/lib/account.js');
    return !acct.currentUser() && !acct.isPro() && !acct.checkoutUrl() && !localStorage.getItem('md.proCache') && !localStorage.getItem('md.aiUse');
  }), '로그아웃 뒤에는 이전 구독, 사용 횟수와 결제 링크가 남지 않아야 합니다.');
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  console.log('MEMBERSHIP OK · 무료 응시·복원·채점, 결제 링크 최소화·중복 방지, 탭 간 구독 확인·오류·만료·갱신, 기록·백업·잔여 횟수 및 로그아웃');
} finally {
  await browser.close();
}
