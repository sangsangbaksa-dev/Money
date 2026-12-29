// 공개 체험의 확대 글꼴과 실제 반 전용 안내를 구분해 검사한다. 새 브라우저와 합성 예시 반만 쓴다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';

async function offline(ctx) {
  const issues = [];
  await ctx.routeWebSocket('**/*', socket => { issues.push('웹소켓'); return socket.close(); });
  await ctx.route('**/*', route => {
    const req = route.request(), { origin, pathname } = new URL(req.url());
    if (req.method() !== 'GET') {
      issues.push(req.method());
      return route.abort();
    }
    if (origin === 'https://cdn.jsdelivr.net' && req.resourceType() === 'stylesheet')
      return route.fulfill({ contentType: 'text/css', body: '' });
    if (origin === 'https://esm.sh' && req.resourceType() === 'script')
      return route.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': base },
        body: 'export const createClient = () => ({ auth: { onAuthStateChange() {}, async getSession() { return { data: { session: null } }; } } });' });
    if (origin !== base) {
      issues.push('외부 ' + req.resourceType());
      return route.abort();
    }
    if (pathname === '/js/config.js')
      return route.fulfill({ contentType: 'text/javascript', body: `export const CONFIG = { SUPABASE_URL: 'https://fixture.invalid', SUPABASE_ANON_KEY: 'test' };` });
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(root) || !/\.(?:html|m?js|css|woff2?|ttf|svg|png|ico|webp|avif|webmanifest)$/.test(file)) {
      issues.push('정적 파일 외 요청 ' + pathname);
      return route.abort();
    }
    return route.fulfill({ path: file }).catch(() => { issues.push('파일 누락 ' + pathname); return route.abort(); });
  });
  return issues;
}

const tabs = ['성적표', '학부모 리포트', '사진 채점'];
const selected = (page, name) => page.locator('[data-demotab="' + name + '"]');
const focused = target => target.evaluate(el => document.activeElement === el);

async function measure(page, minimum, report = false) {
  const label = page.viewportSize().width + 'px / 최소 ' + minimum + 'px / ' + (report ? '개별' : '체험');
  const layout = await page.evaluate(({ minimum, report }) => {
    const problems = [], rows = new Set();
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push('화면 가로 스크롤');
    const selector = report ? '.acpr-head :is(h1,button)' : '.acdemo-head :is(h1,button),.acdemo-tabs button';
    const controls = [...document.querySelectorAll(selector)];
    const rects = [];
    for (const el of controls) {
      const rect = el.getBoundingClientRect(), name = el.id || el.textContent.trim();
      if (el.dataset.demotab) rows.add(Math.round(rect.top));
      if (parseFloat(getComputedStyle(el).fontSize) < minimum) problems.push(name + ' 글꼴 축소');
      if (!rect.width || !rect.height || rect.left < -1 || rect.right > innerWidth + 1 ||
          rect.top < -1 || rect.bottom > innerHeight + 1) problems.push(name + ' 화면 밖');
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) problems.push(name + ' 글자 잘림');
      if (el.matches('button')) {
        if (Math.min(rect.width, rect.height) < 44) problems.push(name + ' 터치 영역');
        const at = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        if (!el.contains(at)) problems.push(name + ' 다른 요소에 가림');
      }
      if (rects.some(r => Math.min(r.right, rect.right) - Math.max(r.left, rect.left) > 1 &&
          Math.min(r.bottom, rect.bottom) - Math.max(r.top, rect.top) > 1)) problems.push(name + ' 겹침');
      rects.push(rect);
    }
    return { problems, count: controls.length, rows: rows.size };
  }, { minimum, report });
  assert.equal(layout.count, report ? 3 : 6, label);
  assert.deepEqual(layout.problems, [], label);
  if (!report && !minimum && page.viewportSize().width >= 320) assert.equal(layout.rows, 1, label);
}

