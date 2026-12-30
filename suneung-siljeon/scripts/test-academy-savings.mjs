import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL('../docs/academy-savings.html', import.meta.url).href;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline:true, serviceWorkers:'block', viewport:{width:1280,height:980} });
  page.setDefaultTimeout(5800);
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => requests.push(req.url()));
  await page.goto(url);
  const demo = page.locator('#demo');
  const text = id => page.locator('#' + id).innerText();
  const fill = (id,v) => page.fill('#' + id, String(v));
  const choose = v => page.selectOption('#start', v);
  const rendered = async (state, width = 320) => {
    await page.setViewportSize({ width, height:820 });
    await page.emulateMedia({ media:'print' });
    assert.equal(await page.locator('input:visible, select:visible, button:visible, nav:visible, a:visible').count(), 0);
    assert.equal(await page.locator('#sample').isVisible(), state === '가상 예시');
    assert.equal(await text('mode'), state === '가상 예시' ? state : '직접 입력');
    const pdf = (await page.pdf({ preferCSSPageSize:true })).toString('latin1');
    const sheets = [...pdf.matchAll(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/g)];
    assert.equal(sheets.length, 1, 'A4 한 장 · ' + state);
    assert.ok(Math.abs(+sheets[0][1] - 595) < 2 && Math.abs(+sheets[0][2] - 842) < 2);
    await page.emulateMedia({ media:'screen' });
  };
  const fits = async () => {
    for (const width of [320, 360, 390, 420, 768, 1081, 1280]) {
      await page.setViewportSize({ width, height:820 });
      const issues = await page.evaluate(() =>
        [...document.querySelectorAll('html, main, form, table, td, th, aside, .fields label')]
          .filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.id || el.tagName));
      assert.deepEqual(issues, [], width + 'px 가로 넘침');
    }
  };
  const setTimes = async values => page.evaluate(values => {
    ['first-old','first-new','again-old','again-new'].forEach((key, i) => {
      for (let j = 0; j < 4; j++) document.getElementById(key + '-' + j).value = values[i][j] ?? '0';
    });
    document.getElementById('first-old-0').dispatchEvent(new Event('input', { bubbles:true }));
  }, values);
  const read = async (...ids) => Promise.all(ids.map(text));
  const costs = async (monthly, hourly, fee, extra) => {
    for (const [id, v] of Object.entries({ monthly, hourly, fee, extra })) await fill(id, v);
  };

  assert.equal(await page.locator('#inactive').isVisible(), false);
  assert.equal(await page.locator('#cancel').isEnabled(), false);
  assert.equal(await page.locator('#fee').inputValue(), '');
  assert.equal(await page.locator('input[data-kind=time]').count(), 16);
  assert.doesNotMatch(await page.locator('main').innerText(), /49,000|24,000|60,000/);
  assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('[id]')].map(el => el.id)).size ===
    document.querySelectorAll('[id]').length), true);
  assert.deepEqual(await page.locator('footer a').evaluateAll(links => links.map(a => a.getAttribute('href'))),
    ['academy-pilot-check.html','academy-economics.html']);
  await rendered('빈 기록지');
  await page.click('#focus');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'first-old-0');

  // 시간을 재기 전에도 비용으로 필요한 단축 시간을 본다. 해지 시점과 월정액 적용 횟수는 분리한다.
  await costs(6, '20,000', '49,000', 0);
  assert.deepEqual(await read('first-breakEven','again-breakEven','first-net'), ['147분','147분','—']);
  await choose('first');
  assert.deepEqual(await read('first-breakEven','again-breakEven'), ['—','—']);
  await fill('cancel', '24,000');
  assert.deepEqual(await read('first-breakEven','again-breakEven'), ['75분','75분']);
  await choose('again');
  assert.deepEqual(await read('first-breakEven','again-breakEven'), ['147분','75분']);
  await fill('extra', 1);
  assert.deepEqual(await read('first-breakEven','again-breakEven','again-outlay'), ['148분','76분','25,006원 증가']);
  await choose('none');
  assert.equal(await page.locator('#cancel').isVisible(), false);
  assert.deepEqual(await read('again-breakEven','again-cancelled'), ['148분','0원']);

  // 가상 값은 직접 입력을 덮어쓰지 않는다. 입력이 바뀌어도 가상 표시를 지우지 않는다.
  await fill('first-old-0', '1:30');
  await demo.click();
  assert.deepEqual(await read('first-old','first-new','first-saved','again-saved','first-net','again-net'),
    ['38분','35분','123분 단축','144분 단축','14,400원 부족','6,000원 여유']);
  assert.deepEqual(await read('first-outlay','again-outlay','first-breakEven','again-breakEven'),
    ['63,600원 증가','51,600원 증가','159분','129분']);
  await fits();
  await fill('extra', 1200);
  await rendered('가상 예시', 1280);
  await demo.click();
  assert.equal(await page.inputValue('#first-old-0'), '1:30');
  assert.equal(await page.inputValue('#fee'), '49,000');
  assert.equal(await page.inputValue('#start'), 'none');
  assert.equal(await page.inputValue('#extra'), '1');
  assert.equal(await page.inputValue('#cancel'), '24,000');
  assert.equal(await text('first-net'), '—');

  await costs(1, 20000, 49000, 0);
  await setTimes([[155],[8],[75],[0]]);
  assert.deepEqual(await read('first-net','again-net','again-value'), ['비용과 같음','24,000원 부족','25,000원']);
  await choose('again');
  assert.deepEqual(await read('first-net','again-net'), ['비용과 같음','비용과 같음']);
  await fill('again-new-1', '');
  assert.deepEqual(await read('first-net','again-net','again-saved'), ['비용과 같음','—','—']);
  await fill('monthly', 2);
  assert.equal(await text('first-net'), '—');
  await fill('again-new-1', '0');
  assert.equal(await text('first-saved'), '222분 단축');
  await choose('first');
  await fill('cancel', '65000');
  assert.deepEqual(await read('first-outlay','first-breakEven'), ['16,000원 절감','0분']);
  await fill('hourly', 0);
  assert.equal(await text('first-net'), '16,000원 여유');
  await choose('none');
  assert.deepEqual(await read('first-breakEven','first-net'), ['시간으로 충당 불가','49,000원 부족']);

  // 반올림으로 손익이 뒤집히면 안 된다. 시간이 늘어나는 조건과 비용이 0원인 조건도 확인한다.
  await costs(1, 60, 1, 0);
  await setTimes([['0:59'],[0],['1:01'],[0]]);
  assert.deepEqual(await read('first-net','again-net','first-breakEven'), ['1원 미만 부족','1원 미만 여유','1분']);
  await costs(1, 3600, 0, 0);
  await setTimes([['1.5'],['1:45'],['1:05'],['1.0']]);
  assert.deepEqual(await read('first-diff','first-value','first-net','again-saved','again-net'),
    ['15초 증가','−15원','15원 부족','5초 단축','5원 여유']);
  await setTimes([[],[],[],[]]);
  assert.deepEqual(await read('first-net','first-outlay','first-breakEven'), ['비용과 같음','차이 없음','0분']);

  for (const [id, bad] of [['monthly','0'],['monthly','1.1'],['monthly','1001'],['fee','12,34'],['extra','-1'],
    ['hourly','1e5'],['first-old-1','2:65'],['first-old-1','1.03'],['first-old-1','1440:01'],['fee','<b>PRIVATE</b>']]) {
    const prior = await page.inputValue('#' + id);
    await fill(id, bad);
    assert.equal(await page.getAttribute('#' + id, 'aria-invalid'), 'true', bad);
    assert.equal(await text('first-net'), '—');
    assert.doesNotMatch(await page.locator('main').innerText(), /PRIVATE/);
    await page.click('#focus');
    assert.equal(await page.evaluate(() => document.activeElement.id), id);
    await fill(id, prior);
  }
  const high = [1440,1440,1440,1440];
  await setTimes([high,[],high,[]]);
  await costs('1,000','1,000,000','100,000,000','1,000,000');
  assert.deepEqual(await read('first-saved','first-value','first-net'), ['5,760,000분 단축','96,000,000,000원','94,900,000,000원 여유']);
  await fits();
  await rendered('최대값');
  await page.evaluate(() => { window.calls = 0; window.print = () => window.calls++; });
  await page.click('#print-result');
  await page.click('#print');
  assert.equal(await page.evaluate(() => window.calls), 2);
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0,0]);
  await page.reload();
  assert.equal(await page.inputValue('#fee'), '');
  assert.equal(await text('first-net'), '—');
  const allowed = ['html', 'css', 'js'].map(ext => url.replace(/html$/, ext));
  assert.deepEqual([...new Set(requests)].sort(), allowed.sort());
  assert.deepEqual(errors, []);
  console.log('재시험지 제작 실측 · 첫 제작·재사용, 147분·75분, 해지 시점·추가 인쇄비, 현금과 시간, A4 한 장·320~1280px·무저장 통과');
} finally { await browser.close(); }
