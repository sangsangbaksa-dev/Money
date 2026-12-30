// 가입 전 학원 체험과 확대 화면을 검사합니다. 모든 요청은 로컬 파일로만 처리합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // 실제 가입 없이 학원용 가입 화면에서 멈춥니다.
  const headers = { 'Access-Control-Allow-Origin': base, 'Access-Control-Allow-Headers': 'apikey' };
  const js = body => ({ contentType: 'text/javascript', headers, body });
  await page.route('**/*', route => {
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

  const landing = base + '/academy.html', sample = page.locator('.hero a[href="/?demo=scan#acdemo"]');
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    for (const name of ['omr', 'sound', 'academy']) {
      await page.goto(base + '/' + name + '.html');
      for (const width of [180, 320, 360, 768, 1280]) {
        const height = width === 180 ? 390 : width < 700 ? 640 : 900;
        await page.setViewportSize({ width, height });
        const label = [name, width, colorScheme].join(' ');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, label);
        if (name !== 'academy') continue;
        assert.ok(await page.locator('.sheet').evaluate(el => el.scrollWidth <= el.clientWidth), label);
        if (width >= 320) {
          const box = await sample.boundingBox();
          assert.ok(box.height >= 44 && box.y + box.height <= height, label + ' 첫 화면에서 사진 채점 체험');
        }
      }
    }
  }

  const inView = el => el.evaluate(node => {
    const b = node.getBoundingClientRect();
    return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth;
  });
  const step = page.locator('#acscansave'), draft = () => page.evaluate(() => localStorage.getItem('md.acGradeDraft'));
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: width === 360 ? 760 : 900 });
    await page.goto(base + '/intro.html');
    await page.evaluate(() => localStorage.setItem('md.acGradeDraft', JSON.stringify({
      'other-exam': { at: Date.now(), rows: { student: ['12453', ''] }, scan: [] },
    })));
    const before = await draft();
    await page.click('.teacher');
    await sample.click();
    await page.waitForSelector('[data-demotab=scan][aria-pressed=true]');
    await page.waitForSelector('#acscansave');
    assert.deepEqual(await page.locator('.acscan>small').allTextContents(),
      ['확인할 내용 없음', '8번 흐림 · 15번 빈칸', '12번 두 개 이상']);
    assert.ok(await inView(page.locator('#acdemoback')), '처음부터 학원용 시작 가능');
    assert.ok(await inView(step), '스크롤 없이 확인할 문항으로 이동');
    assert.ok((await page.locator('.acrm').first().boundingBox()).width >= 44, '답안지 빼기 터치 폭');
    assert.equal(await draft(), before, '가상 답안지 판독 중 다른 반 초안 보존');
    if (width === 360) {
      const owner = page.locator('.acscan select').first();
      await owner.selectOption('demo-s3');
      await step.click();
      assert.ok(await owner.evaluate(el => document.activeElement === el), '학생을 중복 지정하면 선택 칸으로 이동');
      await owner.selectOption('demo-s1');
    }
    const peek = mode => page.getByRole('button', { name: '답안지 ' + mode + ', 예시 답안지 2' });
    assert.ok(await peek('보기').isVisible());
    await step.press('Enter');
    assert.ok(await peek('닫기').isVisible());
    await page.waitForSelector('.accheck');
    assert.equal(await page.locator('.accheck').count(), 2);
    await page.click('[data-set="8"][data-v="1"]');
    await page.click('[data-demotab=scan]');
    assert.equal(await page.locator('.acscan>small').nth(1).innerText(), '15번 빈칸', '같은 탭을 다시 눌러도 수정 유지');
    if (width === 360) {
      await page.click('[data-demotab=book]');
      assert.equal(await page.locator('.acdemo-summary').count(), 0, '확인 전 점수는 반영하지 않음');
      await page.click('[data-demotab=scan]');
      assert.equal(await page.locator('.acscan>small').nth(1).innerText(), '15번 빈칸', '탭을 옮겨도 수정한 문항 유지');
      await step.click();
    }
    await page.click('[data-set="15"][data-v="0"]');
    assert.equal(await step.innerText(), '다음 답안지 확인');
    await step.click();
    assert.ok(await inView(page.locator('[data-set="12"][data-v="0"]')));
    await page.click('[data-set="12"][data-v="0"]');
    assert.equal(await step.innerText(), '예시 성적표 보기');
    if (width === 360) await page.click('[data-demotab=book]');
    else await step.click();
    const score = page.locator('[data-graded="demo-s3"]');
    assert.match(await score.innerText(), /박지호 80점/);
    const book = page.getByRole('table', { name: '누적 성적표' });
    assert.ok(await book.isVisible());
    assert.equal(await book.locator('tfoot th:empty').count(), 0);
    assert.equal(await page.locator('.acbk tr:has([data-bkpr="demo-s3"]) td').nth(3).innerText(), '80');
    await score.click();
    assert.match(await page.locator('#acpr1').innerText(), /3주차 모의고사\s+80\/100/);
    await page.click('#acback');
    assert.ok(await score.evaluate(node => node === document.activeElement));
    if (width === 360) {
      await page.click('[data-demotab=scan]');
      await page.waitForSelector('#acscansave');
      assert.equal(await page.locator('.acscan.warn').count(), 0);
      await page.locator('.acrm').first().click();
      assert.ok(await peek('보기').isVisible(), '첫 장을 빼도 남은 답안지 번호는 유지');
      await page.getByRole('button', { name: '되돌리기' }).press('Enter');
      assert.equal(await page.locator('.acscan').count(), 3);
      assert.ok(await page.locator('.acrm').first().evaluate(el => el === document.activeElement));
      for (let n = 0; n < 3; n++) await page.locator('.acrm').first().click();
      assert.ok(await page.locator('#acdemoretry').evaluate(el => el === document.activeElement));
      assert.match(await page.locator('#acscanl').innerText(), /목록이 비었습니다/);
      await page.click('#acdemoretry');
      await page.waitForSelector('#acscansave');
      assert.equal(await page.getByRole('button', { name: '되돌리기' }).count(), 0, '다시 읽은 뒤 이전 알림을 닫음');
      assert.equal(await page.locator('.acscan.warn').count(), 2, '처음부터 다시 읽기는 원래의 두 답안지를 표시');
    }
    assert.equal(await draft(), before, '가상 답안지는 실제 채점 초안에 저장하지 않음');
    await page.click('#acback');
    await page.waitForURL(landing);
  }
  for (const [label, tab] of [['반 성적표', 'book'], ['학부모 리포트', 'parent']]) {
    await page.locator('.hero').getByRole('link', { name: label }).click();
    await page.waitForSelector('[data-demotab=' + tab + '][aria-pressed=true]');
    const names = page.locator('[data-pr],[data-bkpr]');
    assert.equal(await page.locator('.acdemo-summary').count(), 0, '다시 들어오면 이전 체험 초기화');
    assert.ok(await inView(names.first()), '첫 학생이 화면 안에 표시');
    assert.equal(await page.locator('#acbkcsv,#acbkpr,#acprall,#acsms').count(), 0);
    await names.last().click();
    await page.waitForSelector('#acpr1');
    assert.ok(await inView(page.locator('#acback')), '상세 리포트 상단부터 표시');
    await page.click('#acback');
    assert.ok(await names.last().evaluate(node => node === document.activeElement), '돌아온 학생에 초점');
    if (tab === 'parent') {
      assert.ok(await page.getByRole('table', { name: '학부모 상담 순서' }).isVisible());
      const viewport = page.viewportSize(), title = page.locator('#app h1');
      await page.setViewportSize({ width: 195, height: 450 });
      // 실제 공유·클립보드 호출 없이 응답이 다른 학생 화면보다 늦는 순서를 만듭니다.
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'share', { value: () => new Promise(resolve => { window.endShare = resolve; }) });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => new Promise((_, reject) => { window.failCopy = reject; }) } });
      });
      await names.first().press('Enter');
      const current = await title.innerText();
      assert.ok(await title.evaluate(el => el === document.activeElement && el.scrollWidth <= el.clientWidth));
      assert.ok((await page.locator('#acback').boundingBox()).height >= 40);
      await page.locator('#acshare').press('Enter');
      await page.locator('#accopy').press('Enter');
      await page.locator('#acnext').press('Enter');
      await page.evaluate(() => { window.endShare(); window.failCopy(); });
      assert.equal(await page.locator('#acsentnow').innerText(), '', '앞 학생의 공유 표시가 넘어가지 않음');
      assert.notEqual(await title.innerText(), current);
      assert.ok(await title.evaluate(el => el === document.activeElement), '다음 학생 이름으로 초점 이동');
      const msg = page.getByRole('textbox', { name: '학부모에게 보낼 글' });
      assert.equal(await msg.getAttribute('aria-describedby'), 'acmsgb');
      const scores = page.getByRole('table', { name: '시험별 점수와 반 평균' });
      await scores.press('ArrowRight');
      await page.waitForFunction(() => document.querySelector('#acpr1 table').scrollLeft > 0);
      await page.setViewportSize(viewport);
      await page.click('#acdemoreturn');
      assert.ok(await names.first().evaluate(el => el === document.activeElement));
      assert.equal(await page.locator('tr:has(.acsent) [data-pr]').innerText(), await names.first().innerText());
      await names.last().click();
      assert.equal(await page.locator('#acnext').count(), 0);
      assert.ok(await page.locator('#acdemoback').isVisible(), '마지막 학생도 내 반 만들기 가능');
      await page.click('#acdemoback');
      await page.waitForSelector('#auth');
      await page.evaluate(() => { location.hash = 'acdemo'; });
      await page.click('[data-demotab=parent]');
      assert.equal(await page.locator('#acdemo .acsent').count(), 0, '새 체험에는 예전 공유 표시가 남지 않음');
    }
    await page.click('#acback');
    await page.waitForURL(landing);
  }
  // 가입 전에도 예시 성적표에서 실제 두 회를 골라 볼 수 있습니다.
  for (const [width, colorScheme] of [[360, 'light'],[1280, 'dark']]) {
    await page.setViewportSize({ width, height:850 });
    await page.emulateMedia({ colorScheme });
    await page.goto(landing);
    await page.locator('.hero a[href="/?demo=followup#acdemo"]').click();
    await page.locator('#acdemo > #acfollow[open] #acf-print').waitFor();
    assert.equal(await page.locator('[data-demotab=book]').getAttribute('aria-pressed'), 'true');
    assert.ok(await page.locator('#acf-first').evaluate(el => el.getBoundingClientRect().bottom < innerHeight));
    assert.equal(await page.locator('#acdemo > :first-child').getAttribute('id'), 'acfollow');
    const group = page.locator('#acfollow .acf-group').first();
    await group.locator('.acf-table').waitFor({ state:'visible', timeout:5000 });
    await group.locator('summary').click();
    assert.equal(await group.locator('.acf-table').isVisible(), false);
    await group.locator('summary').press('Enter');
    await group.locator('.acf-table').waitFor({ state:'visible', timeout:5000 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (process.env.SUNEUNG_SHOTS) await page.screenshot({ path: path.join(process.env.SUNEUNG_SHOTS,'demo-followup-'+width+'.png') });
    await page.selectOption('#acf-first', { index:1 });
    assert.ok(await page.locator('#acf-next option').count() > 0);
    await page.click('#acdemoback');
    await page.waitForSelector('#auth');
    assert.equal(await page.locator('#auth input[name=kind]:checked').inputValue(), 'academy');
    assert.equal(new URL(page.url()).searchParams.has('demo'), false);
  }
  await page.goto(landing);
  await sample.click();
  await page.click('#acdemoback');
  await page.waitForSelector('#auth');
  assert.equal(await page.locator('#auth input[name=kind]:checked').inputValue(), 'academy');
  assert.deepEqual(errors, []);
  console.log('ACADEMY ENTRY GROWTH OK');
} finally { await browser.close(); }
