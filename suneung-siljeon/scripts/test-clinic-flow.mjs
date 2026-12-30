// 지난 수업에서 두 번 틀린 문제만 보강·개별 과제로 나눈다. 시간 변경과 출력물 격리도 실제 화면으로 확인한다.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { makeReturnFile, readReturnFile } from '../public/js/lib/packet-return.js';

const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
const original = [[8,13],[8,13],[8,13],[18],[18],[13],[18]].map((numbers,i) => ({ seat:i+1, numbers }));
const reply = '1 8 13\n2 8 13\n3 8 13\n4 18\n5 18\n6 -';
const packet = Buffer.from(await (await makeReturnFile(original)).arrayBuffer());

async function verify(width) {
  const ctx = await browser.newContext({ serviceWorkers:'block', locale:'ko-KR', reducedMotion:'reduce',
    viewport:{width,height:840}, colorScheme:width < 600 ? 'light' : 'dark', acceptDownloads:true });
  const page = await ctx.newPage(), errors = [];
  const find = s => page.locator(s);
  const click = s => find(s).click();
  const numbers = async (target, field = 'number') => find(target + ' [data-clinic-' + field + ']')
    .evaluateAll((nodes, attr) => nodes.map(n => +n.getAttribute(attr)), 'data-clinic-' + field);
  const fit = async () => {
    for (const w of [280,360,768,1280]) {
      await page.setViewportSize({width:w,height:840});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '가로 넘침 ' + w);
    }
    await page.setViewportSize({width,height:840});
  };
  page.setDefaultTimeout(12500);
  page.on('pageerror', e => errors.push(e.message));
  await ctx.routeWebSocket('**/*', ws => { errors.push('소켓'); return ws.close(); });
  let holdPDF;
  await ctx.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin === 'https://cdn.jsdelivr.net' && req.resourceType() === 'stylesheet')
      return route.fulfill({ contentType:'text/css', body:'' });
    const file = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    const staticLogo = req.resourceType() === 'image' && ['/icons/logo.svg','/icons/apple-touch-icon.png'].includes(u.pathname) && u.search === '?v=154';
    if (req.method() !== 'GET' || req.postData() || u.origin !== base || !file.startsWith(root) ||
        u.pathname.startsWith('/api/') || u.search && !staticLogo && !(u.pathname === '/' && u.search === '?demo=followup')) {
      errors.push('예상 밖의 요청 ' + req.resourceType());
      return route.abort();
    }
    if (u.pathname === '/js/config.js')
      return route.fulfill({ contentType:'text/javascript', body:'export const CONFIG={};' });
    if (u.pathname === '/handouts/english-review.pdf' && holdPDF) await holdPDF;
    if (u.pathname.endsWith('.mjs')) return route.fulfill({ path:file, contentType:'text/javascript' });
    return route.fulfill({ path:file });
  });
  await page.addInitScript(() => {
    window.printCount = 0;
    window.print = () => { window.printCount++; dispatchEvent(new Event('beforeprint')); };
  });
  const end = async () => {
    await page.emulateMedia({media:'screen'});
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    assert.equal(await find('#clinic-sheet,#packet-slips,body.clinic-print,body.packet-slip-print').count(),0);
  };
  async function sheet(expected) {
    await click('[data-clinic-print]');
    await find('#clinic-sheet').waitFor({state:'attached'});
    await page.emulateMedia({media:'print'});
    assert.ok(await find('#clinic-sheet').isVisible());
    assert.equal(await find('body>:visible:not(#clinic-sheet)').count(),0);
    assert.deepEqual(await numbers('#clinic-sheet'), expected);
    assert.doesNotMatch(await find('#clinic-sheet').innerText(),/채점 결과|정답표|개인 복습 결과 확인|성적표|010-/);
    if (engine === 'chromium') {
      const bytes = await page.pdf({preferCSSPageSize:true});
      assert.equal((bytes.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length,1);
    }
    await end();
  }
  const save = async button => {
    const [file] = await Promise.all([page.waitForEvent('download'),click(button)]);
    if (button === '[data-clinic-save]') assert.match(file.suggestedFilename(),/^수능실전-개별연습-배부표-\d+명\.json$/);
    return readReturnFile(new Blob([await readFile(await file.path())]));
  };
  async function exercisePDF() {
    const doc = await ctx.newPage();
    try {
      await doc.setContent('<!DOCTYPE html><html lang=ko><meta charset=utf-8><style>@page{size:A4;margin:0}' +
        'body{margin:0;padding:58px 54px;font:12px/1.15 sans-serif}section{height:47px}</style>' +
        Array.from({length:21},(_,i) => '<section>' + (i+1) + '. 다음 중 ' + (i+1) + '을 더하면 ' +
          (i+3) + '이 되는 수를 고르시오.<br>① 1　② 2　③ 3　④ 4　⑤ 5</section>').join(''));
      return {name:'수업용.pdf',mimeType:'application/pdf',buffer:await doc.pdf({format:'A4'})};
    } finally { await doc.close(); }
  }
  async function checkEditor(assigned) {
    await click('[data-clinic-paper]');
    await find('#clip-gate').waitFor();
    assert.deepEqual(await find('#clip-question option').evaluateAll(items => items.map(el => +el.value)),
      [...new Set(assigned.flatMap(row => row.numbers))].sort((a,b) => a-b));
    if (engine === 'chromium' && assigned.length === 3 && assigned.every(row => row.numbers.join() === '13')) {
      await find('#clip-file').setInputFiles(await exercisePDF());
      await find('#clip-outline').waitFor();
      assert.equal(await find('#clip-question').inputValue(),'13');
      assert.equal(await find('#clip-add').isEnabled(),true);
      assert.equal(await find('#clip-review').isEnabled(),false);
    }
    await click('#clip-close');
    await find('#clip-sheet').waitFor({state:'detached'});
  }
  const open = async () => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'),click('#rf-open')]);
    await chooser.setFiles({ name:'지난수업.json', mimeType:'application/json', buffer:packet });
    await find('#rf-input').waitFor();
  };
  try {
    await page.goto(base + '/return.html');
    const initial = await page.evaluate(() => JSON.stringify([localStorage,sessionStorage,history.state]));
    await open();
    await find('#rf-input').fill(reply);
    await page.goto(base + '/return.html#clinic');
    assert.equal(await find('#rf-input').inputValue(),reply);
    assert.equal(await find('.clinic').count(),0);
    await find('#rf-match').check();
    await click('#rf-check');
    await click('#clinic .clinic summary');
    await find('[data-clinic-time]').waitFor();
    assert.deepEqual(await numbers('.clinic'), [8,18]);
    assert.match(await find('#rf-all').innerText(),/5명 · 원문 3문항/);
    assert.deepEqual(await numbers('.clinic','seat'), [1,2,3]);
    await fit();
    await sheet([8,18]);
    await click('[data-clinic-slips]');
    await page.emulateMedia({media:'print'});
    assert.equal(await find('#main').isVisible(),false);
    assert.deepEqual(await find('#packet-slips .packet-slip').evaluateAll(items => items.map(el =>
      [...el.querySelectorAll('li')].map(row => parseInt(row.textContent)))),[[13],[13],[13]]);
    await end();
    const homework = original.slice(0,3).map(({ seat }) => ({seat,numbers:[13]}));
    assert.deepEqual(await save('[data-clinic-save]'), homework);
    await checkEditor(homework);
    await find('[data-clinic-time]').selectOption('5');
    assert.deepEqual(await numbers('.clinic'), [8]);
    assert.deepEqual(await numbers('.clinic','seat'), [1,2,3,4,5]);
    await find('[data-clinic-per]').selectOption('10');
    assert.deepEqual(await numbers('.clinic'), []);
    assert.deepEqual(await save('[data-clinic-save]'), original.slice(0,5));
    await find('[data-clinic-time]').selectOption('30');
    assert.deepEqual(await numbers('.clinic'), [8,18,13]);
    assert.equal(await find('[data-clinic-slips]:visible,[data-clinic-paper]:visible,[data-clinic-save]:visible').count(),0);
    assert.deepEqual(await save('#rf-save'),original.slice(0,5));
    const beforeSwitch = await find('#rf-report').innerText();
    async function swap(buffer) {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'),click('#rf-switch')]);
      await chooser.setFiles({ name:'다음묶음.json', mimeType:'application/json', buffer });
    }
    await swap(Buffer.from('{}'));
    await find('#rf-file-error').waitFor();
    assert.equal(await find('#rf-report').innerText(),beforeSwitch);
    const one = Buffer.from(await (await makeReturnFile([{seat:102,numbers:[28]}])).arrayBuffer());
    const cancel = page.waitForEvent('dialog').then(d => d.dismiss());
    await swap(one);
    await cancel;
    assert.equal(await find('#rf-report').innerText(),beforeSwitch);
    assert.equal(await find('#rf-input').inputValue(),reply);
    const prior = await find('[data-clinic-print]').elementHandle();
    await click('#rf-edit');
    assert.equal(await find('.clinic').count(),0);
    await prior.evaluate(btn => btn.click());
    assert.equal(await page.evaluate(() => window.printCount),2);
    await find('#rf-input').fill('1 -\n2 -');
    await click('#rf-check');
    assert.equal(await find('.clinic').count(),0);
    assert.equal(await page.evaluate(() => JSON.stringify([localStorage,sessionStorage,history.state])),initial);

    const accept = page.waitForEvent('dialog').then(d => d.accept());
    await swap(one);
    await accept;
    await find('#rf-input').waitFor();
    assert.equal(await find('#rf-input').inputValue(),'');
    assert.equal(await find('#rf-match').isChecked(),false);
    assert.equal(await find('#rf-seats tr').count(),1);
    assert.deepEqual(await find('#rf-seats tr > *').allTextContents(),['102','28']);
    await page.goto('about:blank');
    if (width === 360) await page.goto(base + '/return.html');
    await page.goto(base + '/return.html#clinic');
    await find('#rf-plan-demo:enabled').waitFor({state:'attached'});
    await find('#clinic [data-clinic-time]').waitFor();
    assert.deepEqual(await numbers('.clinic'),[8,18]);
    const top = await find('.clinic summary').boundingBox();
    assert.ok(top.y >= -1 && top.y < 145, '예시를 열 때 보강 설명이 상단에 보입니다.');
    // PDF가 아직 오는 동안 해설 시간을 바꿔 모두 수업에서 다룬 경우, 종전 과제를 열면 안 된다.
    const delayed = page.waitForRequest('**/handouts/english-review.pdf');
    let release;
    holdPDF = new Promise(resolve => { release = resolve; });
    await click('[data-clinic-paper]');
    await delayed;
    assert.ok(await find('#rf-paper').isDisabled());
    await find('[data-clinic-time]').selectOption('15');
    release();
    await find('#rf-paper:enabled').waitFor();
    assert.equal(await find('#clip-sheet').count(),0);
    assert.equal(await find('#rf-status').innerText(),'');
    const before = await find('#rf-report').innerText();
    await click('#rf-edit');
    await find('#rf-mode label').last().click();
    await click('#rf-check');
    assert.equal(await find('#rf-report').innerText(),before);
    await page.goto(base + '/?demo=followup#acdemo');
    await click('#aco-original');
    await find('#aco-source').fill(Array.from({length:20}, (_,i) => i+1).join(', '));
    await click('#aco-check');
    await find('#aco-confirm').check();
    await click('#aco-report .clinic summary');
    await find('[data-clinic-time]').waitFor();
    const steps = await numbers('.clinic');
    assert.equal(steps.length,2);
    const remaining = await find('.clinic [data-clinic-seat]').evaluateAll(rows => rows.map(row => ({
      seat:+row.dataset.clinicSeat, numbers:row.querySelector('td').textContent.split(',').map(Number),
    })));
    assert.ok(remaining.length);
    await click('#aco-return-toggle');
    // 같은 순간에 두 배부표와 PDF를 요청해도 먼저 고른 파일만 받는다.
    const downloads = [];
    page.on('download', file => downloads.push(file.suggestedFilename()));
    for (const practice of [true,false]) {
      const [download] = await Promise.all([page.waitForEvent('download'),page.evaluate(practice => {
        const button = s => document.querySelector(s).click();
        const actions = ['[data-clinic-save]', '#aco-return-save'];
        for (const s of (practice ? actions : actions.reverse())) button(s);
        button('#aco-clip');
        button('[data-clinic-paper]');
      },practice)]);
      const next = await readReturnFile(new Blob([await readFile(await download.path())]));
      assert.equal(download.suggestedFilename().includes('개별연습'),practice);
      if (practice) assert.deepEqual(next,remaining);
      else assert.ok(next.some(row => row.numbers.some(n => steps.includes(n))));
      assert.equal(await find('#clip-sheet,[data-clinic-saving],#aco-return-save[aria-busy]').count(),0);
    }
    assert.equal(downloads.length,2);
    await checkEditor(remaining);
    await click('[data-clinic-slips]');
    await page.emulateMedia({media:'print'});
    assert.equal(await find('body>:visible:not(#packet-slips)').count(),0);
    assert.deepEqual(await find('#packet-slips .packet-slip').evaluateAll(items => items.map(el =>
      [...el.querySelectorAll('li')].map(row => parseInt(row.textContent)))),remaining.map(r => r.numbers));
    await end();
    await fit();
    await sheet(steps);
    await click('[data-clinic-paper]');
    await find('#clip-gate').waitFor();
    await find('#aco-confirm').evaluate(box => box.click());
    await find('#clip-sheet').waitFor({state:'detached'});
    assert.equal(await find('.clinic').count(),0);
    assert.deepEqual(errors,[]);
    console.log(engine,width,'보강 순서표·남는 과제만 인쇄·다음 배부표 재확인·예시 반 통과');
  } finally { await ctx.close(); }
}
try { await verify(360); await verify(1280); }
finally { await browser.close(); }
