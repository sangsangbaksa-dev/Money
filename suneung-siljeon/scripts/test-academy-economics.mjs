// 실제 학원 정보나 서버 없이 운영자가 파일을 더블클릭하는 조건에서 검사합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL('../docs/academy-economics.html', import.meta.url).href;
const ids = ['count', 'price', 'refund', 'fee', 'minutes', 'hourly', 'variable', 'fixed'];
const example = [12, '50,000', 5, 3, 45, '20,000', '2,000', '300,000'];
const maximum = ['100,000', '10,000,000', '99.99', '99.99', '10,000', '1,000,000', '10,000,000', '1,000,000,000'];
const result = page => page.locator('dd').allTextContents();
const active = page => page.evaluate(() => document.activeElement.id);
// 기존 여덟 조건의 순서를 유지하고 마지막에 무료 시범 수를 추가한다.
const values = page => page.evaluate(ids => ids.map(key => document.getElementById(key).value), ids);

async function enter(page, numbers) {
  await page.evaluate(({ ids, numbers }) => {
    document.activeElement.blur();
    ids.forEach((key, i) => { document.getElementById(key).value = numbers[i] ?? ''; });
    document.getElementById('free').value = numbers[8] ?? '0';
    document.getElementById('count').dispatchEvent(new Event('input', { bubbles: true }));
  }, { ids, numbers });
}

