// 앱과 별도로 배부하는 학원용 안내지와 집계표. 공개 주소 외에는 외부 리소스를 참조하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { drawCode } from '../public/js/lib/qr.js';

const base = 'https://suneungsiljeon.vercel.app/';
const route = '?demo=scan#acdemo';
const target = resolve(process.argv[2] || 'output/pdf');
const name = resolve(target, 'academy-trial');
const assets = ['icons/lockup.svg', 'img/first-period.webp'];
const load = (s) => readFile(new URL(s, import.meta.url));
let html = (await load('../docs/academy-trial.html')).toString();
for (const src of assets) {
  const mime = src.endsWith('.svg') ? 'image/svg+xml' : 'image/webp';
  const data = (await load('../public/' + src)).toString('base64');
  html = html.replaceAll('../public/' + src, 'data:' + mime + ';base64,' + data);
}
let dots = '';
drawCode({
  fillRect(x, y, w, h) {
    if (this.fillStyle !== '#fff') dots += 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h-' + w + 'z';
  }
}, 0, 0, 1, route);
const code = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" shape-rendering="crispEdges">' +
  '<path fill="white" d="M0 0h45v45H0z"/><path fill="#101c38" d="' + dots + '"/></svg>';
html = html.replace('<img alt="예시 답안지', '<img src="data:image/svg+xml;base64,' +
  Buffer.from(code).toString('base64') + '" alt="예시 답안지');
assert.ok(!html.includes('../public/') && html.includes('href="' + base + route + '"'));
await mkdir(target, { recursive: true });
await writeFile(name + '.html', html);
const browser = await createRequire(import.meta.url)('playwright').chromium.launch();
try {
  const page = await browser.newPage({ locale: 'ko-KR', offline: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => { if (/^https?:/.test(req.url())) errors.push('네트워크 요청'); });
  await page.goto(pathToFileURL(name + '.html').href);
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('tbody tr').count(), 8);
  assert.equal(await page.locator('.qr:visible').count(), 1);
  assert.equal(await page.locator('.qr').getAttribute('href'), base + route);
  assert.ok(await page.evaluate(() => [...document.images].every(img => img.complete && img.naturalWidth)));
  assert.ok(await page.evaluate(base => [...document.links].every(a =>
    a.getAttribute('href') === '#sheet' || a.href.startsWith(base)), base));
  await page.emulateMedia({ media: 'print' });
  const heights = await page.locator('article').evaluateAll(els => els.map(e => e.getBoundingClientRect().height));
  assert.ok(heights.every(h => h <= 297 * 96 / 25.4), '인쇄 높이 ' + heights.join(', '));
  const pdf = await page.pdf({ path: name + '.pdf', printBackground: true, preferCSSPageSize: true, tagged: true });
  assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 2, 'A4 두 장');
  await page.emulateMedia({ media: 'screen' });
  for (const w of [320, 360, 768, 810, 1280]) {
    await page.setViewportSize({ width: w, height: 800 });
    assert.equal(await page.locator('.address .mobile').isVisible(), w <= 780);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, w + 'px 문서 폭');
  }
  await page.emulateMedia({ forcedColors: 'active', media: 'screen' });
  const next = page.locator('.judge input').first();
  await next.check();
  assert.ok(await next.isChecked());
  assert.notEqual(await next.evaluate(el => getComputedStyle(el).appearance), 'none');
  await next.uncheck();
  await page.emulateMedia({ forcedColors: 'none', media: 'screen' });
  const row = page.locator('tbody tr').first();
  const fill = async values => {
    for (const [i, value] of values.entries()) await row.locator('input').nth(i).fill(String(value));
  };
  const result = () => page.locator('.result dd').allTextContents();
  await fill([60, 120, 45, 10]);
  assert.deepEqual(await result(), ['2시간', '55분', '1시간 5분 단축']);
  await fill([60, 55, 45, 10]);
  assert.equal((await result())[2], '같음');
  await fill([60, 30, 45, 10]);
  assert.equal((await result())[2], '25분 증가');
  await fill([3, 0.5, 0.02, 0, 4]);
  assert.equal(await row.locator('[aria-invalid=true]').count(), 1);
  assert.deepEqual(await result(), ['', '', '']);
  await fill([3, 0.5, 0.02, 0, 2]);
  assert.equal((await result())[2], '1초 미만 단축');
  await page.locator('tbody tr').last().locator('select').selectOption('예');
  assert.equal(await page.locator('[aria-invalid=true]').count(), 4);
  await fill(['예시X', 120, 45, 10, 2]);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await row.locator('input').first().isVisible(), false, '잘못된 입력을 인쇄하지 않습니다.');
  assert.deepEqual(errors, []);
  console.log('ACADEMY KIT OK · 오프라인 문서·인쇄·화면 5폭·증가/동일/단축·미완성 행');
} finally { await browser.close(); }
