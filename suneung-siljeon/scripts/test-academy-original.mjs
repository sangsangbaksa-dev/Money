// 선생님이 고른 두 시험과 원문 번호를 가상 자료로만 대조합니다. 실계정·클립보드에 접근하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { originalMap, compareOriginal } from '../public/js/lib/academy-original.js';
import { compareFollowup } from '../public/js/lib/academy-followup.js';

const original = { org_id: 'o', class_id: 'c', id: 'one', subject: '영어', title: '교재 단원평가', exam_date: '2026-01-06',
  n: 3, choices: 5, answers: [3, 3, 3], points: [2, 2, 2], tags: ['독해', '독해', '독해'] };
const retake = { ...original, id: 'two', title: '비공개 재시험', exam_date: '2026-01-07',
  n: 2, answers: [3, 3], points: [2, 2], tags: ['독해', '독해'] };
const st = [{ id: 'a', name: '학생가' }, { id: 'b', name: '학생나' }];
const results = {
  one: { a: { roster_id: 'a', answers: [1, 3, 3] }, b: { roster_id: 'b', answers: [3, 0, 3] } },
  two: { a: { roster_id: 'a', answers: [3, 4] }, b: { roster_id: 'b', answers: [0, 3] } },
};
const map = (raw, x = retake) => originalMap(original, x, raw);
assert.equal(compareFollowup(st, results, original, retake).repeat, 2);
const compare = (raw, list = st, data = results) => compareOriginal(list, data, original, retake, map(raw).pairs);
assert.equal(compare('1,3').filter(r => r.repeat.length).length, 0);
assert.deepEqual(compare('2 3').map(r => r.repeat.length), [0, 1]);
assert.deepEqual(compare('1, 3').map(r => [r.fixed.length, r.newMiss.length, r.kept.length]), [[1, 1, 0], [0, 1, 1]]);
for (const raw of ['', '1', '1,2,3', '2,2', '3,1', '0,2', '1,4', '1.2,3', '1,,3', 'M1 2,3', '2,3\n3,4', 'X 1 3'])
  assert.ok(map(raw).error, raw);
for (const change of [{ org_id: 'z' }, { class_id: 'z' }, { id: original.id }, { subject: '국어' }, { exam_date: '2025-12-31' },
  { choices: 4 }, { answers: [3, 5] }, { points: [10, 2] }, { tags: ['어법', '독해'] }])
  assert.ok(map('2,3', { ...retake, ...change }).error);
