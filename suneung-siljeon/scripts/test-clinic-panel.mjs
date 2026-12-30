// 두 화면에서 수업·개별 연습의 분리, 인쇄 시점 확인과 저장 중 계획 변경을 검증한다.
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public/', import.meta.url)), origin = 'http://localhost';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const sequence = (n, first) => Array.from({ length:n }, (_, i) => first + i);
const sample = [[8,13],[8,13],[8,13],[18],[18]].map((numbers, i) => ({ seat:i+1, numbers }));
const large = sequence(300,4701).map(seat => ({ seat, numbers:sequence(100,9900) }));
async function check(width, app, theme) {
  const touch = width < 480, errors = [];
  const context = await browser.newContext({ viewport:{ width,height:760 }, locale:'ko-KR', colorScheme:theme,
    hasTouch:touch, serviceWorkers:'block' });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror', error => errors.push(error.message));
    const styles = app ? ['styles.css','css/academy.css','css/academy-original.css','css/theme.css','css/access.css',
      'css/motion.css','css/brand.css','css/tidy.css'] :
      ['intro/page.css','intro/packets.css','intro/return-report.css','intro/return.css','intro/return-grade.css'];
    styles.push('css/clinic-panel.css');
    const modules = ['js/lib/clinic-panel.js','js/lib/clinic-plan.js'];
    const shell = app ? '<div id="app"><details open id="acfollow"><summary>재시험</summary><div id="aco-box">'
      + '<div id="aco-report"><section class="aco-clip-panel"><div id="area"></div></section></div></div></details></div>'
      : '<main class="wrap" id="main"><div id="rf-results"><div id="rf-clinic"><div id="area"></div></div></div></main>';
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === origin && request.method() === 'GET' && !url.search) {
        if (url.pathname === '/') return route.fulfill({ contentType:'text/html; charset=utf-8', body:
          '<!doctype html><html lang="ko"><head><meta charset="utf-8">'
          + styles.map(s => '<link rel="stylesheet" href="' + s + '">').join('')
          + '</head><body>' + shell + '</body></html>' });
        if (styles.includes(url.pathname.slice(1)) || modules.includes(url.pathname.slice(1))) {
          return route.fulfill({ path:path.join(pub, url.pathname) });
        }
      }
      errors.push('허용되지 않은 요청 ' + url.pathname);
      return route.abort();
    });
    await page.goto(origin);
    await page.evaluate(async () => {
      const { mountClinic } = await import('/js/lib/clinic-panel.js');
      const host = document.getElementById('area');
      window.mount = (personal, optional, editor, example) => {
        window.old = window.api;
        window.calls = [];
        window.fresh = true;
        const handler = name => (plan, valid, group, batch) => {
          if (!valid()) throw Error('지난 계획의 작업');
          window.calls.push({ name, plan, valid, group, batch });
          if (name === 'paper') return new Promise(resolve => { window.endPaper = () => resolve(valid()); });
          if (name === 'save') return new Promise(resolve => { window.finish = () => resolve(valid()); });
        };
        window.api = mountClinic(host, personal, {
          current:() => window.fresh, onPrint:handler('print'), example,
          ...(editor ? { onPaper:handler('paper') } : {}),
          ...(optional ? { onPractice:handler('practice'), onSave:handler('save') } : {})
        });
      };
    });
    const panel = page.locator('details.clinic'), summary = panel.locator('summary');
    const field = key => panel.locator('[data-clinic-' + key + ']');
    const time = field('time'), per = field('per'), print = field('print'), slips = field('slips'), save = field('save');
    const paper = field('paper'), group = field('group');
    const action = el => touch ? el.tap() : el.click();
    const mount = (p, optional = !app, editor = false, example = false) =>
      page.evaluate(args => window.mount(...args), [p,optional,editor,example]);
    const open = async () => { await action(summary); await time.waitFor(); };
    const ids = key => field(key).evaluateAll((xs, k) => xs.map(x => +x.getAttribute('data-clinic-' + k)), key);
    const calls = () => page.evaluate(() => window.calls.map(c => ({ name:c.name, plan:c.plan, live:c.valid() })));
    const jobs = () => page.evaluate(() => window.calls.map(c => ({ name:c.name, group:c.group, batch:c.batch, live:c.valid() })));
    const fits = async () => {
      for (const w of (touch ? [180,240,280,320,390] : [720,768,900,1024,1280])) {
        await page.setViewportSize({ width:w, height:760 });
        const bad = await page.evaluate(() => [...document.querySelectorAll('.clinic,.clinic :is(div,button,label,table,th,td,p,summary)')]
          .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.className || el.tagName));
        assert.deepEqual(bad, [], w + 'px 가로 넘침');
      }
      await page.setViewportSize({ width, height:760 });
    };
    await mount(sample);
    assert.equal(await summary.innerText(), '보강 순서 짜기');
    assert.equal(await panel.evaluate(d => d.open), false);
    assert.equal(await field('number').count(), 0);
    if (touch) await open();
    else {
      await summary.focus();
      await page.keyboard.press('Enter');
      await time.waitFor();
      await page.keyboard.press('Tab');
      assert.equal(await time.evaluate(x => x === document.activeElement), true);
    }
    assert.equal(await panel.getByRole('combobox', { name:'보강 시간' }).count(), 1);
    assert.equal(await panel.getByRole('combobox', { name:'한 문제 설명 시간' }).count(), 1);
    assert.deepEqual(await time.locator('option').evaluateAll(xs => xs.map(x => +x.value)), [5,10,15,20,30,40,50,60]);
    assert.deepEqual(await per.locator('option').evaluateAll(xs => xs.map(x => +x.value)), [2,3,5,10]);
    assert.equal(await time.inputValue(), '10');
    assert.equal(await per.inputValue(), '5');
    assert.deepEqual(await ids('number'), [8,18]);
    assert.deepEqual(await ids('seat'), [1,2,3]);
    assert.match(await panel.innerText(), /학생별 오답 합계 8건/);
    assert.match(await panel.innerText(), /수업 5건 · 개별 연습 3건/);
    assert.match(await panel.innerText(), /비워 둔 답도 오답/);
    const table = k => field(k).evaluateAll(rows => rows.map(row => [...row.cells].map(c => c.textContent)));
    assert.deepEqual(await table('number'), [['0~5분','8번','1, 2, 3'],['5~10분','18번','4, 5']]);
    assert.deepEqual(await table('seat'), [['1','13'],['2','13'],['3','13']]);
    await fits();
    await action(print);
    assert.deepEqual((await calls()).map(c => [c.name,c.live]), [['print',true]]);
    assert.equal(await slips.isVisible(), !app);
    assert.equal(await save.isVisible(), !app);
    assert.equal(await paper.count() + await group.count(), 0);
    if (!app) {
      await action(slips);
      assert.deepEqual((await calls())[1].plan.practice, [1,2,3].map(seat => ({ seat,numbers:[13] })));
      await action(save);
      assert.equal(await save.isDisabled(), true);
      assert.equal((await calls()).at(-1).name, 'save');
    }
    await page.evaluate(() => { window.priorButton = document.querySelector('[data-clinic-print]'); });
    await time.selectOption('5');
    assert.equal((await calls()).every(x => !x.live), true);
    await page.evaluate(() => { window.priorButton.click(); window.finish?.(); });
    assert.equal((await calls()).length, app ? 1 : 3);
    assert.deepEqual(await ids('number'), [8]);
    assert.deepEqual(await ids('seat'), [1,2,3,4,5]);
    await per.selectOption('10');
    assert.deepEqual(await ids('number'), []);
    assert.deepEqual(await ids('seat'), [1,2,3,4,5]);
    assert.match(await panel.innerText(), /시간이 부족/);
    await action(print);
    assert.deepEqual((await calls()).at(-1).plan.practice, sample);
    await time.selectOption('30');
    assert.deepEqual(await ids('number'), [8,18,13]);
    assert.equal(await field('seat').count(), 0);
    assert.equal(await save.count() + await slips.count(), 0);
    await action(print);
    await action(summary);
    await time.waitFor({ state:'hidden' });
    assert.equal((await calls()).at(-1).live, false);
    await open();
    assert.equal((await calls()).at(-1).live, false);
    await action(print);
    await page.evaluate(() => { window.fresh = false; });
    const before = (await calls()).length;
    await action(print);
    assert.equal((await calls()).length, before);
    assert.equal(await field('number').count(), 0);
    assert.match(await panel.innerText(), /다시 확인/);
    await mount([]);
    await open();
    assert.match(await panel.innerText(), /다시 틀린 문제가 없습니다/);
    assert.equal(await print.count(), 0);
    await mount([{ seat:1, numbers:[1], name:'PRIVATE' }]);
    await open();
    assert.equal(await print.count(), 0);
    assert.doesNotMatch(await panel.innerHTML(), /PRIVATE/);
    await mount(sample, false, true, true);
    await open();
    assert.equal(await paper.innerText(), '개별 연습지 미리보기');
    assert.equal(await paper.getAttribute('aria-haspopup'), 'dialog');
    assert.equal(await slips.count() + await save.count() + await group.count(), 0);
    await action(paper);
    assert.equal(await paper.isDisabled(), true);
    await page.evaluate(() => window.endPaper());
    assert.deepEqual((await jobs())[0], {
      name:'paper', live:true, batch:{ index:1, total:1 },
      group:{ numbers:[13], personal:[1,2,3].map(seat => ({ seat,numbers:[13] })), count:3 }
    });
    assert.equal(await page.evaluate(() => {
      const panel = document.querySelector('.clinic');
      panel.open = false;
      panel.open = true;
      return window.calls[0].valid();
    }), false);
    await time.selectOption('30');
    assert.equal((await jobs())[0].live, false);
    assert.equal(await paper.count() + await slips.count() + await save.count(), 0);
    await mount(large, true, true);
    await open();
    assert.equal(await paper.innerText(), '원문 PDF로 연습지 만들기');
    assert.equal(await panel.getByRole('combobox', { name:'개별 연습 묶음' }).count(), 1);
    assert.deepEqual(await group.locator('option').evaluateAll(xs => xs.map(x => +x.value)), sequence(12, 1));
    assert.match(await group.locator('option').first().innerText(), /1번.*100명.*2,500건/);
    await action(print);
    assert.equal((await jobs())[0].group, undefined);
    await action(paper);
    await page.evaluate(() => {
      window.oldButtons = [...document.querySelectorAll('.clinic button')];
      window.firstTable = document.querySelector('.clinic table');
    });
    await group.selectOption('12');
    assert.match(await panel.locator('.clinic-range').innerText(), /배부 4901~5000번 · 원문 9977~9999번 · 2,300건/);
    await page.evaluate(() => { window.oldButtons.forEach(btn => btn.click()); window.endPaper(); });
    assert.equal(await page.evaluate(() => window.firstTable === document.querySelector('.clinic table')), true);
    assert.deepEqual((await jobs()).map(job => job.live), [false,false]);
    await action(paper);
    await page.evaluate(() => window.endPaper());
    await action(slips);
    await action(save);
    const chosen = (await jobs()).slice(2);
    assert.deepEqual(chosen.map(c => c.name), ['paper','practice','save']);
    const tail = sequence(23,9977);
    for (const job of chosen) {
      assert.equal(job.live, true);
      assert.deepEqual(job.group, { numbers:tail, personal:sequence(100,4901).map(seat => ({seat,numbers:tail})), count:2300 });
      assert.deepEqual(job.batch, {index:12, total:12});
    }
    await group.selectOption('1');
    await group.selectOption('12');
    await page.evaluate(() => window.finish());
    assert.equal((await jobs()).every(c => !c.live), true);
    await action(paper);
    await action(summary);
    await time.waitFor({ state:'hidden' });
    await open();
    await page.evaluate(() => window.endPaper());
    assert.equal((await jobs()).at(-1).live, false);
    assert.equal(await group.inputValue(), '1');
    await per.selectOption('10');
    await time.selectOption('5');
    assert.equal(await group.locator('option').count(), 12);
    await group.selectOption('12');
    await action(slips);
    assert.deepEqual((await jobs()).at(-1).group.numbers, sequence(25,9975));
    await time.selectOption('60');
    await per.selectOption('2');
    assert.equal((await jobs()).at(-1).live, false);
    assert.equal(await group.locator('option').count(), 9);
    assert.deepEqual(await ids('number'), sequence(30,9900));
    assert.deepEqual(await ids('seat'), sequence(300,4701));
    assert.match(await panel.innerText(), /학생별 오답 합계 30,000건/);
    assert.match(await panel.innerText(), /수업 9,000건 · 개별 연습 21,000건/);
    const classes = await table('number'), practice = await table('seat');
    assert.ok(classes.every(row => row[2] === sequence(300,4701).join(', ')));
    assert.ok(practice.every(row => row[1] === sequence(70,9930).join(', ')));
    assert.equal(classes.at(-1)[0], '58~60분');
    for (const region of await panel.getByRole('region').all()) {
      await region.focus();
      await page.keyboard.press('PageDown');
      await page.waitForFunction(node => node.scrollTop > 0, await region.elementHandle());
    }
    await page.emulateMedia({ media:'print' });
    assert.equal(await panel.isVisible(), false);
    await page.emulateMedia({ media:'screen' });
    await page.addStyleTag({ content:'.clinic :is(select,button,summary,th,td,strong,span,p,label){font-size:26px!important}' });
    await fits();
    await mount(sample, true);
    await open();
    await action(save);
    assert.equal((await calls()).at(-1).live, true);
    assert.deepEqual(await page.evaluate(() => {
      const btn = document.querySelector('[data-clinic-print]');
      const host = document.getElementById('area');
      const old = host.parentNode;
      host.remove();
      btn.click();
      const detached = window.calls.at(-1).valid();
      old.append(host);
      window.old.destroy();
      window.api.destroy();
      window.api.destroy();
      window.finish();
      btn.click();
      return [window.calls.length, detached, window.calls.at(-1).valid(), host.childElementCount,
        localStorage.length, sessionStorage.length, location.search, location.hash];
    }), [1,false,false,0,0,0,'','']);
    console.log(engine,app ? '학원' : '공개',width,'보강·개별 연습 분리, PDF·쪽지·저장 12묶음, 취소, 300명×100문항, 키보드, 인쇄 숨김 통과');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
try {
  await check(320, false, 'dark');
  await check(1280, true, 'light');
  await check(320, true, 'dark');
  await check(1280, false, 'light');
} finally { await browser.close(); }
