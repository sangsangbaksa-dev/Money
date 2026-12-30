// 합성 명단과 제출 답안만 씁니다. 답안은 0(무응답)과 저장되지 않은 문항을 구별합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { personalReview, watchSubmissions } from '../public/js/domain/academy-personal.js';

const exam = { id: '시험-원본', org_id: '학원-비공개', class_id: '반-비공개', subject: '수학',
  title: '자료용', exam_date: '2026-01-14', n: 4, choices: 4, answers: [1, 2, 3, 4], points: [3, 2, 1, 4] };
const student = i => ({ id: '명단-' + i, class_id: exam.class_id, org_id: exam.org_id,
  name: '학생' + i, grade: '고2', parent_contact: '010-0000-000' + i });
const roster = [1, 2, 3, 4, 5].map(student);
roster[0].name = roster[3].name = '동명이인';
const record = (i, answers) => ({ roster_id: student(i).id, id: '기록-' + i, answers, score: 100, wrong: [3] });
const rows = [record(4, [1, 2, 3, 2]), record(1, [0, '0', 3, '4']), record(2, [4, 2, 2, 4]), record(5, [1, 3])];
const selected = [2, 4];
const expected = [{ seat: 1, numbers: [2] }, { seat: 4, numbers: [4] }];
const sample = structuredClone({ exam, roster, rows });
const check = (st, data, qs = selected, x = exam) => personalReview(x, st, data, qs);
const result = { personal: expected, correct: 1, missing: 1, invalid: 1 };
const keyed = data => Object.fromEntries(data.map(row => [row.roster_id, row]));
assert.deepEqual(check(roster, rows), result);
assert.deepEqual(check(roster, keyed(rows)), result);
assert.deepEqual(check(roster, [...rows, record(9, [1, 4, 1, 0])]), result);
assert.deepEqual(check(roster, rows, [1, 2, 3, 4]).personal, [
  { seat: 1, numbers: [1, 2] }, { seat: 2, numbers: [1, 3] }, { seat: 4, numbers: [4] },
]);
assert.deepEqual(check(roster, [...rows, rows[0]]).personal, expected.slice(0, 1));
assert.deepEqual(check([...roster, roster[0]], rows).personal, expected.slice(1));
assert.deepEqual(check(roster, [rows[0], { ...rows[1], id: rows[0].id }]).personal, []);
assert.deepEqual(check(roster, { [roster[0].id]: rows[0] }).personal, []);
assert.deepEqual(check(roster, { ...keyed(rows), other: rows[1] }).personal, expected.slice(1));
assert.deepEqual(check(roster, [record(1, [0, 2, 0, 4, 0])]).personal, []);
for (const patch of [{ class_id: '다른 반' }, { org_id: '다른 학원' }, { name: ' ' }, { id: null }, { class_id: undefined }]) {
  assert.equal(check([{ ...student(1), ...patch }], rows).invalid, 1);
}
for (const patch of [{ exam_id: '다른 시험' }, { org_id: '다른 학원' }, { class_id: '다른 반' }, { exam_id: null },
  ...[null, [], [1, 2], [1, 0, 3, 5], [1, ' ', 3, 4], [false, 0, 3, 4], [1, 0, , 4]].map(answers => ({ answers }))]) {
  assert.equal(check([student(1)], [{ ...rows[1], ...patch }]).invalid, 1);
}
for (const numbers of [[0], [1.2], [2, 2], [4, 2], [], [1, 5], ['1'], [1, , 3]])
  assert.deepEqual(check(roster, rows, numbers).personal, []);
