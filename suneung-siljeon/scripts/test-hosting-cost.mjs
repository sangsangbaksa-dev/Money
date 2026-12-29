// 합성 첫 방문 수와 운영 조건으로 로컬 크레딧 계산을 검사한다. 외부 요청과 실물 출력은 막는다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL('../docs/hosting-cost.html', import.meta.url).href;

// 수능실전 v459 묶음판(fb987f1)의 캐시 없는 390×844 첫 방문 측정. 요청 건수, 원본 바이트, 텍스트만 gzip 처리한 바이트.
const measured = {
  intro: [32, 288021, 192116], math: [9, 37641, 15214], academy: [8, 75496, 25432],
  demo: [21, 1464060, 498348], scan: [21, 1464060, 498348], workbook: [21, 1373974, 466243],
  year: [21, 118451, 59621], sound: [14, 67158, 26371], omr: [10, 59335, 24264]
};
const read = (page, id) => page.locator('#' + id).textContent();
async function put(page, values) {
  await page.evaluate(values => {
    let last;
    for (const [id, value] of Object.entries(values)) {
      last = document.getElementById(id);
      if (last.disabled || last.readOnly) throw new Error('수정할 수 없는 값 ' + id);
      last.value = String(value);
    }
    last.dispatchEvent(new Event('input', { bubbles: true }));
  }, values);
}
async function amounts(page, used, balance, margin, state) {
  const actual = await page.evaluate(() => ['used', 'balance', 'margin', 'state'].map(id => document.getElementById(id).textContent));
  assert.deepEqual(actual, [used, balance, margin, state]);
}
async function initial(page) {
  assert.ok(await page.locator('#inactive').isHidden());
  assert.equal(await read(page, 'mode'), '가상 예시');
  assert.match(await page.locator('.notes').innerText(), /v459 묶음판[\s\S]*178건에서 21건[\s\S]*30건에서 32건/);
  assert.match(await read(page, 'demo-size'), /요청 21건 · 1\.46 MB/);
  await amounts(page, '137.00', '163.00', '133.00', '예비분 확보 가능');
  assert.match(await read(page, 'recap'), /148\.00크레딧 남습니다/);
  assert.match(await read(page, 'volume'), /62,300건.*1\.13 GB/);
  assert.equal(await read(page, 'page-total'), '35.00크레딧');
  const parts = await page.locator('#breakdown dd').allTextContents();
  assert.deepEqual(parts, ['12.46', '22.54', '90.00', '5.00', '7.00', '0.00']);
  assert.equal(await page.locator('#pages .row').count(), 9);
  const inputs = await page.evaluate(() => Object.fromEntries(
    [...document.querySelectorAll('input[type=text]')].map(el => [el.id, Number(el.value)])));
  for (const [id, values] of Object.entries(measured)) {
    assert.deepEqual(['n', 'raw', 'gzip'].map(key => inputs[id + '-' + key]), values);
    const [req, bytes] = values;
    assert.equal(await read(page, id + '-unit'), (req / 5 + bytes / 50000).toFixed(2));
  }
  assert.deepEqual(['cap', 'publish', 'request', 'bandwidth', 'compute'].map(id => inputs[id]), [300, 15, 2, 20, 10]);
  assert.ok(await page.locator('input').evaluateAll(list => list.every(el => el.labels.length > 0)));
  assert.match(await page.locator('.limit').innerText(), /300크레딧.*같은 팀의 모든 사이트와 앱이 멈추고/);
  assert.equal(await page.locator('time').getAttribute('datetime'), '2026-12-30');
  const sources = await page.locator('footer a').evaluateAll(links =>
    links.filter(a => a.relList.contains('noreferrer') && a.relList.contains('noopener')).map(a => a.href));
  const docs = 'https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/';
  assert.deepEqual(sources, ['https://vercel.com/legal/terms', 'https://www.netlify.com/solutions/web-applications/',
    docs + 'credit-based-pricing-plans/', docs + 'how-credits-work/', docs + 'billing-faq-for-credit-based-plans/']);
}
async function calculations(page) {
  await page.check('[value=gzip]');
  await amounts(page, '124.16', '175.84', '145.84', '예비분 확보 가능');
  assert.equal(await read(page, 'part-web'), '12.46', '압축 기준을 바꿔도 요청 수 유지');
  assert.equal(await read(page, 'part-data'), '9.70');
  for (const [id, [req, , gzip]] of Object.entries(measured))
    assert.equal(await read(page, id + '-unit'), (req / 5 + gzip / 50000).toFixed(2));
  await page.click('#clear');
  await amounts(page, '0.00', '300.00', '270.00', '예비분 확보 가능');
  await page.fill('#demo-visits', '1,000');
  await amounts(page, '14.17', '285.83', '255.83', '예비분 확보 가능');
  await page.check('[value=raw]');
  await amounts(page, '33.48', '266.52', '236.52', '예비분 확보 가능');
  await page.click('#example');
  await initial(page);
  await page.click('#undo');
  assert.equal(await page.inputValue('#demo-visits'), '1,000');
  await amounts(page, '33.48', '266.52', '236.52', '예비분 확보 가능');
  await page.click('#clear');
  await put(page, { deploys: 18 });
  await amounts(page, '270.00', '30.00', '0.00', '추가 여유 없음');
  await put(page, { deploys: 19 });
  await amounts(page, '285.00', '15.00', '15.00', '예비분 부족');
  assert.match(await read(page, 'recap'), /한도를 모두 씁니다/);
  await put(page, { deploys: 20 });
  await amounts(page, '300.00', '0.00', '30.00', '전액 소진');
  await put(page, { deploys: 21 });
  await amounts(page, '315.00', '15.00', '45.00', '한도 초과');
  assert.equal(await read(page, 'balance-name'), '한도 초과분');
  await put(page, { deploys: 0, other: '299.9999', reserve: 0 });
  await amounts(page, '300 미만', '0.01 미만', '0.01 미만', '예비분 확보 가능');
  assert.match(await read(page, 'recap'), /300크레딧 미만.*한도를 넘깁니다/);
  await put(page, { moreRequests: 1 });
  await amounts(page, '300 초과', '0.01 미만', '0.01 미만', '한도 초과');
  await put(page, { other: 0, moreRequests: 0, functions: 1.5, deploys: 19 });
  await amounts(page, '300.00', '0.00', '0.00', '전액 소진');
  // 단가·측정값은 기본값과 다르게 바꿔 중복 합산이나 고정 수치가 없는지 확인한다.
  await put(page, { cap: 70, deploys: 4, publish: 7.5, functions: 1.75, compute: 2.5, moreRequests: 10000,
    request: 3.5, moreGB: 1.25, bandwidth: 4, other: 0.125, reserve: 30 });
  await amounts(page, '43.00', '27.00', '3.00', '예비분 부족');
  assert.match(await read(page, 'basis'), /별도 가정/);
  await put(page, { 'intro-visits': 2, 'intro-n': 5000, 'intro-raw': 500000000, 'intro-gzip': 250000000 });
  await amounts(page, '50.50', '19.50', '10.50', '예비분 부족');
  await page.check('[value=gzip]');
  await amounts(page, '48.50', '21.50', '8.50', '예비분 부족');
  await page.click('#example');
  await initial(page);
}
// 고정된 100가지 사용량을 별도 산식으로 검산한다. 소수점 반올림 경계는 위의 정확한 예시에서 검사한다.
async function combinations(page) {
  const mismatches = await page.evaluate(ids => {
    let seed = 95201075;
    const gen = n => { seed = (1664525 * seed + 1013904223) >>> 0; return seed % n; };
    const by = id => document.getElementById(id), failed = [];
    for (let k = 0; k < 100; k++) {
      let web = 0, bytes = 0;
      const method = k % 2 ? 'gzip' : 'raw';
      by('inputs').elements.method.value = method;
      for (const id of ids) {
        const visits = gen(1200), requests = gen(200) + 1, transfer = gen(1800000);
        by(id + '-visits').value = visits;
        by(id + '-n').value = requests;
        by(id + '-' + method).value = transfer;
        web += visits * requests;
        bytes += visits * transfer;
      }
      const v = { moreGB: gen(1234) / 1000, moreRequests: gen(8000), functions: gen(8754) / 1000,
        deploys: gen(12), other: gen(50000) / 1000, reserve: gen(51), publish: gen(17999) / 1000,
        compute: gen(16000) / 1000, bandwidth: gen(25000) / 1000, request: gen(3300) / 1000, cap: gen(800) + 100 };
      for (const [id, n] of Object.entries(v)) by(id).value = n;
      by('intro-visits').dispatchEvent(new Event('input', { bubbles: true }));
      const amount = (web + v.moreRequests) / 10000 * v.request + (bytes / 1e9 + v.moreGB) * v.bandwidth +
        v.functions * v.compute + v.deploys * v.publish + v.other;
      const balance = v.cap - amount, room = balance - v.reserve;
      const state = balance < 0 ? '한도 초과' : room < 0 ? '예비분 부족' : '예비분 확보 가능';
      const expected = [amount, balance, room].map(x => Math.abs(x).toFixed(2));
      const actual = ['used', 'balance', 'margin'].map(id => by(id).textContent.replaceAll(',', ''));
      if (expected.some((x, i) => x !== actual[i]) || by('state').textContent !== state) failed.push(k);
    }
    return failed;
  }, Object.keys(measured));
  assert.deepEqual(mismatches, []);
  await page.click('#example');
  await initial(page);
}
async function invalid(page) {
  for (const [id, value] of [['intro-visits', ''], ['functions', '-1'], ['omr-n', '1.5'], ['math-raw', '1,00'],
    ['deploys', '1e6'], ['compute', '0.00001'], ['reserve', '99999999999'], ['cap', 0], ['moreRequests', '0x10']]) {
    const before = await page.inputValue('#' + id);
    await put(page, { [id]: value });
    assert.equal(await page.getAttribute('#' + id, 'aria-invalid'), 'true', id);
    assert.equal(await read(page, 'used'), '—');
    assert.equal(await read(page, 'part-web'), '—');
    assert.ok(await page.locator('#print').isDisabled());
    assert.equal(await page.locator('#paper tr').count(), 0);
    if (id === 'cap') {
      await page.emulateMedia({ media: 'print' });
      assert.equal(await page.locator('#paper:visible,#breakdown:visible').count(), 0);
      assert.match(await page.locator('body').innerText(), /계산 보류/);
      await page.emulateMedia({ media: 'screen' });
    }
    await page.click('#back');
    assert.equal(await page.evaluate(() => document.activeElement.id), id);
    await put(page, { [id]: before });
    assert.ok(await page.locator('#print').isEnabled());
  }
  await initial(page);
}
async function layout(page, width) {
  await page.setViewportSize({ width, height: 800 });
  const issues = await page.evaluate(() => {
    const problems = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push('화면 가로 스크롤');
    const targets = document.querySelectorAll('h1,h2,legend,label,dt,dd,strong,summary,button,input,p:not(.vh),small');
    for (const el of targets) {
      const box = el.getBoundingClientRect();
      if (!box.width) continue;
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 2) problems.push(el.id || el.tagName);
      if (el.matches('input[type=text],button') && box.height < 44) problems.push('터치 높이 ' + el.id);
      if (box.left < -1 || box.right > innerWidth + 1) problems.push('화면 밖 ' + el.id);
    }
    return problems;
  });
  assert.deepEqual(issues, [], width + 'px');
}
async function print(page, expected) {
  const before = await page.evaluate(() => window.printCalls);
  await page.click('#print');
  assert.equal(await page.evaluate(() => window.printCalls), before + 1);
  await page.emulateMedia({ media: 'print' });
  const text = await page.locator('body').innerText();
  assert.ok(text.includes(expected));
  assert.match(text, /월 한도와 단가/);
  assert.match(text, /1,464,060\s+498,348/);
  assert.doesNotMatch(text, /예시 복원|계산 결과 보기|첫 오류로 이동|되돌리기/);
  assert.equal(await page.locator('input:visible,button:visible').count(), 0);
  assert.equal(await page.locator('#paper tbody tr').count(), 9);
  assert.ok(await page.locator('#summary dt').evaluateAll(items =>
    items.every(el => getComputedStyle(el).color === 'rgb(17, 17, 17)')), '인쇄 제목과 흰 종이 대비');
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  assert.equal((pdf.match(/\/Type\s*\/Page\b/g) || []).length, 1, '기본 예시는 A4 한 장');
  const box = pdf.match(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/);
  assert.ok(box && Math.abs(Number(box[1]) - 595) < 2 && Math.abs(Number(box[2]) - 842) < 2, 'A4 세로');
  await page.emulateMedia({ media: 'screen' });
}
for (const minimum of [16, 28]) {
  const browser = await chromium.launch({ args: ['--blink-settings=minimumFontSize=' + minimum] });
  try {
    const ctx = await browser.newContext({ offline: true, serviceWorkers: 'block' });
    const page = await ctx.newPage(), issues = [];
    page.setDefaultTimeout(6000);
    page.on('request', r => { if (!r.url().startsWith('file:')) issues.push(r.resourceType()); });
    page.on('pageerror', e => issues.push(e.message));
    await page.addInitScript(() => {
      window.printCalls = 0;
      window.print = () => { window.printCalls++; };
      for (const op of ['open', 'deleteDatabase']) IDBFactory.prototype[op] = () => { throw Error('DB 사용 금지'); };
    });
    await page.goto(url);
    await initial(page);
    if (minimum === 16) {
      await calculations(page);
      await invalid(page);
      await combinations(page);
      const fallback = await browser.newPage({ javaScriptEnabled: false, offline: true });
      await fallback.goto(url);
      assert.ok(await fallback.locator('#inactive').isVisible());
      assert.ok(await fallback.locator('#calculator').isHidden());
      assert.ok(await fallback.locator('#print').isDisabled());
      await fallback.close();
    }
    await page.locator('#settings').evaluate(el => { el.open = true; });
    for (const width of [195, 320, 390, 641, 768, 1280]) await layout(page, width);
    await print(page, '137.00');
    await page.setViewportSize({ width: 320, height: 760 });
    await page.check('[value=gzip]');
    await print(page, '124.16');
    await put(page, { 'demo-visits': '9,999,999,999', 'demo-n': '9999999999', 'demo-gzip': '9999999999' });
    assert.equal(await read(page, 'state'), '한도 초과');
    assert.doesNotMatch(await read(page, 'used'), /NaN|Infinity|e\+/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    await page.reload();
    await initial(page);
    assert.deepEqual(issues, []);
    console.log('호스팅 계산 통과 · 최소 글꼴 ' + minimum + 'px, 한도·입력·외부 요청 0건·A4 확인');
  } finally { await browser.close(); }
}
