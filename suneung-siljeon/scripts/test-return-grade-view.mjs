// 정답과 학생별 원문 대응, 일괄 붙여넣기의 취소·검증·재입력, 초기화를 실제 채점기로 확인한다.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const sequence = (n, first = 1) => Array.from({ length:n }, (_, i) => first + i);
const demo = [{seat:1,numbers:[8,18]}, {seat:2,numbers:[8,13]}, {seat:3,numbers:[18]}];
const large = sequence(100,4901).map(seat => ({ seat, numbers:sequence(25,9975) }));
async function check(width, theme) {
  const touch = width < 480, errors = [];
  const context = await browser.newContext({ viewport:{ width,height:760 }, locale:'ko-KR', colorScheme:theme,
    hasTouch:touch, serviceWorkers:'block' });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(6500);
    page.on('pageerror', error => errors.push(error.message));
    const styles = ['intro/page.css','intro/packets.css','intro/return-report.css','intro/return.css','intro/return-grade.css'];
    const modules = ['intro/return-grade-view.js','intro/return-grade.js'];
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === origin && request.method() === 'GET' && !url.search) {
        if (url.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8', body:
          '<!doctype html><html lang="ko"><head><meta charset="utf-8">'
          + styles.map(s => '<link rel="stylesheet" href="' + s + '">').join('')
          + '</head><body><main class="wrap" id="main"><div class="pk-desk" id="rf-work"><section class="pk-entry">'
          + '<div id="rf-form"><div id="rf-grade"></div></div><p id="rf-error" role="alert"></p>'
          + '</section></div></main></body></html>' });
        if (styles.includes(url.pathname.slice(1)) || modules.includes(url.pathname.slice(1))) {
          return route.fulfill({ path:path.join(pub, url.pathname) });
        }
      }
      errors.push('허용되지 않은 요청 ' + url.pathname);
      return route.abort();
    });
    await page.goto(origin);
    await page.evaluate(async () => {
      const { mountReturnGrade } = await import('/intro/return-grade-view.js');
      const host = document.getElementById('rf-grade');
      const error = document.getElementById('rf-error');
      window.start = (personal, example) => {
        window.changes = 0;
        window.old = window.api;
        window.retired = [...host.querySelectorAll('textarea,input')];
        for (const row of personal) { Object.freeze(row.numbers); Object.freeze(row); }
        window.api = mountReturnGrade(host, Object.freeze(personal), { example, changed() {
          window.changes++;
          error.textContent = '';
        } });
      };
      window.grade = () => {
        try { return window.api.rows(); }
        catch (e) {
          error.textContent = e.message;
          const field = document.activeElement;
          return { invalid:field.getAttribute('aria-invalid'), field:field.id || field.dataset.seat, message:e.message };
        }
      };
    });
    const host = page.locator('#rf-grade'), key = page.locator('#rg-key');
    const answer = n => host.locator('input[data-seat="' + n + '"]');
    const paste = page.locator('#rg-paste'), apply = page.locator('#rg-apply');
    const summary = page.locator('#rg-bulk summary');
    const mount = (p, example = false) => page.evaluate(args => window.start(...args), [p,example]);
    const act = el => touch ? el.tap() : el.click();
    const dirty = () => page.evaluate(() => window.api.dirty());
    const changes = () => page.evaluate(() => window.changes);
    const rows = () => page.evaluate(() => window.grade());
    const invalid = async (field, pattern) => {
      const result = await rows();
      assert.equal(result.invalid, 'true');
      assert.equal(result.field, field);
      assert.match(result.message, pattern);
    };
    const fits = async () => {
      for (const w of (touch ? [180,280,320,360,390] : [768,801,920,1280])) {
        await page.setViewportSize({ width:w, height:760 });
        const bad = await page.evaluate(() => [...document.querySelectorAll('html,#rf-grade,#rf-grade :is(div,span,label,button,summary)')]
          .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.className || el.tagName));
        assert.deepEqual(bad, [], w + 'px 가로 넘침');
      }
      await page.setViewportSize({ width, height:760 });
    };
    await mount(demo, true);
    assert.deepEqual(await rows(), [{seat:1,numbers:[18]}, {seat:2,numbers:[]}]);
    assert.equal(await dirty(), true);
    assert.equal(await changes(), 0);
    assert.equal(await key.inputValue(), '121');
    assert.equal(await answer(3).inputValue(), '');
    assert.deepEqual(await host.locator('.rg-order').allTextContents(), ['원문 8, 13, 18','원문 8, 18','원문 8, 13','원문 18']);
    assert.equal(await host.locator('input').evaluateAll(xs => xs.every(x =>
      x.inputMode === 'numeric' && x.autocomplete === 'off' && x.labels.length === 1 && x.getBoundingClientRect().height >= 44)), true);
    await fits();
    await act(summary);
    await fits();
    await page.emulateMedia({ media:'print' });
    assert.equal(await host.isVisible(), false);
    await page.emulateMedia({ media:'screen' });
    await mount(demo);
    assert.equal(await dirty(), false);
    assert.equal(await page.evaluate(() => window.retired.every(x => !x.value && !x.dataset.seat)), true);
    await invalid('rg-key', /정답/);
    await key.fill('101');
    await invalid('rg-key', /정답/);
    await key.fill('121');
    assert.equal(await key.getAttribute('aria-invalid'), null);
    assert.equal(await changes(), 2);
    await invalid('1', /답안/);
    await answer(1).fill('1');
    await invalid('1', /2개/);
    await answer(1).fill('11');
    await answer(2).fill('１②');
    await answer(3).fill('0');
    assert.deepEqual(await rows(), [{seat:1,numbers:[]},{seat:2,numbers:[]},{seat:3,numbers:[18]}]);
    await answer(2).fill('1\t\t2');
    await invalid('2', /빈칸/);
    await answer(2).fill('');
    await answer(3).fill('');
    assert.deepEqual(await rows(), [{seat:1,numbers:[]}]);
    await key.focus();
    await page.keyboard.press('Enter');
    assert.equal(await answer(1).evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Tab');
    assert.equal(await answer(2).evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Shift+Enter');
    assert.equal(await answer(1).evaluate(el => el === document.activeElement), true);
    await answer(1).fill('');
    await page.keyboard.type('1');
    assert.equal(await host.locator('.rg-current').innerText(), '18');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await host.locator('.rg-current').innerText(), '8');
    await answer(1).fill('11');
    assert.equal(await answer(1).evaluate(el => {
      const event = new Event('paste', { bubbles:true, cancelable:true });
      Object.defineProperty(event, 'clipboardData', { value:{ getData:() => '1\n2' } });
      return el.dispatchEvent(event);
    }), false);
    assert.equal(await answer(1).inputValue(), '11');
    await act(summary);
    await paste.fill('2 12\n2 12');
    await act(apply);
    assert.match(await page.locator('#rg-state').innerText(), /중복/);
    assert.equal(await answer(2).inputValue(), '');
    assert.equal(await paste.inputValue(), '2 12\n2 12');
    await paste.fill('2 11\nPRIVATE 12');
    await act(apply);
    assert.doesNotMatch(await page.locator('#rg-state').innerText(), /PRIVATE/);
    assert.equal(await answer(2).inputValue(), '');
    await paste.fill('3\t0\n2\t１\t②');
    await act(summary);
    await invalid('rg-paste', /반영/);
    assert.equal(await paste.isVisible(), true);
    const before = await changes();
    await act(apply);
    assert.equal(await changes(), before + 1);
    assert.deepEqual(await rows(), [{seat:1,numbers:[]},{seat:2,numbers:[]},{seat:3,numbers:[18]}]);
    assert.equal(await paste.inputValue(), '');
    await act(summary);
    await paste.fill('1 12\n2 10');
    const decisions = [];
    const answerDialog = accept => page.once('dialog', async d => {
      decisions.push(d.type());
      if (accept) await d.accept();
      else await d.dismiss();
    });
    answerDialog(false);
    await act(apply);
    assert.deepEqual(decisions, ['confirm']);
    assert.equal(await paste.inputValue(), '1 12\n2 10');
    assert.equal(await answer(1).inputValue(), '11');
    assert.equal(await answer(2).inputValue(), '12');
    answerDialog(true);
    await act(apply);
    assert.deepEqual(decisions, ['confirm','confirm']);
    assert.deepEqual(await rows(), [{seat:1,numbers:[18]}, {seat:2,numbers:[13]}, {seat:3,numbers:[18]}]);
    await host.evaluate(el => { el.hidden = true; });
    await host.evaluate(el => { el.hidden = false; });
    assert.equal(await answer(1).inputValue(), '12');
    await mount(large);
    await page.evaluate(() => {
      window.old.destroy();
      window.retired[0].dispatchEvent(new Event('input', { bubbles:true }));
    });
    assert.equal(await changes(), 0);
    assert.equal(await host.locator('input[data-seat]').count(), 100);
    await fits();
    await key.fill('1'.repeat(25));
    await act(summary);
    await paste.fill(large.map(({ seat }) => seat + '\t' + (seat % 2 ? '0' : '1').repeat(25)).join('\n'));
    await act(apply);
    assert.deepEqual(await rows(), large.map(({seat,numbers}) => ({seat,numbers:seat % 2 ? numbers : []})));
    await answer(5000).fill('1'.repeat(26));
    await invalid('5000', /25개/);
    await answer(5000).fill('1'.repeat(25));
    assert.equal((await rows()).length, 100);
    assert.deepEqual(await page.evaluate(() => {
      const host = document.getElementById('rf-grade');
      const fields = [...host.querySelectorAll('input,textarea')], before = window.changes;
      window.api.destroy();
      window.api.destroy();
      fields[0].dispatchEvent(new Event('input', { bubbles:true }));
      let stopped = false;
      try { window.api.rows(); } catch { stopped = true; }
      return [host.childElementCount, fields.every(el => el.value === ''), stopped, window.api.dirty(),
        window.changes - before, localStorage.length, sessionStorage.length];
    }), [0,true,true,false,0,0,0]);
    console.log(engine,width,'개인별 정답 대조·교정·덮어쓰기 취소·100명×25문항·초기화 통과');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
try {
  await check(320, 'dark');
  await check(1280, 'light');
} finally { await browser.close(); }
