// 합성 시험에서 문항 순서를 바꾼 경우만 따로 확인합니다. 학생 이름과 답안은 인쇄물에 넣지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { originalMap, compareOriginal } from '../public/js/lib/academy-original.js';

const first = { id:'before', org_id:'school', class_id:'class', title:'예시 기준', subject:'영어', exam_date:'2026-08-10',
  n:3, choices:5, answers:[2, 3, 1], points:[1, 3, 2], tags:['어법', '빈칸', '제목'] };
const after = { ...first, id:'after', title:'예시 재시험', exam_date:'2026-08-16' };
const next = { ...after, answers:[1, 2, 3], points:[2, 1, 3], tags:['제목', '어법', '빈칸'] };
const ordered = { reordered: true }, raw = '3, 1, 2';
const map = (s, x = next, opts = ordered) => originalMap(first, x, s, opts);
assert.ok(originalMap(first, next, raw).error);
for (const mode of [true, null, {}, { reordered: 'true' }, { reordered: false }, { reordered: 1 }])
  assert.ok(map(raw, next, mode).error);
assert.equal(map('1 2 3', after, {}).pairs.length, 3);
const { pairs, mark } = map(raw);
assert.equal(mark, '');
assert.deepEqual(pairs.map(p => [p.no, p.q, p.answer, p.points, p.tag]),
  [[1, 3, 1, 2, '제목'], [2, 1, 2, 1, '어법'], [3, 2, 3, 3, '빈칸']]);
for (const s of ['3 1 2', '3,1,2', '3, 1 2']) assert.deepEqual(map(s).pairs, pairs);
for (const s of ['3 1 3', '3 03 2', '3 1 0', '4 1 2', '3 1', '3 1 2 3', '3.1.2', '3,\n1,2',
  '3,,1,2', 'M1 ABCD-EFGH 3,1,2', 'm1 abcd-efgh 3,1,2', 'M1 3,1,2', '3 1 2 M1', 'M13,1,2', 'M1 ABCD-EFGH3,1,2'])
  assert.ok(map(s).error, s);
for (const patch of [{ answers:[1, 2, 4] }, { points:[2, 1, 2] }, { tags:['제목', '어법', '제목'] },
  { org_id:'다른 학원' }, { class_id:'다른 반' }, { choices:4 }, { subject:'수학' }, { exam_date:'2026-01-01' }])
  assert.ok(map(raw, { ...next, ...patch }).error);
