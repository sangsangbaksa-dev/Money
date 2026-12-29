// 공개 소개의 실제 카드와 로컬 스타일에만 예시를 붙입니다. 계정·API·실문제는 쓰지 않습니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost';
const read = file => readFileSync(new URL('../public/' + file, import.meta.url), 'utf8');
const intro = read('intro.html');
const after = intro.match(/<section[^>]*\bid="after"[^>]*>[\s\S]*?<\/section>/)?.[0];
assert.ok(after, '채점과 기록 영역이 없습니다.');
const styles = ['intro/intro.css', 'intro/layout.css', 'intro/hero.css', 'intro/consult.css', 'intro/retry-demo.css'];
const doc = `<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${styles.map(file => '<link rel="stylesheet" href="' + file + '">').join('')}
<main>${after}</main><script type="module">
import { mountRetryDemo } from './intro/retry-demo.js';
const root = document.querySelector('#after .review-days');
mountRetryDemo(null);
window.mountAgain = () => mountRetryDemo(root);
window.mountAgain();
</script></html>`;

async function openDemo(page, errors) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const assets = new Map(styles.map(file => ['/' + file, { contentType: 'text/css', body: read(file) }]));
  assets.set('/intro/retry-demo.js', { contentType: 'text/javascript', body: read('intro/retry-demo.js') });
  assets.set('/intro.html', { contentType: 'text/html', body: doc });
  let offline = false;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const asset = assets.get(url.pathname);
    if (!offline && asset && url.origin === base && route.request().method() === 'GET') return route.fulfill(asset);
    errors.push('예상 밖의 요청');
    return route.abort();
  });
  await page.goto(base + '/intro.html');
  const card = page.locator('#after .retry-demo');
  await card.waitFor({ timeout: 5000 });
  offline = true;
  await page.context().setOffline(true);
  return card;
}

async function layout(page, card, widths, matched) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 667 ? 375 : 820 });
    const info = await card.evaluate(el => {
      const visible = [el, ...el.querySelectorAll('*')].filter(e => e.clientWidth);
      const root = el.getBoundingClientRect();
      const bad = visible.filter(e => {
        const r = e.getBoundingClientRect();
        return e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 ||
          r.left < root.left - 1 || r.right > root.right + 1 || r.bottom > root.bottom + 1;
      });
      const buttons = [...el.querySelectorAll('button,a')].map(e => e.getBoundingClientRect());
      return {
        clipped: bad.map(e => e.className),
        outside: root.left < 0 || root.right > innerWidth + 1,
        small: buttons.some(r => r.width < 44 || r.height < 32),
        overlap: buttons.some((a, i) => buttons.slice(i + 1).some(b =>
          a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)),
        height: Math.round(root.height),
        sibling: document.querySelector('.recaps .example').offsetHeight,
      };
    });
    assert.deepEqual(info.clipped, [], '카드 글자 잘림 ' + width);
    assert.ok(!info.outside && !info.small && !info.overlap, width + 'px ' + JSON.stringify(info));
    if (matched) assert.ok(Math.abs(info.height - info.sibling) <= 1, width + 'px ' + JSON.stringify(info));
  }
}

