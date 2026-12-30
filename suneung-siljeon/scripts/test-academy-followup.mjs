// 합성 명단과 예시 반만 사용합니다. 브라우저 요청은 모두 로컬 파일로 대체합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { canCompare, compareFollowup, followupPairs } from '../public/js/lib/academy-followup.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const st = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => ({ id, name: '예시학생', parent_contact: '000-0000-9999' }));
const first = { id: 'x', title: '예전 시험', class_id: 'cl', org_id: 'org', subject: ' 국어 ', exam_date: '2026-01-10',
  n: 5, choices: 4, tags: ['문법', ' 문법 ', '시', '', '시'], answers: [1, 2, 3, 1, 5] };
const next = { ...first, id: 'y', title: '다음 시험', exam_date: '2026-02-10', tags: ['시', '문법', '시', '다른 유형', '문법'], answers: [1, 2, 3, 4, 0] };
const row = answers => ({ answers, score: 100, max: 100, wrong: [] });
const results = {
  x: { a: row([2, 2, 0]), b: row([1, 1, 3]), c: row([1, 2, 3]), d: row([1, 2, 3]), e: row([1, 2, 3]), f: row([2, 2, 1]) },
  y: { a: row([1, '0', 1]), b: row([0, 2, 3]), c: { score: 70 }, e: { ...row([1, 2, 3]), roster_id: 'b' }, f: row([1, null, 3]), removed: row([1, 2, 3]) },
};
const snapshot = JSON.stringify([st, results, first, next]);
const report = compareFollowup(st, results, first, next);
assert.equal(report.compared, 3);
assert.equal(report.repeat, 1, '두 유형에서 반복해도 학생은 한 번만 셉니다.');
assert.deepEqual(compareFollowup([...st, st[0]], results, first, next), report);
const grammar = report.groups.find(g => g.tag === '문법');
assert.deepEqual([grammar.firstTotal, grammar.nextTotal, grammar.repeat, grammar.cleared, grammar.rows.length], [2, 1, 1, 1, 2]);
assert.deepEqual(grammar.rows[0], { seat: 1, firstRight: 1, nextRight: 0, wrong: [2], again: true });
const poem = report.groups.find(g => g.tag === '시');
assert.deepEqual([poem.firstTotal, poem.nextTotal, poem.repeat, poem.cleared, poem.rows.length], [1, 2, 1, 1, 3]);
assert.deepEqual(poem.rows[0].wrong, [3]);
assert.equal(JSON.stringify([st, results, first, next]), snapshot);
assert.doesNotMatch(JSON.stringify(report), /예시학생|9999|roster_id|answers|예전 시험/);
assert.equal(canCompare(next, first), false);
assert.equal(canCompare(first, { ...next, exam_date:'2026-02-29' }), false, '존재하지 않는 시험일은 제외합니다.');
for (const changes of [{ id: first.id }, { subject: '' }, { subject: '수학' }, { org_id: '다른 학원' }, { class_id: '다른 반' }, { exam_date: '' }]) {
  assert.equal(canCompare(first, { ...next, ...changes }), false);
}
assert.equal(compareFollowup(st, results, first, { ...next, tags: ['소설'] }).groups.length, 0);
assert.equal(compareFollowup(st, results, first, { ...next, answers: [] }).groups.length, 0);
assert.equal(compareFollowup(st, {}, first, next).compared, 0);
assert.equal(compareFollowup([st[0]], results, first, { ...next, answers: [1, 2, 1, 4, 0] }).groups.find(g => g.tag === '시').repeat, 0);
const sameDay = { ...next, id: 'z' };
assert.deepEqual(followupPairs([first, next, sameDay]).map(p => [p.first.id, p.next.id]), [['y','z'], ['x','z'], ['z','y'], ['x','y']]);
console.log('두 시험 비교 계산 통과');

