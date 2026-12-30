// 시범 도입을 검토하는 운영자의 오프라인 환경에서 가상 기록으로만 확인한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL('../docs/academy-pilot-check.html', import.meta.url).href;
const shots = process.env.SS_PILOT_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch();
const errors = [];
try {
  const context = await browser.newContext({ offline: true, locale: 'ko-KR' });
  await context.route('**/*', route => {
    if (route.request().url().startsWith('file:')) return route.continue();
    errors.push('외부 요청');
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.addInitScript(() => {
    window.printCalls = 0;
    window.print = () => { window.printCalls++; };
    for (const method of ['setItem', 'clear', 'removeItem']) {
      Storage.prototype[method] = () => { throw new Error('저장소 접근'); };
    }
  });
  await page.goto(url);
  const text = id => page.innerText('#' + id);
  const result = async expected => assert.equal(await text('result'), expected);
  const focus = async id => {
    await page.click('#focus');
    assert.equal(await page.evaluate(() => document.activeElement.id), id);
  };
  const capture = async file => {
    if (shots) await page.screenshot({ path: join(shots, file + '.png'), fullPage: true });
  };
  const print = async file => {
    const pdf = await page.pdf({ preferCSSPageSize: true, path: shots ? join(shots, file + '.pdf') : undefined });
    assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, 1, file);
  };

  await result('정확성 확인 필요');
  await focus('errors');
  assert.ok(await page.isHidden('#inactive'));
  await capture('blank');
  await page.fill('#errors', '2');
  await result('검증 중단');
  assert.equal(await text('price'), '대기');
  await page.fill('#goal', '311');
  await page.click('#demo');
  assert.match(await text('decision'), /가상 예시/);
  const pass = '다른 학원에서 재검증';
  await result(pass);
  assert.equal(await text('diffA'), '120초 단축');
  assert.equal(await text('diffB'), '90초 단축');
  assert.equal(await text('net'), '150초 단축');
  await page.fill('#errors', '5');
  await page.click('#demo');
  assert.equal(await page.inputValue('#errors'), '2');
  assert.equal(await page.inputValue('#goal'), '311');
  assert.equal(await page.inputValue('#cap'), '');
  for (const id of ['scope', 'tax', 'classes']) assert.equal(await page.inputValue('#' + id), '');
  assert.equal(await page.isChecked('#known'), false);
  assert.equal(await text('mode'), '직접 입력');
  await result('검증 중단');

  const complete = {
    errors: '0', goal: '60', setup: '30', oldA: '210', newA: '150', oldB: '130', newB: '100',
    solo: 'alone', date: '2028-02-29', step: 'consult', scope: 'academy', classes: '4',
    tax: 'excluded', cap: '50,000', minimum: '50000',
    profit: 'positive', known: true
  };
  const enter = async overrides => page.evaluate(values => {
    document.activeElement.blur();
    for (const [id, value] of Object.entries(values)) {
      const field = document.getElementById(id);
      if (id === 'known') field.checked = value;
      else field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, { ...complete, ...overrides });

  await enter({});
  await result(pass);
  assert.equal(await text('net'), '60초 단축');
  assert.equal(await page.isHidden('#focus'), true);
  await page.click('#demo');
  await page.click('#demo');
  await result(pass);
  assert.equal(await page.inputValue('#date'), complete.date);
  assert.equal(await page.inputValue('#classes'), complete.classes);
  assert.equal(await page.isChecked('#known'), true);

  const hold = '재사용 판단 보류';
  const price = '가격 검토 보류';
  const stop = '확대 중단';
  const cases = [
    [{ errors: '1', oldA: '1', profit: 'negative' }, '검증 중단', 'errors'],
    [{ errors: '' }, '정확성 확인 필요', 'errors'],
    [{ oldA: '150', oldB: '300' }, stop, 'newA'],
    [{ newB: '130', newA: '5' }, stop, 'newB'],
    [{ newB: '131', newA: '5' }, stop, 'newB'],
    [{ setup: '31' }, stop, 'setup'],
    [{ setup: '0', goal: '90' }, pass],
    [{ setup: '90' }, stop, 'setup'],
    [{ solo: 'help' }, stop, 'solo'],
    [{ solo: '' }, hold, 'solo'],
    [{ date: '' }, hold, 'date'],
    [{ step: '' }, hold, 'step'],
    [{ step: 'none' }, stop, 'step'],
    [{ step: 'prepare' }, pass],
    [{ step: 'all' }, pass],
    [{ scope: '' }, price, 'scope'],
    [{ scope: 'class', classes: '8', cap: '100,000' }, price, 'scope'],
    [{ scope: 'class', classes: '1' }, price, 'scope'],
    [{ classes: '' }, price, 'classes'],
    [{ classes: '1' }, pass],
    [{ classes: '999' }, pass],
    [{ tax: '' }, price, 'tax'],
    [{ tax: 'included', cap: '100,000' }, price, 'tax'],
    [{ cap: '' }, price, 'cap'],
    [{ cap: '0', minimum: '0' }, price, 'cap'],
    [{ minimum: '' }, price, 'minimum'],
    [{ cap: '49,999' }, price, 'minimum'],
    [{ minimum: '0', cap: '1' }, pass],
    [{ profit: '' }, price, 'profit'],
    [{ profit: 'negative' }, price, 'profit'],
    [{ profit: 'zero' }, price, 'profit'],
    [{ known: false }, price, 'known'],
    ...['goal', 'setup', 'oldA', 'oldB', 'newA', 'newB'].map(id => [{ [id]: '' }, hold, id])
  ];
  for (const [changes, expected, next] of cases) {
    await enter(changes);
    await result(expected);
    if (next) await focus(next);
    if (expected === price) assert.equal(await text('reuse'), '조건 충족');
    if ([stop, hold].includes(expected)) assert.equal(await text('price'), '대기');
  }
  for (const [id, invalid] of [
    ['errors', '-1'], ['errors', '1e3'], ['goal', '0'], ['goal', '3.5'], ['oldA', '0'], ['newB', '0'],
    ['setup', '-1'], ['classes', '0'], ['classes', '1.5'], ['classes', '1,000'],
    ['cap', '500,00'], ['cap', '10,000,001'], ['minimum', '9'.repeat(80)]
  ]) {
    await enter({ [id]: invalid });
    assert.equal(await page.getAttribute('#' + id, 'aria-invalid'), 'true');
    assert.notEqual(await text('result'), pass);
  }
  // 단위나 세금 기준을 바꿔도 입력액은 그대로 두되 이전 손익 확인은 재사용하지 않는다.
  for (const [id, value] of [['scope', 'class'], ['tax', 'included'], ['classes', '7']]) {
    await enter({});
    if (id === 'classes') await page.fill('#classes', value);
    else await page.selectOption('#' + id, value);
    await result(price);
    assert.equal(await page.inputValue('#cap'), complete.cap);
    assert.equal(await page.inputValue('#profit'), '');
    assert.equal(await page.isChecked('#known'), false);
    assert.equal(await page.isDisabled('#known'), true);
    await page.selectOption('#profit', 'positive');
    if (id !== 'classes') {
      assert.equal(await page.isDisabled('#known'), true);
      await page.selectOption('#' + id, complete[id]);
      assert.equal(await page.inputValue('#profit'), '');
      await result(price);
    }
  }
  await enter({ setup: '100' });
  assert.equal(await text('net'), '10초 더 걸림');
  await enter({ setup: '90' });
  assert.equal(await text('net'), '변화 없음');
  await enter({ setup: '' });
  assert.equal(await text('net'), '미측정');
  await enter({ oldB: '2,000' });
  assert.equal(await text('usual'), '2,210초');
  assert.equal(await text('net'), '1,930초 단축');
  await page.fill('#cap', '60,000');
  assert.equal(await page.isChecked('#known'), false);
  assert.equal(await page.inputValue('#profit'), '');
  assert.equal(await page.isDisabled('#known'), true);
  await result(price);
  await page.selectOption('#profit', 'positive');
  await page.check('#known');
  await result(pass);
  await page.selectOption('#profit', 'zero');
  assert.equal(await page.isChecked('#known'), false);
  await page.check('#known');
  await result(price);

  await enter({});
  await page.click('#demo');
  for (const [width, scheme] of [[1280, 'light'], [960, 'dark'], [768, 'light'], [390, 'light'], [360, 'dark'], [320, 'light']]) {
    await page.emulateMedia({ media: 'screen', colorScheme: scheme });
    await page.setViewportSize({ width, height: 850 });
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
    await capture('example-' + width);
    await result(pass);
  }
  await page.click('a[href="#decision"]');
  await page.waitForFunction(() => document.getElementById('decision').getBoundingClientRect().top < innerHeight);
  await page.click('#print');
  assert.equal(await page.evaluate(() => window.printCalls), 1);
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  assert.equal(await page.locator('input:visible,select:visible,button:visible').count(), 0);
  assert.equal(await page.locator('#record .paper:visible').count(), 17);
  assert.match(await page.innerText('body'), /49,000원/);
  for (const t of ['학원 전체', '3개 반', '세금 별도']) assert.ok((await page.innerText('body')).includes(t));
  assert.match(await page.innerText('body'), /가상 예시/);
  await print('example');
  await page.emulateMedia({ media: 'screen' });
  await page.click('#demo');
  await page.emulateMedia({ media: 'print' });
  assert.doesNotMatch(await page.innerText('body'), /가상 예시/);
  assert.match(await page.innerText('body'), /50,000원/);
  assert.match(await page.innerText('body'), /4개 반/);
  await print('measured');
  await enter({ scope: 'class', tax: 'included' });
  await result(price);
  assert.match(await page.innerText('body'), /한 반 예산/);
  assert.match(await page.innerText('body'), /세금 포함/);
  await print('incomparable');
  await enter({ errors: '2', setup: 'NOT-PRINTED', cap: 'NOT-PRINTED' });
  await result('검증 중단');
  assert.doesNotMatch(await page.innerText('body'), /NOT-PRINTED/);
  assert.match(await page.innerText('body'), /입력 오류/);
  await print('error');
  await page.emulateMedia({ media: 'screen' });
  await page.reload();
  await result('정확성 확인 필요');
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  assert.deepEqual(errors, []);
  console.log('PASS 학원 도입 실측표 · 두 묶음 비교, 예산 범위와 세금, 가격 조건, 가상 예시 분리, 화면 6종, A4 4종, 오프라인');
} finally {
  await browser.close();
}
