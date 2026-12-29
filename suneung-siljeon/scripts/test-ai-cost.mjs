// 집계 숫자만 들어 있는 가상 예시를 오프라인 브라우저에서 계산한다. PDF는 메모리에서만 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL('../docs/ai-cost.html', import.meta.url).href;
const rates = ['0.10', '0.50', '0.20', '0.75', '2.00', '10.00', '4.00', '15.00'];

async function put(page, entries) {
  await page.evaluate(values => {
    for (const [id, value] of Object.entries(values)) {
      const field = document.getElementById(id);
      if (!field || field.readOnly || field.disabled) throw new Error('입력할 수 없는 칸 ' + id);
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, entries);
}

async function read(page, id) {
  return page.locator('#' + id).textContent();
}

async function amounts(page, usd, won, school, student) {
  assert.equal(await read(page, 'dollars'), usd);
  assert.equal(await read(page, 'total'), won);
  if (school) assert.equal(await read(page, 'per-school'), school);
  if (student) assert.equal(await read(page, 'per-student'), student);
}

async function initial(page) {
  await amounts(page, '—', '—', '—', '—');
  assert.ok(await page.locator('#offline').isHidden());
  assert.equal(await page.locator('input[type=file],textarea').count(), 0);
  assert.equal(await page.locator('[aria-invalid=true]').count(), 0);
  assert.deepEqual(await page.locator('.rates input').evaluateAll(inputs => inputs.map(x => x.value)), rates);
  assert.ok(await page.locator('input[type=text]:not([id*="rate-"])').evaluateAll(inputs => inputs.every(x => !x.value)));
  assert.equal(await page.locator('time').getAttribute('datetime'), '2026-12-29');
  const sources = await page.locator('a[href^="https:"]').evaluateAll(links => links.map(a => a.href));
  assert.ok(sources.every(s => s.startsWith('https://developers.openai.com/api/docs/')));
  for (const path of ['pricing', 'models/gpt-6-luna', 'models/gpt-6.2-sol', 'guides/reasoning', 'guides/prompt-caching']) {
    assert.ok(sources.includes('https://developers.openai.com/api/docs/' + path));
  }
}

async function layout(page, width, minimum) {
  await page.setViewportSize({ width, height: 780 });
  const result = await page.evaluate(() => {
    const seen = [...document.querySelectorAll('main,section,button,input,h1,h2,h3,strong,p,.matrix-row,.field,.field-name,.model')].filter(x => x.offsetWidth);
    const inputs = seen.filter(x => x.matches('input'));
    return {
      scroll: document.documentElement.scrollWidth,
      clipped: seen.filter(x => x.scrollWidth > x.clientWidth + 2 && x.clientWidth > 0).map(x => x.id || x.className || x.tagName),
      unlabeled: inputs.filter(x => !(x.getAttribute('aria-label') || x.labels?.length)).map(x => x.id),
      smallest: Math.min(...inputs.filter(x => x.type === 'text').map(x => parseFloat(getComputedStyle(x).fontSize)))
    };
  });
  assert.equal(result.scroll, width);
  assert.deepEqual(result.clipped, [], '숫자나 문구 잘림 ' + width + 'px');
  assert.deepEqual(result.unlabeled, []);
  assert.ok(result.smallest >= minimum);
}

async function printCheck(page, onePage) {
  await page.emulateMedia({ media: 'print' });
  const data = await page.evaluate(() => {
    const printed = [...document.querySelectorAll('.field')].filter(f => f.offsetWidth);
    return {
      missing: printed.filter(f => !f.dataset.print || !getComputedStyle(f, '::after').content.includes(f.dataset.print)).length,
      corrupt: printed.filter(f => (f.querySelector('input').value || '—') !== f.dataset.print).length,
      count: printed.length,
      buttons: [...document.querySelectorAll('button')].some(x => x.offsetWidth)
    };
  });
  assert.ok(data.count >= 17);
  assert.equal(data.missing + data.corrupt, 0);
  assert.equal(data.buttons, false);
  const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
  assert.ok(pages > 0);
  if (onePage) assert.equal(pages, 1, '일반 크기 A4 인쇄는 한 장');
  await page.emulateMedia({ media: 'screen' });
}

async function exampleCheck(page, minimum) {
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'example');
  await page.keyboard.press('Enter');
  assert.match(await read(page, 'mode'), /가상 예시/);
  await amounts(page, '$7.20', '10,080원', '2,520원', '84원');
  assert.equal(await read(page, 'read-amount'), '$1.20');
  assert.equal(await read(page, 'solve-amount'), '$6.00');
  assert.match(await read(page, 'read-share'), /16\.7%/);
  assert.match(await read(page, 'solve-share'), /83\.3%/);
  assert.ok(await page.locator('#read-in').evaluate(x => x.readOnly));
  for (const width of [320, 360, 667, 768, 1024, 1280]) await layout(page, width, minimum);
  await printCheck(page, minimum === 16);
  await page.locator('#example').click();
  await initial(page);
}

async function mathCheck(page) {
  await put(page, { 'read-calls': '1,000', 'read-in': '1000', 'read-out': '0' });
  await amounts(page, '—', '—');
  await put(page, { 'solve-calls': '0' });
  await amounts(page, '$0.10', '—');
  await put(page, { fx: '1,400.5', schools: 2, students: 100 });
  await amounts(page, '$0.10', '140원', '70원', '1원');
  await put(page, { 'read-rate-0': '1.25' });
  // 1.25달러 × 1400.5원 ÷ 2곳 = 875.3125원. 합계를 미리 반올림하지 않아야 한다.
  await amounts(page, '$1.25', '1,751원', '875원', '18원');
  assert.match(await read(page, 'price-state'), /수정/);
  await page.click('#example');
  await amounts(page, '$7.20', '10,080원');
  await page.click('#example');
  await amounts(page, '$1.25', '1,751원', '875원', '18원');
  assert.equal(await page.inputValue('#read-rate-0'), '1.25');
  await page.click('#defaults');
  await amounts(page, '$0.10', '140원');
  await put(page, { 'read-calls': '1', 'read-in': '1' });
  await amounts(page, '$0.000001 미만', '1원 미만');
  await put(page, { 'read-calls': '0' });
  await amounts(page, '—', '—');
  await put(page, { 'read-in': '', 'read-out': '' });
  await amounts(page, '$0.00', '0원', '0원', '0원');
  assert.ok(await page.locator('#mix').isHidden());
}

async function fractionalCheck(page) {
  // 두 업무를 각각 반올림하면 $0.001055 + $0.029768, 원래 합계는 $0.030822225이다.
  await put(page, { 'read-calls': 3, 'read-in': '1,234.5', 'read-out': '456.25',
    'solve-calls': 7, 'solve-in': '2,123.75', 'solve-out': '0.5',
    fx: '1,400.25', schools: 2, students: 3 });
  assert.equal(await read(page, 'read-amount'), '$0.001055');
  assert.equal(await read(page, 'solve-amount'), '$0.029768');
  await amounts(page, '$0.030822', '43원', '22원', '14원');
  await put(page, { 'solve-rate-1': '0.1234567' });
  await amounts(page, '—', '—', '—', '—');
  await page.click('#defaults');
  await amounts(page, '$0.030822', '43원', '22원', '14원');
  await put(page, { 'solve-calls': 0, 'solve-in': '', 'solve-out': '' });
  await amounts(page, '$0.001055', '1원', '1원 미만', '1원 미만');
}

async function invalidCheck(page) {
  for (const bad of ['-1', '1.5', '1,23', '1e3', '2 000', '아무 글', '1'.repeat(25)]) {
    await put(page, { 'read-calls': bad });
    assert.equal(await page.locator('#read-calls').getAttribute('aria-invalid'), 'true');
    assert.ok(await read(page, 'read-calls-issue'));
    await amounts(page, '—', '—');
  }
  await put(page, { 'read-calls': 1, 'read-in': 0, 'read-out': 1000 });
  await amounts(page, '—', '—');
  await put(page, { 'read-in': '272,000', 'read-out': 128001 });
  await amounts(page, '—', '—');
  await put(page, { 'read-out': '1000', 'read-rate-0': '0.0000001' });
  await amounts(page, '—', '—');
  await put(page, { 'read-rate-0': 0 });
  await amounts(page, '—', '—');
  await page.click('#defaults');
  await put(page, { fx: '0', schools: '0', students: '2.5' });
  await amounts(page, '$0.0277', '—', '—', '—');
  assert.equal(await page.locator('[aria-invalid=true]').count(), 3);
  await put(page, { fx: 1400, schools: 1, students: 2 });
  await amounts(page, '$0.0277', '39원', '39원', '19원');
  await put(page, { 'read-in': '272001' });
  await amounts(page, '—', '—');
}

async function longCheck(page, minimum) {
  await put(page, { 'read-calls': '1', 'read-in': '272,000', 'read-out': 1000, 'solve-calls': '0',
    fx: '1,400', schools: 1, students: 2 });
  await page.locator('#long').focus();
  await page.keyboard.press('Space');
  await amounts(page, '—', '—');
  await put(page, { 'read-long-calls': 1, 'read-long-in': '272,000', 'read-long-out': 1000,
    'solve-long-calls': 1, 'solve-long-in': '300,000', 'solve-long-out': 2000 });
  await amounts(page, '—', '—');
  await put(page, { 'read-long-in': '272,001' });
  assert.equal(await read(page, 'read-long-amount'), '$0.05515');
  assert.equal(await read(page, 'solve-long-amount'), '$1.23');
  await amounts(page, '$1.31285', '1,838원', '1,838원', '919원');
  await put(page, { 'solve-long-in': '922001' });
  await amounts(page, '—', '—');
  await put(page, { 'solve-long-in': '300,000' });
  await page.click('#example');
  await page.click('#example');
  assert.ok(await page.isChecked('#long'));
  await amounts(page, '$1.31285', '1,838원');
  for (const width of [320, 360, 768, 1280]) await layout(page, width, minimum);
  await printCheck(page, minimum === 16);
  await page.uncheck('#long');
  await amounts(page, '$0.0277', '39원');
  assert.match(await read(page, 'notice'), /제외/);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator('.jump').click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'summary');
  await page.check('#long');
  await put(page, { 'read-calls': '120,000', 'read-in': '54,000.25', 'read-out': '1,200.5',
    'read-long-in': '272,001.5', 'solve-long-in': '272,001.5', fx: '1,400.25' });
  assert.equal(await page.locator('[aria-invalid=true]').count(), 0);
  for (const width of [320, 360, 738, 768, 940, 1024]) await layout(page, width, minimum);
}

for (const minimum of [16, 28]) {
  const browser = await chromium.launch({ args: ['--blink-settings=minimumFontSize=' + minimum] });
  try {
    const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce',
      viewport: { width: 360, height: 780 } });
    const external = [], errors = [];
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (!r.url().startsWith('file:')) external.push(r.resourceType()); });
    await page.goto(url);
    await initial(page);
    await exampleCheck(page, minimum);
    if (minimum === 16) {
      await mathCheck(page);
      await fractionalCheck(page);
      await invalidCheck(page);
    }
    await longCheck(page, minimum);
    const stored = await page.evaluate(async () => ({
      local: localStorage.length, session: sessionStorage.length,
      indexed: (await indexedDB.databases()).length, cache: (await caches.keys()).length
    }));
    assert.deepEqual(stored, { local: 0, session: 0, indexed: 0, cache: 0 });
    await page.goto(url);
    await page.reload();
    await initial(page);
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    console.log('통과 · 최소 글자 ' + minimum + 'px, 화면·인쇄·계산·초기화, 외부 요청 0건');
  } finally {
    await browser.close();
  }
}
