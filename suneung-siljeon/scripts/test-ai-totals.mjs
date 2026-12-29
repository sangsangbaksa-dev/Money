// 모든 자료는 합성 수치다. 클립보드 이벤트도 메모리에서 만들며 실제 클립보드에는 접근하지 않는다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL('../docs/ai-totals.html', import.meta.url).href;
const calculator = new URL('../docs/ai-cost.html', import.meta.url).href;
const luna = 'gpt-6-luna', sol = 'gpt-6.2-sol', terra = 'gpt-6.1-terra', astra = 'gpt-6.3-astra';
const kinds = ['readset', 'paperread', 'omrscan', 'tutor', 'variant', 'papertutor', 'papervariant', 'photosolve',
  'explain', 'similar', 'qtag', 'misread', 'retest', 'diagnose', 'review', 'ask', 'plan', 'coach', 'cards',
  'reflect', 'course', 'weakplan', 'mistakes', 'follow', 'lesson', 'quiz', 'vocab', 'pacecoach', 'mental', 'essay', 'summary'];
const row = (kind = 'readset', model = luna, calls = 1, input = 2, out = 3) => JSON.stringify({ kind, model, calls, in: input, out });
const card = (p, model) => p.locator('[data-model="' + model + '"]');
const fields = (p, model, band = 'normal') => card(p, model).locator('[data-band="' + band + '"] dd').allTextContents();
const totals = p => p.locator('.totals strong').allTextContents();

async function paste(page, text) {
  const state = await page.locator('#source').evaluate((el, value) => {
    const data = new DataTransfer();
    data.setData('text/plain', value);
    const paste = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    el.dispatchEvent(paste);
    return [paste.defaultPrevented, el.value];
  }, text);
  assert.deepEqual(state, [true, '']);
}
async function empty(page) {
  assert.equal(await page.inputValue('#source'), '');
  assert.ok(await page.locator('#report').isHidden());
  assert.deepEqual(await totals(page), ['', '', '']);
  assert.equal(await page.locator('#models').textContent(), '');
}
async function layout(page, minimum) {
  await page.evaluate(() => document.querySelectorAll('details').forEach(x => { x.open = true; }));
  for (const width of [320, 360, 390, 667, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const info = await page.evaluate(() => {
      const input = document.querySelector('textarea');
      const sel = 'main,header,button,h1,h2,h3,h4,details,summary,code,article,dl,dt,dd,p,strong,textarea';
      const bad = [...document.querySelectorAll(sel)].filter(el => el.offsetWidth &&
        (el.scrollWidth > el.clientWidth + 2 || el.getBoundingClientRect().right > innerWidth + 1));
      return [document.documentElement.scrollWidth, bad.map(el => el.tagName),
        input.scrollHeight > input.clientHeight + 2, parseFloat(getComputedStyle(input).fontSize)];
    });
    assert.deepEqual(info.slice(0, 3), [width, [], false]);
    assert.ok(info[3] >= minimum);
  }
}

async function demo(page, minimum) {
  await empty(page);
  assert.ok(await page.locator('#offline').isHidden());
  assert.equal(await page.locator('input,form').count(), 0);
  assert.equal(await page.getAttribute('textarea', 'autocomplete'), 'off');
  assert.equal(await page.getAttribute('textarea', 'spellcheck'), 'false');
  assert.match(await page.innerText('#warning'), /운영 로그 원본.*IP 주소.*개인정보/);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'example');
  await page.keyboard.press('Enter');
  assert.equal(await page.innerText('#mode'), '가상 예시');
  assert.deepEqual(await totals(page), ['11', '33,000', '7,800']);
  assert.deepEqual(await fields(page, luna), ['7', '3000', '600']);
  assert.deepEqual(await fields(page, sol), ['4', '3000', '900']);
  assert.equal(await card(page, luna).locator('.sum').innerText(), '7회 · 입력 21,000토큰 · 출력 4,200토큰');
  await layout(page, minimum);
  if (minimum === 16) await transfer(page, '$0.0642');
  await page.locator('#clear').click();
  await empty(page);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'source');
}

