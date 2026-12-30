// 학생에게 나눠 줄 번호표와 교사용 정답 대조표를 분리합니다. 예시 반에서는 저장하지 않습니다.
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
  await page.addInitScript(() => { window.calls = 0; window.print = () => window.calls++; });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(base + '/?demo=retake#acdemo');
  const panel = page.locator('#acrd'), preview = page.locator('#acrd-preview');
  const button = page.locator('#acrd-numbers'), paper = page.locator('.acrd-paper');
  const review = async () => {
    await panel.locator('summary').click();
    await page.click('#acrd-top');
    await preview.click();
  };
  const numbers = () => panel.locator('tbody tr').evaluateAll(rows => rows.map(tr => parseInt(tr.cells[1].textContent)));
  const print = async expected => {
    const before = await page.evaluate(() => window.calls);
    await button.click();
    await page.waitForFunction(n => window.calls === n + 1, before);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#app>.acpr').count(), 1);
    const pairs = await paper.locator('tbody tr').evaluateAll(rows => rows.map(tr => [...tr.cells].map(cell => +cell.textContent)));
    assert.deepEqual(pairs, expected.map((q, i) => [i + 1, q]));
    const visible = await page.locator('#app').innerText();
    assert.doesNotMatch(visible, /학생|김민준|성적|정답|점수|배점|학원|예시|개인|영어|빈칸|비공개|고2|대조|고유|010|9999/);
    assert.equal(await panel.isVisible(), false);
    const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
    const pages = [...pdf.matchAll(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/g)];
    assert.equal(pages.length, 1, '번호표 A4 한 쪽');
    assert.ok(Math.abs(+pages[0][1] - 595) < 2 && Math.abs(+pages[0][2] - 842) < 2);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    assert.equal(await page.locator('.acrd-paper,.acpr,body.acprinting').count(), 0);
  };

  await page.locator('#acdemo > #acrd[open]:first-child #acrd-list input').first().waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'acrd-source');
  assert.equal(await page.innerText('#acdemoback'), '내 반 만들기');
  assert.equal(await page.innerText('#acrd-source option:checked'), '영어 · 3주차 모의고사');
  assert.ok(await page.locator('#acrd-source').evaluate(el => el.getBoundingClientRect().bottom < innerHeight));
  assert.equal(await page.locator('#acrd-clear').isVisible(), false);
  assert.equal(await panel.locator('input:checked').count(), 0);
  assert.ok(await preview.isDisabled());
  assert.equal(await button.count(), 0);
  assert.equal(await page.evaluate(() => window.calls), 0);
  assert.equal(await page.locator('#acfollow[open]').count(), 0);
  await page.click('[data-demotab=book]');
  await page.locator('#acdemo > #acbk:first-child').waitFor();
  assert.equal(await panel.getAttribute('open'), null);
  await review();
  assert.equal(await panel.locator('#acrd-title,#acrd-day,#acrd-confirm,#acrd-save,#acrd-open').count(), 0);
  await page.click('[data-demotab=parent]');
  await page.click('[data-demotab=book]');
  assert.equal(await panel.getAttribute('open'), null);
  assert.equal(await page.evaluate(() => window.calls), 0);
  await page.reload();
  await page.locator('#acrd[open]').waitFor();
  enteringSignup = true;
  await page.click('#acdemoback');
  assert.equal(await page.evaluate(() => new URL(location.href).searchParams.has('demo')), false);
  await page.goto(base + '/?demo=book#acdemo');
  enteringSignup = false;
  await page.locator('#acdemo > #acbk:first-child').waitFor();
  assert.equal(await panel.getAttribute('open'), null);
  await review();
  assert.match(await panel.innerText(), /예시 반.*새 시험은 저장하지 않습니다/);
  assert.equal(await panel.locator('#acrd-title,#acrd-day,#acrd-confirm,#acrd-save,#acrd-open').count(), 0);
  const original = await numbers();
  assert.equal(original.length, 5);
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 920 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      assert.deepEqual(await panel.evaluate(el => [el, ...el.querySelectorAll('table,tr,td,th,p,button,summary')]
        .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1).map(x => x.tagName)), [], width + 'px');
    }
  }
  await print(original);
  await panel.locator('#acrd-list input:checked').first().uncheck();
  assert.equal(await button.count(), 0);
  await preview.click();
  assert.equal((await numbers()).length, 4);
  await print(await numbers());
  const calls = await page.evaluate(() => {
    document.querySelector('#acrd-numbers').click();
    document.querySelector('#acrd-clear').click();
    return window.calls;
  });
  await page.waitForSelector('body:not(.acprinting)');
  assert.equal(await page.evaluate(() => window.calls), calls, '문항을 바꾼 뒤 이전 번호표 인쇄 취소');
  await page.click('[data-demotab=parent]');
  await page.click('[data-demotab=book]');
  assert.equal(await button.count(), 0);
  assert.equal(await panel.count(), 1);

  const draw = n => page.evaluate(async n => {
    const { mountRetestDraft } = await import('/js/views/academy-retest-draft.js');
    const app = document.querySelector('#app');
    app.innerHTML = '<div id="base">원본 시험지와 개인 정보 9999</div>';
    const org = { id: 'org', name: '비공개 학원' }, cls = { id: 'cls', name: '고유 학급', org_id: 'org' };
    const st = [{ id: 's', name: '비공개 학생', parent_contact: '010-0000-9999' }];
    const exam = { id: 'x', title: '개인 입력 시험지', class_id: 'cls', org_id: 'org', subject: '영어',
      exam_date: '2026-11-07', n, choices: 5, answers: Array(n).fill(2), points: Array(n).fill(7), tags: Array(n).fill('고유 유형') };
    const loaded = { x: [{ roster_id: 's', answers: Array(n).fill(4) }] };
    const io = { exams: async () => [exam], saveExam: async row => {
      window.saves++;
      return { ...row, id: 'new' };
    } };
    window.saves = 0;
    mountRetestDraft({ anchor: document.querySelector('#base'), org, cls, st, exams: [exam], loaded, current: () => true, open: () => {} }, io);
  }, n);
  for (const n of [1, 25, 26, 50, 51, 75, 76, 100]) {
    await draw(n);
    await panel.locator('summary').click();
    await panel.locator('#acrd-list input').first().waitFor();
    await panel.locator('#acrd-list input').evaluateAll(inputs => inputs.forEach(el => el.click()));
    await preview.click();
    await page.fill('#acrd-title', '비공개 재시험');
    const all = Array.from({ length: n }, (_, i) => i + 1);
    await print(all);
    assert.equal(await page.evaluate(() => window.saves), 0);
    assert.equal(await page.isChecked('#acrd-confirm'), false);
    if (n === 100) {
      await page.check('#acrd-confirm');
      await page.click('#acrd-save');
      await page.waitForSelector('#acrd-open');
      await print(all);
      assert.equal(await page.evaluate(() => window.saves), 1);
    }
  }
  assert.deepEqual(errors, []);
  console.log('학생용 번호표 · 재시험 바로가기·비회원 예시, 저장 전후, 인쇄 중 선택 변경, 1~100문항 A4 한 쪽, 320~1280px 통과');
} finally { await browser.close(); }
