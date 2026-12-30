// 여러 재시험에서 학생마다 마지막으로 본 시험 한 건만 골라 배부하는지 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(9000);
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
  const report = page.locator('#acmany-report'), choice = report.locator('[data-acmany-choice]');
  const mark = async () => {
    await page.waitForSelector('#acmany-slips:enabled');
    const key = await report.locator('.acf-mark').innerText();
    assert.match(key, /^대조 [A-Z]{4}-[A-Z]{4}$/);
    return key;
  };
  const run = async label => {
    await page.click('#acmany > summary');
    const first = page.locator('#acmany-base');
    await first.selectOption(await first.getByRole('option', { name: label }).getAttribute('value'));
    await page.click('#acmany-all');
    await page.click('#acmany-go');
    await report.getByText('보강할 유형').waitFor();
  };
  const draw = async mode => {
    await page.evaluate(async mode => {
      const { mountRetests } = await import('/js/views/academy-retests.js');
      const org = { id: 'org-private' }, cls = { id: 'cls-private' };
      const st = Array.from({ length: 8 }, (_, i) => ({
        id: 'student-' + i, name: '가상학생' + (i === 3 ? 2 : i), grade: '고2', parent_contact: '010-0000-9999',
      }));
      const exam = (id, day) => ({
        id: 'exam-' + id, title: id ? '이름비공개 90점' : '본시험', subject: '영어', exam_date: '2026-11-0' + day,
        org_id: org.id, class_id: cls.id, n: 4, choices: 5, tags: ['가상학생0', '가상학생0', '어법', '어법'], answers: [1, 1, 1, 1],
      });
      const exams = [exam(0, 1), exam(1, 2), exam(2, 3), exam(3, 3)];
      const loaded = Object.fromEntries(exams.map(x => [x.id, {}]));
      function answer(e, seat, wrong) {
        const roster_id = st[seat - 1].id, answers = [1, 1, 1, 1];
        if (wrong) answers[wrong - 1] = 2;
        loaded[exams[e].id][roster_id] = { roster_id, answers, score: 90 };
      }
      for (let seat = 1; seat <= 8; seat++) {
        if (seat !== 5) answer(0, seat, 1);
        answer(1, seat, 1);
        if (seat !== 7) answer(2, seat, seat === 8 ? 0 : 2);
      }
      answer(3, 2, 1);
      loaded['exam-2']['student-5'].answers = []; // 최근 답안 누락. 예전 시험으로 대체하면 안 됩니다.
      if (mode === 'held') for (const x of exams) {
        for (const key of Object.keys(loaded[x.id])) if (!['student-2', 'student-3'].includes(key)) delete loaded[x.id][key];
      }
      if (mode === 'long') {
        for (const x of exams) {
          x.n = 500;
          x.tags = Array(500).fill('긴유형'.repeat(22));
          x.answers = Array(500).fill(1);
          loaded[x.id] = {};
          if (x !== exams[3]) loaded[x.id]['student-0'] = { roster_id: 'student-0', answers: x.answers.map((_, i) => i % 2 ? 1 : 2) };
        }
      }
      const root = document.querySelector('#app');
      root.replaceChildren();
      window.live = true;
      mountRetests({ root, st, org, cls, exams, loaded, current: () => window.live, read: () => { throw Error('새 조회'); } });
    }, mode);
    await run(/본시험$/);
  };
  const printed = async (kind, key, check, pages) => {
    const before = await page.evaluate(() => window.printCalls);
    await page.click('#acmany-' + kind);
    await page.waitForFunction(n => window.printCalls === n + 1, before);
    await page.emulateMedia({ media: 'print' });
    const body = page.locator('#app > .acpr');
    assert.equal(await body.count(), 1);
    assert.doesNotMatch(await page.locator('#app').innerText(), /가상학생|이름비공개|9999|student-|exam-|private|90점|성적표|여러 재시험|김민준|한예린/);
    const tokens = await body.locator('.acf-mark').allTextContents();
    assert.ok(tokens.length && tokens.every(m => m === key));
    await check(body);
    const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
    const boxes = [...pdf.matchAll(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/g)];
    assert.ok(boxes.length && boxes.every(m => Math.abs(+m[1] - 595) < 2 && Math.abs(+m[2] - 842) < 2));
    if (pages) assert.equal(boxes.length, pages);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    assert.equal(await page.locator('.acpr,body.acprinting').count(), 0);
  };
  const slips = (key, expected, pages) => printed('slips', key, async body => {
    const rows = body.locator('.acf-slip');
    assert.equal(await rows.count(), expected.length);
    for (const [i, [seat, day, line]] of expected.entries()) {
      const row = rows.nth(i);
      assert.equal(await row.locator('strong').innerText(), '학생 ' + seat);
      assert.ok((await row.innerText()).includes(day), '학생 ' + seat + '의 실제 재시험 날짜');
      if (line) assert.equal(await row.locator('.acf-task span:first-of-type').innerText(), line);
    }
  }, pages);

  await run(/1주차/);
  const demo = await mark();
  assert.notEqual(demo, await page.locator('#acfollow .acf-mark').innerText());
  const days = await page.locator('.acmany-checks label').evaluateAll(labels => labels.map(x => x.innerText.slice(2, 10).replaceAll('-', '.')));
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 920 });
    assert.deepEqual(await report.evaluate(el => [el, ...el.querySelectorAll('button,p,li,.acf-actions')]
      .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1).map(x => x.tagName)), [], width + 'px');
  }
  await page.setViewportSize({ width: 718, height: 1009 });
  await slips(demo, Array.from({ length: 7 }, (_, i) => ['0' + (i + 1), days[i === 4 ? 1 : 0]]), 2);
  await draw('normal');
  const first = await mark();
  assert.match(await report.innerText(), /재시험 선택 대기 1명.*배부 보류 2명.*비교 제외 2명/);
  assert.match(await report.innerText(), /07 가상학생6/);
  const a = ['01', '26.11.03 (1)', '2번'], b = ['07', '26.11.02', '1번'];
  await slips(first, [a, b], 1);
  await printed('print', first, async body => {
    const rows = await body.locator('tbody tr').evaluateAll(list => list.map(row => [...row.cells].map(c => c.textContent)));
    assert.deepEqual(rows, [[a[1], a[0], '유형 1 · 2번', '□'], [b[1], b[0], '유형 1 · 1번', '□']]);
  }, 1);
  const choose = async day => choice.selectOption(await choice.locator('option').filter({ hasText: day }).getAttribute('value'));
  await choose('11-03 (2)');
  const second = await mark();
  assert.notEqual(second, first);
  await slips(second, [a, ['02', '26.11.03 (2)', '1번'], b], 1);
  await choose('11-03 (1)');
  const third = await mark();
  assert.notEqual(third, second);
  await slips(third, [a, ['02', '26.11.03 (1)', '2번'], b], 1);
  await choice.selectOption('');
  assert.equal(await mark(), first);
  const calls = await page.evaluate(() => {
    document.querySelector('#acmany-print').click();
    document.querySelector('#acmany-all').click();
    return window.printCalls;
  });
  await page.waitForSelector('body:not(.acprinting)');
  assert.equal(await page.evaluate(() => window.printCalls), calls, '선택이 바뀐 인쇄 취소');
  await draw('held');
  assert.equal(await report.locator('button').count(), 0);
  assert.match(await report.innerText(), /배부할 복습표가 없습니다/);
  await draw('long');
  await printed('slips', await mark(), async body => {
    const lines = await body.locator('.acf-task span:first-of-type').allTextContents();
    assert.deepEqual(lines.flatMap(x => x.match(/\d+/g).map(Number)), Array.from({ length: 250 }, (_, i) => i * 2 + 1));
    assert.deepEqual(await body.evaluate(el => [...el.querySelectorAll('*')].filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1).map(x => x.tagName)), []);
  });
  await printed('print', await mark(), async body => {
    assert.deepEqual(await body.locator('tbody td:nth-child(3)').evaluateAll(cells => cells.flatMap(cell =>
      cell.textContent.split(' · ').at(-1).match(/\d+/g).map(Number))), Array.from({ length: 250 }, (_, i) => i * 2 + 1));
    assert.equal(await body.locator('thead .acf-mark').count(), 1);
  });
  await page.evaluate(() => { window.live = false; document.querySelector('#acmany-slips').click(); });
  assert.equal(await page.locator('.acpr').count(), 0);
  assert.deepEqual(errors, []);
  console.log('재시험 인쇄 통과 · 결시, 같은 날 선택, 배부 보류, 대조 기호, 500문항, 320~1280px와 A4');
} finally { await browser.close(); }