// 링크에는 자료를 싣지 않는다. 화면에 표시된 수치를 별도 창의 계산기 칸에 옮겨 단위를 확인한다.
async function transfer(page, dollars) {
  const [cost] = await Promise.all([page.waitForEvent('popup'), page.locator('#report a').click()]);
  try {
    await cost.locator('#read-calls').waitFor();
    assert.equal(cost.url(), calculator);
    assert.equal(await cost.inputValue('#read-calls'), '');
    assert.equal(await cost.inputValue('#solve-calls'), '');
    if (await page.locator('[data-band=long]').count()) await cost.check('#long');
    for (const [name, model] of [['read', luna], ['solve', sol]]) {
      for (const band of ['normal', 'long']) {
        if (band === 'long' && !await cost.isChecked('#long')) continue;
        const values = await fields(page, model, band);
        const id = '#' + name + (band === 'long' ? '-long' : '');
        await cost.fill(id + '-calls', values[0] || '0');
        if (values.length) {
          await cost.fill(id + '-in', values[1]);
          await cost.fill(id + '-out', values[2]);
        }
      }
    }
    assert.equal(await cost.locator('[aria-invalid=true]').count(), 0);
    assert.equal(await cost.innerText('#dollars'), dollars);
  } finally { await cost.close(); }
}

async function grouped(page) {
  const allowed = await page.locator('#known p').evaluateAll(rows => rows.flatMap(p => p.lastChild.data.split(', ')));
  assert.deepEqual(allowed.slice().sort(), kinds.slice().sort());
  const data = kinds.map(k => row(k));
  await paste(page, data.join('\r\n') + '\r\n');
  assert.deepEqual(await totals(page), ['31', '62', '93']);
  const byRole = await card(page, luna).locator('details p').allTextContents();
  assert.match(byRole[0], /판독\s+3회 .*입력 6토큰 .*출력 9토큰/);
  assert.match(byRole[1], /풀이·변형\s+7회 .*입력 14토큰 .*출력 21토큰/);
  assert.match(byRole[2], /기타\s+21회 .*입력 42토큰 .*출력 63토큰/);
  const repeat = row('tutor', luna, 3, 200, 10);
  await paste(page, [repeat, repeat, row('paperread', sol, 7, 500, 500), row('quiz', terra), row('vocab', astra)].join('\n'));
  assert.deepEqual(await totals(page), ['15', '904', '526']);
  assert.deepEqual(await fields(page, luna), ['6', '66.666667', '3.333333']);
  assert.deepEqual(await fields(page, sol), ['7', '71.428571', '71.428571']);
  for (const other of [terra, astra]) {
    assert.deepEqual(await fields(page, other, 'other'), ['1', '2', '3']);
    assert.match(await card(page, other).locator('h3').innerText(), /기본 모델에 없음/);
  }
  await paste(page, row('readset', luna, 128, 129, 1));
  assert.deepEqual(await fields(page, luna), ['128', '1.007813', '0.007813']);
  await paste(page, '{"out": 4, "calls": 1, "in": 12, "model": "gpt-6-luna", "kind": "readset"}');
  assert.deepEqual(await totals(page), ['1', '12', '4']);
  await page.locator('textarea').fill(row('tutor', sol, 2, 180, 15));
  assert.equal(await page.inputValue('textarea'), '');
  assert.deepEqual(await fields(page, sol), ['2', '90', '7.5']);
}

async function bands(page) {
  await paste(page, [row('readset', luna, 1, 272000, 1000), row('paperread', luna, 1, 272001, 1000),
    row('papertutor', sol, 1, 300000, 2000)].join('\n'));
  assert.deepEqual(await fields(page, luna), ['1', '272000', '1000']);
  assert.deepEqual(await fields(page, luna, 'long'), ['1', '272001', '1000']);
  assert.deepEqual(await fields(page, sol, 'long'), ['1', '300000', '2000']);
  await transfer(page, '$1.31285');
  await paste(page, [row(), row('paperread', luna, 1, 300000), row('readset', luna, 4, 300000)].join('\n'));
  assert.match(await page.innerText('.alert'), /일반 요청과 긴 요청이 섞여/);
  assert.deepEqual(await fields(page, luna, 'check'), ['6', '100000.333333', '1.5']);
  assert.equal(await page.locator('[data-band=normal],[data-band=long]').count(), 0);
  for (const [entry, rule] of [[row('ask', luna, 2, 300000), /긴 요청/], [row('ask', luna, 2, 0, 0), /누락/],
    [row('tutor', sol, 1, 922001), /한도/], [row('readset', luna, 1, 15, 128001), /한도/]]) {
    await paste(page, entry);
    assert.match(await page.innerText('.alert'), rule);
    assert.equal(await page.locator('[data-band=check]').count(), 1);
    assert.equal(await page.locator('[data-band=long],[data-band=normal]').count(), 0);
  }
}

