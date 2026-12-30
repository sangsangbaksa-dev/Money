// 합성 학원 자료로 보강 시간에 설명한 문제를 뺀 학생별 출력·저장 범위를 비교합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const small = [[1,[1,2,3]], [2,[1,4]], [3,[2,3]], [5,[4]]].map(([seat, numbers]) => ({ seat, numbers }));
const personal = Array.from({ length:101 }, (_, i) => ({
  seat:4900 + i, numbers:Array.from({ length:28 }, (_, n) => n + 1)
}));
const engine = process.env.SUNEUNG_WORKSHEET_ENGINE || 'chromium';
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await createRequire(import.meta.url)('playwright')[engine].launch();
try {
  const page = await browser.newPage({ offline:engine === 'chromium', serviceWorkers:'block', colorScheme:'dark',
    viewport:{ width:680, height:1016 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const request = route.request(), u = new URL(request.url());
    if (u.origin !== base || request.method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push('외부 요청');
      return route.abort();
    }

    const file = path.resolve(root, '.' + u.pathname);
    if (!file.startsWith(root)) return route.abort();
    if (u.pathname === '/js/config.js') return route.fulfill({contentType:'text/javascript', body:'export const CONFIG={};'});
    if (u.pathname === '/index.html') {
      // 인쇄 CSS는 그대로 두고 앱 실행과 외부 글꼴은 제외합니다.
      const body = (await readFile(file, 'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<link\b[^>]*(?:https:|preload)[^>]*>/gi, '');
      return route.fulfill({ contentType:'text/html', body });
    }
    return route.fulfill({ path:file }).catch(() => route.abort());
  });

  await page.goto(base + '/index.html');
  await page.evaluate(() => {
    window.printed = 0;
    window.print = () => { window.printed++; dispatchEvent(new Event('beforeprint')); };
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (...args) => {
      const result = await digest(...args);
      if (window.delay) await new Promise(resolve => { window.resume = resolve; });
      if (window.fail) throw Error('비공개 오류');
      return result;
    };
    window.files = [];
    const create = URL.createObjectURL;
    const click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = function(file) { window.blob = file; return create.call(this, file); };
    HTMLAnchorElement.prototype.click = function() {
      if (this.download) window.files.push({ name:this.download, file:window.blob });
      else click.call(this);
    };
  });
  page.setDefaultTimeout(6000);
  const control = key => page.locator('[data-clinic-' + key + ']');
  const click = key => control(key).click();
  const mount = async (rows = small) => {
    await page.evaluate(async rows => {
      const { wireAcademyClinic } = await import('/js/views/academy-clinic.js');
      window.unit?.destroy();
      document.querySelector('#app').innerHTML = '<details open id="acfollow"><summary>복습</summary>' +
        '<div id="aco-box"><div id="aco-report"><section class="aco-clip-panel"><div id="unit"></div></section></div></div></details>';
      const host = document.getElementById('unit');
      const source = window.source = { seat:1, answer:2, busy:false, present:true };
      window.calls = [];
      window.unit = wireAcademyClinic({
        host, personal:rows, busy:() => source.busy,
        current:() => source.seat === 1 && source.answer === 2 && source.present && host.closest('details').open,
        openPaper(group, valid, trigger) {
          window.calls.push({ group:structuredClone(group), button:trigger === host.querySelector('[data-clinic-paper]') });
          window.valid = valid;
          if (window.waitPaper) return new Promise(resolve => { window.resumePaper = resolve; });
        },
      });
    }, rows);
    await page.click('details.clinic > summary');
    await control('print').waitFor();
  };
  const end = async () => {
    await page.emulateMedia({ media:'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    assert.equal(await page.locator('body.clinic-print,body.packet-slip-print,#packet-slips,#clinic-sheet').count(), 0);
  };
  const print = async (action, id) => {
    await click(action);
    await page.emulateMedia({ media:'print' });
    await page.locator('#' + id).waitFor();
    assert.equal(await page.locator('body>:visible:not(#' + id + ')').count(), 0);
  };
  const verify = async (expected, batch) => {
    await click('paper');
    const call = await page.evaluate(() => window.calls.at(-1));
    assert.equal(call.button, true);
    assert.deepEqual(call.group.personal, expected);
    assert.deepEqual(call.group.numbers, [...new Set(expected.flatMap(r => r.numbers))].sort((a,b) => a - b));
    await print('slips', 'packet-slips');
    const slips = await page.locator('#packet-slips .packet-slip').evaluateAll(nodes => nodes.map(el => ({
      seat:+el.querySelector('.packet-slip-seat').textContent.match(/\d+/)[0],
      numbers:[...el.querySelectorAll('.packet-slip-items li')].map(n => parseInt(n.textContent))
    })));
    assert.deepEqual(slips, expected);
    await end();
    const count = await page.evaluate(() => window.files.length);
    await click('save');
    await page.waitForFunction(count => window.files.length > count, count);
    const saved = await page.evaluate(async () => {
      const { name, file } = window.files.at(-1);
      const { readReturnFile } = await import('/js/lib/packet-return.js');
      return { name, rows:await readReturnFile(file), keys:Object.keys(JSON.parse(await file.text())).sort() };
    });
    assert.deepEqual(saved.rows, expected);
    assert.deepEqual(saved.keys, ['checksum', 'format', 'personal', 'version']);
    assert.ok(saved.name.endsWith(expected.length + '명.json'));
    if (batch) assert.ok(saved.name.includes(batch + '묶음(총4)'));
  };
  await mount();
  const help = control('return');
  assert.match(await help.innerText(), /배부 번호.*문항 번호.*선생님만/);
  assert.equal(await help.locator('a').getAttribute('href'), '/return.html');
  assert.equal(await help.locator('a').getAttribute('target'), '_blank');
  assert.equal(await page.evaluate(() => window.files.length), 0);
  // 전체 배부표를 저장하고 있는 동안은 연습 과제의 PDF·쪽지·저장을 시작하지 않습니다.
  await page.evaluate(() => { window.source.busy = true; });
  for (const key of ['save', 'slips', 'paper', 'print']) await click(key);
  assert.deepEqual(await page.evaluate(() => [window.files.length, window.calls.length, window.printed]), [0, 0, 0]);
  await page.evaluate(() => { window.source.busy = false; });
  await verify(small.map(({seat}) => ({ seat, numbers:[seat === 1 || seat === 3 ? 3 : 4] })));
  await control('time').selectOption('30');
  assert.equal(await help.isVisible(), false);
  assert.equal(await page.evaluate(() => window.valid()), false);
  await mount(personal);
  assert.equal(await control('group').locator('option').count(), 4);
  for (let i = 1; i <= 4; i++) {
    await control('group').selectOption(String(i));
    const students = i % 2 ? personal.slice(0, 100) : personal.slice(100);
    await verify(students.map(({seat, numbers}) => ({ seat, numbers:i < 3 ? numbers.slice(2, 27) : [28] })), i);
  }
  await print('print', 'clinic-sheet');
  assert.equal(await page.locator('#clinic-sheet [data-clinic-seat]').count(), 101);
  assert.deepEqual(await page.locator('#clinic-sheet [data-clinic-number]').evaluateAll(nodes =>
    nodes.map(el => +el.dataset.clinicNumber)), [1, 2]);
  await end();
  await mount();
  await page.evaluate(() => { window.waitPaper = true; });
  await click('paper');
  assert.ok(await control('paper').isDisabled(), 'PDF 비동기 반환 전달');
  await page.evaluate(() => { window.waitPaper = false; window.resumePaper(); });
  assert.ok(await page.evaluate(() => window.valid()), '편집기 호출 완료 뒤에도 현재 과제 유지');
  await control('per').selectOption('2');
  assert.equal(await page.evaluate(() => window.valid()), false);
  const before = await page.evaluate(() => [window.files.length, window.printed]);
  for (const mode of ['다른 작업', '명단', '답안', '시간', '묶음', '접기', '다시 열기', '화면 이동', '로그아웃',
    '삭제', '뒤로', '비활성 창', '인쇄', 'PDF', '분리', '파기']) {
    await mount(mode === '묶음' ? personal : small);
    await page.evaluate(() => { window.delay = true; window.resume = null; });
    await click('save');
    await page.waitForFunction(() => !!window.resume);
    assert.equal(await page.getAttribute('#unit','data-clinic-saving'), 'true');
    await page.evaluate(mode => {
      const unit = document.getElementById('unit');
      for (const name of ['save', 'slips', 'print', 'paper']) unit.querySelector('[data-clinic-' + name + ']').click();
      if (mode === '다른 작업') window.source.busy = true;
      if (mode === '명단') window.source.seat = 2;
      if (mode === '답안') window.source.answer = 3;
      if (mode === '시간') unit.querySelector('[data-clinic-time]').value = '5';
      if (mode === '묶음') {
        const select = unit.querySelector('[data-clinic-group]');
        select.value = '2';
        select.dispatchEvent(new Event('change', { bubbles:true }));
      }
      if (mode === '접기') unit.querySelector('details').open = false;
      if (mode === '다시 열기') {
        const parent = document.getElementById('acfollow');
        parent.open = false; parent.open = true;
      }
      if (mode === '화면 이동') dispatchEvent(new Event('hashchange'));
      if (mode === '로그아웃') dispatchEvent(new Event('md-user'));
      if (mode === '삭제') dispatchEvent(new Event('md-wipe'));
      if (mode === '뒤로') dispatchEvent(new Event('popstate'));
      if (mode === '비활성 창') dispatchEvent(new Event('blur'));
      if (mode === '인쇄') dispatchEvent(new Event('beforeprint'));
      if (mode === 'PDF') {
        const editor = document.createElement('dialog');
        editor.id = 'clip-sheet'; unit.append(editor);
      }
      if (mode === '분리') unit.remove();
      if (mode === '파기') window.unit.destroy();
      window.delay = false;
      window.resume();
    }, mode);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await page.evaluate(() => [window.files.length, window.printed]), before, mode);
    assert.equal(await page.evaluate(() => window.calls.length), 0);
    assert.equal(await page.locator('[data-clinic-saving]').count(), 0);
  }
  await mount();
  await page.evaluate(() => { window.fail = true; });
  await click('save');
  await help.filter({ hasText:'저장하지 못했습니다' }).waitFor();
  assert.doesNotMatch(await help.innerText(), /비공개 오류/);
  await page.evaluate(() => { window.fail = false; });
  await click('save');
  await page.waitForFunction(n => window.files.length === n + 1, before[0]);
  for (const [action, id, event] of [['slips','packet-slips','md-user'], ['print','clinic-sheet','pagehide']]) {
    await print(action, id);
    await page.evaluate(event => dispatchEvent(new Event(event)), event);
    assert.equal(await page.locator('#' + id).count(), 0, '화면 변경 후 이전 인쇄 내용 제거');
    await end();
  }
  for (const width of [180, 320, 1280]) {
    await page.setViewportSize({ width, height:820 });
    assert.deepEqual(await help.evaluate(el => [el, ...el.querySelectorAll('*')]
      .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 2).map(x => x.tagName)), [], width + 'px');
  }
  await page.evaluate(async () => {
    window.unit.destroy();
    const { followupHtml, wireFollowup } = await import('/js/views/academy-followup.js');
    const first = { id:'형성', org_id:'학원', class_id:'반', title:'비공개', subject:'수학', n:28,
      exam_date:'2026-01-01', choices:5, answers:Array(28).fill(2), points:Array(28).fill(3) };
    const next = { ...first, id:'재시험', exam_date:'2026-01-08' };
    const st = Array.from({ length:101 }, (_, i) => ({ id:'명단' + i, name:'비공개' + i, org_id:'학원', class_id:'반' }));
    const results = {};
    for (const exam of [first, next]) {
      const rows = results[exam.id] = {};
      for (const s of st) rows[s.id] = { id:exam.id + s.id, roster_id:s.id, answers:Array(28).fill(0), score:0, wrong:[] };
      rows[st[100].id].answers[0] = 2;
    }
    const app = document.getElementById('app');
    app.innerHTML = followupHtml();
    wireFollowup(st, { exams:[first, next], results }, [first, next]);
    document.querySelector('#acfollow').open = true;
  });
  await page.click('#aco-original');
  await page.fill('#aco-source', Array.from({ length:28 }, (_, i) => i + 1).join(', '));
  await page.click('#aco-check');
  await page.check('#aco-confirm');
  await page.click('#aco-report details.clinic summary');
  await control('group').selectOption('4');
  await click('paper');
  await page.waitForSelector('#clip-gate');
  assert.deepEqual(await page.locator('#clip-question option').evaluateAll(nodes => nodes.map(n => +n.value)), [28]);
  await page.click('#clip-close');
  await page.waitForSelector('#clip-sheet', {state:'detached'});
  await print('slips', 'packet-slips');
  assert.equal(await page.locator('.packet-slip-seat').innerText(), '배부 101번');
  assert.equal(await page.locator('.packet-slip-items li').innerText(), '28번');
  await end();
  const total = await page.evaluate(() => window.files.length);
  await click('save');
  await page.waitForFunction(n => window.files.length > n, total);
  const actual = await page.evaluate(async () => {
    const { readReturnFile } = await import('/js/lib/packet-return.js');
    return readReturnFile(window.files.at(-1).file);
  });
  assert.deepEqual(actual, [{seat:101, numbers:[28]}]);
  // 전체 저장과 묶음 저장 중 먼저 누른 파일만 요청합니다. 두 작업이 같은 배부 번호를 쓸 필요는 없습니다.
  await page.check('.aco-clip-panel input[value="1"]');
  await page.click('#aco-return-toggle');
  for (const first of ['#aco-return-save', '[data-clinic-save]']) {
    const isFull = first === '#aco-return-save';
    const count = await page.evaluate(() => {
      window.delay = true; window.resume = null;
      return window.files.length;
    });
    await page.click(first);
    await page.waitForFunction(() => !!window.resume);
    await page.click(isFull ? '[data-clinic-save]' : '#aco-return-save');
    assert.equal(await page.locator('[data-clinic-saving]').count(), isFull ? 0 : 1);
    assert.equal(await page.locator('#aco-return-save').isDisabled(), isFull);
    await page.evaluate(() => { window.delay = false; window.resume(); });
    await page.waitForFunction(n => window.files.length > n, count);
    const last = await page.evaluate(() => [window.files.length, window.files.at(-1).name]);
    assert.equal(last[0], count + 1);
    assert.ok(last[1].endsWith(isFull ? '100명.json' : '1명.json'));
  }
  assert.deepEqual(errors, []);
  console.log('✓ 학원 보강 · ' + engine + ' 수업과 과제 구분, 100명·25문항 분리, 재열기와 전환 검사');
} finally { await browser.close(); }