async function availability(page) {
  assert.match(await page.locator('.acdemo-note').innerText(), /한 명씩 인쇄/);
  assert.match(await page.locator('#acdemo').innerText(), /반 전체 인쇄와 문자 파일 저장은 실제 반에서만/);
  assert.doesNotMatch(await page.locator('#acdemo').innerText(), /문자 파일에는|발송 서비스에/);
  assert.equal(await page.locator('#acsms,#acprall').count(), 0);
  // 화면에서 버튼만 지우면 체험용 원문에 실제 반 안내가 남는다. 같은 가상 자료로 두 출력을 비교한다.
  const flags = await page.evaluate(async () => {
    const { demoClass } = await import('/js/domain/academy-demo.js');
    const { parentListHtml } = await import('/js/views/academy-parent.js');
    const { roster, data } = demoClass();
    return [parentListHtml(roster, data), parentListHtml(roster, data, new Map(), { demo: true })].map(html => {
      const node = document.createElement('div');
      node.innerHTML = html;
      return [node.querySelectorAll('[data-pr]').length, !!node.querySelector('#acsms'), !!node.querySelector('#acprall'),
        node.textContent.includes('문자 파일에는'), node.textContent.includes('실제 반에서만')];
    });
  });
  assert.deepEqual(flags, [[8, true, true, true, false], [8, false, false, false, true]]);
}

async function check(page, minimum) {
  await page.goto(base + '/?demo=parent#acdemo');
  await page.waitForSelector('[data-demotab=parent][aria-pressed=true]');
  assert.equal(await page.locator('.acdemo-head h1').innerText(), '예시 반');
  assert.equal(await page.locator('.acdemo-head #acdemoback').textContent(), '내 반 만들기');
  assert.deepEqual(await page.locator('.acdemo-tabs button').allTextContents(), tabs);
  await availability(page);
  for (const width of [195, 320, 360, 390, 440, 441, 768, 1280]) {
    await page.setViewportSize({ width, height: width < 300 ? 940 : 700 });
    await measure(page, minimum);
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await selected(page, 'book').tap();
  assert.equal(await selected(page, 'book').getAttribute('aria-pressed'), 'true');
  await selected(page, 'parent').tap();
  assert.equal(await selected(page, 'parent').getAttribute('aria-pressed'), 'true');
  for (const name of ['book', 'scan', 'parent']) {
    const tab = selected(page, name);
    await tab.press('Enter');
    if (name === 'scan') await page.waitForSelector('#acscansave');
    assert.ok(await focused(tab), name + ' 선택 후 초점 복구');
    assert.equal(await tab.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[data-demotab][aria-pressed=true]').count(), 1);
    await measure(page, minimum);
  }
  await availability(page);
  assert.match(await page.locator('.acdemo-note').innerText(), /원래 점수/);
  const first = page.locator('[data-pr]').first(), student = await first.innerText();
  await first.click();
  assert.equal(await page.locator('.acpr-head h1').textContent(), student + ' 리포트');
  assert.equal((await page.locator('#acprp').textContent()).trim(), '인쇄');
  await measure(page, minimum, true);
  await page.click('#acnext');
  assert.notEqual(await page.locator('.acpr-head h1').textContent(), student + ' 리포트');
  await measure(page, minimum, true);
  await page.click('#acdemoreturn');
  assert.ok(await focused(first), '목록의 원래 학생으로 초점 복구');
  await availability(page);
}

for (const minimum of [0, 28]) {
  const args = minimum ? ['--blink-settings=minimumFontSize=' + minimum] : [];
  const browser = await chromium.launch({ args: ['--mute-audio', ...args] });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 320, height: 700 }, offline: true, serviceWorkers: 'block', reducedMotion: 'reduce',
      colorScheme: minimum ? 'dark' : 'light', hasTouch: true, isMobile: true
    });
    const issues = await offline(ctx), page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', e => issues.push(e.message));
    await page.addInitScript(() => {
      for (const op of ['open', 'deleteDatabase']) {
        IDBFactory.prototype[op] = () => { throw new Error('예시 반은 데이터베이스를 사용하지 않습니다.'); };
      }
    });
    await check(page, minimum);
    assert.deepEqual(issues, []);
    console.log('학원 체험 안내·제목·탭·인쇄 버튼 통과 · ' + (minimum ? minimum + 'px 확대' : '기본 글꼴'));
  } finally { await browser.close(); }
}