async function invalid(page) {
  const valid = row(), sentinel = 'NEVER_SHOW_PRIVATE_MARKER';
  const cases = [' ', 'null', '[]', '{', '1,' + valid, valid + ',', valid + valid,
    valid.replace('"calls":1', '"calls":"1"'), valid.replace('"out":3', '"in":99'), valid.replace('"in":2,', ''),
    valid.replace('"model"', '"mo\\u0064el"'), valid.replace('"kind"', '"n"'), valid.replace('"in":2', '"in":{}'),
    valid.replace('"calls":1', '"calls":1e2'), valid.replace('"calls":1', '"calls":-0'), valid.replace('"out":3', '"out":true'),
    valid.replace('"out":3', '"out":3.0'), row('ask', luna, 0), row('ask', sol, 1.2), row('ask', luna, 1, -2),
    row('ask', luna, 1, 1, -2), row('ask', luna, Number.MAX_SAFE_INTEGER + 1), row('unknown'), row('ask', 'unknown'),
    row('tutor', luna + '+' + sol), row('ask', 'gpt-6-luna.1'), row(sentinel), row('ask', sentinel), valid + ' '.repeat(256),
    ...['request', 'ip', 'uid', 'email', 'token', 'text', 'date', 'id', 'extra'].map(k => valid.slice(0, -1) + ',"' + k + '":"' + sentinel + '"}')];
  for (const entry of cases) {
    await paste(page, valid);
    assert.ok(await page.locator('#report').isVisible());
    await paste(page, [valid, entry, valid].join('\n'));
    await empty(page);
    assert.match(await page.innerText('#notice'), /^2번째 줄/);
    assert.equal(await page.getAttribute('#source', 'aria-invalid'), 'true');
    assert.ok(!await page.evaluate(s => document.body.innerHTML.includes(s), sentinel));
  }
  await paste(page, '');
  await empty(page);
  assert.match(await page.innerText('#notice'), /^1번째 줄/);
  await paste(page, valid + '\n\n' + valid);
  assert.match(await page.innerText('#notice'), /^2번째 줄/);
  await page.fill('#source', sentinel);
  await empty(page);
  assert.ok(!await page.evaluate(s => document.body.innerHTML.includes(s), sentinel));
  await paste(page, row());
  await page.locator('#source').dispatchEvent('drop');
  await empty(page);
  assert.match(await page.innerText('#notice'), /파일/);
  await page.click('#clear');
  assert.equal(await page.innerText('#notice'), '');
  assert.equal(await page.getAttribute('#source', 'aria-invalid'), null);
}

async function limits(page) {
  await paste(page, row().padEnd(256, ' '));
  assert.deepEqual(await totals(page), ['1', '2', '3']);
  const unit = row() + '\n';
  await paste(page, unit.repeat(10000));
  assert.deepEqual(await totals(page), ['10,000', '20,000', '30,000']);
  await paste(page, unit.repeat(10001));
  await empty(page);
  assert.match(await page.innerText('#notice'), /^10001번째/);
  await paste(page, 'a'.repeat(1000001));
  await empty(page);
  assert.match(await page.innerText('#notice'), /한도/);
  const large = row('readset', luna, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 0);
  await paste(page, large + '\n' + large);
  assert.deepEqual(await totals(page), ['18,014,398,509,481,982', '18,014,398,509,481,982', '0']);
  assert.deepEqual(await fields(page, luna, 'check'), ['18014398509481982', '1', '0']);
  await layout(page, 16);
}

for (const minimum of [16, 28]) {
  const browser = await chromium.launch({ args: ['--blink-settings=minimumFontSize=' + minimum] });
  try {
    const ctx = await browser.newContext({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    ctx.setDefaultTimeout(6000);
    const errors = [], external = [];
    ctx.on('request', r => { if (!r.url().startsWith('file:')) external.push(r.resourceType()); });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.name));
    page.on('console', msg => { if (msg.type() !== 'debug') errors.push(msg.type()); });
    await page.goto(url);
    await demo(page, minimum);
    await grouped(page);
    if (minimum === 16) {
      await bands(page);
      await invalid(page);
      await limits(page);
    }
    const saved = await page.evaluate(async () => [localStorage.length, sessionStorage.length,
      (await indexedDB.databases()).length, (await caches.keys()).length]);
    assert.deepEqual(saved, [0, 0, 0, 0]);
    assert.deepEqual(await ctx.cookies(), []);
    await page.goto(calculator);
    await page.goBack();
    await empty(page);
    await paste(page, row());
    await page.reload();
    await empty(page);
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    console.log('통과 · AI 월 집계 최소 글자 ' + minimum + 'px, 실제 저장·외부 요청 없음');
  } finally { await browser.close(); }
}