const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, u.pathname === '/' ? 'index.html' : '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.addInitScript(() => { window.printCalls = 0; window.print = () => window.printCalls++; });
  await page.goto(base + '/?demo=followup#acdemo');
  await page.locator('#acdemo #acfollow[open] .acf-group tbody').first().waitFor();
  assert.match(await page.locator('#acfollow [role=status]').innerText(), /7명 중 4명/);
  const widths = async () => {
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 950 });
      assert.deepEqual(await page.evaluate(() => {
        const panel = document.querySelector('#acfollow');
        return [document.documentElement, panel, ...panel.querySelectorAll('summary,table,th,td,.acf-pick,.acf-summary')]
          .filter(e => e.scrollWidth > e.clientWidth + 1).map(e => [e.tagName, e.className, e.scrollWidth - e.clientWidth]);
      }), [], width + 'px 가로 넘침');
    }
  };
  await widths();
  await page.locator('#acf-first').selectOption({ index: 1 });
  assert.equal(await page.locator('#acf-next option').count(), 2);
  await page.locator('#acf-next').selectOption({ index: 1 });
  assert.match(await page.locator('#acfollow [role=status]').innerText(), /7명 중/);
  const preview = async button => {
    const before = await page.evaluate(() => window.printCalls);
    await page.locator(button).click();
    await page.waitForFunction(n => window.printCalls > n, before);
    await page.emulateMedia({ media: 'print' });
    return page.locator('#app').innerText();
  };
  const close = async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await page.emulateMedia({ media: 'screen' });
    assert.equal(await page.locator('.acf-sheet, .acprinting, .acpr').count(), 0);
  };
  const demoPrint = await preview('#acf-print');
  assert.match(demoPrint, /다음 수업 보강 확인표/);
  assert.doesNotMatch(demoPrint, /김민준|이서연|예시 반|누적 성적표|첫 시험|모의고사/);
  await close();

  // 실제 반의 누적 성적표 모듈은 계정 없이 합성 자료만 전달해 확인합니다.
  const show = mode => page.evaluate(async mode => {
    const { demoClass } = await import('/js/domain/academy-demo.js');
    const { bookHtml, wireBook } = await import('/js/views/academy-book.js');
    const { org, cls, roster, data } = demoClass();
    for (const student of roster) { student.name = '이름가림'; student.parent_contact = '000-0000-9999'; }
    for (const exam of data.exams) {
      exam.title = '시험명가림'.repeat(10);
      if (mode === 'sameDay') exam.exam_date = '2026-01-10';
      if (mode === 'noPairs') exam.subject = '';
      if (mode === 'noTags') exam.tags = [];
      if (mode === 'clean') Object.values(data.results[exam.id]).forEach(row => { row.answers = [...exam.answers]; });
      if (mode === 'missing') Object.values(data.results[exam.id]).forEach(row => { row.answers = []; });
    }
    document.querySelector('#app').innerHTML = bookHtml(roster, data);
    wireBook({ org, cls }, roster, data, () => {});
    document.querySelector('#acfollow').open = true;
  }, mode);
  await show('sameDay');
  await page.locator('.acf-group tbody').first().waitFor();
  assert.match(await page.locator('#acf-result').innerText(), /날짜가 같습니다/);
  assert.equal(new Set(await page.locator('#acf-first option').allTextContents()).size, 3, '날짜와 제목이 같은 시험도 구별합니다.');
  assert.doesNotMatch(await page.locator('#acf-result').innerText(), /9999/);
  await widths();
  await page.locator('[data-bks="avg"]').click();
  assert.equal(await page.locator('#acfollow[open]').count(), 1);
  const sheet = await preview('#acf-print');
  assert.match(sheet, /학생 번호/);
  assert.match(sheet, /26\.01\.10 \(2\) → 26\.01\.10 \(3\)/);
  assert.doesNotMatch(sheet, /이름가림|시험명가림|9999|누적 성적표|demo-/);
  assert.ok(await page.locator('.acf-sheet tbody tr').count() > 0);
  await close();
  const book = await preview('#acbkpr');
  assert.match(book, /누적 성적표/);
  assert.doesNotMatch(book, /두 시험 비교|보강 확인표|9999/);
  await close();
  for (const [mode, reason] of [['noPairs', /과목명/], ['noTags', /유형명/], ['missing', /답안/], ['clean', /반복 오답이 없습니다/]]) {
    await show(mode);
    assert.match(await page.locator('#acf-result').innerText(), reason);
    assert.equal(await page.locator('#acf-print').count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log('예시 반·합성 반, 360·768·1280px, 시험 선택, 보강 확인표와 누적 성적표 분리 인쇄 통과');
} finally { await browser.close(); }