async function checkNumbers(page) {
  assert.match(await page.getAttribute('#price', 'aria-describedby'), /price-basis/);
  await enter(page, [1, 50000, 0, 0, 30, 20000, 1000, 30000]);
  assert.deepEqual(await result(page), ['흑자 9,000원', '1곳', '41,000원']);
  for (const id of ['minutes', 'hourly', 'variable', 'fixed', 'fee', 'refund']) {
    const before = await page.inputValue('#' + id);
    await page.fill('#' + id, '');
    assert.deepEqual(await result(page), ['—', '—', '—'], id);
    assert.equal(await page.innerText('#contribution-one'), '—');
    await page.fill('#' + id, before);
  }
  // 손익분기점 아래·위와 아주 작은 손실도 반올림한 금액으로 판정하면 안 됩니다.
  const cases = [
    [example, ['흑자 48,900원', '11곳', '45,578원'], /1곳 줄어도/],
    [[10, 50000, 5, 3, 45, 20000, 2000, 300000], ['적자 9,250원', '11곳', '51,004원'], /1곳이 더.*1,004원/],
    [[3, 100, 0, 7, 0, 0, 0, 279], ['0원', '3곳', '100원'], /매출과 비용이 같/],
    [[3, 1, 0, '66.66', 0, 0, 0, 1], ['흑자 1원 미만', '3곳', '1원'], /한 곳만 줄어도/],
    [[3, 1, 0, '66.67', 0, 0, 0, 1], ['적자 1원 미만', '4곳', '2원'], /1곳이 더/],
    [[60, 0, 0, 0, 1, 1, 0, 0], ['적자 1원', '도달 불가', '1원'], /손실/],
    [[1, 1, 0, 50, 0, 0, 0, 0], ['흑자 1원', '0곳', '0원'], /첫 학원/],
    [[1, 1, 50, 0, 0, 0, 0, 1], ['적자 1원', '2곳', '2원'], /1곳이 더/],
    [[1, 0, 0, 0, 0, 0, 0, 1], ['적자 1원', '도달 불가', '1원'], /고정비를 충당할 수 없/],
    [[1, 0, 0, 0, 0, 0, 0, 0], ['0원', '0곳', '0원'], /기여이익과 고정비/],
    [[0, 0, 0, 0, 0, 0, 0, 0], ['0원', '0곳', '계산 보류'], /0곳/],
    [[0, 400, 0, 0, 0, 0, 0, 1000], ['적자 1,000원', '3곳', '계산 보류'], /0곳/],
    [[3, 20, 100, 3, 1, 1, 0, 1], ['적자 1원', '도달 불가', '도달 불가'], /100%/],
    [[3, 20, 5, 100, 0, 0, 0, 1], ['적자 1원', '도달 불가', '도달 불가'], /100%/],
    [[3, 20, 100, 100, 0, 0, 0, 0], ['0원', '0곳', '0원'], /100%/],
    [[11, 50000, 5, 3, 45, 20000, 2000, 300000, 1], ['흑자 2,825원', '11곳', '49,722원'], /무료 시범 1곳 비용 17,000원/],
    [[10, 50000, 5, 3, 45, 20000, 2000, 300000, 2], ['적자 43,250원', '12곳', '54,694원'], /무료 시범 2곳 비용 34,000원/],
    [[11, 50000, 5, 3, 46, 20000, 2000, 300000, 1], ['적자 1,175원', '12곳', '50,116원'], /17,333원/],
    [[0, 50000, 5, 3, 45, 20000, 2000, 300000, 12], ['적자 504,000원', '18곳', '계산 보류'], /유료 학원이 0곳/],
    [[0, 0, 0, 0, 45, 20000, 2000, 300000, 12], ['적자 504,000원', '도달 불가', '계산 보류'], /무료 시범/],
    [[1, 20, 0, 0, 0, 0, 10, 0, 2], ['적자 10원', '2곳', '30원'], /1곳이 더/],
    [[1, 10, 0, 0, 0, 0, 10, 0, 1], ['적자 10원', '도달 불가', '20원'], /무료 지원비/],
    [[1, 1, 0, 0, 1, 1, 0, 0, 59], ['0원', '1곳', '1원'], /매출과 비용이 같/],
    [[...maximum, '100,000'], ['적자 35,334,333,323,333원', '도달 불가', '35,334,333,333,333,334원'], /입력 한도/],
    [maximum, ['적자 17,667,666,656,667원', '도달 불가', '17,667,666,666,666,667원'], /입력 한도/],
  ];
  for (const [numbers, expected, reason] of cases) {
    await enter(page, numbers);
    assert.deepEqual(await result(page), expected, String(numbers));
    assert.match(await page.innerText('#guide'), reason);
  }
  // 안내한 손익분기 기준에서 학원 한 곳 또는 이용료 1원을 빼면 실제로 적자인지 대조합니다.
  for (const [values] of cases) {
    const [n, p, r, f, m, h, v, fixed, free = 0] = values.map(x => Number(String(x).replaceAll(',', '')));
    if (!n || r === 100 || f === 100) continue;
    await enter(page, values);
    const [, count, price] = await result(page);
    const digits = label => BigInt(label.replace(/[^0-9]/g, ''));
    const retained = BigInt(Math.round((100 - r) * 100)) * BigInt(Math.round((100 - f) * 100));
    const covers = (sites, payment) =>
      sites * payment * retained * 60n >= (BigInt(fixed * 60) + (sites + BigInt(free)) * BigInt(m * h + v * 60)) * 100000000n;
    const floor = digits(price);
    assert.ok(covers(BigInt(n), floor));
    if (floor) assert.ok(!covers(BigInt(n), floor - 1n));
    if (count !== '도달 불가') {
      const needed = digits(count);
      assert.ok(covers(needed, BigInt(p)));
      if (needed) assert.ok(!covers(needed - 1n, BigInt(p)));
    }
  }
  await enter(page, [0, 50000, 5, 3, 45, 20000, 2000, 300000, 12]);
  const total = key => page.textContent('#' + key + '-total');
  for (const key of ['revenue', 'returned', 'charged']) assert.equal(await total(key), '0원');
  assert.equal(await total('labor'), '180,000원');
  assert.equal(await total('other'), '24,000원');
  assert.equal(await total('contribution'), '−204,000원');
  await enter(page, [0, '', '', '', 45, 20000, 2000, 300000, 12]);
  assert.deepEqual(await result(page), ['적자 504,000원', '계산 보류', '계산 보류']);
  assert.equal(await page.textContent('#revenue-one'), '—');
  assert.equal(await total('revenue'), '0원');
  await page.fill('#fee', '101');
  assert.equal(await page.getAttribute('#fee', 'aria-invalid'), 'true');
  await page.fill('#fee', '');
  await page.fill('#count', '1');
  assert.deepEqual(await result(page), ['—', '—', '—']);
  assert.equal(await page.locator('#price:required,#fee:required,#refund:required').count(), 3);
  await enter(page, [60, 0, 0, 0, 1, 1, 0, 0]);
  assert.equal(await page.textContent('#labor-one'), '1원 미만');
  assert.equal(await page.textContent('#labor-total'), '1원');
  assert.equal(await page.textContent('#contribution-total'), '−1원');
}