for (const change of [{ roster_id: 'a' }, { org_id: 'z' }, { exam_id: 'one' }, { class_id: 'z' },
  { answers: [null, 3] }, { answers: [6, 3] }, { answers: [] }]) {
  const data = structuredClone(results);
  Object.assign(data.two.b, change);
  assert.equal(compare('2,3', st, data)[1].repeat.length, 0);
  assert.ok(compare('2,3', st, data)[1].missing.length);
}
assert.ok(compare('2,3', [st[1], st[1]]).every(r => r.missing.length === 2));

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === 'https://cdn.jsdelivr.net' && route.request().resourceType() === 'stylesheet')
      return route.fulfill({ contentType: 'text/css', body: '' });
    if (url.origin !== base || route.request().method() !== 'GET' || url.pathname.startsWith('/api/')) {
      errors.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, url.pathname === '/' ? 'index.html' : '.' + url.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.addInitScript(() => { window.pr = 0; window.print = () => window.pr++; });
  await page.goto(base + '/?demo=followup#acdemo');
  await page.waitForSelector('#acf-first');
  await page.click('#aco-original');
  assert.equal(await page.locator('#acf-result button').count(), 0);
  await page.fill('#aco-source', '1, 2');
  await page.selectOption('#acf-first', { index: 1 });
  assert.equal(await page.inputValue('#aco-source'), '');
  await page.click('#aco-type');
  await page.waitForSelector('#acf-print');
  await page.evaluate(async ({ original, st, results }) => {
    const { mountRetestDraft } = await import('/js/views/academy-retest-draft.js');
    document.querySelector('#app').innerHTML = '<div id="first"></div>';
    results.one.a.answers[2] = 2;
    window.saves = 0;
    mountRetestDraft({ anchor: document.querySelector('#first'), st, exams: [original], loaded: results,
      org: { id: 'o' }, cls: { id: 'c', org_id: 'o', name: '모의 반' }, current: () => true, open() {} },
    { exams: async () => [original], saveExam: async value => {
      window.saves++; window.saved = { ...value, id: 'two' }; return window.saved;
    } });
  }, { original, st, results });
  await page.click('#acrd > summary');
  for (const n of [2, 3]) await page.check('#acrd-list input[value="' + n + '"]');
  await page.click('#acrd-preview');
  assert.equal(await page.locator('#aco-save').count(), 0);
  await page.fill('#acrd-day', retake.exam_date);
  await page.check('#acrd-confirm');
  await page.click('#acrd-save');
  await page.waitForSelector('#acrd-open');
  assert.equal(await page.locator('#aco-save[open],#aco-line').count(), 0);
  assert.equal(await page.evaluate(() => window.saves), 1);
  assert.deepEqual(await page.evaluate(() => Object.keys(window.saved).sort()), Object.keys(retake).sort());
  await page.click('#aco-save > summary');
  const line = await page.inputValue('#aco-line');
  assert.match(line, /^M1 [A-Z]{4}-[A-Z]{4} 2, 3$/);

  const draw = async (n = 0, stale = false) => {
    await page.evaluate(async ({ original, retake, n, stale }) => {
      const { followupHtml, wireFollowup } = await import('/js/views/academy-followup.js');
      if (stale) retake.id = 'different';
      if (n) {
        for (const exam of [original, retake]) {
          exam.n = n;
          exam.points = Array(n).fill(2);
          exam.answers = Array(n).fill(3);
          exam.tags = [];
          exam.exam_date = original.exam_date;
        }
      }
      const st = Array.from({ length: n ? 31 : 6 }, (_, i) => ({
        id: 'student' + i, name: !n && (i === 2 || i === 3) ? '동명이인' : '비공개학생' + i,
        parent_contact: '010-0000-9999',
      }));
      const results = {};
      [original, retake].forEach((exam, i) => {
        results[exam.id] = {};
        st.forEach((s, j) => {
          if (!n && i && j === 4) return;
          let answers = Array(exam.n).fill(0);
          if (!n && j === 1) answers = i ? [3, 2] : [3, 0, 3];
          if (!n && j === 5) answers = i ? [0] : [3, 0, 3];
          results[exam.id][s.id] = { roster_id: s.id, answers };
        });
      });
      document.querySelector('#app').innerHTML = followupHtml();
      wireFollowup(st, { exams: [original, retake], results }, [original, retake]);
      document.querySelector('#acfollow').open = true;
    }, { n, original, retake, stale });
    if (n) {
      assert.match(await page.innerText('#acf-result'), /비교할 유형/);
      await page.selectOption('#acf-first', { index: 1 });
    }
    await page.click('#aco-original');
  };
  const source = page.locator('#aco-source'), report = page.locator('#aco-report');
  const check = page.locator('#aco-confirm'), button = page.locator('#aco-print');
  const input = async text => {
    await source.fill(text);
    await page.click('#aco-check');
  };
  const widths = async () => {
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 850 });
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll(
          'html,#acfollow,#aco-box,#aco-review,#aco-tabs,#aco-report,#aco-box :is(table,td,th,button,summary,label,p)'))
          .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.tagName)), [], width + 'px');
      }
    }
  };
  const print = async () => {
    const before = await page.evaluate(() => window.pr);
    await button.click();
    await page.waitForFunction(x => window.pr === x + 1, before);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#app>.acpr').count(), 1);
    const out = await page.locator('.aco-paper tbody tr').evaluateAll(trs => trs.map(tr =>
      Array.from(tr.cells, c => c.textContent).slice(0, 3)));
    assert.doesNotMatch(await page.innerText('#app'), /학생가|비공개|동명이인|교재|단원평가|영어|독해|연락처|010-|9999|정답|점수|student|M1/);
    assert.equal(await source.isVisible(), false);
    const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
    const pages = [...pdf.matchAll(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/g)];
    assert.equal(pages.length, 1, '선택한 보강 명단 한 장');
    assert.ok(Math.abs(+pages[0][1] - 595) < 2 && Math.abs(+pages[0][2] - 842) < 2);
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    assert.equal(await page.locator('.aco-paper, .acpr, .acprinting').count(), 0);
    return out;
  };
  await draw(0, true);
  await input(line);
  await page.waitForFunction(() => document.querySelector('#aco-status').textContent.includes('기호가 다릅니다'));
  assert.equal(await check.count(), 0);
  await draw();
  await input(line.replace('2, 3', '1, 3'));
  await page.waitForFunction(() => document.querySelector('#aco-status').textContent.includes('기호가 다릅니다'));
  assert.equal(await check.count(), 0);
  await input(line);
  await check.waitFor();
  assert.equal(await report.innerText(), '');
  assert.equal(await button.count(), 0);
  await check.check();
  await button.waitFor();
  assert.match(await report.innerText(), /다시 틀린 학생 4명/);
  assert.match(await report.innerText(), /5명 비교.*1명 제외/);
  assert.match(await report.innerText(), /2명은 인쇄 명단에서 제외/);
  await report.locator('.aco-person > summary').first().click();
  assert.match(await report.locator('[data-outcome=repeat]').first().innerText(), /2 → 1, 3 → 2/);
  await widths();
  assert.deepEqual(await print(), [['01', '2, 3', '1, 2'], ['06', '2', '1']]);
  await check.uncheck();
  assert.equal(await button.count(), 0);
  await input('2,3');
  assert.match(await page.innerText('#aco-review'), /직접 대조/);
  await check.check();
  await button.waitFor();
  const calls = await page.evaluate(() => {
    document.querySelector('#aco-print').click();
    document.querySelector('#aco-clear').click();
    return window.pr;
  });
  await page.waitForSelector('body:not(.acprinting)');
  assert.equal(await page.evaluate(() => window.pr), calls);
  assert.equal(await report.innerText(), '');
  assert.equal(await check.count(), 0);

  for (const n of [5, 100]) {
    await draw(n);
    await input(Array.from({ length: n }, (_, i) => i + 1).join(','));
    assert.match(await page.innerText('#aco-review'), /같은 날/);
    await check.check();
    await button.waitFor();
    await widths();
    const count = await page.locator('#aco-page option').count();
    assert.equal(count, n === 5 ? 2 : 16);
    await page.setViewportSize({ width: 320, height: 840 });
    const first = await print();
    assert.equal(first.length, n === 5 ? 30 : 26);
    assert.equal(first[0][0], '01');
    await page.selectOption('#aco-page', String(count - 1));
    const last = await print();
    assert.equal(last[0][0], '31');
    assert.equal(last.at(-1)[1].split(', ').at(-1), String(n));
    await page.evaluate(() => window.dispatchEvent(new Event('md-user')));
    assert.equal(await button.count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log('원문 대조 · 저장 후 한 줄, 직접 대조, 잘못된 시험·매핑 보류, 무응답·기록 불완전·동명이인, 320~1280px·A4 한 장 통과');
} finally { await browser.close(); }
