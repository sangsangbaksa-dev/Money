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
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    const file = path.resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    return origin === base && file.startsWith(root) ? route.fulfill({ path: file }) : route.abort();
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

  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: width === 360 ? 760 : 900 });
    await page.goto(landing);
    await sample.click();
    await page.waitForSelector('[data-demotab=scan][aria-pressed=true]');
    await page.waitForSelector('#acscansave');
    assert.deepEqual(await page.locator('.acscan>small').allTextContents(),
      ['확인할 내용 없음', '8번 흐림 · 15번 빈칸', '12번 두 개 이상']);
    await page.locator('.acpeek').nth(1).click();
    await page.waitForSelector('.accheck');
    assert.equal(await page.locator('.accheck').count(), 2);
    await page.click('#acback');
    await page.waitForURL(landing);
  }
  for (const [label, tab] of [['반 성적표', 'book'], ['학부모 리포트', 'parent']]) {
    await page.locator('.hero').getByRole('link', { name: label }).click();
    await page.waitForSelector('[data-demotab=' + tab + '][aria-pressed=true]');
    await page.click('#acback');
    await page.waitForURL(landing);
  }
  assert.deepEqual(errors, []);
  console.log('ACADEMY ENTRY GROWTH OK');
} finally { await browser.close(); }