async function checkActions(page) {
  assert.deepEqual(await values(page), ids.map(() => ''));
  assert.equal(await page.getByRole('textbox').count(), 9);
  assert.equal(await page.inputValue('#free'), '0');
  assert.equal(await page.getByRole('textbox', { name: /무료 시범 학원 수.*곳/ }).count(), 1);
  assert.equal(await page.getByRole('textbox', { name: /학원당 이용료.*원/ }).count(), 1);
  assert.equal(await page.getByRole('table', { name: '계산 내역' }).count(), 1);
  assert.equal(await page.getByRole('rowheader').count(), 6);
  assert.equal(await page.getByRole('columnheader').count(), 3);
  await page.click('#print');
  assert.equal(await page.evaluate(() => window.prints), 1);
  await page.focus('#count');
  await page.keyboard.type('7');
  await page.keyboard.press('Tab');
  assert.equal(await active(page), 'free');
  await page.fill('#free', '3');
  await page.keyboard.press('Tab');
  assert.equal(await active(page), 'price');
  await page.keyboard.type('12345');
  await page.keyboard.press('Enter');
  assert.equal(await active(page), 'refund');
  assert.equal(await page.inputValue('#price'), '12,345');
  await page.focus('#example');
  await page.keyboard.press('Space');
  assert.equal(await page.innerText('#mode'), '가상 예시');
  assert.deepEqual(await values(page), example.map(String));
  assert.equal(await page.inputValue('#free'), '0');
  await page.fill('#free', '');
  assert.deepEqual(await result(page), ['흑자 48,900원', '11곳', '45,578원']);
  assert.deepEqual(await page.locator('td').allTextContents(), [
    '50,000원', '600,000원', '2,500원', '30,000원', '1,425원', '17,100원',
    '15,000원', '180,000원', '2,000원', '24,000원', '29,075원', '348,900원',
  ]);
  await page.fill('#price', '10101');
  assert.equal(await page.inputValue('#price'), '10101', '새 숫자가 기존 값과 합쳐지지 않아야 합니다.');
  await page.fill('#price', '50000');
  await page.fill('#count', '10');
  await page.keyboard.press('Enter');
  assert.equal(await active(page), 'summary');
  assert.equal(await page.innerText('#profit'), '적자 9,250원');
  await page.click('#example');
  assert.equal(await page.innerText('#mode'), '직접 입력');
  assert.equal(await page.inputValue('#free'), '3');
  assert.deepEqual(await values(page), ['7', '12,345', '', '', '', '', '', '']);
  assert.deepEqual(await result(page), ['—', '—', '—']);
  await page.click('#print');
  assert.equal(await active(page), 'refund');
  assert.equal(await page.evaluate(() => window.prints), 1);

  for (const [id, value] of [
    ['free', '-1'], ['free', '1.2'], ['free', '100001'], ['count', '-1'], ['count', '1.2'], ['count', '1e3'], ['price', '12,34'],
    ['refund', '0.001'], ['fee', '100.01'], ['hourly', '0x10'], ['variable', ' '],
    ['fixed', 'TEST-NOT-A-NUMBER'], ...ids.map((key, i) => [key, Number(String(maximum[i]).replaceAll(',', '')) + 1]),
  ]) {
    await enter(page, example);
    await page.fill('#' + id, String(value));
    await page.click('#print');
    assert.equal(await active(page), id, id + ' ' + value);
    assert.equal(await page.getAttribute('#' + id, 'aria-invalid'), 'true');
    assert.ok(await page.isVisible('#' + id + '-error'));
    assert.deepEqual(await result(page), ['—', '—', '—']);
    assert.equal(await page.textContent('#contribution-total'), '—');
    assert.equal(await page.evaluate(() => window.prints), 1);
  }
  await enter(page, example);
  await page.click('#print');
  assert.equal(await page.evaluate(() => window.prints), 2);
  assert.equal(await page.locator('[aria-invalid=true]').count(), 0);
  await page.reload();
  assert.deepEqual(await values(page), ids.map(() => ''));
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
}

