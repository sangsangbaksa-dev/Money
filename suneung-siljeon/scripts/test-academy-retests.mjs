// 서로 다른 시험지로 재시험을 치른 가상 반입니다. 외부 요청 없이 메모리의 답안만 조회합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== base || r.request().method() !== 'GET') return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, u.pathname === '/' ? 'index.html' : '.' + u.pathname);
    return file.startsWith(root) ? r.fulfill({ path: file }).catch(() => r.abort()) : r.abort();
  });
  await page.goto(base + '/?demo=followup#acdemo');
  await page.locator('#acfollow').waitFor();
  const draw = mode => page.evaluate(async mode => {
    const { mountRetests, compareRetests } = await import('/js/views/academy-retests.js');
    const org = { id: 'o' }, cls = { id: 'c', org_id: 'o' };
    const st = Array.from({ length: 8 }, (_, i) => ({ id: 's' + i, org_id: 'o', class_id: 'c', name: '연습생' + (i + 1) }));
    const exam = (i, title) => ({
      id: 'exam-' + i, org_id: 'o', class_id: 'c', n: 4, choices: 5, subject: '영어', title,
      exam_date: '2026-11-' + String(i + 1).padStart(2, '0'), answers: [i % 5 + 1, 2, i > 5 ? 3 : 2, 4],
      points: [25, 25, 25, 25], tags: ['어법', '어법', '독해', '독해'],
    });
    const answer = (x, i, wrong) => {
      const answers = [...x.answers];
      if (wrong) answers[1] = answers[3] = 1;
      return { roster_id: st[i].id, answers, score: 100 };
    };
    const first = exam(0, '본시험'), tests = st.map((_, i) => exam(i + 1, '개별 재시험 ' + (i + 1)));
    const rows = { [first.id]: st.map((_, i) => answer(first, i, true)) };
    tests.forEach((x, i) => { rows[x.id] = [answer(x, i, i < 4)]; });
    const records = () => Object.fromEntries(Object.entries(rows).map(([id, list]) => [id, Object.fromEntries(list.map(r => [r.roster_id, r]))]));
    const later = exam(10, '최종 재시험');
    if (mode === 'tie') {
      later.exam_date = tests[0].exam_date;
      rows[later.id] = [answer(later, 0, false)];
      tests.push(later);
    }
    if (mode === 'sameDay') tests[0].exam_date = first.exam_date;
    if (mode === 'mixed') {
      rows[later.id] = [answer(later, 0, false), { roster_id: 's1', score: 99 }, { ...answer(later, 2, true), answers: [1, 1] }];
      tests.push(later);
      rows[tests[3].id] = [];
      tests[5].tags = ['관계사', '관계사', '관계사', '관계사'];
      rows[first.id] = rows[first.id].filter(r => r.roster_id !== 's6');
      rows[tests[7].id][0].class_id = 'other';
    }
    const extra = [
      { ...exam(16, '다른 반'), class_id: 'c2' }, { ...exam(17, '다른 학원'), org_id: 'o2' },
      { ...exam(18, '다른 과목'), subject: '수학' }, { ...exam(19, '과거 시험'), exam_date: '2026-10-01' },
      { ...exam(20, '날짜 오류'), exam_date: '2026-11-31' },
    ];
    const exams = [first, ...tests, ...extra];
    const loaded = mode === 'normal' ? records() : {};
    delete loaded[first.id];
    const snapshot = () => JSON.stringify({ st, exams, rows, loaded });
    const before = snapshot();
    const check = compareRetests([...st, st[0]], first, [...tests, tests[0], ...extra], records());
    const root = document.querySelector('#app');
    root.replaceChildren();
    const qa = window.qa = { live: true, reads: [], unmodified: () => before === snapshot() };
    mountRetests({ root, st, org, cls, exams, loaded, current: () => qa.live, read: async id => {
      qa.reads.push(id);
      if (id === first.id) {
        if (qa.fail || mode === 'failed' && !qa.retry) throw new Error('synthetic');
        if (mode === 'duplicate') return [...rows[id], rows[id][0]];
        if (mode === 'delayed') await new Promise(resolve => { qa.resume = resolve; });
      }
      return rows[id] || [];
    } });
    return { compared: check.compared, repeat: check.repeat, count: check.rows.length, keys: new Set(tests.map(x => String(x.answers))).size };
  }, mode);
  const panel = page.locator('#acmany'), report = page.locator('#acmany-report');
  const pick = page.locator('#acmany-base'), go = page.locator('#acmany-go'), all = page.locator('#acmany-all');
  const prepare = async mode => {
    const result = await draw(mode);
    await panel.locator('summary').first().click();
    const source = await pick.locator('option').filter({ hasText: '본시험' }).last().getAttribute('value');
    await pick.selectOption(source);
    assert.doesNotMatch(await panel.locator('.acmany-checks').innerText(), /다른 반|다른 학원|다른 과목|과거 시험|날짜 오류|본시험/);
    await all.click();
    return result;
  };
  const run = async () => {
    await go.click();
    await page.locator('#acmany-go:enabled').waitFor();
    assert.equal(await page.evaluate(() => window.qa.unmodified()), true);
    return report.innerText();
  };

  assert.deepEqual(await prepare('normal'), { compared: 8, repeat: 4, count: 8, keys: 8 });
  const whole = await run();
  assert.match(whole, /비교 8명 · 반복 오답 4명/);
  assert.match(whole, /어법 4명 · 독해 4명/);
  assert.match(whole, /개별 재시험 1/);
  assert.match(whole, /다시 틀림 · 2번/);
  assert.match(whole, /다시 틀림 · 4번/);
  assert.deepEqual(await page.evaluate(() => window.qa.reads), ['exam-0']);
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    assert.deepEqual(await panel.evaluate(el => [el, ...el.querySelectorAll('label, li, summary, .acform, .acmany-checks')]
      .filter(x => x.clientWidth && x.scrollWidth > x.clientWidth + 1).map(x => x.className || x.tagName)), [], '너비 ' + width);
  }
  await all.click();
  assert.equal(await go.isDisabled(), true);
  assert.equal(await report.innerText(), '');

  assert.deepEqual(await prepare('mixed'), { compared: 3, repeat: 1, count: 8, keys: 9 });
  const mixed = await run();
  assert.match(mixed, /비교 3명 · 반복 오답 1명/);
  assert.match(mixed, /답안이 불완전한 공통 유형 1개 제외/);
  await report.locator('summary').filter({ hasText: '비교에서 제외한 학생' }).click();
  const skipped = await report.innerText();
  for (const issue of ['본시험 기록 없음', '재시험 기록 없음', '공통 유형과 정답 확인 필요', '문항별 답안 확인 필요']) assert.ok(skipped.includes(issue));

  await prepare('tie');
  assert.match(await run(), /비교 7명 · 반복 오답 3명/);
  const resolve = report.locator('[data-acmany-choice]');
  await resolve.selectOption({ label: await resolve.locator('option').filter({ hasText: '최종 재시험' }).innerText() });
  assert.match(await report.innerText(), /비교 8명 · 반복 오답 3명/);
  await resolve.selectOption({ label: await resolve.locator('option').filter({ hasText: '개별 재시험 1' }).innerText() });
  assert.match(await report.innerText(), /비교 8명 · 반복 오답 4명/);
  assert.equal(await page.evaluate(() => window.qa.reads.length), 10);

  await prepare('sameDay');
  assert.equal(await go.isDisabled(), true);
  await page.locator('#acmany-day').check();
  assert.match(await run(), /비교 8명/);
  await prepare('duplicate');
  assert.match(await run(), /모두 확인하지 못했습니다/);
  await prepare('failed');
  assert.match(await run(), /모두 확인하지 못했습니다/);
  await page.evaluate(() => { window.qa.retry = true; });
  assert.match(await run(), /비교 8명/);
  await prepare('delayed');
  await go.click();
  await page.waitForFunction(() => !!window.qa.resume);
  await pick.selectOption('');
  await page.evaluate(() => window.qa.resume());
  assert.equal(await report.innerText(), '');
  await prepare('delayed');
  await go.click();
  await page.waitForFunction(() => !!window.qa.resume);
  await page.evaluate(() => { window.qa.live = false; window.qa.resume(); });
  assert.doesNotMatch(await report.innerText(), /연습생|반복 오답/);
  assert.deepEqual(errors, []);
  console.log('여러 재시험 비교 통과 · 본시험+8종, 중복·동일 날짜·미완료·조회 실패·늦은 응답, 360·768·1280px');
} finally { await browser.close(); }
