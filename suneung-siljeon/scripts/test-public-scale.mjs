// 브라우저의 최소 글자 크기를 28px로 지정하면 CSS 화면 폭이 그대로인 상태에서 글자만 커집니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--blink-settings=minimumFontSize=28,minimumLogicalFontSize=28', '--mute-audio'] });
const root = fileURLToPath(new URL('../public/', import.meta.url));
const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' }), errors = [];
page.on('pageerror', e => errors.push(e.message));
page.setDefaultTimeout(10000);
await page.route('**/*', route => {
  const url = new URL(route.request().url());
  if (url.origin !== 'http://localhost') return route.abort();
  const file = path.resolve(root, '.' + url.pathname);
  if (!file.startsWith(root) || file.endsWith('.mp4')) return route.abort();
  return route.fulfill({ path: file }).catch(() => route.abort());
});
const layout = () => page.evaluate(() => {
  const width = document.documentElement.scrollWidth - innerWidth;
  const periods = document.getElementById('periods');
  const bad = [...document.querySelectorAll('#periods a,#consult-sample,.time-sheet')].filter(el =>
    el.scrollWidth - el.clientWidth > 1 || el.getBoundingClientRect().right > innerWidth + 1);
  const rows = [...document.querySelectorAll('#periods a')];
  const clash = rows.some(el => {
    const [s, b, t] = ['span', 'b', 'time'].map(k => el.querySelector(k).getBoundingClientRect());
    const overlap = (a, b) => Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
      Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1;
    return overlap(s, b) || overlap(s, t) || overlap(b, t);
  });
  return [width, bad.length, clash, !!periods, rows.length];
});
try {
  await page.goto('http://localhost/intro.html#consult');
  await page.waitForSelector('#consult .cs-sheet');
  const sizes = [180, 195, 280, 320, 360, 375, 390, 430, 568, 740, 768, 844, 885, 886, 921, 960, 1060, 1280];
  for (const width of sizes) {
    await page.setViewportSize({ width, height: 855 });
    const info = await layout();
    assert.deepEqual(info, [0, 0, false, true, 7], `시간표·상담표 ${width}px ${JSON.stringify(info)}`);
  }
  await page.locator('.guide-links a[href="#day"]').click();
  const strip = page.locator('.day-window');
  await page.setViewportSize({ width:320,height:800 });
  await strip.scrollIntoViewIfNeeded();
  await page.waitForSelector('.day-window[tabindex="0"]');
  const band = await strip.evaluate(w => ({
    overflow:w.scrollWidth>w.clientWidth,
    guide:!document.getElementById('day-guide').hidden,
    cut:[...w.querySelectorAll('li[data-k]')].filter(li=>li.scrollWidth>li.clientWidth+1).map(li=>li.dataset.k)
  }));
  assert.deepEqual(band,{overflow:true,guide:true,cut:[]});
  await strip.press('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('.day-window').scrollLeft>0);
  if (process.env.SUNEUNG_QA_OUTPUT) await page.screenshot({path:path.join(process.env.SUNEUNG_QA_OUTPUT,'day-large.png')});
  await page.setViewportSize({width:1280,height:830});
  await page.waitForFunction(()=>!document.querySelector('.day-window').hasAttribute('tabindex') &&
    document.getElementById('day-guide').hidden);
  await page.goto('http://localhost/intro.html#consult');
  await page.waitForSelector('#consult .cs-sheet');
  for (const width of [320, 360, 768]) {
    await page.setViewportSize({ width, height: 800 });
    const control = page.locator('#stage-hold');
    await control.scrollIntoViewIfNeeded();
    const rect = await control.boundingBox();
    assert.ok(rect.x >= 0 && rect.x + rect.width <= width && rect.height >= 44, `모션 버튼 ${width}px`);
    const before = await control.getAttribute('data-action');
    await control.press('Enter');
    assert.notEqual(await control.getAttribute('data-action'), before);
    assert.ok(await control.evaluate(el => el === document.activeElement));
    await control.press('Space');
    assert.equal(new URL(page.url()).hash, '#consult');
  }
  await page.goto('http://localhost/academy.html#time');
  await page.fill('input[name="check"]', '45');
  for (const width of [180, 195, 280, 320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 855 });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.equal(over, 0, `학원 안내 ${width}px에서 ${over}px 초과`);
    const links = await page.locator('.hero .more a').evaluateAll(items => items.map(el =>
      el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 1));
    assert.deepEqual(links, [true, true, true, true, true, true], '학원 체험 링크 ' + width + 'px');
  }
  assert.deepEqual(errors, []);
  console.log('PUBLIC SCALE OK · 최소 글자 28px, 시간표·상담표 18폭, 동작 멈춤 3폭, 학원 안내 7폭');
} finally { await browser.close(); }
