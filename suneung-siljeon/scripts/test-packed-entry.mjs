// node scripts/test-packed-entry.mjs
// 실제 첫 방문 판단과 배포본의 선행 로딩 코드를 느린 연결에서 함께 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { entryDocument, entryResources } from '../hosting/pack.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const sheet = 'css/app-test.css', module = 'js/app/main-test.js';
const raw = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const html = entryDocument(raw, 'web')
  .replace(/<link rel="stylesheet" href="((?:css\/[\w-]+|styles)\.css)">/g, '')
  .replace(/<!-- preload .+?<!-- \/preload -->/, entryResources(sheet, [module]));
const origin = 'http://localhost';
const browser = await chromium.launch({ args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'] });
try {
  for (const path of ['/', '/#setup', '/?practice=math&omr=pdf#setup', '/#account']) {
    const intro = path === '/', failed = path === '/#account', seen = [], errors = [];
    const ctx = await browser.newContext({ serviceWorkers: 'block', colorScheme: 'dark' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => errors.push(e.message));
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    await ctx.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || route.request().method() !== 'GET') return route.abort();
      const key = url.pathname.slice(1);
      seen.push(key);
      if (!key) return route.fulfill({ contentType: 'text/html', body: html });
      if (key === 'intro.html') {
        await new Promise(resolve => setTimeout(resolve, 180));
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<main>수능실전</main>' });
      }
      if (key === sheet) {
        await pending;
        return route.fulfill({ status: failed ? 404 : 200, contentType: 'text/css', body: 'body{margin:13px}' });
      }
      if (key.endsWith('.js')) return route.fulfill({ contentType: 'text/javascript', body: '' });
      return route.fulfill({ status: 204 });
    });
    try {
      await page.goto(origin + path, { waitUntil: 'commit' });
      if (intro) {
        await page.waitForURL(origin + '/intro.html');
        assert.equal(await page.locator('main').textContent(), '수능실전');
        assert.ok(!seen.includes(sheet) && !seen.includes(module), '소개로 이동할 때 시험 파일은 받지 않음');
      } else {
        await page.waitForFunction(() => document.body && 'awaitCss' in document.documentElement.dataset, null, { polling: 25 });
        assert.equal(await page.evaluate(() => getComputedStyle(document.body).visibility), 'hidden');
        assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(23, 31, 52)');
        release();
        await page.waitForLoadState('load');
        assert.equal(await page.evaluate(() => getComputedStyle(document.body).visibility), 'visible');
        assert.equal(seen.filter(x => x === module).length, 1);
        assert.equal(seen.filter(x => x === sheet).length, 1);
        if (!failed) assert.equal(await page.evaluate(() => getComputedStyle(document.body).margin), '13px');
      }
      assert.deepEqual(errors, []);
    } finally {
      release();
      await ctx.close();
    }
  }
} finally { await browser.close(); }
console.log('OK 소개 방문은 시험 앱 묶음 제외, 시험 진입은 느린 스타일과 오류에서도 표시');
