// 홈의 연결 상태·제목·선택 요약·하단 링크가 메뉴에 가려지지 않는지 확인합니다.
// 로컬 파일과 합성 기록을 씁니다. 실제 앱 설치와 캐시 검사는 별도입니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost', errors = [];
const sizes = [[195,700], [320,740], [360,800], [390,844], [667,375], [768,1024], [844,390], [1280,900]];

async function open(browser, colorScheme, phone, detailed) {
  const viewport = phone ? { width: 390, height: 844 } : { width: 1280, height: 900 };
  const ctx = await browser.newContext({ viewport, screen: viewport, colorScheme, hasTouch: phone, isMobile: phone,
    serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'Asia/Seoul' });
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    return file.startsWith(root) ? route.fulfill({ path: file }) : route.abort();
  });
  await ctx.addInitScript(detailed => {
    localStorage.setItem('md.seenWelcome', 'true');
    localStorage.setItem('md.mig', '1');
    const record = { id:'home', type:'suneung', sys:'y28', date:'2026-05-08', subject:'수학', score:75,
      max:100, total:30, right:29, wrong:[{ q:4, a:'1', k:'2' }] };
    localStorage.setItem('md.records', JSON.stringify([record]));
    localStorage.setItem('md.notes', JSON.stringify({ 'home:4': { status:'open', memo:'합성', due:'2026-09-01' } }));
    const goals = { targets: { 수학:80 } };
    if (detailed) {
      goals.dday = { label:'모의평가집중연습'.repeat(2), date:'2030-03-04' };
      localStorage.setItem('md.exams', JSON.stringify([{ name:'마지막모의학력평가연습', date:'2027-01-02' }]));
    }
    localStorage.setItem('md.goals', JSON.stringify(goals));
  }, detailed);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00+09:00'));
  const session = await ctx.newCDPSession(page);
  await session.send('Network.enable');
  const network = offline => session.send('Network.overrideNetworkState', {
    offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1
  });
  await network(true);
  await page.goto(base + '/#home');
  await page.waitForSelector('body.offline #now-go');
  return { ctx, page, network };
}

function inspect(checkFirstScreen) {
  const $ = s => document.querySelector(s);
  const box = s => $(s).getBoundingClientRect();
  const issues = [];
  const overlaps = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
  const hit = s => {
    const b = box(s);
    return $(s).contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  };
  scrollTo(0, 0);
  const tabs = box('#tabs'), chip = box('.dash-offline');
  if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('가로 넘침');
  if (chip.width && overlaps(chip, tabs)) issues.push('오프라인과 메뉴 겹침');
  const badge = getComputedStyle($('#tabs'), '::before').content;
  if (innerWidth < 1000 ? !chip.width || badge !== 'none' : chip.width || !badge.includes('오프라인')) issues.push('연결 안내');
  if (overlaps(box('.dash-head h1'), box('.start-buddy'))) issues.push('제목과 캐릭터 겹침');
  if (overlaps(box('.dash-goal span'), box('.dash-goal b'))) issues.push('목표일 겹침');
  const selectors = '#tabs a, #tabs a span, .dash-goal span, .dash-goal, .dash-mock, .dash-week, .nextex b, '
    + '.start-panel, [data-pick], .start-mode label, #start-sum';
  for (const el of document.querySelectorAll(selectors)) {
    if (!el.clientWidth) continue;
    if (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)
      issues.push('잘림 ' + el.innerText.slice(0, 12));
    if (el.matches('#tabs a, [data-pick], label') && el.clientHeight < 42) issues.push('터치 높이 ' + el.innerText);
  }
  if ($('#tabs a.on').clientWidth < 42 || !hit('#tabs a.on')) issues.push('현재 메뉴 선택');
  if (checkFirstScreen && (!hit('#start-sum') || box('#start-sum').bottom > tabs.top)) issues.push('첫 화면 선택 요약');
  for (const s of ['#quick-go', '#start-sum', '#task-add input']) {
    $(s).scrollIntoView({ block: 'center' });
    if (!hit(s) || overlaps(box(s), tabs)) issues.push('메뉴 가림 ' + s);
  }
  scrollTo(0, document.documentElement.scrollHeight);
  if (!hit('.foot a') || overlaps(box('.foot'), tabs)) issues.push('화면 끝 가림');
  return issues;
}

for (const enlarged of [false, true]) {
  const args = ['--mute-audio'];
  if (enlarged) args.push('--blink-settings=minimumFontSize=28,minimumLogicalFontSize=28');
  const browser = await chromium.launch({ args });
  try {
    for (const theme of ['light', 'dark']) for (const phone of [true, false]) {
      const detailed = enlarged && theme === 'dark';
      const { ctx, page, network } = await open(browser, theme, phone, detailed);
      if (detailed) assert.equal(await page.innerText('.dash-goal span'), '모의평가집중연습'.repeat(2));
      for (const [width, height] of sizes.filter(([w]) => (w < 1000) === phone)) {
        await page.setViewportSize({ width, height });
        const visible = !enlarged && (width === 360 || width === 390);
        const issues = await page.evaluate(inspect, visible);
        assert.deepEqual(issues, [], [width, height, theme, enlarged ? '28px' : '기본'].join(' '));
      }
      if (phone) await page.setViewportSize({width: 360, height: 800});
      await page.locator('[data-pick=kor]').click();
      await network(false);
      await page.waitForSelector('body:not(.offline) #quick-go');
      assert.equal(await page.locator('.dash-offline').isVisible(), false);
      assert.match(await page.innerText('#start-sum'), /국어/);
      assert.equal(await page.locator('[data-pick=kor]').getAttribute('aria-pressed'), 'true');
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
}
assert.deepEqual(errors, []);
console.log('홈 검사 통과 · 화면 8종 × 글자 2종 × 밝기 2종, 오프라인·연결 복구·과목 유지·긴 목표명');