const st = [1, 2, 3, 4].map(i => ({ id: 's' + i, name: '비공개학생' + i, org_id:first.org_id, class_id:first.class_id }));
const record = (i, answers) => ({ roster_id: 's' + i, answers });
const results = {
  before: { s1:record(1, [0, 0, 0]), s2:record(2, [1, 3, 2]), s3:record(3, [2, 3, 1]), s4:record(4, [1, 0, 0]) },
  after: { s1:record(1, [0, 0, 0]), s2:record(2, [3, 2, 4]), s3:record(3, [1, 2, 3]) },
};
const matches = compareOriginal(st, results, first, next, pairs);
assert.deepEqual(matches.map(r => r.repeat.map(p => p.q)), [[3, 1, 2], [3], [], []]);
assert.deepEqual(matches[1].fixed.map(p => [p.q, p.no]), [[1, 2]]);
assert.deepEqual(matches[1].newMiss.map(p => [p.q, p.no]), [[2, 3]]);
assert.equal(matches[3].missing.length, 3);

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
const opts = { offline:true, serviceWorkers:'block', reducedMotion:'reduce' };
try {
  const page = await browser.newPage(opts);
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const request = route.request(), u = new URL(request.url());
    if (u.origin === 'https://cdn.jsdelivr.net' && request.resourceType() === 'stylesheet')
      return route.fulfill({ contentType:'text/css', body:'' });
    if (u.origin !== base || request.method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push('외부 요청');
      return route.abort();
    }
    if (u.pathname === '/js/config.js') return route.fulfill({ contentType:'text/javascript', body:'export const CONFIG={};' });
    const file = path.resolve(root, u.pathname === '/' ? 'index.html' : '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path:file }).catch(() => route.abort()) : route.abort();
  });
  await page.addInitScript(() => { window.calls = 0; window.print = () => window.calls++; });
  await page.goto(base + '/?demo=followup#acdemo');
  await page.waitForSelector('#acf-first');
  const mount = async (exam = next) => {
    const key = await page.evaluate(async ({ first, exam, st, results }) => {
      const { followupHtml, wireFollowup } = await import('/js/views/academy-followup.js');
      const { originalMap, originalKey } = await import('/js/lib/academy-original.js');
      const { printMark } = await import('/js/views/academy-slips.js');
      const exams = [first, exam];
      window.sample = { first, exam, st, results };
      document.querySelector('#app').innerHTML = followupHtml();
      wireFollowup(st, { exams, results }, exams);
      document.querySelector('#acfollow').open = true;
      const numbers = exam.answers[0] === 1 ? '3, 1, 2' : '1, 2, 3';
      const { pairs } = originalMap(first, exam, numbers, { reordered:true });
      return 'M1 ' + await printMark(originalKey(first, exam, pairs)) + ' ' + numbers;
    }, { first, exam, st, results });
    await page.click('#aco-original');
    return key;
  };
  const input = page.locator('#aco-source'), order = page.locator('#aco-reordered');
  const status = page.locator('#aco-status'), confirm = page.locator('#aco-confirm');
  const teacher = page.locator('#aco-print'), personal = page.locator('#aco-clip');
  const review = async text => {
    await input.fill(text);
    await page.click('#aco-check');
  };
  const cleared = async () => assert.equal(await page.locator('#aco-confirm,#aco-print,#aco-clip,#aco-review table').count(), 0);
  const finish = async () => {
    await page.emulateMedia({ media:'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  };


  const mixedCode = await mount();
  assert.equal(await order.isChecked(), false);
  await review(raw);
  assert.match(await status.innerText(), /작은 번호/);
  await cleared();
  await order.check();
  assert.equal(await input.inputValue(), raw);
  await page.click('#aco-check');
  assert.deepEqual(await page.locator('.aco-map tbody tr').evaluateAll(rows =>
    rows.map(row => [...row.children].map(c => c.textContent))), [
    ['1', '3', '1', '2', '제목'], ['2', '1', '2', '1', '어법'], ['3', '2', '3', '3', '빈칸'],
  ]);
  assert.equal(await confirm.isChecked(), false);
  assert.equal(await page.locator('#aco-clip,#aco-print').count(), 0);
  await confirm.check();
  await teacher.waitFor();
  await page.locator('.aco-person > summary').first().click();
  assert.match(await page.locator('[data-outcome=repeat]').first().innerText(), /3 → 1, 1 → 2, 2 → 3/);
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height:850 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      assert.deepEqual(await page.locator('#aco-box').evaluate(el => [el, ...el.querySelectorAll('input,label,button,table,th,td,span,small')]
        .filter(x => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1).map(x => x.id || x.tagName)), [], width + 'px');
    }
  }
  await teacher.click();
  await page.waitForFunction(() => window.calls === 1);
  await page.emulateMedia({ media:'print' });
  assert.deepEqual(await page.locator('.aco-paper tbody tr').evaluateAll(rows =>
    rows.map(row => [...row.children].slice(0, 3).map(c => c.textContent))), [
    ['01', '3, 1, 2', '1, 2, 3'], ['02', '3', '1'],
  ]);
  assert.equal(await order.isVisible(), false);
  assert.doesNotMatch(await page.innerText('.aco-paper'), /비공개학생|정답|점수|예시|영어/);
  await finish();


  // 같은 명단이 개인 복습지를 열면 원문 오름차순으로 전달됩니다.
  const pdf = await browser.newPage(opts);
  await pdf.setContent('<!doctype html><p>2 + 1 = ?</p>');
  const buffer = await pdf.pdf({ width:'165mm', height:'40mm' });
  await pdf.close();
  await personal.click();
  await page.waitForSelector('#clip-sheet[open]');
  assert.deepEqual(await page.locator('#clip-question option').evaluateAll(list => list.map(x => +x.value)), [1, 2, 3]);
  await page.setInputFiles('#clip-file', { name:'합성.pdf', mimeType:'application/pdf', buffer });
  await page.waitForSelector('#clip-page');
  for (const n of [1, 2, 3]) {
    await page.waitForFunction(q => Number(document.querySelector('#clip-question').value) === q, n);
    await page.click('#clip-whole');
    await page.click('#clip-add');
  }
  await page.click('#clip-review');
  await page.waitForSelector('#clip-kind');
  assert.equal(await page.inputValue('#clip-kind'), 'personal');
  await page.click('#clip-print');
  await page.emulateMedia({ media:'print' });
  const pages = page.locator('#clip-print-root .clip-print-page');
  assert.deepEqual(await pages.evaluateAll(list => list.map(el => [
    +el.querySelector('.clip-print-seat').textContent.match(/\d+/)[0],
    [...el.querySelectorAll('.clip-print-number b')].map(b => +b.textContent.match(/\d+/)[0]),
  ])), [[1, [1, 2, 3]], [2, [3]]]);
  assert.doesNotMatch(await page.innerText('#clip-print-root'), /비공개학생|정답|점수|예시|영어/);
  await finish();
  await page.click('#clip-close');
  await page.click('#clip-end');
  await page.waitForSelector('#clip-sheet', { state:'detached' });
  assert.ok(await confirm.isChecked());
  await personal.click();
  await page.waitForSelector('#clip-sheet[open]');
  await order.evaluate(el => el.click());
  await page.waitForSelector('#clip-sheet', { state:'detached' });
  await cleared();


  // 입력과 모드가 바뀌면 이전 대조·확인은 다시 쓸 수 없습니다.
  await order.check();
  await page.click('#aco-check');
  assert.equal(await confirm.isChecked(), false);
  await confirm.check();
  await teacher.waitFor();
  await input.fill('3, 1, 3');
  await cleared();
  await page.click('#aco-check');
  await cleared();
  await review(raw);
  await confirm.check();
  await teacher.waitFor();
  await page.evaluate(() => {
    document.getElementById('aco-print').click();
    document.getElementById('aco-reordered').click();
  });
  await page.waitForSelector('body:not(.acprinting)');
  assert.equal(await page.evaluate(() => window.calls), 2, '대조 상태를 바꾸면 인쇄 대기 취소');
  await cleared();
  await order.check();
  await page.click('#aco-clear');
  assert.equal(await order.isChecked(), false);
  assert.equal(await input.inputValue(), '');
  await order.check();
  await review(raw);
  await page.evaluate(() => { window.sample.exam.answers[0] = 5; });
  await confirm.click();
  await cleared();
  assert.match(await status.innerText(), /바뀌었습니다/);

  // 대조 한 줄을 붙이면 순서 옵션에 관계없이 기존 M1 검증을 거칩니다.
  await mount();
  await order.check();
  await review(mixedCode);
  assert.ok(await order.isDisabled());
  assert.equal(await order.isChecked(), false);
  await cleared();
  assert.match(await status.innerText(), /저장한 교사용/);
  const correct = await mount(after);
  await order.check();
  await review(correct);
  await confirm.waitFor();
  assert.match(await page.innerText('#aco-review'), /대조 기호 일치/);
  assert.ok(await order.isDisabled());
  assert.equal(await order.isChecked(), false);
  await confirm.check();
  await teacher.waitFor();
  const wrong = correct.replace(/^(M1 )([A-Z])/, (all, start, ch) => start + (ch === 'A' ? 'B' : 'A'));
  await review(wrong);
  await status.getByText(/대조 기호가 다릅니다/).waitFor();
  await cleared();
  await input.fill(correct);
  await page.evaluate(() => {
    document.getElementById('aco-check').click();
    const el = document.getElementById('aco-source');
    el.value = '1, 2, 3';
    el.dispatchEvent(new Event('input', { bubbles:true }));
  });
  assert.ok(await order.isEnabled());
  await page.click('#aco-check');
  await confirm.waitFor();
  assert.match(await page.innerText('#aco-review'), /번호표 직접 대조/);
  assert.equal(await confirm.isChecked(), false);
  await order.check();
  await page.click('#aco-type');
  await page.click('#aco-original');
  assert.equal(await order.isChecked(), false);
  assert.equal(await input.inputValue(), '');
  await cleared();
  await page.evaluate(() => dispatchEvent(new Event('md-user')));
  assert.equal(await order.count(), 0);
  assert.deepEqual(errors, []);
  console.log('원문 순서 변경 · 직접 입력 선택, M1 고정 순서, 대조표·보강 명단·개인 출력, 수정·확인·화면 전환 통과');
} finally { await browser.close(); }
