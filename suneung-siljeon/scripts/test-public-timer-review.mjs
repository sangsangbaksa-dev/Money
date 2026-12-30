// 비회원 시계의 직접 채점 복습지. 가상 시각과 메모리에서 만든 PDF만 사용한다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SUBJECTS28 } from '../public/js/domain/data.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const base = 'http://localhost';
const browser = await chromium.launch({ args:['--mute-audio', '--disable-background-networking'] });
const output = process.env.SUNEUNG_QA_OUTPUT;

async function check(width, key, scenario, pdf) {
  const ctx = await browser.newContext({ viewport:{ width, height:800 }, locale:'ko-KR',
    colorScheme:[360,1280].includes(width) ? 'dark' : 'light', reducedMotion:'reduce',
    serviceWorkers:'block', offline:true });
  const page = await ctx.newPage(), errors = [], requests = [], gate = Promise.withResolvers();
  const url = base + '/timer.html?subject=' + key;
  const spec = SUBJECTS28[key];
  const style = '/css/clip-print.css';
  let permitted = false, pdfAllowed = false, intercepted = false;
  page.setDefaultTimeout(8500);
  page.on('pageerror', e => errors.push(e.message));
  await ctx.routeWebSocket('**/*', ws => { errors.push('소켓'); return ws.close(); });
  await ctx.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url()), name = u.pathname;
    const source = path.resolve(root, '.' + name);
    const clip = name.startsWith('/js/lib/clip-') || name.startsWith('/css/clip-');
    const vendor = name.startsWith('/vendor/pdfjs/');
    const editor = name === '/js/lib/clip-sheet.js';
    if (u.origin !== base || req.method() !== 'GET' || req.postData() || !source.startsWith(root) ||
        clip && !permitted || vendor && !pdfAllowed || /\/(?:account|config|store|exam-recordings)\.js$/.test(name) ||
        !vendor && !/\.(?:html|css|svg|js|webp|woff2)$/.test(name) ||
        u.search && name !== '/timer.html' && !/^\/intro\/timer\.(?:js|css)$/.test(name) && !(editor && u.search === '?actual')) {
      errors.push('허용하지 않은 요청 ' + req.method() + ' ' + name);
      return route.abort();
    }
    requests.push(name);
    if (name === style && !intercepted) {
      intercepted = true;
      if (scenario === 'slow') await gate.promise;
      if (scenario === 'retry') return route.abort();
    }
    // 실제 편집기를 호출하되 넘긴 키와 번호만 검증한다.
    if (editor && !u.search) return route.fulfill({ contentType:'text/javascript', body:
      "import {openClipSheet as open} from './clip-sheet.js?actual';" +
      'export function openClipSheet(args) { window.calls.push({keys:Object.keys(args).sort(),questions:args.questions,active:args.current()});return open(args); }' });
    return route.fulfill({ path:source });
  });
  await page.addInitScript(() => {
    window.access = [];
    window.calls = [];
    for (const key of ['localStorage','sessionStorage','indexedDB','caches']) {
      Object.defineProperty(window,key,{ get() { window.access.push(key); throw Error(key); } });
    }
    window.prints = 0;
    window.print = () => { window.prints++; };
  });
  const el = s => page.locator(s), click = s => el(s).click();
  const summary = '#clock-review summary', open = '#clock-build';
  const choices = el('#clock-numbers button');
  const num = n => el('#clock-numbers button[value="' + n + '"]');
  const chosen = () => el('#clock-numbers [aria-pressed=true]').evaluateAll(nodes => nodes.map(n => +n.value));
  const compact = async selector => {
    await el(selector + ':visible').waitFor();
    const spare = await el(selector).evaluate(node => node.closest('dialog').getBoundingClientRect().bottom - node.getBoundingClientRect().bottom);
    assert.ok(spare < 5, selector + ' 아래 빈 공간 ' + spare);
  };
  const shot = async tag => {
    const fit = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 &&
      [...document.querySelectorAll('#done button,#done summary,#clip-sheet button')].every(node => {
        const rect = node.getBoundingClientRect();
        return !rect.width || rect.left >= -1 && rect.right <= innerWidth + 1;
      }));
    assert.equal(fit, true, tag);
    if (output) await page.screenshot({ path:path.join(output, 'timer-review-' + width + '-' + tag + '.png'), fullPage:true });
  };
  const finish = async (subject, seconds = 2, timed = false) => {
    await el('#subject').selectOption(subject);
    await el('#sound').uncheck();
    await click('#start');
    assert.equal(await el('#clock-review').isVisible(), false);
    if (seconds) await page.clock.fastForward(seconds * 1000);
    if (!timed) { await click('#stop'); await click('#confirm-stop'); }
    await el('#done:visible').waitFor();
    assert.equal(await el('#grade-clock').isVisible(), !!seconds);
    assert.equal(await el('#clock-review').isVisible(), !!seconds);
    assert.equal(await el('#clock-review').evaluate(n => n.open), false);
    assert.equal(await choices.count(), 0);
    assert.equal(await page.evaluate(() => history.state?.paperClock), null);
  };
  const expand = async subject => {
    await click(summary);
    await choices.first().waitFor();
    assert.equal(await choices.count(), SUBJECTS28[subject].q);
    assert.equal(await el('#clock-numbers').getAttribute('aria-label'), SUBJECTS28[subject].name + ' 틀린 문항 번호');
    assert.deepEqual(await chosen(), []);
    assert.ok(await el(open).isDisabled());
  };
  const entered = async numbers => {
    await compact('#clip-gate');
    const calls = await page.evaluate(() => window.calls);
    assert.deepEqual(calls.at(-1), { keys:['current','questions'], active:true, questions:numbers.map(number => ({number})) });
    assert.equal(await el('#clip-sheet').count(), 1);
    assert.equal(await el('#clip-file').evaluate(n => n.files.length), 0);
    assert.deepEqual(await el('#clip-question option').evaluateAll(nodes => nodes.map(n => +n.value)), numbers);
    return calls.length;
  };

  await page.clock.install({ time:new Date('2026-12-30T13:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-30T13:00:15Z'));
  await page.goto(url);
  await el('#start:enabled').waitFor();
  assert.ok(await el('#clock-review').isHidden());
  await finish(key, 0);
  await click('#again');
  if (scenario === 'slow') {
    await el('#sound').uncheck();
    await click('#start');
    await page.clock.fastForward(5000);
    await page.reload();
    await el('#running:visible').waitFor();
    await click('#stop'); await click('#confirm-stop');
    await el('#done:visible').waitFor();
    assert.match(await el('#result').innerText(), /0분 5초/);
  } else if (scenario === 'retry') await finish(key, spec.min * 60, true);
  else await finish(key, 1);
  await page.clock.resume();
  assert.equal(requests.includes('/intro/timer-review.js'), false);
  await shot('done');
  await expand(key);
  if (width === 320) {
    for (let i = 1; i <= 25; i++) await num(i).click();
    assert.ok(await num(26).isDisabled());
    assert.equal((await chosen()).length, 25);
    await num(7).click();
    await num(45).click();
    assert.ok(await num(7).isDisabled());
    await click('#clock-clear');
    assert.equal((await chosen()).length, 0);
    assert.ok(await el(open).isDisabled());
  }
  await num(12).click();
  await num(2).press('Space');
  assert.deepEqual(await chosen(), [2,12]);
  await click(summary);
  await click(summary);
  assert.deepEqual(await chosen(), [2,12]);
  assert.equal(requests.some(url => url.includes('clip-')), false);
  await shot('numbers');
  permitted = true;
  await el(open).evaluate(btn => { btn.click(); btn.click(); });
  if (scenario === 'slow') {
    await el('#clock-message:not(:empty)').waitFor();
    await click('#again');
    await finish('math');
    await expand('math');
    gate.resolve();
    await page.waitForFunction(() => [...document.styleSheets].some(sheet => sheet.href?.endsWith('clip-print.css')));
    assert.deepEqual(await page.evaluate(() => window.calls), []);
    assert.equal(await el('#clip-sheet').count(), 0);
    await num(30).click();
    await click(open);
    assert.equal(await entered([30]), 1);
  } else {
    if (scenario === 'retry') {
      await el('#clock-message').filter({hasText:'못했습니다'}).waitFor();
      assert.deepEqual(await chosen(), [2,12]);
      assert.ok(await el('#grade-clock').isEnabled());
      await click(open);
    }
    assert.equal(await entered([2,12]), 1);
    await shot('gate');
  }
  if (scenario === 'print') {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'),click('#clip-open')]);
    pdfAllowed = true;
    await chooser.setFiles(pdf);
    await el('#clip-page:visible').waitFor();
    assert.doesNotMatch(await el('#clip-sheet').innerText(), /private-name|풀이 시간|로그인/);
    for (const [n,y] of [[2,.06],[12,.38]]) {
      await page.waitForFunction(n => document.querySelector('#clip-question').value === String(n), n);
      const zone = el('#clip-zone'), box = await zone.boundingBox();
      await zone.click({ position:{ x:box.width * .03, y:box.height * y } });
      await zone.click({ position:{ x:box.width * .94, y:box.height * (y + .15) } });
      await click('#clip-add');
    }
    await click('#clip-review');
    await el('#clip-print:enabled').waitFor();
    await shot('print');
    await click('#clip-print');
    assert.equal(await page.evaluate(() => window.prints), 1);
    await page.emulateMedia({ media:'print' });
    const text = await el('body').innerText();
    assert.match(text, /원문 2번[\s\S]*원문 12번/);
    assert.doesNotMatch(text, /연습 종료|풀이 시간|로그인|채점|private-name/);
    assert.ok((await page.pdf({ preferCSSPageSize:true })).length > 1000);
    await page.emulateMedia({ media:'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await click('#clip-close');
    await compact('#clip-leave');
    await shot('leave');
    await click('#clip-end');
    assert.deepEqual(await chosen(), [2,12]);
    await click(open);
    assert.equal(await entered([2,12]), 2);
  }
  // 바뀐 계정, 이전 방문, 다른 과목에는 앞서 고른 번호나 문서를 남기지 않는다.
  await page.evaluate(() => dispatchEvent(new StorageEvent('storage', { key:'md.owner' })));
  assert.equal(await el('#clip-sheet,#clock-numbers').count(), 0);
  assert.ok(await el('#grade-clock').isEnabled());
  const last = scenario === 'slow' ? 'math' : key;
  for (const event of ['md-user','md-wipe','pagehide']) {
    await expand(last);
    await num(1).click();
    await page.evaluate(name => dispatchEvent(new Event(name)), event);
    assert.equal(await choices.count(), 0);
  }
  await expand(last);
  await num(4).click();
  assert.deepEqual(await page.evaluate(() => history.state), { paperClock:null });
  await click('#again');
  if (width === 320) for (const subject of Object.keys(SUBJECTS28)) {
    await finish(subject);
    await expand(subject);
    await num(SUBJECTS28[subject].q).click();
    assert.deepEqual(await chosen(), [SUBJECTS28[subject].q]);
    await click('#again');
  }
  assert.equal(await choices.count(), 0);
  assert.deepEqual(await page.evaluate(() => window.access), []);
  assert.deepEqual(await ctx.cookies(), []);
  assert.equal(requests.filter(url => url === style).length, scenario === 'retry' ? 2 : 1);
  assert.equal(requests.filter(url => url === '/css/clip-sheet.css').length, 1);
  assert.deepEqual(errors, []);
  await page.reload();
  await el('#plan:visible').waitFor();
  assert.equal(await choices.count(), 0);
  await ctx.close();
  console.log('통과 · ' + width + 'px 비회원 시계 복습지 ' + scenario);
}

try {
  const doc = await browser.newPage({ offline:true });
  await doc.setContent('<meta charset="UTF-8"><style>body{margin:0;padding-top:105px;font:20px/1.6 sans-serif}p{margin:0 36px;height:360px}</style>' +
    '<p>2. 두 수 6과 8의 합을 구하시오.</p><p>12. 다음 식의 값을 구하시오.<br>2 × (8 + 4)</p>');
  const pdf = { name:'private-name.pdf', mimeType:'application/pdf', buffer:await doc.pdf({format:'A4'}) };
  await doc.close();
  for (const [width,key,scenario] of [[320,'kor','print'],[360,'tam1','retry'],[768,'hist','slow'],[1280,'math','print']]) {
    await check(width,key,scenario,pdf);
  }
} finally { await browser.close(); }
