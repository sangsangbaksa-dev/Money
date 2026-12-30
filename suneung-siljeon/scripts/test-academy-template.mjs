// 새 시험 양식만 검사합니다. 합성 자료로 시험 저장 요청을 가로채며 실제 계정·서버에 접근하지 않습니다.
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
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== base || route.request().method() !== 'GET') return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, url.pathname === '/' ? 'index.html' : '.' + url.pathname);
    return file.startsWith(root) ? route.fulfill({ path: file }).catch(() => route.abort()) : route.abort();
  });
  await page.goto(base + '/?demo=followup#acdemo');
  await page.locator('#acf-next').waitFor();
  const draw = mode => page.evaluate(async mode => {
    const { examEdit } = await import('/js/views/academy-exam.js');
    const { templateList } = await import('/js/views/academy-template.js');
    const org = { id: 'org' }, cls = { id: 'cl', org_id: 'org' };
    const first = {
      id: 'prior-id', class_id: 'cl', org_id: 'org', title: '1주차 <i>모의고사</i>', subject: '영어',
      exam_date: '2026-10-10', n: 4, choices: 4, points: [10, 20, 30, 40], tags: ['독해', '독해', '어법', '어법'],
    };
    const other = { ...first, id: 'prev', title: '다른 과목', subject: '국어', n: 5, choices: 5, points: Array(5).fill(20), tags: [] };
    const previous = [first, other, { ...first, class_id: 'other' }, { ...first, org_id: 'other' }, { ...first, n: 200 },
      { ...first, choices: 6 }, { ...first, points: [20, 30] }, { ...first, id: 'long', title: '아주 긴 시험 제목'.repeat(6),
        tags: ['<b>확인</b>', '화법', '화법', '독해'] }];
    for (const key of ['answers', 'results', 'roster', 'pdf']) {
      Object.defineProperty(first, key, { get() { throw new Error(key + ' 접근 금지'); } });
    }
    const allowed = templateList(previous, org, cls);
    if (allowed.length !== 3) throw new Error('범위 밖의 시험이나 손상된 배점');
    if (templateList(previous, org, { ...cls, org_id: 'other' }).length) throw new Error('학원 불일치');
    window.savedItems = [];
    const io = { async saveExam(value) {
      window.savedItems.push(structuredClone(value));
      document.querySelector('#app').replaceChildren(); // 저장 뒤 실제 채점 페이지로 넘어가지 않게 합니다.
      return { ...value, id: 'new' };
    } };
    examEdit({ org, cls, previous: mode === 'empty' ? [] : previous, from: mode === 'next' ? first : null,
      exam: mode === 'edit' ? { ...other, answers: [1, 2, 3, 4, 5] } : null, back() {} }, io);
  }, mode);

  const field = key => page.locator('#acx [name=' + key + ']');
  const getForm = () => page.evaluate(() => {
    const f = document.querySelector('#acx');
    return Object.fromEntries(['t', 'd', 's', 'n', 'k', 'p', 'a', 'tg'].map(k => [k, f.elements[k].value]));
  });
  const saved = () => page.evaluate(() => window.savedItems);
  const summary = page.locator('#actpl > summary'), pick = page.locator('#actpl-source');
  const apply = page.locator('#actpl-apply'), tags = page.locator('#actpl-tags');
  const submit = page.locator('#acx button.pri'), approve = page.locator('#actpl-checked');
  const yes = page.locator('.dlg [data-a="1"]'), no = page.locator('.dlg [data-a="0"]');
  const expected = '독해: 1, 2\n어법: 3, 4';

  for (const mode of ['empty', 'edit']) {
    await draw(mode);
    assert.equal(await page.locator('#actpl').count(), 0);
  }
  await draw('next');
  assert.deepEqual(await getForm(), { t: '', d: '', s: '영어', n: '4', k: '4', p: '10,20,30,40', a: '', tg: '' });
  await summary.click();
  assert.equal(await pick.locator('option').count(), 3);
  assert.equal(await tags.isChecked(), false);
  await tags.check();
  await pick.selectOption('1');
  assert.equal(await tags.isChecked(), false);
  assert.equal(await tags.isVisible(), false);
  await pick.selectOption('2');
  assert.equal(await page.locator('#actpl-preview b').count(), 1, '유형명의 HTML은 그대로 표시');
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('html,#acx,#actpl,#actpl-preview,.actpl-check'))
      .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.tagName)), [], width + 'px');
  }
  await pick.selectOption('0');
  await tags.check();
  await apply.click();
  assert.equal((await getForm()).tg, expected);
  assert.equal((await getForm()).a, '');
  assert.equal(await approve.isVisible(), false);
  assert.deepEqual(await saved(), []);

  await draw('new');
  await field('t').fill('새 시험');
  await field('d').fill('2027-01-01');
  await field('a').fill('4321');
  await field('s').fill('국어');
  await field('p').fill('5');
  await field('tg').fill('문법: 1-3');
  const original = await getForm();
  await summary.click();
  await tags.check();
  await apply.click();
  assert.match(await page.locator('#askm').innerText(), /문항 유형/);
  assert.equal(await no.evaluate(el => el === document.activeElement), true);
  await no.click();
  assert.deepEqual(await getForm(), original);
  await apply.click();
  await page.evaluate(() => { document.querySelector('[name=tg]').value = '수정: 1-3'; });
  await yes.click();
  assert.equal((await getForm()).tg, '수정: 1-3', '확인창이 열린 사이 수정한 내용을 보존');
  await apply.click();
  await yes.click();
  assert.deepEqual(await getForm(), { t: '새 시험', d: '2027-01-01', s: '영어', n: '4', k: '4', p: '10,20,30,40', a: '4321', tg: expected });
  await field('s').fill('통합사회');
  assert.equal(await approve.isVisible(), true);
  await submit.click();
  assert.deepEqual(await saved(), []);
  await approve.check();
  await field('k').selectOption('5');
  assert.equal(await approve.isChecked(), false);
  await approve.check();
  await field('n').fill('3');
  assert.equal(await approve.isChecked(), false);
  assert.match(await page.locator('#actpl-review').innerText(), /4번 유형은 제외/);
  await field('n').fill('4');
  await approve.check();
  await page.evaluate(() => { document.querySelector('[name=tg]').value = '독해: 1-2'; });
  await submit.click();
  assert.deepEqual(await saved(), [], '입력 이벤트를 통한 갱신이 없어도 승인 무효화');
  await approve.check();
  await submit.click();
  assert.deepEqual(await saved(), [{ org_id: 'org', class_id: 'cl', title: '새 시험', subject: '통합사회', exam_date: '2027-01-01',
    n: 4, choices: 5, answers: [4, 3, 2, 1], points: [10, 20, 30, 40], tags: ['독해', '독해', '', ''] }]);

  await draw('new');
  await summary.click();
  await apply.click();
  assert.equal((await getForm()).tg, '', '명시적으로 선택한 경우에만 유형을 채웁니다.');
  assert.equal((await getForm()).a, '');
  await field('tg').fill('직접 입력: 1-3');
  await summary.click();
  await pick.selectOption('1');
  await apply.click();
  await yes.click();
  assert.equal((await getForm()).tg, '직접 입력: 1-3');
  assert.equal((await getForm()).p, '', '균등 배점은 문항 수가 달라져도 자동 배분합니다.');
  assert.equal(await approve.isVisible(), true);
  assert.deepEqual(await saved(), []);
  assert.deepEqual(errors, []);
  console.log('이전 시험 구성 통과 · 같은 반 필터, 최근 시험 자동 채움, 유형 선택, 취소/동시 수정, 변경 승인, 360·768·1280px, 합성 저장');
} finally { await browser.close(); }
