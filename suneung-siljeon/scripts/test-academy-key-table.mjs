// 교재 정답표는 합성 시험에서만 확인합니다. 클립보드·계정·서버에 접근하지 않습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(6500);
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
  await page.goto(base + '/?demo=book#acdemo');
  await page.locator('#acbk').waitFor();
  const draw = async (mode = 'new') => {
    await page.evaluate(async mode => {
      const { examEdit } = await import('/js/views/academy-exam.js');
      const org = { id: 'o' }, cls = { id: 'c', org_id: 'o' };
      const old = { id: 'e', org_id: 'o', class_id: 'c', n: 4, choices: 4, title: '이전 시험',
        exam_date: '2026-06-01', subject: '영어', answers: [4, 3, 2, 1], points: [1, 2, 3, 4], tags: Array(4).fill('문법') };
      window.saved = [];
      const io = { async saveExam(data) {
        window.saved.push(structuredClone(data));
        document.querySelector('#app').replaceChildren();
        return { ...data, id: 'new' };
      } };
      examEdit({ org, cls, previous: mode === 'new' ? [] : [old],
        from: mode === 'next' ? old : null, exam: mode === 'edit' ? old : null, back() {} }, io);
    }, mode);
  };
  const field = key => page.locator('#acx [name=' + key + ']');
  const snapshot = () => page.locator('#acx').evaluate(f =>
    Object.fromEntries(['n', 'k', 't', 's', 'd', 'a', 'p', 'tg'].map(k => [k, f.elements[k].value])));
  const pasteAnswer = text => field('a').evaluate((input, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    const allowed = input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    if (allowed) {
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return allowed;
  }, text);
  const yes = page.locator('.dlg [data-a="1"]'), no = page.locator('.dlg [data-a="0"]');
  const saved = () => page.evaluate(() => window.saved);
  const raw = field('keyRows'), info = page.locator('#ackey-info'), preview = page.locator('#ackey-rows');
  const apply = page.locator('#ackey-apply'), panel = page.locator('#ackeytab'), submit = page.locator('#acx button.pri');
  const rows = '1\t③\t2\t독해\n2\t⑤\t3\t어법\n3\t②\t5\t독해';
  const header = '문항 번호\t정답\t배점\t문항 유형\n';
  const check = page.locator('#actpl-checked');
  await draw('edit');
  assert.equal(await panel.count(), 0);
  await draw();
  await field('n').fill('4');
  for (const text of ['3524', '③\n⑤\n②\n④', '3\t5\t2\t4', '정답\t③\t⑤\t②\t④',
    '1. ③ 2. ⑤ 3. ② 4. ④', '1번 ③\t2번 ⑤\t3번 ②\t4번 ④', '번호\t정답\n1\t③\n2\t⑤\n3\t②\n4\t④',
    '1\t2\t3\t4\n③\t⑤\t②\t④', '번호\t1\t2\t3\t4\n정답\t③\t⑤\t②\t④']) {
    assert.equal(await pasteAnswer(text), true, text);
    assert.match(await page.innerText('#acxa'), /3 5 2 4/, text);
    assert.equal(await raw.inputValue(), '');
  }

  await draw();
  await field('t').fill('3단원 형성평가');
  await field('s').fill('영어');
  await field('d').fill('2027-01-04');
  const initial = await snapshot();
  assert.equal(await pasteAnswer('1\t3\t2\t1\n2\t5\t3\t2\n3\t2\t5\t1'), false);
  assert.match(await info.innerText(), /총 10점 · 유형 지정 3문항/);
  assert.deepEqual(await snapshot(), initial);
  await page.click('#ackey-clear');
  await field('a').evaluate((el, text) => { el.value = text; }, rows);
  await submit.click();
  assert.match(await info.innerText(), /정답 칸에 표/);
  assert.deepEqual(await saved(), []);
  await field('a').fill('');
  assert.equal(await field('a').evaluate((el, text) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData('text/plain', text);
    return el.dispatchEvent(new DragEvent('drop', { dataTransfer, cancelable: true, bubbles: true }));
  }, header + rows), false);
  assert.equal(await raw.inputValue(), header + rows);
  await page.click('#ackey-clear');
  assert.equal(await pasteAnswer(rows), false);
  assert.deepEqual(await snapshot(), initial);
  assert.equal(await raw.inputValue(), rows);
  assert.equal(await preview.locator('tbody tr').count(), 3);
  assert.match(await info.innerText(), /3문항 · 총 10점 · 유형 지정 3문항/);
  assert.equal(await pasteAnswer(header + rows), false);
  assert.equal(await raw.inputValue(), rows, '붙여 넣은 표도 임의로 덮어쓰지 않습니다.');
  await panel.locator('summary').click();
  await submit.click();
  assert.deepEqual(await saved(), []);
  assert.equal(await raw.evaluate(el => document.activeElement === el), true);
  await apply.click();
  assert.equal(await raw.inputValue(), '');
  assert.equal(await preview.innerText(), '');
  assert.deepEqual(await snapshot(), { ...initial, n: '3', a: '352', p: '2,3,5', tg: '독해: 1, 3\n어법: 2' });
  assert.match(await page.innerText('#acxa'), /3 5 2/);
  assert.match(await page.innerText('#acxp'), /10점/);
  assert.deepEqual(await saved(), []);
  await field('n').fill('2');
  assert.match(await page.innerText('#actpl-review'), /3번 유형/);
  await submit.click();
  assert.deepEqual(await saved(), []);
  await check.check();
  await field('a').fill('353');
  assert.equal(await check.isChecked(), false);
  await field('n').fill('3');
  await field('k').selectOption('4');
  assert.ok(await check.isVisible());
  await field('k').selectOption('5');
  await submit.click();
  assert.deepEqual(await saved(), [{ org_id: 'o', class_id: 'c', title: '3단원 형성평가', exam_date: '2027-01-04',
    subject: '영어', n: 3, choices: 5, answers: [3, 5, 3], points: [2, 3, 5], tags: ['독해', '어법', '독해'] }]);

  await draw('next');
  await field('a').fill('4321');
  await field('tg').fill('기존 유형: 1, 3');
  const original = await snapshot();
  assert.equal(await pasteAnswer((header + rows).replaceAll('\n', '\r\n')), false);
  assert.match(await info.innerText(), /3행.*1부터 4/);
  assert.ok(await apply.isDisabled());
  await field('k').selectOption('5');
  assert.ok(await apply.isEnabled());
  await apply.click();
  assert.match(await page.innerText('#askm'), /문항 수·정답·배점·문항 유형/);
  assert.equal(await no.evaluate(b => document.activeElement === b), true);
  await no.click();
  assert.deepEqual(await snapshot(), { ...original, k: '5' });
  await apply.click();
  await field('tg').evaluate(el => { el.value = '바뀐 유형: 2'; });
  await yes.click();
  assert.equal((await snapshot()).tg, '바뀐 유형: 2');
  assert.match(await info.innerText(), /확인하는 동안/);
  await apply.click();
  await yes.click();
  assert.deepEqual(await snapshot(), { ...original, n: '3', k: '5', a: '352', p: '2,3,5', tg: '독해: 1, 3\n어법: 2' });
  await page.click('#actpl > summary');
  await page.click('#actpl-apply');
  await yes.click();
  assert.equal(await field('a').inputValue(), '352');
  assert.ok(await check.isVisible());
  assert.deepEqual(await saved(), []);

  await draw();
  await panel.locator('summary').click();
  const empty = await snapshot();
  const hundred = Array.from({ length: 100 }, (_, i) =>
    [i + 1, (i % 5) + 1, 1, i % 2 ? '가'.repeat(30) : '<b>빈칸</b>'].join('\t')).join('\n');
  for (const [invalid, error] of [[header, /머리글/], ['번호\t배점\t정답\t유형\n' + rows, /1행/],
    ['1\t3\t2', /1행/], ['1\t3\t2\t가\t나', /1행/], [rows.replace('2\t⑤', '1\t⑤'), /2행.*두 번/],
    [rows.replace('2\t⑤', '3\t⑤'), /2행.*2번/], ['1\t12\t3\t나', /정답/],
    ['1\t1\t0\t가', /배점/], ['1\t①\t\t독해', /배점/], ['1\t①\t=2+3\t가', /배점/],
    ['1\t①\t3\t' + '가'.repeat(31), /유형/], ['1\t3\t4\tA:B', /유형/],
    [hundred + '\n101\t2\t3\t나', /100문항/]]) {
    await raw.fill(invalid);
    assert.match(await info.innerText(), error, invalid.slice(0, 44));
    assert.equal(await preview.isVisible(), false);
    assert.ok(await apply.isDisabled());
    assert.deepEqual(await snapshot(), empty);
  }
  await raw.fill('1번\t３\t2.5\t\n2번\t④\t0.5\t빈칸 추론');
  assert.match(await info.innerText(), /총 3점 · 유형 지정 1문항/);
  await raw.evaluate(el => { el.value = '1\t③\t5\t독해'; });
  await apply.click();
  assert.deepEqual(await snapshot(), empty, '보지 못한 새 표는 바로 적용하지 않습니다.');
  assert.equal(await preview.locator('tbody tr').count(), 1);
  await page.click('#ackey-clear');
  assert.equal(await raw.inputValue(), '');
  await raw.fill(hundred);
  assert.equal(await preview.locator('b').count(), 0);
  assert.equal(await preview.locator('tbody tr').count(), 100);
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll(
        'html,#acx,#ackeytab,#ackey-info,#ackey-act,#ackey-rows,#ackey-rows :is(table,th,td)'))
        .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.tagName)), [], width + 'px');
    }
  }
  await apply.click();
  assert.equal((await snapshot()).n, '100');
  assert.equal((await snapshot()).a, '12345'.repeat(20));
  assert.match((await snapshot()).tg, /<b>빈칸<\/b>: 1, 3/);
  assert.deepEqual(await saved(), []);
  assert.deepEqual(errors, []);
  console.log('교재 정답표 · 가로·세로 정답 유지, 표 오류·덮어쓰기·변경 확인, 이전 시험과 교차, 합성 저장, 1~100문항, 320~1280px 통과');
} finally { await browser.close(); }
