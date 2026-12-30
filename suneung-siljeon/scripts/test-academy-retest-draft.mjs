// 실제 학원이나 외부 서버를 쓰지 않고 성적표에서 같은 반의 새 시험을 만듭니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== base || route.request().method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push(u.pathname);
      return route.abort();
    }
    if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="ko"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      ${['styles', 'css/academy', 'css/theme', 'css/access', 'css/tidy'].map(file => `<link rel="stylesheet" href="/${file}.css">`).join('')}
      </head><body data-view="academy"><main id="app"></main><nav id="tabs"></nav></body></html>` });
    const module = body => route.fulfill({ contentType: 'text/javascript', body });
    if (u.pathname === '/js/config.js') return module('export const CONFIG = {};');
    if (u.pathname === '/js/lib/account.js' && !u.search) return module(`
      export * from '/js/lib/account.js?local';
      export const configured = true, currentUser = () => ({ id:'teacher' }), kind = () => 'academy';
      export const db = async () => ({ from: table => window.fixture.query(table) });
    `);
    const file = path.resolve(root, '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.goto(base + '/#academy');
  await page.evaluate(async () => {
    const org = { id: 'org', name: '가상학원', role: 'owner' };
    const cls = { id: 'class', org_id: org.id, name: '고2 목요반', teacher_id: 'teacher' };
    const st = [1, 2, 3, 4].map(i => ({ id: 's' + i, name: '가상학생' + i, org_id: org.id, class_id: cls.id, grade: '고2' }));
    const exam = { id: 'x', title: '주간 독해', org_id: org.id, class_id: cls.id, subject: '영어', exam_date: '2026-01-08',
      n: 8, choices: 5, answers: [1, 2, 3, 4, 5, 0, 3, 2], points: [1, 2.5, 3, 4, 5, 6, 0, 8],
      tags: ['주제', '문법', '빈칸', '', '순서', '', '', ''] };
    const rows = [[2, 1, 1, 4, 0, 0, 1, 2], [1, 3, 1, 4, 5, 0, 0], [1, 2, 0, 4, 5, 0, 2, 2]]
      .map((answers, i) => ({ id:'r' + i, roster_id: st[i].id, exam_id: exam.id, answers, score: 0, max: 0, wrong: [] }));
    const old = { ...exam, id: 'prev', title: '지난 시험', exam_date: '2026-01-01' };
    const data = { ac_roster: st, ac_exams: [exam, old], ac_results: [...rows, { ...rows[0], exam_id: old.id }],
      ac_members: [{ user_id: 'teacher', role: 'owner', org_id: org.id, org, name: '선생님' }], ac_classes: [cls] };
    const original = JSON.stringify(data);
    const fixture = window.fixture = { writes: [], org, cls, exam, st, data, rows,
      unchanged: () => JSON.stringify({ ...data, ac_exams: data.ac_exams.slice(0, 2) }) === original,
      query(table) {
        const filters = [];
        let single = false, insert;
        const query = {
          limit() { return this; }, select() { return this; }, single() { single = true; return this; }, order() { return this; },
          eq(key, value) { filters.push(row => row[key] === value); return this; },
          insert(row) { fixture.writes.push({ table, insert: row }); insert = row; return this; },
          update() { fixture.writes.push('잘못된 수정'); throw Error('수정 차단'); },
          upsert() { fixture.writes.push('기존 답안 쓰기'); throw Error('채점 차단'); },
          async then(resolve) {
            let list = data[table]?.filter(row => filters.every(fn => fn(row))) || [];
            if (table === 'ac_exams' && !insert && fixture.wait) await new Promise(ok => { fixture.release = ok; });
            if (insert) {
              list = [{ ...insert, id: 'new' }];
              data[table].push(list[0]);
              if (fixture.lost) return resolve({ data: null, error: { message: 'network' } });
            }
            resolve({ data: structuredClone(single ? list[0] : list), error: null });
          },
        };
        return { select: () => query, insert: row => query.insert(row), update: () => query.update(), upsert: () => query.upsert() };
      },
    };
    const { examPage } = await import('/js/views/academy-exam.js');
    fixture.report = () => examPage({ org, cls, exam: structuredClone(exam), tab: 'report', back: () => {} });
    await fixture.report();
  });
  const rare = await page.evaluate(async () => {
    const { retestItems } = await import('/js/views/academy-retest-draft.js');
    const { exam, st, rows } = window.fixture;
    const duplicate = [...rows, rows[0], { ...rows[1], class_id: 'other' }, { ...rows[1], roster_id: 'moved' }];
    const q = { ...exam, choices: 4 };
    const bad = [null, 6, undefined, '', [4], -1, 'x', false];
    return [
      retestItems(q, st, duplicate).map(x => [x.q, x.total, x.wrong]),
      retestItems(q, st, [{ ...rows[0], answers: bad }]).length,
      retestItems(q, st, [{ ...rows[0], exam_id: 'elsewhere' }]).length,
      retestItems(q, st, [{ ...rows[0], answers: [0] }]).map(x => x.q),
    ];
  });
  assert.deepEqual(rare, [[[3, 2, 2], [2, 2, 1]], 0, 0, [1]]);
  const panel = page.locator('#acrd'), print = page.locator('#acrd-preview'), submit = page.locator('#acrd-save');
  const writes = () => page.evaluate(() => window.fixture.writes);
  const review = async () => {
    await panel.locator('summary').click();
    await page.click('#acrd-top');
    await print.click();
    await page.fill('#acrd-day', '2026-01-10');
    await page.check('#acrd-confirm');
  };
  await panel.locator('summary').click();
  const checks = panel.locator('#acrd-list input');
  assert.deepEqual(await checks.evaluateAll(items => items.map(x => +x.value)), [3, 2, 1, 5]);
  await page.click('#acrd-top');
  await print.click();
  const mapping = panel.locator('#acrd-review tbody tr');
  assert.deepEqual(await mapping.evaluateAll(list => list.map(r => [...r.cells].map(c => c.textContent))),
    [['1번', '1번', '1', '1', '주제'], ['2번', '2번', '2', '2.5', '문법'], ['3번', '3번', '3', '3', '빈칸'], ['4번', '5번', '5', '5', '순서']]);
  assert.ok(await submit.isDisabled());
  await page.emulateMedia({ media: 'print' });
  assert.equal(await panel.isVisible(), false, '시험 정답을 일반 인쇄에서 제외');
  await page.emulateMedia({ media: 'screen' });
  await page.fill('#acrd-title', '독해 보강');
  await page.fill('#acrd-day', '2026-01-12');
  await page.check('#acrd-confirm');
  await checks.nth(2).uncheck();
  assert.equal(await submit.count(), 0);
  await print.click();
  assert.equal(await page.inputValue('#acrd-title'), '독해 보강');
  assert.equal(await page.inputValue('#acrd-day'), '2026-01-12');
  assert.ok(await submit.isDisabled());
  assert.deepEqual(await writes(), []);
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      assert.deepEqual(await panel.evaluate(el => [el, ...el.querySelectorAll('button, label, table, th, td, summary, input')]
        .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 2).map(x => x.id || x.tagName)), [], width + 'px');
    }
  }
  await page.fill('#acrd-day', '2026-01-02');
  await page.check('#acrd-confirm');
  await submit.click();
  assert.match(await page.innerText('#acrd-status'), /이후 날짜/);
  await page.fill('#acrd-day', '2026-01-10');
  await page.check('#acrd-confirm');
  await page.evaluate(() => { window.fixture.data.ac_exams[0].answers[1] = 5; });
  await submit.click();
  await page.getByText(/기준 시험이 변경/).waitFor();
  assert.deepEqual(await writes(), []);
  await page.evaluate(() => { window.fixture.data.ac_exams[0].answers[1] = 2; window.fixture.wait = true; });
  await page.check('#acrd-confirm');
  await submit.click();
  await page.waitForFunction(() => !!window.fixture.release);
  await page.evaluate(() => {
    window.fixture.wait = false;
    dispatchEvent(new Event('md-user'));
    window.fixture.release();
  });
  await page.evaluate(() => window.fixture.report());
  assert.deepEqual(await writes(), []);
  await review();
  await page.evaluate(() => { document.querySelector('#acrd-save').click(); document.querySelector('#acrd-save').click(); });
  await page.waitForSelector('#acrd-open');
  assert.deepEqual(await writes(), [{ table: 'ac_exams', insert: {
    org_id:'org', class_id:'class', title:'주간 독해 재시험', subject:'영어', exam_date:'2026-01-10', n:4, choices:5,
    answers:[1, 2, 3, 5], points:[1, 2.5, 3, 5], tags:['주제', '문법', '빈칸', '순서'], created_by:'teacher',
  } }]);
  assert.ok(await page.evaluate(() => window.fixture.unchanged()));
  await page.click('#acrd-open');
  await page.waitForSelector('#acdoprint');
  assert.equal(await page.innerText('#app h1'), '주간 독해 재시험');

  await page.evaluate(async () => {
    const { data, exam, rows } = window.fixture;
    data.ac_exams.push({ ...exam, id: 'same' });
    data.ac_results.push({ ...rows[0], exam_id: 'same' });
    const { academy } = await import('/js/views/academy.js');
    await academy();
  });
  await page.click('[data-org=org]');
  await page.click('[data-cls=class]');
  await page.click('[data-tab=book]');
  await review();
  const labels = await page.locator('#acrd-source option').allTextContents();
  assert.equal(labels.length, 3);
  assert.equal(new Set(labels).size, 3, '같은 날짜와 제목의 기준 시험도 구분');
  await page.evaluate(() => {
    window.fixture.data.ac_exams.pop();
    window.fixture.data.ac_results.pop();
  });
  await submit.click();
  await page.getByText(/같은 이름의 시험/).waitFor();
  assert.equal((await writes()).length, 1);
  await page.selectOption('#acrd-source', { label: labels.find(label => label.includes('지난 시험')) });
  assert.equal(await submit.count(), 0);
  await page.click('#acrd-top');
  await print.click();
  assert.equal(await page.inputValue('#acrd-title'), '지난 시험 재시험');
  assert.ok(await submit.isDisabled());
  await page.fill('#acrd-day', '2026-01-10');
  await page.check('#acrd-confirm');
  await page.evaluate(() => { window.fixture.lost = true; });
  await submit.click();
  await page.getByText(/저장 결과를 확인할 수 없습니다/).waitFor();
  await page.check('#acrd-confirm');
  await submit.click();
  await page.getByText(/같은 이름의 시험/).waitFor();
  assert.equal((await writes()).length, 2);
  assert.ok(await page.evaluate(() => window.fixture.unchanged()));
  assert.deepEqual(errors, []);
  console.log('같은 반 재시험 초안 · 성적표 2종, 320~1280px, 오답 순위·원문 대조, 신규 저장·답안지, 중복·계정 전환·응답 유실 통과');
} finally { await browser.close(); }