async function run(minimum, mobile, colorScheme) {
  const browser = await chromium.launch({ args: ['--blink-settings=minimumFontSize=' + minimum] });
  try {
    const page = await browser.newPage({ colorScheme, reducedMotion: minimum ? 'reduce' : 'no-preference',
      serviceWorkers: 'block', isMobile: mobile, hasTouch: mobile, viewport: { width: mobile ? 360 : 1280, height: 800 } });
    page.setDefaultTimeout(4000);
    const errors = [];
    const card = await openDemo(page, errors);
    const button = name => card.getByRole('button', { name, exact: true });
    const go = async name => {
      if (mobile) {
        await button(name).evaluate(el => el.scrollIntoView({ block: 'center' }));
        await button(name).tap();
      } else await button(name).click();
    };
    const text = () => card.innerText();
    const state = async (kind, pattern) => {
      assert.equal(await card.getAttribute('data-retry'), kind);
      assert.match(await text(), pattern);
      assert.equal(await card.locator('a').count(), kind === 'solved' ? 1 : 0);
    };
    const widths = mobile ? [320, 390, 667] : [320, 740, 768, 920, 921, 1060, 1061, 1366];
    const fits = () => layout(page, card, widths, !minimum);
    const storage = () => page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie]);
    const before = await storage();
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    assert.equal(await page.locator('.recaps article').count(), 3);
    assert.equal(await page.getByRole('heading', { name: '오답 다시 풀기' }).count(), 1);
    assert.equal(await page.getByRole('link', { name: '오답노트' }).getAttribute('href'), './#notes');
    assert.equal(await page.getByRole('group', { name: /원문 예시/ }).count(), 1);
    assert.equal(await card.getAttribute('aria-hidden'), null);
    assert.equal(await card.evaluate(el => el.contains(document.activeElement)), false);
    await state('question', /다섯째 항/);
    await fits();
    if (!mobile) {
      await button('15').focus();
      await page.keyboard.press('Enter');
      assert.equal(await card.evaluate(el => el === document.activeElement), true);
      await page.keyboard.press('Tab');
      assert.equal(await button('풀이 보기').evaluate(el => el === document.activeElement), true);
    } else await go('15');
    await state('wrong', /원문 오답 1회/);
    assert.match(await text(), /15는 넷째 항/);
    assert.doesNotMatch(await text(), /= 19/);
    await fits();
    if (mobile) await go('풀이 보기');
    else await page.keyboard.press('Space');
    await state('wrong', /3 \+ 4 × 4 = 19/);
    assert.equal(await button('풀이 접기').getAttribute('aria-expanded'), 'true');
    await fits();
    await go('풀이 접기');
    assert.equal(await button('풀이 보기').getAttribute('aria-expanded'), 'false');
    await go('다시 풀기');
    await state('question', /원문 오답 1회/);
    await fits();
    await go('23');
    await state('wrong', /원문 오답 2회/);
    assert.match(await text(), /23은 여섯째 항/);
    await page.evaluate(() => window.mountAgain());
    await state('wrong', /원문 오답 2회/);
    await go('변형 풀기');
    await state('question', /여섯째 항/);
    await fits();
    await go('원문으로');
    await state('question', /원문 오답 2회/);
    await go('15');
    await go('변형 풀기');
    await go('11');
    await state('wrong', /11은 다섯째 항/);
    await go('풀이 보기');
    await state('wrong', /23 − 3 × 5 = 8/);
    await fits();
    await go('다시 풀기');
    await go('14');
    await state('wrong', /변형 오답 2회/);
    assert.match(await text(), /14는 넷째 항/);
    await go('다시 풀기');
    await go('8');
    await state('return', /원문이 남았습니다/);
    assert.doesNotMatch(await text(), /원문 해결/);
    await fits();
    if (mobile) await page.setViewportSize({ width: 320, height: 580 });
    await go('원문 다시 풀기');
    await state('question', /원문 오답 3회/);
    await go('19');
    await state('solved', /원문 해결/);
    const link = card.getByRole('link', { name: '내 문제로 연습' });
    assert.equal(await link.getAttribute('href'), './#workbook');
    assert.ok(await link.evaluate(el => el.hasAttribute('data-app')));
    if (mobile) {
      await go('다시 시작');
      await state('question', /원문 예시/);
      await go('19');
      await state('solved', /원문 해결/);
    }
    await fits();
    await go('다시 시작');
    await state('question', /원문 예시/);
    assert.doesNotMatch(await text(), /오답 \d+회|변형/);
    if (mobile) await go('19');
    else {
      // 두 번째 클릭이 새 링크에 떨어져도 앱 방문 처리까지 이어지지 않아야 합니다.
      await page.evaluate(() => {
        window.visits = 0;
        document.addEventListener('click', event => {
          if (!event.target.closest('a[data-app]')) return;
          window.visits++;
          event.preventDefault();
        });
      });
      await button('19').dblclick();
      assert.equal(await page.evaluate(() => window.visits), 0);
      await link.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => window.visits), 1);
    }
    await state('solved', /3 \+ 4 × 4 = 19/);
    await go('다시 시작');
    await go('15');
    await go('변형 풀기');
    await go('11');
    await go('원문 풀기');
    await state('question', /원문 오답 1회/);
    await go('다시 시작');
    if (minimum) assert.equal(await card.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
    await page.emulateMedia({ forcedColors: 'active' });
    await card.locator('.retry-title').evaluate(el => { el.textContent = '문항별오답해설과다시풀기예시'.repeat(3); });
    await layout(page, card, [320, 740], false);
    assert.deepEqual(await storage(), before);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

await run(0, false, 'light');
await run(0, true, 'dark');
await run(28, false, 'dark');
await run(28, true, 'light');
await run(32, true, 'dark');
console.log('RETRY DEMO OK · 원문과 변형, 해설, 반복 오답, 재시작, 키보드·터치, 큰 글자, 오프라인');
