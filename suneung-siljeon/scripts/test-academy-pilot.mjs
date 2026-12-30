// 가상 답안지, 시간 비교, 검토서까지. 가입·저장·외부 전송·실제 클립보드 사용 없이 검사합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // 실제 가입 없이 학원용 가입 화면에서 멈춥니다.
  const headers = { 'Access-Control-Allow-Origin': base, 'Access-Control-Allow-Headers': 'apikey' };
  const js = body => ({ contentType: 'text/javascript', headers, body });
  context.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  await context.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (!['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) {
      errors.push('체험 중 쓰기 요청 ' + route.request().method());
      return route.abort();
    }
    if (origin === 'https://fixture.invalid' && pathname === '/auth/v1/settings')
      return route.fulfill({ headers, json: { external: {} } });
    if (origin === 'https://esm.sh') return route.fulfill(js(`export const createClient = () => ({
      auth: { onAuthStateChange() {}, async getSession() { return { data: { session: null } }; } }
    });`));
    if (origin !== base) return route.abort();
    if (pathname === '/js/config.js') return route.fulfill(js("export const CONFIG = { SUPABASE_URL: 'https://fixture.invalid', SUPABASE_ANON_KEY: 'test' };"));
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }) : route.abort();
  });

  const landing = base + '/academy.html#time';
  const input = name => page.locator(`#grade-time [name=${name}]`);
  const answer = (name, value) => page.check(`#fit-form [name=${name}][value=${value}]`);
  const set = async values => {
    for (const [name, value] of Object.entries(values)) await input(name).fill(String(value));
  };
  const fit = () => page.locator('#fit-out').innerText(), diff = () => page.locator('#gt-diff').innerText();
  const report = page.locator('[data-review]'), clock = page.locator('[data-clock]');
  const copy = page.locator('[data-compare] button'), print = page.locator('[data-print]');
  const ready = async shown => {
    for (const target of [copy, print, page.locator('[data-summary]')]) assert.equal(await target.isVisible(), shown);
  };
  const viewport = width => page.setViewportSize({ width, height: width < 320 ? 390 : width < 700 ? 760 : 900 });
  const fits = async label => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, label);
    assert.deepEqual(await page.locator('#grade-time button:visible, .acsendrow .btn:visible').evaluateAll(nodes =>
      nodes.filter(n => n.getBoundingClientRect().height < 44).map(n => n.textContent)), [], label);
  };
  await page.addInitScript(() => {
    window.prints = window.copies = 0;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copies++; window.copied = text; } } });
    if (location.pathname === '/academy.html') {
      const sw = Object.assign(new EventTarget(), { getRegistration: async () => null });
      Object.defineProperty(navigator, 'serviceWorker', { value: sw });
      window.canUpdate = () => {
        let answer;
        sw.dispatchEvent(Object.assign(new Event('message'), {
          data: { type: 'md-update-ready' }, ports: [{ postMessage(value) { answer = value; } }]
        }));
        return answer;
      };
    }
    window.print = () => {
      window.prints++;
      if (window.blockPrint) throw new Error('인쇄 불가');
      window.dispatchEvent(new Event('beforeprint'));
    };
  });

  // 월 1회인 큰 반과 월 2회인 작은 반을 비교합니다. 횟수만으로 더 빠르다고 하지 않습니다.
  await viewport(360);
  await page.goto(landing);
  await ready(false);
  await answer('twice', 'n');
  await answer('printer', 'y');
  assert.match(await fit(), /^셋 다/);
  await answer('mc', 'y');
  assert.match(await fit(), /준비 시간/);
  assert.doesNotMatch(await fit(), /맞지 않습니다/);
  assert.equal(await input('exams').inputValue(), '4', '조건만 바꿀 때 작성 중인 숫자는 유지');
  await page.click('[data-once]');
  assert.equal(await input('exams').inputValue(), '1');
  assert.ok(await input('exams').evaluate(n => n === document.activeElement));
  await set({ check: 15, prep: 10 });
  await page.locator('.budget summary').click();
  await set({ hourly: 12000, expenses: 3000 });
  assert.match(await page.locator('[data-value]').innerText(), /16,000원 상당의 시간 가치/);
  await set({ expenses: 22000 });
  assert.match(await page.locator('[data-value]').innerText(), /3,000원 상당의 부담/);
  await set({ expenses: '' });
  assert.ok(await page.locator('[data-value]').isHidden());
  await page.locator('.budget summary').click();
  await ready(true);
  assert.equal(await page.locator('[data-photo]').innerText(), '25분');
  assert.match(await diff(), /1시간 35분 덜 걸립니다/);
  await copy.click();
  const first = await page.evaluate(() => window.copied);
  assert.match(first, /도입 검토서[\s\S]*60명 × 월 1회[\s\S]*예상 한 장 15초[\s\S]*시범 운영 중 무료/);
  assert.doesNotMatch(first, /실측|김민준|전화/);
  await page.click('#grade-time .try');
  await page.waitForSelector('#acscansave');
  await page.goBack();
  await page.waitForSelector('#grade-time');
  assert.match(await fit(), /준비 시간/);
  assert.equal(await page.locator('[data-out]').innerText(), '한 달 2시간');
  assert.match(await diff(), /1시간 35분 덜 걸립니다/);
  await ready(true);
  await answer('mc', 'n'); await answer('printer', 'n');
  assert.match(await fit(), /^지금은 맞지 않습니다.*서술형.*프린터/);
  await answer('twice', 'y'); await answer('mc', 'y'); await answer('printer', 'y');
  await set({ students: 4, exams: 2, minutes: 0.5, check: 30, prep: 5 });
  assert.match(await diff(), /10분 더 걸립니다/);
  await set({ prep: 0 }); assert.match(await diff(), /같습니다/);
  for (const [name, bad, good] of [['students', 5001, 4], ['exams', 0, 2], ['minutes', '', 0.5], ['prep', -1, 0]]) {
    await set({ [name]: bad }); await ready(false);
    assert.equal(await input(name).getAttribute('aria-invalid'), 'true');
    await set({ [name]: good }); await ready(true);
  }

  // 예상과 실측을 오가도 입력은 각각 남고 현재 방식만 계산합니다.
  await set({ students: 60, exams: 4, minutes: 2, prep: '' });
  await page.check('#grade-time [value=sample]');
  await ready(false);
  for (const seconds of [0, 2.9, 10801]) {
    await set({ seconds }); await ready(false);
    assert.equal(await input('seconds').getAttribute('aria-describedby'), 'gt-diff');
    assert.match(await diff(), /세 장 합계/);
  }
  // 15.5와 15.499999999999998이 같은 16분으로 보이고 비교·복사도 일치합니다.
  await set({ students: 1, exams: 5, minutes: 3.1, seconds: 504, prep: 0.3 });
  assert.equal(await page.locator('[data-hand]').innerText(), '16분');
  assert.equal(await page.locator('[data-photo]').innerText(), '16분');
  assert.match(await diff(), /같습니다/);
  await copy.click();
  assert.match(await page.evaluate(() => window.copied), /직접 채점 16분 · 사진 채점 16분/);
  await set({ students: 5, exams: 1, minutes: 0.5, seconds: 45, prep: 0 });
  assert.match(await diff(), /1분 덜 걸립니다.*각각 분 단위로 반올림/);
  await copy.click();
  assert.match(await page.evaluate(() => window.copied), /직접 채점 3분 · 사진 채점 1분[\s\S]*각각 분 단위로 반올림/);
  await set({ students: 60, exams: 4, minutes: 2, seconds: 101, prep: '' }); await ready(true);
  assert.match(await report.innerText(), /세 장 실측 101초 · 한 장 평균 약 33.7초 · 추가 준비 미입력으로 제외/);
  await page.check('#grade-time [value=estimate]');
  assert.match(await report.innerText(), /예상 한 장 30초/);
  await page.check('#grade-time [value=sample]');
  assert.equal(await input('seconds').inputValue(), '101');
  await page.evaluate(() => { window.fakeTime = Date.now(); Date.now = () => window.fakeTime; });
  const holdEnter = async target => {
    await target.focus();
    for (let n = 0; n < 3; n++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
  };
  await holdEnter(clock);
  assert.equal(await input('seconds').inputValue(), '101');
  await clock.press('Enter');
  assert.match(await diff(), /3초 이상/);
  await ready(false);
  assert.ok(await input('seconds').evaluate(n => n.readOnly));
  assert.equal(await page.locator('#grade-time .try').isVisible(), false, '측정 중 같은 탭에서 예시로 이동하지 않음');
  assert.equal(await page.evaluate(() => window.canUpdate()), false, '시간을 잴 때 새 버전 교체 보류');
  await page.click('[data-cancel]');
  assert.equal(await input('seconds').inputValue(), '101');
  assert.ok(await clock.evaluate(n => n === document.activeElement));
  assert.equal(await page.evaluate(() => window.canUpdate()), true, '취소한 뒤 새 버전 적용 가능');
  await ready(true);
  await clock.press('Space');
  await page.evaluate(() => { window.fakeTime += 90000; });
  await clock.press('Enter');
  assert.equal(+await input('seconds').inputValue(), 90);
  assert.equal(await page.evaluate(() => window.canUpdate()), true, '측정 완료 뒤 새 버전 적용 가능');
  assert.match(await diff(), /6시간 덜 걸립니다/);
  await set({ prep: 15 });
  const before = await page.evaluate(() => window.copies);
  await holdEnter(copy);
  assert.equal(await page.evaluate(() => window.copies), before + 1);
  const measured = await page.evaluate(() => window.copied);
  assert.match(measured, /세 장 실측 90초 · 한 장 평균 30초 · 추가 준비 시험당 15분/);
  assert.match(measured, /한 달 예상 · 직접 채점 8시간 · 사진 채점 3시간/);
  assert.match(measured, /직접 채점할 때보다 5시간 덜 걸립니다/);
  assert.doesNotMatch(measured, /우리 반|손채점/);
  assert.match(measured, /100% 배율[\s\S]*첫 장 촬영 직전/);
  assert.ok(measured.endsWith('https://suneungsiljeon.vercel.app/?demo=scan#acdemo'));
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    for (const width of [180, 320, 360, 768, 1280]) {
      await viewport(width);
      await fits('검토서 ' + colorScheme + ' ' + width);
    }
  }

  // 인쇄는 한 쪽에 비교 조건과 검토서만 담습니다. 인쇄를 막는 브라우저에서도 복사할 수 있습니다.
  await holdEnter(print);
  assert.equal(await page.evaluate(() => window.prints), 1);
  await page.emulateMedia({ media: 'print' });
  const paper = await page.locator('body').innerText();
  assert.match(paper, /도입 검토서[\s\S]*세 장 실측 90초[\s\S]*5시간 덜 걸립니다[\s\S]*무료[\s\S]*demo=scan/);
  assert.doesNotMatch(paper, /측정 시작|검토서 인쇄|우리 학원에 맞나요|예시 반 보기/);
  const pdf = (await page.pdf({ format: 'A4' })).toString('latin1');
  assert.equal((pdf.match(/\/Type\s*\/Page[^s]/g) || []).length, 1);
  await page.emulateMedia({ media: null });
  assert.ok(await page.locator('.hero').isVisible());
  await page.evaluate(() => { window.blockPrint = true; });
  await print.click();
  assert.equal(await page.locator('body.review-only').count(), 0);
  assert.ok(await page.locator('[data-print-help]').isVisible());
  await ready(true);

  // 초기화하거나 측정을 취소해도 전 검토서의 사본을 내보내지 않습니다.
  await clock.press('Space');
  await page.evaluate(() => { document.getElementById('grade-time').reset(); document.getElementById('fit-form').reset(); });
  assert.match(await fit(), /^셋 다/);
  assert.match(await diff(), /119초 이내/);
  assert.equal(await page.evaluate(() => window.canUpdate()), true);
  await ready(false);
  // 새 탭·직접 진입은 빈 비교로 열립니다. 값은 기존 탭에서만 복원합니다.
  const privateNumbers = async tab => {
    const places = await tab.evaluate(() => JSON.stringify([
      location.href, document.referrer, history.state, Object.entries(localStorage), Object.entries(sessionStorage),
      window.navigation?.entries().map(e => [e.url, e.getState()])
    ]));
    assert.doesNotMatch(places, /137\.29|27\.218|12233|97766/);
  };
  const complete = async width => {
    const step = page.locator('#acscansave');
    await step.waitFor();
    assert.equal(await page.locator('[data-demo-start]').count(), 0);
    await step.click();
    await page.click('[data-set="8"][data-v="1"]');
    await page.click('[data-set="15"][data-v="0"]');
    await step.click();
    await page.click('[data-set="12"][data-v="0"]');
    await step.click();
    await page.waitForSelector('.acdemo-summary');
    await fits('예시 결과 ' + width);
  };
  await viewport(360);
  const back = page.locator('.acnext a[href="academy.html#time"]');
  await page.check('#grade-time [value=sample]');
  await set({ students: 37, seconds: 137.29, prep: 27.218 });
  await ready(true);
  const [signup] = await Promise.all([context.waitForEvent('page'), page.click('[data-share] a[href="/#academy"]')]);
  await signup.waitForSelector('#auth');
  assert.equal(await signup.locator('#auth input[name=kind]:checked').inputValue(), 'academy');
  await privateNumbers(signup); await signup.close();
  await page.click('#grade-time .try');
  await complete(360);
  await privateNumbers(page);
  const [other] = await Promise.all([context.waitForEvent('page'), back.click({ modifiers: ['ControlOrMeta'] })]);
  await other.waitForURL(landing); await privateNumbers(other);
  assert.equal(await other.inputValue('[name=seconds]'), '');
  await other.close();
  await back.click(); await page.waitForURL(landing);
  await privateNumbers(page);
  assert.equal(await input('students').inputValue(), '37');
  assert.equal(await input('seconds').inputValue(), '137.29');
  assert.equal(await input('prep').inputValue(), '27.218');
  await ready(true);
  // 검토서를 만든 뒤 다른 입구를 통해 가상 반에 들러도 원래 탭에 결과가 남습니다.
  for (const [width, link] of [[320, '.hero a[href*="demo=scan"]'], [768, '#fit-out a'], [1280, '.steps a[href*="demo=scan"]'], [360, '.hero a[href*="demo=parent"]']]) {
    await viewport(width);
    for (const key of ['mc', 'twice', 'printer']) await answer(key, 'y');
    await page.click(link);
    if (link.includes('demo=parent')) await page.click('[data-demotab=scan]');
    await complete(width);
    await privateNumbers(page);
    await back.click();
    await page.waitForURL(landing);
    const title = page.locator('[data-review].ready h3:focus');
    await title.waitFor({ timeout: 5000 });
    assert.ok(await title.evaluate(h => h.getBoundingClientRect().top >= -1 && h.getBoundingClientRect().bottom <= innerHeight));
    assert.equal(await input('students').inputValue(), '37');
    assert.equal(await input('seconds').inputValue(), '137.29');
    assert.equal(await input('prep').inputValue(), '27.218');
    await privateNumbers(page);
    await ready(true);
  }
  // 재측정 중 예시로 이탈할 때 이번 측정은 버리고 직전에 비교하던 값과 비용을 유지한다.
  await page.click('.budget summary');
  await set({ hourly: 12233, expenses: 97766 });
  const priorReview = await report.innerText();
  const stillMeasured = async () => {
    assert.equal(await clock.innerText(), '측정 시작');
    assert.equal(await input('seconds').inputValue(), '137.29');
    assert.equal(await input('hourly').inputValue(), '12233');
    assert.equal(await input('expenses').inputValue(), '97766');
    assert.equal(await input('seconds').evaluate(n => n.readOnly), false);
    assert.equal(await page.evaluate(() => window.canUpdate()), true);
    await ready(true);
    assert.equal(await report.innerText(), priorReview);
    await privateNumbers(page);
  };
  await clock.click();
  await ready(false);
  const exampleLink = page.locator('.hero a[href*="demo=scan"]');
  await exampleLink.press('Enter');
  await complete(360);
  await privateNumbers(page);
  await back.click(); await page.waitForURL(landing);
  await page.locator('[data-review].ready h3:focus').waitFor({ timeout: 5000 });
  await stillMeasured();
  for (const options of [{ modifiers: ['ControlOrMeta'] }, { button: 'middle' }]) {
    await clock.click();
    await ready(false);
    const [demo] = await Promise.all([context.waitForEvent('page'), exampleLink.click(options)]);
    await demo.waitForSelector('#acscansave');
    await privateNumbers(demo);
    await demo.close();
    await stillMeasured();
  }
  // 실제 학원용 탭은 기존처럼 촬영·검수·저장 시간을 잴 수 있다.
  await clock.click();
  const [real] = await Promise.all([context.waitForEvent('page'), page.click('.watch a[href="/#academy"]')]);
  await real.waitForSelector('#auth');
  await privateNumbers(real);
  await real.close();
  assert.equal(await clock.innerText(), '측정 마치기');
  assert.equal(await page.evaluate(() => window.canUpdate()), false);
  await page.click('[data-cancel]');
  await stillMeasured();

  await set({ seconds: '' });
  await page.click('#grade-time .try');
  await complete(360);
  await back.click(); await page.waitForURL(landing);
  assert.equal(await input('students').inputValue(), '60', '미완성 값에서 복원을 추정하지 않음');
  assert.equal(await input('check').inputValue(), '', '가상 답안지 시간을 실측 시간으로 쓰지 않음');
  await ready(false);
  await viewport(1280);
  await page.goto(base + '/?demo=scan#acdemo');
  await complete(1280);
  await page.click('[data-demo-start]');
  await page.waitForSelector('#auth');
  assert.equal(await page.locator('#auth input[name=kind]:checked').inputValue(), 'academy');

  // 준비 시간을 모를 때와 실제로 0분인 경우를 구분한다. 금액을 보류해도 시간은 비교할 수 있다.
  await page.goto(landing);
  await page.click('.budget summary');
  await set({ students: 60, exams: 4, minutes: 2, check: 30, hourly: 15000, expenses: 80000 });
  const amount = page.locator('[data-value]'), caution = page.locator('[data-caution]');
  const noAmount = async reason => {
    await ready(true);
    assert.ok(await amount.isHidden());
    assert.ok(await caution.isVisible());
    assert.match(await caution.innerText(), reason);
    await copy.click();
    const saved = await page.evaluate(() => window.copied);
    assert.match(saved, reason);
    assert.match(saved, /비용 비교를 보류/);
    assert.doesNotMatch(saved, /원 상당|예상 비용 차이/);
  };
  await noAmount(/시험당 추가 준비 시간/);
  assert.equal(await input('prep').getAttribute('aria-describedby'), 'gt-caution');
  await set({ prep: 0 });
  assert.match(await amount.innerText(), /10,000원 상당의 시간 가치/);
  await set({ prep: 15 });
  assert.match(await amount.innerText(), /5,000원 상당의 부담/);
  await set({ expenses: 75000 });
  assert.match(await amount.innerText(), /예상 비용 차이가 없/);
  await set({ expenses: 0 });
  assert.match(await amount.innerText(), /75,000원 상당의 시간 가치/);
  for (const width of [320, 360, 768, 1280]) {
    await viewport(width);
    await fits('비용 입력 ' + width);
    assert.ok(await page.locator('.budget').evaluate(el =>
      Math.abs(el.getBoundingClientRect().width - el.closest('form').getBoundingClientRect().width) < 2));
    assert.ok((await input('expenses').boundingBox()).width >= 120);
  }
  await viewport(360);
  for (const invalid of ['', -1, 1.5, 100000001]) {
    await set({ expenses: invalid });
    await page.click('.budget summary');
    await noAmount(/월 추가 비용/);
    assert.equal(await input('expenses').getAttribute('aria-invalid'), 'true');
    await page.click('.budget summary');
  }
  await set({ expenses: 80000, hourly: '' });
  await noAmount(/시간당 인건비/);
  await set({ hourly: 15000 });
  await page.click('.budget summary');
  assert.ok(await caution.isHidden());

  // 검토서를 완성한 뒤 조건을 바꿔도 비용과 주의 사항이 화면·사본·인쇄물에 함께 반영된다.
  for (const key of ['mc', 'twice', 'printer']) await answer(key, 'n');
  await noAmount(/서술형.*프린터.*월 2회 미만.*월 4회/);
  assert.equal(await input('exams').inputValue(), '4');
  await print.click();
  await page.emulateMedia({ media: 'print' });
  const blocked = await page.locator('body').innerText();
  assert.match(blocked, /서술형.*프린터.*월 2회 미만.*비용 비교를 보류/);
  assert.doesNotMatch(blocked, /원 상당|예상 비용 차이/);
  const blockedPDF = (await page.pdf({ format: 'A4' })).toString('latin1');
  assert.equal((blockedPDF.match(/\/Type\s*\/Page[^s]/g) || []).length, 1);
  await page.emulateMedia({ media: null });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await answer('mc', 'y'); await answer('printer', 'y');
  await noAmount(/월 2회 미만/);
  await page.click('[data-once]');
  assert.ok(await caution.isHidden());
  assert.match(await amount.innerText(), /61,250원 상당의 부담/);
  await answer('twice', 'y');
  await noAmount(/월 2회 이상.*월 1회/);
  await set({ exams: 4 });
  assert.match(await amount.innerText(), /5,000원 상당의 부담/);
  await copy.click();
  assert.doesNotMatch(await page.evaluate(() => window.copied), /보류|지금은 맞지 않습니다/);
  assert.deepEqual(errors, []);
  console.log('ACADEMY PILOT OK');
} finally { await browser.close(); }
