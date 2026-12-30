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
  await ctx.route('**/*', route => {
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
    return readReturnFile(new Blob([await readFile(await file.path())]));
  };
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
    assert.deepEqual(await save('[data-clinic-save]'), original.slice(0,3).map(({ seat }) => ({seat,numbers:[13]})));
    await find('[data-clinic-time]').selectOption('5');
    assert.deepEqual(await numbers('.clinic'), [8]);
    assert.deepEqual(await numbers('.clinic','seat'), [1,2,3,4,5]);
    await find('[data-clinic-per]').selectOption('10');
    assert.deepEqual(await numbers('.clinic'), []);
    assert.deepEqual(await save('[data-clinic-save]'), original.slice(0,5));
    await find('[data-clinic-time]').selectOption('30');
    assert.deepEqual(await numbers('.clinic'), [8,18,13]);
    assert.ok(await find('[data-clinic-slips]').isHidden());
    assert.deepEqual(await save('#rf-save'),original.slice(0,5));
    const prior = await find('[data-clinic-print]').elementHandle();
    await click('#rf-edit');
    assert.equal(await find('.clinic').count(),0);
    await prior.evaluate(btn => btn.click());
    assert.equal(await page.evaluate(() => window.printCount),2);
    await find('#rf-input').fill('1 -\n2 -');
    await click('#rf-check');
    assert.equal(await find('.clinic').count(),0);
    assert.equal(await page.evaluate(() => JSON.stringify([localStorage,sessionStorage,history.state])),initial);

    await page.goto('about:blank');
    await page.goto(base + '/return.html#clinic');
    await find('#rf-plan-demo:enabled').waitFor({state:'attached'});
    await find('#clinic [data-clinic-time]').waitFor();
    assert.deepEqual(await numbers('.clinic'),[8,18]);
    const top = await find('.clinic summary').boundingBox();
    assert.ok(top.y >= -1 && top.y < 145, '예시를 열 때 보강 설명이 상단에 보입니다.');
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
    assert.equal(await find('[data-clinic-slips]:visible,[data-clinic-save]:visible').count(),0);
    await fit();
    await sheet(steps);
    await find('#aco-confirm').uncheck();
    assert.equal(await find('.clinic').count(),0);
    assert.deepEqual(errors,[]);
    console.log(engine,width,'보강 순서표·남는 과제만 인쇄·다음 배부표 재확인·예시 반 통과');
  } finally { await ctx.close(); }
}
try { await verify(360); await verify(1280); }
finally { await browser.close(); }
