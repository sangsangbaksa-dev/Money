// 종이 시험 채점은 현재 입력에만 유효하다. 과목·수학 배열·정정·창 종료를 가상 답안으로 확인한다.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const sequence = n => Array.from({ length:n }, (_, i) => i + 1);
async function check(width, theme) {
  const touch = width < 480, errors = [];
  const context = await browser.newContext({ viewport:{ width,height:760 }, locale:'ko-KR', colorScheme:theme,
    hasTouch:touch, serviceWorkers:'block' });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(6500);
    page.on('pageerror', error => errors.push(error.message));
    const styles = ['intro/page.css','intro/timer.css','intro/clock-compare.css'];
    const modules = ['js/domain/data.js','intro/clock-mark.js','intro/clock-compare.js'];
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === origin && request.method() === 'GET' && !url.search) {
        if (url.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8', body:
          '<!doctype html><html lang="ko"><head><meta charset="utf-8">'
          + styles.map(s => '<link rel="stylesheet" href="' + s + '">').join('')
          + '</head><body data-phase="done"><main><div class="desk"><div></div><div class="paper">'
          + '<details id="clock-review" open><summary>가입 없이 채점하고 복습하기</summary><div id="clock-picker">'
          + '<div id="clock-compare"></div></div></details></div></div></main></body></html>' });
        if (styles.includes(url.pathname.slice(1)) || modules.includes(url.pathname.slice(1))) {
          return route.fulfill({ path:path.join(pub, url.pathname) });
        }
      }
      errors.push('허용되지 않은 요청 ' + url.pathname);
      return route.abort();
    });
    await page.goto(origin);
    await page.evaluate(async () => {
      const { clockCompare } = await import('/intro/clock-compare.js');
      const { subjectSpec } = await import('/js/domain/data.js');
      const host = document.getElementById('clock-compare');
      window.start = code => {
        window.previous = window.api;
        window.retired = [...host.querySelectorAll('textarea,button')];
        window.calls = [];
        const active = window.active = {};
        const spec = subjectSpec('y28', code, 'sample28');
        window.api = clockCompare(host, spec, {
          current:() => active === window.active,
          changed:result => window.calls.push(result)
        });
        return spec.q;
      };
    });
    const host = page.locator('#clock-compare');
    const at = id => host.locator('#cc-' + id);
    const key = at('key'), mine = at('mine'), grade = at('check'), reset = at('reset'), layout = at('layout');
    const mount = id => page.evaluate(id => window.start(id), id);
    const act = el => touch ? el.tap() : el.click();
    const dirty = () => page.evaluate(() => window.api.dirty());
    const calls = () => page.evaluate(() => window.calls);
    const table = () => host.locator('tbody tr').evaluateAll(rows => rows.map(r => [...r.cells].map(c => c.textContent)));
    const fits = async () => {
      for (const w of (touch ? [180,240,280,320,390] : [720,768,900,1024,1280])) {
        await page.setViewportSize({ width:w, height:760 });
        const bad = await page.evaluate(() => [...document.querySelectorAll('html,#clock-compare,#clock-compare :is(div,button,label,table,th,td,p)')]
          .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.id || el.tagName));
        assert.deepEqual(bad, [], w + 'px 가로 넘침');
      }
      await page.setViewportSize({ width, height:760 });
    };
    await mount('kor');
    assert.equal(await dirty(), false);
    assert.equal(await host.locator('form,details,summary').count(), 0);
    assert.equal(await host.getByRole('textbox', { name:'정답표' }).count(), 1);
    assert.equal(await host.getByRole('textbox', { name:'내 답안' }).count(), 1);
    assert.equal(await host.getByRole('button', { name:'채점하기' }).count(), 1);
    assert.equal(await host.getByRole('button', { name:'입력 지우기' }).count(), 1);
    assert.equal(await layout.count(), 0);
    assert.equal(await reset.isDisabled(), true);
    assert.equal(await host.locator('textarea').evaluateAll(fields => fields.every(x =>
      x.autocomplete === 'off' && !x.spellcheck && x.inputMode === 'numeric' && !x.name)), true);
    const invalid = async (field, pattern) => {
      await act(grade);
      assert.match(await at('error').innerText(), pattern);
      assert.doesNotMatch(await at('error').innerText(), /PRIVATE/);
      assert.equal(await field.evaluate(el => document.activeElement === el && el.getAttribute('aria-invalid') === 'true'), true);
      assert.equal(await at('result').isVisible(), false);
    };
    await key.fill('PRIVATE');
    await invalid(key, /정답/);
    const correct = '12345'.repeat(9);
    await key.fill('12345 '.repeat(9).trim());
    assert.equal(await key.getAttribute('aria-invalid'), null);
    await mine.fill('①\t\t②');
    await invalid(mine, /내 답/);
    assert.equal(await dirty(), true);
    const marks = '５' + correct.slice(1,44) + '0';
    await mine.fill([...marks].join('\t') + '\n');
    await mine.press('Control+Enter');
    const [first] = await calls();
    assert.deepEqual(first.wrong, [1,45]);
    assert.equal(first.rows.length, 45);
    assert.deepEqual(first.rows[0], { number:1, correct:'1', answer:'5' });
    assert.deepEqual(first.rows[44], { number:45, correct:'5', answer:'' });
    assert.deepEqual(await table(), [['1','5','1'],['45','빈칸','5']]);
    assert.match(await at('summary').innerText(), /43문항 정답\s*오답 1개 · 빈칸 1개/);
    assert.doesNotMatch(await host.innerText(), /원점수|등급|PRIVATE/);
    if (touch) assert.ok(await key.evaluate(el => el.scrollHeight <= el.clientHeight + 1));
    await fits();
    await mine.fill(correct);
    assert.deepEqual(await calls(), [first,null]);
    assert.equal(await at('result').innerHTML(), '');
    await act(grade);
    assert.deepEqual((await calls()).at(-1).wrong, []);
    assert.equal(await host.locator('table').count(), 0);
    assert.match(await at('summary').innerText(), /모두 맞/);
    const beforeCancel = await calls();
    page.once('dialog', d => d.dismiss());
    await act(reset);
    assert.deepEqual(await calls(), beforeCancel);
    assert.equal(await mine.inputValue(), correct);
    page.once('dialog', d => d.accept());
    await act(reset);
    assert.equal((await calls()).at(-1), null);
    assert.equal(await dirty(), false);
    assert.equal(await mine.inputValue(), '');
    assert.equal(await key.inputValue(), '');
    assert.equal(await key.evaluate(el => document.activeElement === el), true);

    for (const code of ['kor','eng','hist','tam1','tam2','lang2']) {
      const total = await mount(code);
      assert.equal(await layout.count(), 0);
      await key.fill('①'.repeat(total));
      await mine.fill('2'.repeat(total));
      await act(grade);
      const [result] = await calls();
      assert.deepEqual(result.wrong, sequence(total));
      assert.deepEqual(await table(), sequence(total).map(n => [String(n),'2','1']));
    }
    await at('review').focus();
    await page.keyboard.press('PageDown');
    await page.waitForFunction(() => document.querySelector('#cc-review').scrollTop > 0);
    await page.emulateMedia({ media:'print' });
    assert.equal(await host.isVisible(), false);
    await page.emulateMedia({ media:'screen' });

    await mount('math');
    assert.equal(await layout.inputValue(), 'sample28');
    assert.deepEqual(await layout.locator('option').allTextContents(), ['22~30번','16~22·29~30번']);
    assert.equal(await layout.evaluate(el => el.labels.length), 1);
    const sample = sequence(30).map(n => n < 22 ? '1' : n === 22 ? '007' : '0');
    const myAnswers = [...sample];
    myAnswers[0] = '0';
    myAnswers[15] = '0';
    myAnswers[21] = '7';
    myAnswers[22] = '-';
    myAnswers[23] = '999';
    await key.fill(sample.join(' '));
    await mine.fill(myAnswers.join('\n'));
    await act(grade);
    assert.deepEqual(await table(), [['1','빈칸','1'],['16','빈칸','1'],['23','빈칸','0'],['24','999','0']]);
    assert.deepEqual((await calls())[0].rows[21], {number:22, answer:'7', correct:'7'});
    await layout.selectOption('alternate');
    assert.equal(await at('result').isVisible(), false);
    assert.equal((await calls()).length, 2);
    assert.equal((await calls())[1], null);
    assert.equal(await key.inputValue(), sample.join(' '));
    assert.equal(await mine.inputValue(), myAnswers.join('\n'));
    await invalid(key, /23번/);
    const other = sequence(30).map(n => (n >= 16 && n <= 22) || n >= 29 ? '345' : '1');
    const own = [...other];
    own[15] = '0';
    own[22] = '0';
    own[29] = '-';
    await key.fill(other.join(' '));
    await mine.fill(own.join(' '));
    await act(grade);
    assert.deepEqual(await table(), [['16','0','345'],['23','빈칸','1'],['30','빈칸','345']]);
    await fits();
    await page.addStyleTag({ content:'#clock-compare :is(label,p,button,select,textarea,span,strong,th,td){font-size:26px!important}' });
    await fits();
    await page.evaluate(() => {
      const field = document.getElementById('cc-key');
      field.value = '';
      field.dispatchEvent(new Event('input', { bubbles:true }));
      if (!document.getElementById('cc-result').hidden || window.calls.at(-1) !== null) throw Error('정답 수정 즉시 무효화');
    });
    await key.fill(other.join(' '));
    await act(grade);
    await page.evaluate(() => { window.active = null; });
    const last = await calls();
    await act(grade);
    await act(reset);
    await mine.fill('');
    assert.deepEqual(await calls(), last);
    assert.equal(await dirty(), false);
    await mount('hist');
    assert.equal(await page.evaluate(() => window.retired.every(x => !x.value)), true);
    await page.evaluate(() => {
      window.previous.destroy();
      window.retired.find(x => x.id === 'cc-check').click();
    });
    assert.deepEqual(await calls(), []);
    await key.fill('1'.repeat(20));
    await mine.fill('2'.repeat(20));
    await act(grade);
    assert.deepEqual((await calls())[0].wrong, sequence(20));
    assert.deepEqual(await page.evaluate(() => {
      const host = document.getElementById('clock-compare');
      const fields = [...host.querySelectorAll('textarea')], button = host.querySelector('#cc-check');
      window.api.destroy();
      window.api.destroy();
      button.click();
      return [host.childElementCount, fields.every(el => !el.value), window.api.dirty(), window.calls.length,
        window.calls.at(-1), localStorage.length, sessionStorage.length, location.pathname, location.search, location.hash];
    }), [0,true,false,2,null,0,0,'/','','']);
    console.log(engine,width,'7과목·두 수학 배열·미표시·교정·초기화·이전 화면 정리 통과');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
try {
  await check(320, 'dark');
  await check(1280, 'light');
} finally { await browser.close(); }