async function checkLayout(page, width, print = false) {
  await page.setViewportSize({ width, height: 800 });
  const layout = await page.evaluate(() => {
    const elements = [...document.querySelectorAll('h1,h2,label,button,p,dt,dd,span,tbody th,td,input')];
    const visible = elements.filter(el => el.clientWidth > 0);
    return {
      clipped: visible.filter(el => el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)
        .map(el => el.id || el.tagName),
      overflow: document.documentElement.scrollWidth - innerWidth,
      smallest: Math.min(...visible.map(el => parseFloat(getComputedStyle(el).fontSize) * (el.currentCSSZoom ?? 1))),
    };
  });
  assert.deepEqual(layout.clipped, [], '글자 잘림 ' + width + 'px');
  assert.ok(layout.overflow <= 1);
  if (print) assert.ok(layout.smallest >= 13, '인쇄 글자 과도한 축소');
}

async function checkPaper(page, pattern) {
  await page.emulateMedia({ media: 'print' });
  await checkLayout(page, 688, true);
  const text = await page.locator('body').innerText();
  assert.match(text, pattern);
  assert.match(text, /시범 운영은 무료/);
  assert.match(text, /학원 한 곳의 한 달 총액.*세금을 제외/);
  assert.doesNotMatch(text, /TEST-NOT|계산 결과로 이동|손익 확인|내 입력으로 복귀|NaN|Infinity/);
  const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true });
  assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1);
  await page.emulateMedia({ media: 'screen' });
}

async function check(minimumFontSize) {
  const browser = await chromium.launch({ args: ['--blink-settings=minimumFontSize=' + minimumFontSize] });
  try {
    const page = await browser.newPage({ offline: true, serviceWorkers: 'block',
      viewport: { width: 320, height: 700 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('request', request => {
      if (!request.url().startsWith('file:') || request.method() !== 'GET') errors.push('외부 요청');
    });
    await page.addInitScript(() => {
      window.prints = 0;
      window.print = () => { window.prints++; };
    });
    await page.goto(url);
    assert.ok(await page.isHidden('#inactive'));
    if (!minimumFontSize) {
      await checkActions(page);
      await checkNumbers(page);
    }
    await enter(page, []);
    await checkPaper(page, /직접 입력/);
    await page.click('#example');
    for (const width of [320, 360, 768, 1024, 1366]) await checkLayout(page, width);
    assert.equal(await page.textContent('#price-value'), '50,000원');
    await checkPaper(page, /흑자 48,900원/);
    await page.fill('#count', '10');
    await page.fill('#free', '2');
    assert.equal(await page.textContent('#free-value'), '2곳');
    await checkPaper(page, /무료 시범 2곳 비용 34,000원/);
    await enter(page, [0, '', '', '', 45, 20000, 2000, 300000, 12]);
    await checkPaper(page, /적자 504,000원/);
    await page.click('#example');
    await enter(page, maximum);
    for (const width of [320, 440, 768, 840, 1366]) await checkLayout(page, width);
    await checkPaper(page, /17,667,666,656,667원/);
    await enter(page, [...maximum, '100,000']);
    await checkLayout(page, 320);
    await checkPaper(page, /35,334,333,323,333원/);
    await enter(page, ['TEST-NOT-A-NUMBER']);
    await checkPaper(page, /입력 범위/);
    await enter(page, ['100001']);
    assert.ok(await page.isVisible('#count-error'));
    await page.emulateMedia({ forcedColors: 'active' });
    await checkLayout(page, 320);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

for (const minimum of [0, 18, 28]) await check(minimum);
console.log('ACADEMY ECONOMICS OK · 로컬 파일, 무료·유료 혼합, 계산 경계, 가상 예시 복귀, 키보드, 큰 글자, A4 한 장');
