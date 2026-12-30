// 재시험 초안과 같은 순서로 원문 번호만 편집기에 전달합니다. 가상 반과 브라우저에서 만든 PDF만 씁니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
const options = { offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' };
const stub = 'window.loadedClip = true; export function openClipSheet(o){ window.valid = o.current; window.opens.push({ keys: Object.keys(o).sort(), mode:o.mode, questions:o.questions, personal:o.personal, live:o.current() }); return () => window.closedSheets++; }';
try {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(9000);
  const errors = [];
  let mode = 'mock', release, pending, requests = 0, round = 0;
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'https://cdn.jsdelivr.net' && route.request().resourceType() === 'stylesheet')
      return route.fulfill({ contentType: 'text/css', body: '' });
    if (url.origin !== base || route.request().method() !== 'GET' || url.pathname.startsWith('/api/')) {
      errors.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    if (url.pathname === '/js/lib/clip-sheet.js') {
      requests++;
      if (mode === 'fail') return route.abort();
      if (mode === 'hold') await new Promise(resolve => { release = resolve; pending(); });
      if (mode !== 'real') return route.fulfill({ contentType: 'text/javascript', body: stub });
    }
    const file = path.resolve(root, url.pathname === '/' ? 'index.html' : '.' + url.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.addInitScript(() => {
    window.opens = []; window.closedSheets = 0; window.saved = []; window.prints = 0;
    window.print = () => window.prints++;
  });
  const clip = page.locator('#acrd-clip'), numbers = page.locator('#acrd-numbers');
  const open = async (type = 'mock') => {
    mode = type;
    const before = requests;
    await page.goto(base + '/?demo=retake&check=' + (++round) + '#acdemo');
    await page.waitForSelector('#acrd[open] #acrd-top');
    assert.equal(await clip.count(), 0);
    await page.click('#acrd-top');
    await page.click('#acrd-preview');
    await clip.waitFor();
    assert.equal(requests, before, '클릭 전에는 PDF 편집기를 불러오지 않습니다.');
  };
  const draw = async (n, picked) => {
    await page.evaluate(async n => {
      const { mountRetestDraft } = await import('/js/views/academy-retest-draft.js');
      const app = document.querySelector('#app');
      app.innerHTML = '<div id="anchor"></div>';
      const org = { id: 'o', name: '비공개 학원' }, cls = { id: 'c', org_id: 'o', name: '학원 반' };
      const st = [{ id: 's', org_id: org.id, class_id: cls.id, name: '가상 학생', parent_contact: '010-0000-1234' }];
      const exam = { org_id: 'o', class_id: 'c', id: 'x', title: '비공개 교재', subject: '국어',
        exam_date: '2026-11-02', n, choices: 5, tags: Array(n).fill('개인 유형'),
        answers: Array.from({ length: n }, (_, i) => (i % 5) + 1), points: Array(n).fill(3) };
      const io = { exams: async () => [exam], saveExam: async row => {
        window.saved.push(structuredClone(row)); return { ...row, id: 'new' };
      } };
      window.saved = [];
      mountRetestDraft({ anchor: document.querySelector('#anchor'), st, org, cls, exams: [exam],
        loaded: { x: [{ roster_id: 's', answers: Array(n).fill(0) }] }, current: () => true, open() {} }, io);
    }, n);
    await page.click('#acrd > summary');
    await page.waitForSelector('#acrd-list input');
    await page.locator('#acrd-list').evaluate((el, qs) => {
      for (const q of qs) el.querySelector('input[value="' + q + '"]').click();
    }, picked);
    await page.click('#acrd-preview');
    await numbers.waitFor();
  };
  const order = () => page.locator('#acrd-review tbody tr').evaluateAll(rows => rows.map(r => parseInt(r.cells[1].textContent)));
  const printNumbers = async expected => {
    const before = await page.evaluate(() => window.prints);
    await numbers.click();
    await page.waitForFunction(b => window.prints === b + 1, before);
    const pairs = await page.locator('.acrd-paper tbody tr').evaluateAll(rows =>
      rows.map(r => Array.from(r.cells, c => +c.textContent)));
    assert.deepEqual(pairs, expected.map((q, i) => [i + 1, q]));
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  };
  const expectClip = async (expected, personal = [{ seat: 1, numbers: expected }]) => {
    const before = await page.evaluate(() => window.opens.length);
    await clip.evaluate(b => { b.click(); b.click(); });
    await page.waitForFunction(n => window.opens.length === n + 1, before);
    assert.deepEqual(await page.evaluate(() => window.opens.at(-1)), {
      keys: ['current', 'mode', 'personal', 'questions'], mode: 'class', personal, questions: expected.map(number => ({ number })), live: true,
    });
  };
  await open();
  await page.evaluate(async () => {
    const { wireAcademyClip } = await import('/js/views/academy-clip.js');
    for (const numbers of [[], [4, 4], [7, 5], [1, 2.5], [0], [101]]) {
      const box = document.createElement('div');
      box.innerHTML = '<button></button><p></p>';
      wireAcademyClip(box.firstElementChild, numbers, () => true);
      if (box.querySelector('#acrd-clip')) throw Error('유효하지 않은 번호 ' + numbers);
    }
  });
  const sample = await order();
  assert.equal(sample.length, 5);
  assert.deepEqual(sample, [...sample].sort((a, b) => a - b));
  const recipients = await page.evaluate(async qs => {
    const { demoClass } = await import('/js/domain/academy-demo.js');
    const { roster, data } = demoClass(), exam = data.exams[0];
    return roster.flatMap((s, i) => {
      const row = data.results[exam.id][s.id];
      const numbers = qs.filter(q => row && row.answers[q - 1] !== exam.answers[q - 1]);
      return numbers.length ? [{ seat: i + 1, numbers }] : [];
    });
  }, sample);
  assert.ok(recipients.length > 1);
  await expectClip(sample, recipients);
  assert.equal(await page.locator('#acrd-save,#acrd-confirm,#acrd-title').count(), 0);
  await page.locator('#acrd-list input:checked').first().uncheck();
  assert.equal(await clip.count(), 0);
  assert.equal(await page.evaluate(() => window.valid()), false);
  assert.equal(await page.evaluate(() => window.closedSheets), 1);
  await page.click('#acrd-preview');
  await printNumbers(await order());
  for (const n of [1, 25, 26, 100]) {
    const all = Array.from({ length: n }, (_, i) => i + 1);
    await draw(n, [...all].reverse());
    assert.deepEqual(await order(), all);
    if (n <= 25) await expectClip(all);
    else {
      assert.equal(await clip.count(), 0);
      assert.match(await page.innerText('#acrd-review'), /25문항/);
    }
    await printNumbers(all);
  }
  await draw(10, [10, 5, 7]);
  await page.fill('#acrd-title', '개인 재시험 이름');
  await page.check('#acrd-confirm');
  await expectClip([5, 7, 10]);
  assert.equal(await page.isChecked('#acrd-confirm'), true);
  assert.equal(await page.inputValue('#acrd-title'), '개인 재시험 이름');
  assert.deepEqual(await page.evaluate(() => window.saved), []);
  await page.click('#acrd-save');
  await page.waitForSelector('#acrd-open');
  assert.deepEqual(await page.evaluate(() => window.saved.map(row => row.answers)), [[5, 2, 5]]);
  assert.ok(await clip.isEnabled());
  await expectClip([5, 7, 10]);
  await printNumbers([5, 7, 10]);
  assert.equal(await page.evaluate(() => window.saved.length), 1);

  for (const action of ['선택', '시험', '계정', '화면']) {
    await open('hold');
    const held = new Promise(resolve => { pending = resolve; });
    await clip.click();
    await held;
    if (action === '선택') await page.locator('#acrd-list input:checked').first().uncheck();
    if (action === '시험') await page.selectOption('#acrd-source', '1');
    if (action === '계정') await page.evaluate(() => window.dispatchEvent(new Event('md-user')));
    if (action === '화면') await page.click('[data-demotab=parent]');
    release();
    await page.waitForFunction(() => window.loadedClip);
    assert.deepEqual(await page.evaluate(() => window.opens), [], '불러오는 중 변경 · ' + action);
  }

  await open('fail');
  await draw(6, [2, 6]);
  await page.fill('#acrd-title', '가상 재시험');
  await page.check('#acrd-confirm');
  await clip.click();
  await page.waitForFunction(() => document.querySelector('#acrd-clip-note')?.textContent.includes('열지 못했습니다'));
  await printNumbers([2, 6]);
  await page.click('#acrd-save');
  await page.waitForSelector('#acrd-open');
  assert.equal(await page.evaluate(() => window.saved[0].title), '가상 재시험');

  await open('real');
  const paper = await browser.newPage(options);
  await paper.setContent('<!doctype html><meta charset=utf-8><style>h1{margin:12mm;border-bottom:2px solid #123}</style><h1>가상 시험지</h1><p>두 수의 합을 구하세요. 19 + 20</p>');
  const buffer = await paper.pdf({ format: 'A4', printBackground: true });
  await paper.close();
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 870 });
    const before = await order();
    assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('html,#acrd-review,.acrd-print-actions,#acrd-clip,#acrd-numbers,#acrd-clip-note'))
      .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.tagName)), [], width + 'px');
    await clip.click();
    await page.waitForSelector('#clip-sheet[open]');
    assert.match(await page.innerText('#clip-heading'), /재시험지/);
    assert.equal(await page.locator('#clip-question').evaluate(el => el.tagName), 'SELECT');
    assert.deepEqual(await page.locator('#clip-question option').evaluateAll(opts => opts.map(o => +o.value)), before);
    assert.equal(await page.locator('#clip-file').evaluate(el => el.files.length), 0);
    await page.setInputFiles('#clip-file', { name: '가상 원문.pdf', mimeType: 'application/pdf', buffer });
    await page.waitForSelector('#clip-page');
    assert.equal(await page.inputValue('#clip-page-no'), '1');
    assert.equal(await page.inputValue('#clip-question'), String(before[0]));
    await page.selectOption('#clip-question', String(before.at(-1)));
    assert.equal(await page.inputValue('#clip-question'), String(before.at(-1)));
    await page.click('#clip-close');
    await page.waitForSelector('#clip-sheet', { state: 'detached' });
    assert.deepEqual(await order(), before);
    assert.ok(await clip.evaluate(el => document.activeElement === el));
    assert.equal(await page.locator('#acrd-save,#acrd-confirm').count(), 0);
    if (width === 320) await printNumbers(before);
  }
  await draw(10, [9, 2]);
  await page.fill('#acrd-title', '실제 편집기 연습');
  await page.check('#acrd-confirm');
  await clip.click();
  await page.waitForSelector('#clip-sheet[open]');
  assert.deepEqual(await page.locator('#clip-question option').evaluateAll(opts => opts.map(o => +o.value)), [2, 9]);
  await page.setInputFiles('#clip-file', { name: '가상 원문.pdf', mimeType: 'application/pdf', buffer });
  await page.waitForSelector('#clip-page');
  await page.selectOption('#clip-question', '9');
  await page.click('#clip-whole');
  await page.click('#clip-add');
  await page.waitForFunction(() => document.querySelector('#clip-question').value === '2');
  assert.ok(await page.locator('#clip-review').isDisabled(), '첫 번째 문항을 담기 전에는 인쇄 보류');
  await page.click('#clip-whole');
  await page.click('#clip-add');
  await page.click('#clip-review');
  assert.equal(await page.inputValue('#clip-kind'), 'common');
  await page.click('#clip-print');
  await page.emulateMedia({ media: 'print' });
  const orderInPrint = await page.locator('#clip-print-root .clip-print-number').evaluateAll(rows =>
    rows.map(row => [row.children[0].textContent, row.children[1].textContent]));
  const starts = [];
  for (const [newNo, source] of orderInPrint) {
    if (source.endsWith(' · 계속')) assert.deepEqual([newNo, source.replace(/ · 계속$/, '')], starts.at(-1));
    else starts.push([newNo, source]);
  }
  assert.deepEqual(starts, [['1번', '원문 2번'], ['2번', '원문 9번']]);
  assert.equal(await page.locator('#acrd-review').isVisible(), false);
  assert.doesNotMatch(await page.innerText('#clip-print-root'), /개인|비공개|정답|가상|점수|학생|영어|국어|교재|학원/);
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  assert.match(pdf.toString('latin1'), /\/MediaBox\s*\[0\s+0\s+59[45]/);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.selectOption('#clip-kind', 'personal');
  assert.equal(await page.inputValue('#clip-range'), '1');
  await page.click('#clip-print');
  await page.emulateMedia({ media: 'print' });
  const lines = await page.locator('#clip-print-root .clip-print-number b').allTextContents();
  assert.deepEqual(lines.filter(line => !line.includes('계속')), ['원문 2번', '원문 9번']);
  assert.match(await page.innerText('#clip-print-root'), /배부 번호 1/);
  assert.doesNotMatch(await page.innerText('#clip-print-root'), /비공개|정답|가상|점수|학생|영어|국어|교재|학원|1234/);
  assert.equal(await page.locator('#acrd-personal').isVisible(), false);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await page.click('#clip-close');
  await page.click('#clip-end');
  await page.waitForSelector('#clip-sheet', { state: 'detached' });
  assert.equal(await page.locator('body.clip-printing, #clip-print-root').count(), 0);
  assert.equal(await page.inputValue('#acrd-title'), '실제 편집기 연습');
  assert.equal(await page.isChecked('#acrd-confirm'), true);
  assert.deepEqual(await page.evaluate(() => window.saved), []);
  await printNumbers([2, 9]);
  await clip.click();
  await page.waitForSelector('#clip-sheet[open]');
  await page.locator('#acrd-list input:checked').first().evaluate(input => input.click());
  await page.waitForSelector('#clip-sheet', { state: 'detached' });
  assert.equal(await clip.count(), 0);
  await page.click('#acrd-preview');
  assert.deepEqual(await order(), [9]);
  await clip.click();
  await page.waitForSelector('#clip-sheet[open]');
  await page.evaluate(() => window.dispatchEvent(new Event('md-user')));
  await page.waitForSelector('#clip-sheet', { state: 'detached' });
  assert.equal(await page.locator('body.clip-active,body.clip-printing').count(), 0);
  assert.deepEqual(errors, []);
  console.log('학원 재시험 PDF · 원문 순서, 최대 25문항, 저장 전후와 번호표, 로드 실패·지연 중 전환, 예시 반과 합성 PDF 320~1280px 통과');
} finally { await browser.close(); }