assert.deepEqual(check(roster, rows, selected, { ...exam, answers: [1, 0, 3, 4] }).personal, []);
const limit = Array.from({ length: 5000 }, (_, i) => student(i + 1));
assert.deepEqual(check(limit, [record(5000, [0, 0, 0, 0])]).personal, [{ seat: 5000, numbers: selected }]);
assert.deepEqual(check([...limit, student(5001)], rows).personal, []);
assert.deepEqual({ exam, roster, rows }, sample);
for (const change of [
  (st, rs) => st.reverse(), (st, rs) => rs.reverse(), (st, rs) => rs.shift(), (st, rs) => rs[0].answers[0]++,
  (st, rs) => { st[0].name = '바뀐 이름'; }, (st, rs) => { rs[0].roster_id = '다른 학생'; },
]) {
  const st = structuredClone(roster), data = structuredClone(rows), unchanged = watchSubmissions(st, data);
  assert.ok(unchanged(data));
  change(st, data);
  assert.ok(!unchanged(data));
}

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin === 'https://cdn.jsdelivr.net' && route.request().resourceType() === 'stylesheet')
      return route.fulfill({ contentType: 'text/css', body: '' });
    if (u.origin !== base || route.request().method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push('외부 요청');
      return route.abort();
    }
    if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="ko"><meta charset="utf-8">' +
      '<link rel="stylesheet" href="styles.css"><link rel="stylesheet" href="css/academy.css"><link rel="stylesheet" href="css/theme.css"><main id="app"></main></html>' });
    if (u.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    if (u.pathname === '/js/lib/clip-sheet.js') return route.fulfill({ contentType: 'text/javascript',
      body: 'export function openClipSheet({current,...fields}){window.valid=current;window.inputs.push(structuredClone(fields));return ()=>{};}' });
    const file = path.resolve(root, '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.goto(base + '/');
  const click = id => page.click('#acrd-' + id);
  const fixture = async (mode = '') => {
    await page.evaluate(async ({ exam: x, rows, roster: st, mode }) => {
      const { mountRetestDraft } = await import('/js/views/academy-retest-draft.js');
      document.querySelector('#app').innerHTML = '<div id="anchor"></div>';
      window.print = () => { window.printed = true; };
      window.printed = false;
      window.inputs = [];
      const org = { id: x.org_id }, cls = { org_id: org.id, id: x.class_id, name: '일반반' };
      const exams = [x], loaded = { [x.id]: rows };
      if (mode === '소속 누락') st.forEach(s => { delete s.org_id; });
      if (mode === '시험 중복') exams.push({ ...x, class_id: '기타 반' });
      if (mode === '긴 이름') st[0].name = '<i>' + '긴이름'.repeat(12) + '</i>';
      if (mode === '누적') loaded[x.id] = Object.fromEntries(rows.map(r => [r.roster_id, r]));
      window.sample = { st, x, org, cls, exams, loaded, rows };
      mountRetestDraft({ anchor: document.querySelector('#anchor'), st, org, cls, exams, loaded, current: () => true }, {});
    }, { ...sample, mode });
    await page.click('#acrd > summary');
    for (const q of [4, 2]) await page.check('#acrd-list input[value="' + q + '"]');
    if (mode === '미리보기 전') await page.evaluate(() => window.sample.st.reverse());
    await click('preview');
  };
  const review = page.locator('#acrd-personal'), seats = page.locator('#acrd-seats');
  const open = async () => {
    await click('clip');
    await page.waitForFunction(() => window.inputs.length === 1);
    return page.evaluate(() => window.inputs[0]);
  };
  const common = { mode: 'class', questions: [{ number: 2 }, { number: 4 }] };
  for (const mode of ['', '누적']) {
    await fixture(mode);
    assert.equal(await seats.textContent(), '');
    assert.match(await review.innerText(), /개인 복습지 2명/);
    assert.match(await review.innerText(), /모두 정답 1명.*미제출 1명.*확인 필요 1명/);
    await click('distribute');
    const names = await seats.locator('li b').allTextContents();
    assert.equal(new Set(names).size, 2, '동명이인 구분');
    assert.deepEqual(await seats.locator('li').evaluateAll(lines => lines.map(line =>
      [line.firstElementChild.textContent, line.lastElementChild.textContent])), [['배부 1번', '원문 2번'], ['배부 4번', '원문 4번']]);
    assert.doesNotMatch(await seats.innerText(), /명단-|기록-|0001|0004|010-|정답|점수/);
    await click('numbers');
    await page.waitForFunction(() => window.printed);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await review.isVisible(), false);
    assert.doesNotMatch(await page.locator('.acrd-paper').innerText(), /동명이인|배부|개인 복습|학생|명단|정답|점수/);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    assert.deepEqual(await open(), { ...common, personal: expected });
    assert.equal(await seats.textContent(), '');
    assert.equal(await page.evaluate(() => window.valid()), true);
  }
  for (const mode of ['소속 누락', '시험 중복']) {
    await fixture(mode);
    assert.equal(await page.locator('#acrd-distribute').count(), 0);
    assert.match(await review.innerText(), /확인 필요 5명/);
    assert.deepEqual(await open(), common);
  }
  await fixture('미리보기 전');
  assert.match(await page.innerText('#acrd-review'), /성적표를 다시 열어/);
  assert.equal(await page.locator('#acrd-distribute,#acrd-clip,#acrd-save').count(), 0);
  await page.uncheck('#acrd-list input[value="2"]');
  await click('preview');
  assert.equal(await page.locator('#acrd-distribute,#acrd-clip,#acrd-save').count(), 0);
  await fixture('긴 이름');
  await click('distribute');
  assert.equal(await seats.locator('i').count(), 0);
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      assert.deepEqual(await review.evaluate(el => [el, ...el.querySelectorAll('*')]
        .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 2).map(x => x.id || x.tagName)), [], width + 'px');
    }
  }
  await click('distribute');
  assert.equal(await seats.textContent(), '');
  for (const action of ['명단', '답변', '정답', '선택', '학원', '시험', '계정', '삭제']) {
    await fixture();
    await open();
    await click('distribute');
    assert.equal(await page.evaluate(action => {
      const { st, rows, x, org, exams } = window.sample;
      if (action === '명단') st.reverse();
      if (action === '답변') rows[0].answers[3] = 1;
      if (action === '정답') x.answers[3] = 1;
      if (action === '선택') document.querySelector('#acrd-list input:checked').click();
      if (action === '학원') org.id = '다른 학원';
      if (action === '시험') exams.pop();
      if (action === '계정' || action === '삭제') dispatchEvent(new Event(action === '계정' ? 'md-user' : 'md-wipe'));
      return window.valid();
    }, action), false, action + '이 바뀐 뒤의 이전 초안');
    assert.equal(await page.locator('#acrd-seats li').count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log('학원 개인 복습지 · 배부 번호, 미제출·중복·소속 검사, 교사용 대조, 인쇄 격리, 전환 무효화, 320~1280px 통과');
} finally { await browser.close(); }
