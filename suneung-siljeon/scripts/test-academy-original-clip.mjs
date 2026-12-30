// 익명 배부용 입력과 인쇄물을 같은 두 시험에서 검증합니다. 가상 명단과 생성한 PDF만 사용합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
const options = { offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' };
try {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(8400);
  const errors = [], asks = [];
  let mode, round = 0, release, pending;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request(), u = new URL(request.url());
    if (u.origin === 'https://cdn.jsdelivr.net' && request.resourceType() === 'stylesheet')
      return route.fulfill({ contentType: 'text/css', body: '' });
    if (u.origin !== base || request.method() !== 'GET' || u.pathname.startsWith('/api/')) {
      errors.push('외부 요청');
      return route.abort();
    }
    if (u.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    if (u.pathname === '/js/lib/clip-sheet.js') {
      asks.push(u.pathname);
      if (mode === '대기') await new Promise(resolve => { release = resolve; pending(); });
      if (mode === '오류') return route.abort();
      if (mode !== '실제') return route.fulfill({ contentType: 'text/javascript', body:
        'window.loaded=true;export function openClipSheet({current,...o}){window.valid=current;window.calls.push(structuredClone(o));return ()=>window.closedCount++}' });
    }
    const file = path.resolve(root, u.pathname === '/' ? 'index.html' : '.' + u.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.addInitScript(() => {
    window.calls = []; window.closedCount = 0; window.printed = 0;
    window.print = () => window.printed++;
  });
  const clip = page.locator('#aco-clip'), check = page.locator('#aco-confirm'), mapping = page.locator('#aco-source');
  const confirm = async text => {
    await mapping.fill(text);
    await page.click('#aco-check');
    assert.equal(await clip.count(), 0, '원문과 보기 순서를 교사가 먼저 확인');
    await check.check();
  };
  const start = async (type = '대역') => {
    mode = type;
    asks.length = 0;
    await page.goto(base + '/?demo=followup&visit=' + (++round) + '#acdemo');
    await page.waitForSelector('#acf-first');
    await page.click('#aco-original');
    assert.deepEqual(asks, []);
  };
  const fixture = async (n = 0, single = false) => {
    await page.evaluate(async ({ n, single }) => {
      const { followupHtml, wireFollowup } = await import('/js/views/academy-followup.js');
      const first = { id: '시험1', org_id: '학원', class_id: '반', title: '비공개 시험지', subject: '국어',
        exam_date: '2026-05-01', n: n || 9, choices: 5, answers: Array(n || 9).fill(3), points: Array(n || 9).fill(2) };
      const next = { ...first, id: '시험2', title: '재시험', exam_date: '2026-05-08', n: n || 2,
        answers: Array(n || 2).fill(3), points: Array(n || 2).fill(2) };
      const st = Array.from({ length: n ? 2 : 14 }, (_, i) => ({
        id: '명단' + (i + 1), org_id: first.org_id, class_id: first.class_id, grade: '고2',
        name: !n && [2, 3].includes(i) ? '동명' : '비공개학생' + (i + 1), parent_contact: '010-0000-9999',
      }));
      const results = {};
      for (const x of [first, next]) {
        const data = results[x.id] = {};
        st.forEach((s, i) => {
          const answers = Array(x.n).fill(0);
          data[s.id] = { id: x.id + '-' + s.id, roster_id: s.id, answers, score: 100, wrong: [] };
        });
      }
      const a = results[first.id], b = results[next.id];
      if (n) {
        for (const row of [a, b]) {
          row[st[0].id].answers[n - 1] = 3;
          row[st[1].id].answers.fill(3); row[st[1].id].answers[n - 1] = 2;
        }
      } else {
        // 1번은 원문 2번만, 6번은 원문 9번만 연이어 틀립니다. 2번은 맞혔고 5번은 미제출입니다.
        b[st[0].id].answers = [0, 3];
        b[st[1].id].answers = [3, 3];
        delete b[st[4].id];
        a[st[5].id].answers[1] = 3;
        b[st[6].id].answers = [0];
        a[st[7].id].class_id = '다른 반';
        b[st[8].id].exam_id = '다른 시험';
        b[st[9].id].roster_id = '다른 학생';
        a[st[10].id].answers[0] = false;
        a[st[11].id].org_id = '다른 학원';
        b[st[12].id].id = b[st[13].id].id;
        if (single) { delete b[st[0].id]; delete b[st[5].id]; }
      }
      window.sample = { st, first, next, results, a, b };
      document.querySelector('#app').innerHTML = followupHtml();
      wireFollowup(st, { exams: [first, next], results }, [first, next]);
      document.querySelector('#acfollow').open = true;
    }, { n, single });
    await page.click('#aco-original');
    await confirm(n ? Array.from({ length: n }, (_, i) => i + 1).join(', ') : '2, 9');
  };
  const sent = async () => {
    const start = await page.evaluate(() => window.calls.length);
    await clip.evaluate(button => { button.click(); button.click(); });
    await page.waitForFunction(n => window.calls.length === n + 1, start);
    return page.evaluate(() => window.calls.at(-1));
  };
  const packet = (numbers, personal) => ({ mode: 'class', questions: numbers.map(number => ({ number })), personalFirst: true, personal });

  const original = [2, 9], plan = [{ seat: 1, numbers: [2] }, { seat: 6, numbers: [9] }];
  await start();
  await confirm(Array.from({ length: 20 }, (_, i) => i + 1).join(', '));
  assert.deepEqual(asks, []);
  const demo = await sent();
  assert.deepEqual(demo.questions.map(q => q.number), Array.from({ length: 15 }, (_, i) => i + 6));
  assert.deepEqual(demo.personal.map(p => [p.seat, p.numbers.length]), [[2, 5], [4, 6], [6, 12], [8, 6]]);
  await page.selectOption('#acf-first', { index: 1 });
  assert.equal(await page.evaluate(() => window.valid()), false);
  assert.equal(await clip.count(), 0);
  await fixture();
  assert.match(await page.innerText('.aco-clip-panel'), /배부 번호.*학생 번호/);
  assert.match(await page.innerText('#aco-clip-count'), /원문 2문항.*2명 배부/);
  assert.deepEqual(await sent(), packet(original, plan));
  await check.uncheck();
  assert.equal(await page.evaluate(() => window.valid()), false);
  assert.equal(await clip.count(), 0);
  await fixture(0, true);
  assert.equal(await clip.count(), 0);
  assert.ok(await page.isVisible('#aco-print'), '복습지와 원문 보강 명단 구분');
  await fixture(25);
  assert.ok(await clip.isEnabled());
  assert.equal(await page.locator('.aco-clip-panel input').count(), 0);
  assert.equal((await sent()).questions.length, 25);

  // 기존 입력 화면의 오름차순 검증과 별도로, 재시험 순서가 달라진 대조 결과도 개인별 원문 순서로 전달합니다.
  await fixture(3);
  await page.evaluate(async () => {
    const { wireOriginalClip } = await import('/js/views/academy-original-clip.js');
    const { compareOriginal } = await import('/js/lib/academy-original.js');
    const { first, next, st, results, a, b } = window.sample;
    a[st[0].id].answers = b[st[0].id].answers = [0, 0, 0];
    a[st[1].id].answers = [0, 3, 0]; b[st[1].id].answers = [0, 0, 3];
    const pairs = [3, 1, 2].map((q, i) => ({ q, no: i + 1, answer: 3 }));
    const rows = compareOriginal(st, results, first, next, pairs);
    document.querySelector('.aco-clip-panel').remove();
    wireOriginalClip({ first, next, st, results, rows, pairs, anchor: document.querySelector('.aco-output'),
      current: () => true, fresh: () => true });
  });
  const mixed = await sent();
  assert.deepEqual(mixed, packet([1, 2, 3], [{ seat: 1, numbers: [1, 2, 3] }, { seat: 2, numbers: [1, 3] }]));
  assert.equal(await page.evaluate(async o => {
    const { printSettings } = await import('/js/lib/clip-personal.js');
    const view = document.createElement('div');
    printSettings(view, new Map(o.questions.map(q => [q.number, []])), o.personal, () => {}, o.personalFirst);
    return view.querySelector('#clip-kind')?.value;
  }, mixed), 'personal');

  await fixture(100);
  const all = page.locator('.aco-clip-panel input');
  assert.equal(await all.count(), 100);
  assert.equal(await page.locator('.aco-clip-panel input:checked').count(), 0);
  assert.ok(await clip.isDisabled());
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      assert.deepEqual(await page.locator('.aco-clip-panel').evaluate(el => [el, ...el.querySelectorAll('*')]
        .filter(x => x.clientWidth > 2 && x.scrollWidth > x.clientWidth + 2).map(x => x.id || x.tagName)), [], width + 'px');
    }
  }
  // 먼저 고른 맨 끝 번호도 원문 순서대로 들어갑니다. 그 문제만 틀린 학생은 해당 문항을 빼면 빠집니다.
  await all.last().check();
  assert.deepEqual(await sent(), packet([100], [{ seat: 2, numbers: [100] }]));
  await all.first().check();
  assert.equal(await page.evaluate(() => window.valid()), false);
  assert.deepEqual(await sent(), packet([1, 100], [{ seat: 1, numbers: [1] }, { seat: 2, numbers: [100] }]));
  await all.last().uncheck();
  assert.deepEqual(await sent(), packet([1], [{ seat: 1, numbers: [1] }]));
  await all.evaluateAll(items => items.slice(1, 25).forEach(el => el.click()));
  assert.ok(await all.last().isDisabled());
  assert.equal((await sent()).questions.length, 25);
  await page.click('#aco-clip-clear');
  assert.ok(await clip.isDisabled());
  assert.ok(await all.last().isEnabled());

  for (const change of ['학생 순서', '원답', '재시험 답', '시험 설정', '동명이인', '선택', '탭', '번호 대조', '계정', '삭제']) {
    await fixture();
    assert.deepEqual(await sent(), packet(original, plan));
    assert.ok(await page.evaluate(() => window.valid()));
    const valid = await page.evaluate(change => {
      const { st, next, a, b } = window.sample;
      if (change === '학생 순서') st.reverse();
      if (change === '원답') a[st[0].id].answers[1] = 4;
      if (change === '재시험 답') b[st[0].id].answers[0] = 4;
      if (change === '시험 설정') next.tags = ['문법', '문법'];
      if (change === '동명이인') st[0].name = st[5].name;
      if (change === '선택') document.querySelector('#acfollow').open = false;
      if (change === '탭') document.querySelector('#aco-type').click();
      if (change === '번호 대조') document.querySelector('#aco-source').value = '3, 9';
      if (change === '계정' || change === '삭제') dispatchEvent(new Event(change === '계정' ? 'md-user' : 'md-wipe'));
      return window.valid();
    }, change);
    assert.equal(valid, false, change);
  }
  await start('대기');
  await fixture();
  const held = new Promise(r => { pending = r; });
  await clip.click();
  await held;
  await mapping.fill('2, 8');
  release();
  await page.waitForFunction(() => window.loaded);
  assert.deepEqual(await page.evaluate(() => window.calls), []);
  await start('오류');
  await fixture();
  await clip.click();
  await page.getByText(/편집기를 열지 못했습니다/).waitFor();
  await page.click('#aco-print');
  await page.waitForFunction(() => window.printed === 1);
  assert.ok(await page.locator('.aco-paper').count());
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));

  // 공용 편집기와 가상 원문을 연결합니다. 인쇄물에는 배부 번호와 원문 번호만 남습니다.
  await start('실제');
  await fixture();
  const pdfPage = await browser.newPage(options);
  await pdfPage.setContent('<!doctype html><meta charset="utf-8"><p>2 + 7 = □</p>');
  const pdf = await pdfPage.pdf({ format: 'A5' });
  await pdfPage.close();
  await page.setViewportSize({ width: 360, height: 780 });
  await clip.click();
  await page.waitForSelector('#clip-sheet[open]');
  assert.deepEqual(await page.locator('#clip-question option').evaluateAll(opts => opts.map(o => +o.value)), original);
  await page.setInputFiles('#clip-file', { name: '연습원문.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.waitForSelector('#clip-page');
  for (const n of original) {
    await page.waitForFunction(n => Number(document.querySelector('#clip-question').value) === n, n);
    await page.click('#clip-whole');
    await page.click('#clip-add');
  }
  await page.click('#clip-review');
  await page.waitForSelector('#clip-kind');
  assert.equal(await page.inputValue('#clip-kind'), 'personal');
  assert.equal(await page.inputValue('#clip-scope'), 'batch');
  assert.equal(await page.evaluate(() => window.printed), 0);
  await page.click('#clip-print');
  await page.emulateMedia({ media: 'print' });
  const paper = page.locator('#clip-print-root');
  assert.equal(await page.isVisible('#aco-report'), false);
  assert.equal(await page.locator('.aco-paper').count(), 0);
  const issued = await paper.locator('.clip-print-page').evaluateAll(pages => pages.map(el => [
    +el.querySelector('.clip-print-seat').textContent.match(/\d+/)[0],
    +el.querySelector('.clip-print-number b').textContent.match(/\d+/)[0],
  ]));
  assert.deepEqual(issued.filter((r, i) => i === 0 || r[0] !== issued[i - 1][0]), [[1, 2], [6, 9]]);
  assert.doesNotMatch(await paper.innerText(), /점수|정답|학원|명단|국어|이름|비공개|동명|010-|9999/);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  await page.click('#clip-close');
  await page.click('#clip-end');
  await page.waitForSelector('#clip-sheet', { state: 'detached' });
  assert.ok(await clip.evaluate(el => el === document.activeElement));
  assert.equal(await mapping.inputValue(), '2, 9');
  assert.ok(await check.isChecked());
  await clip.click();
  await page.waitForSelector('#clip-sheet[open]');
  await check.evaluate(el => el.click());
  await page.waitForSelector('#clip-sheet', { state: 'detached' });
  assert.equal(await clip.count(), 0);
  assert.deepEqual(errors, []);
  console.log('원문 재오답 복습지 · 번호 대조, 보류·누락 제외, 25개 선택, 전환·중단, 320~1280px, 개인별 인쇄 통과');
} finally { await browser.close(); }
