// node suneung-siljeon/scripts/test-paper-trial.mjs
// 가입 전 PDF 연습. PDF와 학생 기록은 모두 합성하고 외부 요청은 차단합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fileURLToPath(new URL('../public/', import.meta.url));
const origin = 'http://localhost', entry = origin + '/paper-trial.html';
const shots = process.env.SS_SHOT_PATH;
if (shots) await mkdir(shots, { recursive: true });

async function synthetic(browser) {
  const page = await browser.newPage();
  await page.setContent(`<!doctype html><html lang="ko"><meta charset="utf-8">
    <style>@page{size:A4;margin:20mm}body{font:22px/1.7 system-ui;color:#151515}h1{font-size:30px;border-bottom:2px solid;padding-bottom:20px}p{margin:36px 0 17px}div{break-before:page}</style>
    <h1>수학 영역 연습 문제</h1>
    <p><b>7.</b>　일차방정식 3x + 2 = 11 의 해는?</p>① 1　　 ② 2　　 ③ 3　　 ④ 4　　 ⑤ 5
    <p><b>8.</b>　두 점 (0, 0), (3, 4) 사이의 거리는?</p>① 1　　 ② 2　　 ③ 3　　 ④ 4　　 ⑤ 5
    <p><b>9.</b>　두 수 18과 24의 최소공배수를 구하시오.</p>
    <div><h1>정답표</h1><p>7번 ③　　8번 ⑤　　9번 72</p></div></html>`);
  const buffer = await page.pdf({ preferCSSPageSize: true });
  const first = await page.pdf({ preferCSSPageSize: true, pageRanges: '1' });
  await page.close();
  const pdf = { name: 'synthetic-unshared-name.pdf', mimeType: 'application/pdf', buffer };
  return [pdf, { ...pdf, buffer:first }];
}

async function isolate(ctx, p) {
  const errors = [], requests = [];
  p.on('pageerror', error => errors.push(error.message));
  await ctx.routeWebSocket('**/*', socket => { errors.push('웹소켓'); return socket.close(); });
  await ctx.route('**/*', r => {
    const req = r.request(), url = new URL(req.url()), pathname = url.pathname;
    const target = path.resolve(dir, '.' + pathname);
    const allowed = /^\/(paper-trial\.html|intro\/paper-trial(?:-flow|-practice)?\.js|intro\/paper-trial\.css|js\/domain\/data\.js|icons\/logo\.svg|vendor\/pdfjs\/[\w./-]+)$/.test(pathname);
    if (url.origin !== origin || req.method() !== 'GET' || !target.startsWith(dir) || !allowed || url.search || req.postData()) {
      errors.push('허용하지 않은 네트워크 요청');
      return r.abort();
    }
    requests.push(pathname);
    return r.fulfill({ path: target, ...(/\.m?js$/.test(target) ? { contentType: 'application/javascript' } : {}) });
  });
  await p.addInitScript(() => {
    const seed = '{"item":"synthetic"}';
    localStorage.setItem('md.workbook', seed);
    window.storageAccess = [];
    for (const [api, methods] of [[Storage, ['getItem', 'setItem', 'removeItem', 'clear']],
      [IDBFactory, ['open', 'deleteDatabase']], [CacheStorage, ['open', 'delete']]]) {
      for (const name of methods) {
        const fn = api.prototype[name];
        api.prototype[name] = function (...args) { window.storageAccess.push(name); return fn.apply(this, args); };
      }
    }
    window.printed = 0;
    window.print = () => { window.printed++; };
  });
  await p.goto(entry);
  assert.ok(requests.every(q => !q.includes('vendor')), 'PDF 선택 전에는 판독 도구를 받지 않습니다.');
  return async () => {
    assert.ok(requests.includes('/vendor/pdfjs/pdf.min.mjs'));
    assert.deepEqual(await p.evaluate(async () => [window.storageAccess, Object.keys(localStorage), localStorage['md.workbook'],
      sessionStorage.length, (await indexedDB.databases()).length, (await caches.keys()).length]), [[], ['md.workbook'], '{"item":"synthetic"}', 0, 0, 0]);
    assert.deepEqual(await ctx.cookies(), []);
    assert.deepEqual(errors, []);
    assert.equal(p.url(), entry);
  };
}

