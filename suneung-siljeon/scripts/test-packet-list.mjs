// 실제 파서와 합성 자료를 사용해 표시된 배부 번호·문항과 인쇄 대상이 항상 같은지 확인한다.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const none = { questions:[], personal:[] };
const questions = (...numbers) => numbers.map(number => ({ number }));
const sequence = (n, first = 1) => Array.from({ length:n }, (_, i) => i + first);
async function check(width, theme) {
  const touch = width <= 480, errors = [];
  const context = await browser.newContext({ viewport:{ width, height:760 }, locale:'ko-KR', colorScheme:theme,
    hasTouch:touch, serviceWorkers:'block' });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror', e => errors.push(e.message));
    const styles = ['intro/page.css', 'intro/packets.css', 'intro/packet-list.css'];
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === origin && request.method() === 'GET' && !url.search) {
        if (url.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8', body:
          '<!doctype html><html lang="ko"><head><meta charset="utf-8">'
          + styles.map(s => '<link rel="stylesheet" href="' + s + '">').join('')
          + '</head><body><main class="wrap"><div class="pk-desk"><div></div><section class="pk-result">'
          + '<h2>배부표</h2><div id="pk-list"></div></section></div></main></body></html>' });
        if (['/intro/packet-list.js', '/intro/packet-input.js'].includes(url.pathname) || styles.includes(url.pathname.slice(1))) {
          return route.fulfill({ path:path.join(pub, url.pathname) });
        }
      }
      errors.push('허용되지 않은 요청 ' + url.pathname);
      return route.abort();
    });
    await page.goto(origin);
    await page.evaluate(async () => {
      const { showPacketList } = await import('/intro/packet-list.js');
      const { parsePackets } = await import('/intro/packet-input.js');
      const host = document.getElementById('pk-list');
      window.calls = [];
      window.start = input => {
        window.old = host.querySelector('input');
        const data = input.rows ? input : parsePackets(input);
        data.rows.reverse().forEach(r => {
          r.name = 'PRIVATE';
          Object.freeze(r.numbers.reverse());
          Object.freeze(r);
        });
        Object.freeze(data.rows);
        Object.freeze(data.stats.reverse());
        const before = window.calls.length;
        showPacketList(host, Object.freeze(data), value => window.calls.push(value));
        if (window.calls.length !== before + 1) throw Error('최초 동기 호출 오류');
        return window.calls.at(-1);
      };
    });
    const list = page.locator('#pk-list');
    const box = n => list.locator('input[value="' + n + '"]');
    const button = list.getByRole('button');
    const action = el => touch ? el.tap() : el.click();
    const start = input => page.evaluate(input => window.start(input), typeof input === 'string' ? { mode:'wrong', text:input } : input);
    const latest = () => page.evaluate(() => window.calls.at(-1));
    const table = () => list.locator('tbody tr').evaluateAll(rows => rows.map(row => [...row.cells].map(cell => cell.textContent)));
    const fits = async () => {
      for (const w of (touch ? [180,280,320,390] : [768,801,1024,1280])) {
        await page.setViewportSize({ width:w, height:760 });
        const bad = await page.evaluate(() => [...document.querySelectorAll('html,#pk-list,#pk-list div,#pk-list label,#pk-list button,#pk-list :is(th,td)')]
          .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.className || el.tagName));
        assert.deepEqual(bad, [], w + 'px 가로 넘침');
      }
      await page.setViewportSize({ width, height:760 });
    };
    const sample = '10 18 8\n2 13 8\n3 18\n5000 -';
    const all = { questions:questions(8,13,18), personal:[{ seat:2, numbers:[8,13] },{ seat:3, numbers:[18] },{ seat:10, numbers:[8,18] }] };
    assert.deepEqual(await start(sample), all);
    assert.deepEqual(await table(), [['2','8, 13'],['3','18'],['10','8, 18'],['5000','모두 정답']]);
    assert.equal(await list.getByRole('checkbox', { name:'8번 오답 2명', exact:true }).count(), 1);
    assert.deepEqual(await list.locator('input:checked').evaluateAll(xs => xs.map(x => x.value)), ['8','13','18']);
    assert.match(await list.getByRole('status').innerText(), /3명에게 총 5문제/);
    assert.doesNotMatch(await list.innerHTML(), /PRIVATE/);
    await fits();
    await page.evaluate(() => {
      window.calls[0].questions.pop();
      window.calls[0].personal[0].numbers.push(9999);
    });
    if (touch) await list.locator('label').last().tap();
    else {
      await box(13).focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.value), '18');
      await page.keyboard.press('Space');
    }
    assert.deepEqual(await latest(), { questions:questions(8,13), personal:[all.personal[0],{ seat:10, numbers:[8] }] });
    assert.equal(await page.evaluate(() => window.calls.length), 2);
    assert.deepEqual(await table(), [['2','8, 13'],['3','선택한 문항 없음'],['10','8'],['5000','모두 정답']]);
    await action(button);
    assert.deepEqual(await latest(), all);
    await action(button);
    assert.deepEqual(await latest(), none);
    assert.equal(await list.locator('input:checked').count(), 0);
    assert.deepEqual(await start({ mode:'answers', text:'1 12345\n2 12345', key:'12345' }), none);
    assert.equal(await list.locator('input').count(), 0);
    assert.deepEqual(await table(), [['1','모두 정답'],['2','모두 정답']]);
    assert.equal(await page.evaluate(() => {
      const n = window.calls.length;
      window.old.click();
      window.old.dispatchEvent(new Event('change', { bubbles:true }));
      return window.calls.length - n;
    }), 0);
    assert.deepEqual(await start({ mode:'answers', text:'17 02040\n1 12345', key:'12345' }),
      { questions:questions(1,3,5), personal:[{ seat:17, numbers:[1,3,5] }] });
    for (const invalid of [
      { rows:[{ seat:2, numbers:[1] },{ seat:2, numbers:[3] }], stats:[{ number:1, count:1 },{ number:3, count:1 }] },
      { rows:[{ seat:2, numbers:[1,1] }], stats:[{ number:1, count:2 }] },
      { rows:[{ seat:2, numbers:[1] }], stats:[{ number:20, count:1 }] },
      { rows:[], stats:[] }
    ]) {
      assert.deepEqual(await start(invalid), none);
      assert.equal(await list.locator('input,tr').count(), 0);
      assert.match(await list.textContent(), /확인/);
    }
    const first = sequence(25);
    assert.deepEqual(await start('11 1-25\n2 1,25'), {
      questions:questions(...first), personal:[{ seat:2, numbers:[1,25] },{ seat:11, numbers:first }]
    });
    assert.equal(await list.locator('input:checked').count(), 25);
    assert.deepEqual(await start('11 1-25\n2 26'), none);
    assert.match(await list.innerText(), /25개까지/);
    assert.equal(await list.locator('input').count(), 26);
    assert.equal(await list.locator('input:checked').count(), 0);
    await action(box(26));
    assert.deepEqual(await latest(), { questions:questions(26), personal:[{ seat:2, numbers:[26] }] });
    assert.deepEqual(await table(), [['2','26'],['11','선택한 문항 없음']]);
    const wide = sequence(100, 4901).map(seat => seat + ' 9900-9999').join('\n');
    assert.deepEqual(await start(wide), none);
    assert.equal(await list.locator('tbody tr').count(), 100);
    assert.equal(await list.getByRole('checkbox').count(), 100);
    assert.equal(await list.getByRole('checkbox', { name:'9999번 오답 100명' }).count(), 1);
    assert.equal(await list.locator('label').evaluateAll(xs => xs.every(x => x.getBoundingClientRect().height >= 44)), true);
    await action(box(9999));
    const [delta, positions] = await list.evaluate(host => {
      const before = window.calls.length;
      const grid = host.querySelector('fieldset');
      const top = () => grid.getBoundingClientRect().top - host.getBoundingClientRect().top;
      const offsets = new Set([top()]);
      for (const input of [...host.querySelectorAll('input')].slice(0,24).reverse()) {
        input.click();
        offsets.add(top());
      }
      return [window.calls.length - before, offsets.size];
    });
    assert.equal(delta, 24);
    assert.equal(positions, 1, '선택 개수를 바꿀 때 체크박스가 이동합니다.');
    assert.equal(await list.locator('input:checked:enabled').count(), 25);
    assert.equal(await list.locator('input:disabled').count(), 75);
    assert.equal(await list.locator('input:checked:disabled').count(), 0);
    assert.match(await list.innerText(), /해제/);
    const picked = [...sequence(24,9900),9999];
    const expected = { questions:questions(...picked), personal:sequence(100,4901).map(seat => ({ seat, numbers:picked })) };
    assert.deepEqual(await latest(), expected);
    assert.deepEqual(await table(), expected.personal.map(r => [String(r.seat),picked.join(', ')]));
    await fits();
    await box(9998).evaluate(x => {
      x.checked = true;
      x.dispatchEvent(new Event('change', { bubbles:true }));
    });
    assert.equal(await box(9998).isChecked(), false);
    assert.deepEqual(await latest(), expected);
    await action(box(9900));
    assert.equal(await list.locator('input:disabled').count(), 0);
    await action(box(9998));
    assert.deepEqual((await latest()).questions, questions(...sequence(23,9901),9998,9999));
    await action(button);
    assert.deepEqual(await latest(), none);
    assert.equal(await list.locator('input:checked,input:disabled').count(), 0);
    assert.deepEqual(await page.evaluate(() => {
      const host = document.getElementById('pk-list');
      const old = host.querySelector('input');
      const count = window.calls.length;
      host.replaceChildren();
      old.click();
      return [window.calls.length - count, localStorage.length, sessionStorage.length];
    }), [0,0,0]);
    assert.deepEqual(errors, []);
    console.log(engine, width, '배부 번호·대상 일치, 25문항 경계, 100명×100문항, 재호출 및 좁은 화면 검사 통과');
  } finally {
    await context.close();
  }
}
try {
  await check(320, 'dark');
  await check(1280, 'light');
} finally {
  await browser.close();
}
