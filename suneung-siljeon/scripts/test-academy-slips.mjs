// 실제 계정과 외부 통신 없이 예시 반과 합성 답안을 인쇄합니다. PDF는 메모리에만 둡니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== base || route.request().method() !== 'GET') return route.abort();
    if (u.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, u.pathname === '/' ? 'index.html' : '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.addInitScript(() => { window.printCalls = 0; window.print = () => window.printCalls++; });
  await page.goto(base + '/?demo=followup#acdemo');
  await page.locator('#acdemo #acf-slips').waitFor();
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 940 });
    assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('#acfollow,.acf-actions,.acf-actions .btn,.acf-hint'))
      .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className)), [], width + 'px 가로 넘침');
  }
  // 96dpi에서 A4 본문 190 × 267mm의 너비로도 인쇄 영역을 재확인합니다.
  await page.setViewportSize({ width: 718, height: 1009 });

  const open = async (button = '#acf-slips') => {
    const before = await page.evaluate(() => window.printCalls);
    await page.locator(button).click();
    await page.waitForFunction(n => window.printCalls > n, before);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#app > .acpr').count(), 1);
    return page.locator('#app').innerText();
  };
  const close = async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await page.emulateMedia({ media: 'screen' });
    assert.equal(await page.locator('.acprinting, .acpr, .acf-sheet, .acf-slips').count(), 0);
  };
  const mark = async () => {
    await page.locator('#acf-print:enabled').waitFor();
    const value = await page.locator('#acfollow .acf-mark').innerText();
    assert.match(value, /^대조 [A-Z]{4}-[A-Z]{4}$/);
    return value;
  };
  const checkPDF = async (total, pages) => {
    const cards = await page.locator('.acf-slip').evaluateAll(els => els.map(el => ({
      height: el.getBoundingClientRect().height, breakInside: getComputedStyle(el).breakInside,
      cut: getComputedStyle(el).borderBottomStyle, tasks: el.querySelectorAll('.acf-task').length,
      overflow: [el, ...el.querySelectorAll('*')].some(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1),
    })));
    assert.equal(cards.length, total);
    assert.ok(cards.every(c => c.tasks >= 1 && c.tasks <= 4 && !c.overflow && c.height < 267 * 96 / 25.4 && c.breakInside === 'avoid' && c.cut === 'dashed'), JSON.stringify(cards));
    const pdf = (await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true })).toString('latin1');
    const count = (pdf.match(/\/Type\s*\/Page\b/g) || []).length;
    const boxes = [...pdf.matchAll(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/g)];
    assert.equal(boxes.length, count);
    assert.ok(boxes.every(m => Math.abs(+m[1] - 595) < 2 && Math.abs(+m[2] - 842) < 2));
    if (pages) assert.equal(count, pages);
    assert.ok(count >= Math.ceil(total / 4) && count <= total);
    await close();
  };

  // 기존 예시 반에서는 여러 유형을 틀린 학생을 중복 출력하지 않습니다.
  const demoMark = await mark(), demo = await open();
  assert.doesNotMatch(demo, /예시 반|김민준|이서연|강지민|누적 성적표|보강 확인표|모의고사|정답|점수|demo-/);
  assert.deepEqual(await page.locator('.acf-slip-head strong').allTextContents(), ['학생 02', '학생 04', '학생 06', '학생 08']);
  assert.deepEqual(await page.locator('.acf-slip-head .acf-mark').allTextContents(), Array(4).fill(demoMark));
  assert.equal(await page.locator('.acf-slip').first().locator('.acf-task span:first-of-type').innerText(), '11~15번');
  assert.deepEqual(await page.locator('.acf-slip').nth(2).locator('.acf-task span:first-of-type').allTextContents(), ['11, 13~15번', '16~20번', '6~10번']);
  // 미리보기 중 중복 클릭이나 다른 문서 인쇄를 시도해도 원래 출력물만 남습니다.
  await page.evaluate(() => {
    document.querySelector('#acf-slips').click();
    document.querySelector('#acf-print').click();
  });
  assert.equal(await page.locator('.acf-sheet,.acf-slips').count(), 1);
  assert.equal(await page.evaluate(() => window.printCalls), 1);
  await checkPDF(4, 1);

  // 학생과 시험이 그대로여도 사진 교정으로 배부할 문항만 달라질 수 있습니다.
  await page.click('[data-demotab=scan]');
  await page.click('#acscansave');
  await page.click('[data-set="8"][data-v="1"]');
  await page.click('[data-set="15"][data-v="5"]');
  await page.click('#acscansave');
  await page.click('[data-set="12"][data-v="3"]');
  await page.click('#acscansave');
  await page.click('#acfollow > summary');
  const revised = await mark();
  assert.notEqual(revised, demoMark, '수정 전 복습표와 구분');
  assert.ok((await open('#acf-print')).includes(revised));
  const corrected = page.locator('.acf-sheet tbody tr').filter({ hasText: '빈칸 추론' })
    .filter({ has: page.getByRole('cell', { name: '02', exact: true }) });
  assert.equal(await corrected.locator('td').nth(1).innerText(), '11, 12, 13, 14번');
  await close();
  for (let i = 0; i < 2; i++) {
    if (i) {
      await page.click('[data-demotab=parent]');
      await page.click('[data-demotab=book]');
      await page.click('#acfollow > summary');
    }
    assert.equal(await mark(), revised, '같은 내용을 다시 열어도 대조 기호 유지');
    assert.ok(!(await open()).includes(demoMark));
    assert.deepEqual(await page.locator('.acf-slip-head .acf-mark').allTextContents(), Array(4).fill(revised));
    assert.equal(await page.locator('.acf-slip').first().locator('.acf-task span:first-of-type').innerText(), '11~14번');
    await close();
  }
  await page.locator('#acf-first').selectOption({ index: 1 });
  await page.locator('#acf-next').selectOption({ index: 1 });
  assert.notEqual(await mark(), demoMark);
  const selected = await page.locator('#acf-next option:checked').innerText();
  assert.ok((await open()).includes(selected.slice(0, 8)), '선택한 두 번째 시험의 날짜');
  await close();

  const render = (count, mode = 'normal') => page.evaluate(async ({ count, mode }) => {
    const { followupHtml, wireFollowup } = await import('/js/views/academy-followup.js');
    const sameName = '예시학생';
    const contacts = ['contact', 'swapped', 'added', 'otherClass', 'otherFirst', 'otherNext'].includes(mode);
    const st = Array.from({ length: count + 1 }, (_, i) => ({
      id: 'student-' + i, name: mode === 'mixed' && i > 1 ? '다른학생' + i : sameName,
      grade: contacts || mode === 'held' || mode === 'mixed' ? '고2' : `고${i + 1}`,
      parent_contact: contacts ? '010-0000-' + (5200 + i) : '010-0000-9999',
    }));
    const tags = mode === 'private' ? ['예시 학생 과제', '010-0000-9999', 'demo@example.invalid', '85점', '국어 2등급']
      : mode === 'long' ? Array.from({ length: 11 }, (_, i) => '매우긴유형명'.repeat(50) + i)
      : mode === 'numbers' ? Array(500).fill('문법') : ['문법', '문법', '독서', '시', '소설'];
    const exams = ['x', 'y'].map(id => ({
      id, class_id: mode === 'otherClass' ? 'cl2' : 'cl', org_id: 'org', exam_date: '2026-10-20', title: '이름비공개', subject: mode === 'private' ? '예시학생' : '국어',
      choices: 5, n: tags.length, tags, answers: tags.map(() => 1),
    }));
    if (mode === 'otherFirst') exams[0].id = 'w';
    if (mode === 'otherNext') exams[1].id = 'z';
    if (mode === 'date') exams[1].exam_date = '2026-10-21';
    if (mode === 'subject') exams.forEach(x => { x.subject = '영어'; });
    if (mode === 'tag') tags[2] = '매체';
    const results = {};
    for (const x of exams) {
      results[x.id] = {};
      st.forEach((s, i) => {
        if (x === exams[1] && i === count) return;
        results[x.id][s.id] = { roster_id: s.id, answers: tags.map((_, j) => contacts ? (i === j ? 2 : 1) : mode === 'numbers' && j % 2 ? 1 : 2), score: 93, max: 100 };
      });
    }
    if (mode === 'swapped') [st[0], st[1]] = [st[1], st[0]];
    if (mode === 'added') st.unshift({ id: 'new', name: '가상학생' });
    if (mode === 'samePrint') {
      st[0].name = '가상학생';
      st[0].parent_contact = '';
      results.y[st[0].id].answers[0] = 3; // 고른 보기는 다르지만 오답 번호는 같습니다.
    }
    const data = { exams, results }, before = JSON.stringify(data);
    document.querySelector('#app').innerHTML = followupHtml();
    wireFollowup(st, data, exams);
    document.querySelector('#acfollow').open = true;
    if (JSON.stringify(data) !== before) throw new Error('합성 답안이 바뀌었습니다.');
  }, { count, mode });

  await render(0);
  assert.equal(await page.locator('#acf-slips, #acf-print').count(), 0);
  await render(2);
  const normal = await mark();
  await render(2, 'samePrint');
  assert.equal(await mark(), normal, '인쇄하지 않는 정보는 대조 기호와 무관');
  for (const mode of ['date', 'subject', 'tag']) {
    await render(2, mode);
    assert.notEqual(await mark(), normal, mode + '만 바꾼 인쇄물 구분');
  }
  await render(2, 'held');
  assert.notEqual(await mark(), normal, '동명이인 배부 보류 반영');
  assert.equal(await page.locator('#acf-slips').count(), 0);
  assert.match(await page.locator('.acf-hold').innerText(), /2명/);
  const held = await open('#acf-print');
  assert.match(held, /배부 보류/);
  assert.doesNotMatch(held, /예시학생|9999|1, 2번/);
  await close();
  await render(3, 'mixed');
  assert.match(await page.locator('.acf-hint').innerText(), /학생 1명 · 복습표 1개/);
  await open();
  assert.deepEqual(await page.locator('.acf-slip-head strong').allTextContents(), ['학생 03']);
  await close();
  const marks = [];
  for (const mode of ['contact', 'swapped', 'added', 'otherClass', 'otherFirst', 'otherNext']) {
    await render(2, mode);
    const token = await mark();
    marks.push(token);
    await page.locator('.acf-table tbody').first().waitFor();
    const swapped = mode === 'swapped', added = mode === 'added';
    const labels = await page.locator('.acf-table tbody th').allTextContents();
    assert.ok(labels[0].includes((added ? '02' : '01') + ' 예시학생 (' + (swapped ? '5201' : '5200') + ')'));
    const slips = await open();
    assert.doesNotMatch(slips, /예시학생|520[0-2]|student-|이름비공개/);
    assert.deepEqual(await page.locator('.acf-slip .acf-mark').allTextContents(), [token, token]);
    assert.deepEqual(await page.locator('.acf-slip-head strong').allTextContents(), added ? ['학생 02', '학생 03'] : ['학생 01', '학생 02']);
    assert.deepEqual(await page.locator('.acf-task span:first-of-type').allTextContents(), swapped ? ['2번', '1번'] : ['1번', '2번']);
    await close();
  }
  assert.equal(new Set(marks).size, marks.length);
  await render(2, 'contact');
  assert.equal(await mark(), marks[0]);
  const sheet = await open('#acf-print');
  assert.ok(sheet.includes(marks[0]));
  assert.doesNotMatch(sheet, /예시학생|520[0-2]|student-|이름비공개/);
  await close();
  for (const n of [1, 4, 5]) {
    await render(n);
    assert.match(await page.locator('.acf-hint').innerText(), new RegExp('학생 ' + n + '명 · 복습표 ' + n + '개'));
    const text = await open();
    assert.doesNotMatch(text, /예시학생|9999|이름비공개|93|100|student-|보강 확인표|정답|등수/);
    assert.equal((text.match(/26\.10\.20 \(2\)/g) || []).length, n);
    assert.equal(await page.locator('.acf-sign').count(), n);
    assert.equal(await page.locator('.acf-check').count(), n * 4);
    await checkPDF(n, Math.ceil(n / 4));
  }
  await render(1, 'private');
  for (const button of ['#acf-slips', '#acf-print']) {
    const output = await open(button);
    assert.doesNotMatch(output, /예시|9999|@|85점|등급|student-|이름비공개/);
    assert.match(output, /유형 5/);
    if (button === '#acf-print') assert.equal(await page.locator('.acf-slip').count(), 0);
    await close();
  }
  await render(1, 'long');
  const long = await open();
  assert.doesNotMatch(long, /보강 확인표|이름비공개/);
  assert.equal(new Set(await page.locator('.acf-task b').allTextContents()).size, 11);
  assert.deepEqual(await page.locator('.acf-slip-head strong').allTextContents(), ['학생 01 (1/3)', '학생 01 (2/3)', '학생 01 (3/3)']);
  await checkPDF(3);
  const zoom = await page.addStyleTag({ content: '@media print { .acf-slip, .acf-slip * { font-size:28px !important } }' });
  await open();
  await checkPDF(3);
  await zoom.evaluate(el => el.remove());
  await render(1, 'numbers');
  await open();
  const numbers = await page.locator('.acf-task span:first-of-type').allTextContents();
  assert.deepEqual(numbers.flatMap(s => s.match(/\d+/g).map(Number)), Array.from({ length: 250 }, (_, i) => i * 2 + 1));
  await checkPDF(Math.ceil(numbers.length / 4));
  assert.deepEqual(errors, []);
  console.log('학생별 복습표 통과 · 사진 교정·재출력 대조, 합성 0·1·4·5명, 인쇄 분리, 민감한 문구, 긴 유형명, 500문항, 360·768·1280px, A4 PDF');
} finally { await browser.close(); }