async function run(browser, [pdf, single], width, colorScheme, edge) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 760 : 900 }, colorScheme, serviceWorkers: 'block' });
  ctx.setDefaultTimeout(15000);
  const p = await ctx.newPage();
  const check = await isolate(ctx, p);
  const $ = s => p.locator(s);
  const file = data => p.setInputFiles('#file', data);
  const visible = selector => $(selector).waitFor({ state: 'visible' });
  const step = async text => assert.equal(await $('#step').innerText(), text);
  const number = (i, value) => $('.numbers input').nth(i).fill(String(value));
  const bubble = (i, value) => $('fieldset').nth(i).locator('.bubbles label').nth(value - 1).click();
  const next = () => $('#answers .primary').click();
  const page = n => visible('#sheet canvas[aria-label="문제지 ' + n + '쪽"]');
  const ready = () => p.evaluate(() => new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = e => { port1.close(); port2.close(); resolve(e.data); };
    navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type:'md-update-ready' }, ports:[port2] }));
  }));
  const shot = async tag => {
    const problems = await p.evaluate(() => {
      const bad = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('가로 넘침');
      for (const el of document.querySelectorAll('button,h1,h2,p,td,th,label,select,a:not(.skip),input:not([type=radio])')) {
        const r = el.getBoundingClientRect();
        if (r.width && (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 2 && el.clientWidth)) bad.push(el.localName);
      }
      if (document.body.innerText.includes('synthetic-unshared-name')) bad.push('파일명 노출');
      return bad;
    });
    assert.deepEqual(problems, [], [width, colorScheme, tag].join(' '));
    if (shots) await p.screenshot({ path: path.join(shots, [width, colorScheme, tag].join('-') + '.png'), fullPage:true });
  };

  await shot('start');
  assert.equal(await $('footer a').getAttribute('href'), './#workbook');
  const subject = p.getByLabel('과목별 실전 연습', { exact: true }), setup = $('.practice a');
  assert.equal(await subject.count(), 0);
  if (edge) {
    assert.equal(await ready(),true);
    await p.evaluate(() => {
      const original = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = async function () {
        File.prototype.arrayBuffer = original;
        await new Promise(resolve => { window.continueRead = resolve; });
        return original.call(this);
      };
    });
    await file(pdf);
    await p.waitForFunction(() => !!window.continueRead);
    await $('#cancel').click();
    await p.evaluate(() => window.continueRead());
    assert.ok(await $('#start').isVisible());
    await file({ ...pdf, buffer: Buffer.from('broken') });
    await p.getByText('PDF를 열 수 없습니다.', { exact:false }).waitFor();
    assert.ok(await $('#start').isVisible());
    await file({ ...pdf, buffer: Buffer.alloc(0) });
    assert.match(await $('#message').innerText(), /빈 파일/);
    await file({ name:'test.txt', mimeType:'text/plain', buffer:Buffer.from('x') });
    assert.match(await $('#message').innerText(), /한 개/);
  }
  const choose = p.waitForEvent('filechooser');
  await $('#choose').press('Enter');
  await (await choose).setFiles(pdf);
  await page(1);
  assert.ok(await $('#sheet canvas').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    return pixels.some((v,i) => i%4 === 0 && v < 180 && pixels[i+3] > 0);
  }), '실제 문항이 보입니다.');
  await shot('numbers');
  if (edge) {
    assert.equal(await ready(),false);
    assert.equal(await $('#file').inputValue(), '');
    await $('#page').fill('3');
    await $('#page').press('Enter');
    assert.match(await $('#message').innerText(), /1부터 2/);
    await $('#page').fill('2');
    await $('#move').click();
    await page(2);
    await $('#prev').click();
    await page(1);
    await $('#larger').click();
    assert.equal(await $('#fit').innerText(), '150%');
    assert.ok(await $('#sheet').evaluate(el => el.scrollWidth > el.clientWidth));
    await $('#fit').click();
    assert.equal(await $('#fit').innerText(), '100%');
    await next();
    assert.match(await $('.error').innerText(), /하나 이상/);
    await number(0, '07');
    await number(1, '7');
    await next();
    assert.match(await $('.error').innerText(), /중복/);
    await number(0, '0');
    await next();
    assert.match(await $('.error').innerText(), /1~999/);
  }
  for (const [i,n] of [7,8,9].entries()) await number(i,n);
  await next();
  await step('답안 작성');
  await bubble(0, 1);
  await bubble(1, 5);
  await $('.option').nth(2).click();
  if (edge) {
    await $('.short').fill('x');
    await next();
    assert.match(await $('.error').innerText(), /0~999/);
  }
  await $('.short').fill('42');
  await shot('marked');
  await next();
  await step('정답 입력');
  assert.equal(await $(':checked').count(), 0);
  if (edge) {
    await $('#next').click();
    await page(2);
    await $('[data-jump]').click();
    await page(1);
    await $('.back').click();
    assert.equal(await $('.short').inputValue(), '42');
    await next();
  }
  await bubble(0, 3);
  await bubble(1, 5);
  if (edge) {
    await next();
    assert.match(await $('tbody').innerText(), /미채점/);
    assert.equal(await $('#review li').count(), 1);
    await $('[data-edit]').click();
  }
  await $('.short').fill('72');
  await next();
  assert.ok(await p.evaluate(() => {
    const heading = document.querySelector('#step').getBoundingClientRect();
    const choice = document.querySelector('#practice-subject').getBoundingClientRect();
    return heading.top >= -1 && choice.bottom <= innerHeight + 1;
  }), '채점 결과와 과목 선택이 함께 보입니다.');
  await shot('result');
  assert.equal(await $('td .miss').count(), 2);
  assert.deepEqual(await $('#review li').allInnerTexts(), ['7번','9번']);
  assert.match(await $('.practice').innerText(), /2028학년도/);
  assert.match(await $('#practice-hint').innerText(), /로그인 후 원본 PDF를 다시 선택.*체험 답안은 옮겨지지 않습니다/);
  assert.equal(await subject.inputValue(), '');
  assert.equal(await setup.getAttribute('href'), null);
  assert.equal(await setup.getAttribute('aria-disabled'), 'true');
  const subjects = [
    ['kor', '국어', 45, 80], ['math', '수학', 30, 100], ['eng', '영어', 45, 70],
    ['hist', '한국사', 20, 30], ['tam1', '통합사회', 25, 40], ['tam2', '통합과학', 25, 40],
    ['lang2', '제2외국어/한문', 20, 30]
  ];
  assert.deepEqual(await subject.locator('option').allTextContents(),
    ['연습할 과목 선택', ...subjects.map(([,name,q,min]) => name + ' · ' + q + '문항 · ' + min + '분')]);
  for (const [key] of subjects) {
    await subject.selectOption(key);
    assert.equal(await setup.getAttribute('href'), './?practice=' + key + '&omr=pdf#setup');
    assert.equal(await setup.getAttribute('aria-disabled'), null);
  }
  await shot('subject');
  // 목록에 없는 값이나 연속 교시를 별도로 넣어도 목적지로 쓰지 않는다.
  await subject.evaluate(el => {
    el.add(new Option('임의의 입력', 'day&answer=42'));
    el.value = 'day&answer=42';
    el.dispatchEvent(new Event('change'));
    el.remove(el.length - 1);
  });
  assert.equal(await setup.getAttribute('href'), null);
  await subject.selectOption('math');
  await subject.press('Tab');
  assert.ok(await setup.evaluate(el => el === document.activeElement));
  assert.equal(await $('footer a').getAttribute('href'), './#workbook');
  assert.equal(await $('nav a[href="./#workbook"]').count(), 1);
  assert.equal(await p.locator('a[href*="practice="]').count(), 1);
  if (edge) {
    await $('[data-edit]').click();
    assert.equal(await subject.count(), 0);
    await $('.back').click();
    assert.equal(await subject.inputValue(), 'math');
  }
  await $('[data-print]').click();
  assert.equal(await p.evaluate(() => window.printed), 1);
  await p.emulateMedia({ media: 'print' });
  assert.equal((await $('body').innerText()).replace(/\s/g,''), '오답복습표문제지1쪽7번9번');
  assert.equal(await $('#sheet canvas').isVisible(), false);
  if (shots && edge) await p.pdf({ path: path.join(shots, 'review.pdf'), format:'A4' });
  await p.emulateMedia({ media: 'screen' });

  if (edge) {
    await file([]);
    assert.equal(await $('td .miss').count(), 2);
    p.once('dialog', d => d.dismiss());
    await file(pdf);
    assert.equal(await $('td .miss').count(), 2);
    p.once('dialog', d => d.accept());
    await file({ ...pdf, buffer: Buffer.from('broken') });
    await p.getByText('PDF를 열 수 없습니다.', { exact:false }).waitFor();
    assert.equal(await $('td .miss').count(), 2);
  }
  await $('[data-retry]').click();
  assert.equal(await subject.count(), 0);
  assert.deepEqual(await $('legend').allInnerTexts(), ['7번','9번']);
  assert.equal(await $('#review li').count(), 0);
  await bubble(0,3);
  if (edge) {
    await $('.short').fill('0');
    await next();
    assert.equal(await $('td .miss').count(), 1);
    await $('[data-retry]').click();
    assert.deepEqual(await $('legend').allInnerTexts(), ['9번']);
    assert.equal(await $('.short').inputValue(),'');
  }
  await $('.short').fill('72');
  await next();
  assert.equal(await $('td .ok').count(), 3);
  assert.equal(await $('[data-retry]').count(), 0);
  assert.equal(await subject.inputValue(), 'math');
  assert.equal(await setup.getAttribute('href'), './?practice=math&omr=pdf#setup');
  assert.deepEqual(await $('tbody tr').last().locator('td').allInnerTexts(), ['42','72','72','정답']);
  await shot('done');
  if (edge) {
    p.once('dialog', d => d.accept());
    await file(single);
    await visible('.numbers');
    await step('문항 번호 선택');
    assert.ok(await $('#page').isDisabled() && await $('#next').isDisabled());
    assert.equal(await $('#review li').count(), 0);
    await number(0, '19');
    await next();
    const first = $('input[type=radio]').first();
    await first.focus();
    await first.press('ArrowRight');
    assert.equal(await $(':checked').inputValue(), '2');
    await next();
    await next();
    assert.equal(await $('[data-retry], [data-print]').count(), 0);
    assert.match(await $('tbody').innerText(), /미채점/);
    assert.equal(await subject.inputValue(), '');
    assert.equal(await setup.getAttribute('href'), null);
  }
  p.once('dialog', d => d.accept());
  await $('#close').click();
  assert.equal(await $('#sheet canvas, #answers *, #review *').count(), 0);
  if (edge) assert.equal(await ready(),true);
  await check();
  if (colorScheme === 'light' && (width === 320 || width === 1280)) {
    // 로그인 화면 대신 고른 과목의 정확한 주소 한 개만 받아 요청을 검사한다.
    await file(single);
    await number(0, 241);
    await next();
    await bubble(0, 1); await next();
    await bubble(0, 2); await next();
    const key = width === 320 ? 'tam1' : 'math';
    await subject.selectOption(key);
    await check();
    const target = origin + '/?practice=' + key + '&omr=pdf';
    await p.route(url => url.href === target, r => r.fulfill({ contentType: 'text/html', body: '<title>시험 설정</title>' }));
    const [req] = await Promise.all([
      p.waitForRequest(r => r.isNavigationRequest()),
      width === 320 ? setup.click() : setup.press('Enter'),
    ]);
    assert.equal(req.method(), 'GET');
    assert.equal(req.url(), target);
    assert.equal(req.postData(), null);
    assert.equal(req.headers().referer, undefined);
    await p.waitForURL(target + '#setup');
    await p.goBack();
    await visible('#start');
    assert.equal(await $('#file').inputValue(), '');
    assert.equal(await $('#sheet canvas, #answers *, #review *').count(), 0);
    await check();
  }
  await ctx.close();
  console.log('PASS', width, colorScheme);
}

const browser = await chromium.launch({ args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND'] });
try {
  const pdf = await synthetic(browser);
  const sizes = shots ? [320,360,768,1280].flatMap(w => [[w,'light'], [w,'dark']]) : [[320,'light'], [768,'dark'], [1280,'light']];
  for (const [i, [width, color]] of sizes.entries()) await run(browser, pdf, width, color, i === 0);
} finally { await browser.close(); }
