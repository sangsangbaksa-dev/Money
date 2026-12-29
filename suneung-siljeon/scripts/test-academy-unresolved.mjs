// 사진 채점의 저장 직전 확인. 가상 명단과 합성 답안지만 쓰며 기기 밖으로 요청을 보내지 않습니다.
// 실행: node suneung-siljeon/scripts/test-academy-unresolved.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-background-networking'] });
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 360, height: 720 } });
  const errors = [];
  page.setDefaultTimeout(7000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => {
    const { origin, pathname } = new URL(r.request().url());
    if (origin !== base || r.request().method() !== 'GET') { errors.push('예상하지 않은 요청'); return r.abort(); }
    if (pathname === '/') return r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/css/academy.css"><main id="app"></main><nav id="tabs" hidden></nav></html>' });
    if (pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG = {}' });
    const file = path.resolve(root, '.' + pathname);
    return file.startsWith(root) ? r.fulfill({ path: file }) : r.abort();
  });
  await page.goto(base);
  await page.evaluate(async () => {
    const S = await import('/js/views/academy-sheet.js'), P = await import('/js/views/academy-paste.js');
    const exam = { id: 'practice', org_id: 'demo', n: 5, choices: 5, answers: [1, 2, 3, 4, 5], points: [2, 2, 2, 2, 2] };
    const roster = [{ id: 'a', name: '예시 가' }, { id: 'b', name: '예시 나' }];
    window.draft = () => P.draftOf(exam.id);
    window.mount = ({ rows, by = {}, shots } = {}) => {
      if (rows) P.keepDraft(exam.id, { rows: { c: '125' }, scan: rows.map(t => ({ sid: 'a', name: '예시.png', ans: '12345', ...t })) });
      window.writes = [];
      document.querySelector('#app').innerHTML = S.scanHtml(roster);
      const io = { saveResult: async r => { writes.push(r); return r; } };
      return S.wireScan({}, exam, roster, by, () => {}, { io, shots });
    };
  });

  const mount = (rows, by) => page.evaluate(arg => mount(arg), { rows, by });
  const save = () => page.locator('#acscansave').press('Enter');
  const input = page.locator('.acscan input').first();
  const dialog = page.locator('[role=dialog]');
  const notice = async () => {
    await save();
    assert.equal(await dialog.count(), 1);
    assert.equal(await page.evaluate(() => writes.length), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), '다시 검토');
    return page.textContent('#askm');
  };
  const agree = () => page.locator('.dlg [data-a="1"]').press('Enter');
  const multi = { q: 1, why: '두 개 이상' }, faint = { q: 2, why: '흐림' };

  // 겹마킹은 빈칸으로, 흐리게 읽힌 숫자는 그 값으로 남습니다. 같은 칸을 두 번 세지 않습니다.
  await mount([{ ans: '-23-5', flags: [multi, faint] }]);
  const before = await page.evaluate(() => draft());
  const msg = await notice();
  assert.match(msg, /3개.*겹마킹 1개.*흐림 1개.*미마킹 1개/);
  assert.equal(await page.locator('.toast[data-toast-key="acscan-restore"]').count(), 0);
  assert.match(msg, /2개는 빈칸으로, 1개는 읽은 답으로/);
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 0);
  assert.deepEqual(await page.evaluate(() => draft()), before);
  assert.deepEqual(await input.evaluate(e => [e === document.activeElement, e.selectionStart, e.selectionEnd]), [true, 0, 1]);
  await notice();
  await page.keyboard.press('Enter'); // 저장 버튼에서 Enter를 연달아 눌러도 저장하지 않습니다.
  assert.equal(await page.evaluate(() => writes.length), 0);
  await input.fill('13345');
  await save();
  assert.equal(await dialog.count(), 0);
  assert.deepEqual(await page.evaluate(() => writes.map(r => r.answers)), [[1, 3, 3, 4, 5]]);
  assert.deepEqual(await page.evaluate(() => draft()), { rows: { c: '125' }, scan: [] });

  // 사진에서 이미 확인한 빈칸·흐린 숫자는 다시 묻지 않습니다. 미확인 빈칸 하나만 남깁니다.
  await mount([{ ans: '-23-5', flags: [multi, faint], seen: [1, 2] }]);
  const only = await notice();
  assert.match(only, /1개는 빈칸으로/);
  assert.doesNotMatch(only, /흐림|겹마킹|읽은 답으로/);
  await agree();
  assert.deepEqual(await page.evaluate(() => writes.map(r => r.answers)), [[0, 2, 3, 0, 5]]);

  // 미배정 행은 개수에서 제외하고 기존 경고는 같은 창에서 한 번만 보여 줍니다.
  const by = { a: { answers: [4, 4, 4, 4, 4, 3] } };
  await mount([{}, { ans: '-2345', flags: [multi], other: true }, { sid: '', flags: [faint] }, { sid: 'b', ans: '-----' }], by);
  const combined = await notice();
  for (const part of ['겹마킹 1개', '다른 시험', '0점', '학생을 선택하지 않은', '중복', '이미 채점한 학생']) assert.ok(combined.includes(part), part);
  assert.doesNotMatch(combined, /흐림/);
  await agree();
  assert.equal(await dialog.count(), 0);
  assert.deepEqual(await page.evaluate(() => writes.map(r => r.roster_id)), ['a', 'a', 'b']);
  assert.deepEqual(await page.evaluate(() => writes[1].answers), [0, 2, 3, 4, 5, 3]);

  await mount([{ ans: '1234', flags: [multi] }]);
  await save();
  assert.equal(await dialog.count(), 0);
  assert.equal(await page.evaluate(() => writes.length), 0);


  // 손으로 빈칸을 입력한 경우와 아직 판독한 숫자를 확인하지 않은 경우를 구별합니다.
  await mount([{ ans: '1-345', read: [1, 2, 3, 4, 5], flags: [faint] }]);
  await save();
  assert.equal(await dialog.count(), 0);
  assert.deepEqual(await page.evaluate(() => writes.map(r => r.answers)), [[1, 0, 3, 4, 5]]);
  await mount([{ flags: [faint] }]);
  assert.match(await notice(), /1개는 읽은 답으로/);
  await page.evaluate(() => document.querySelector('#acscansave').click());
  assert.equal(await dialog.count(), 1);
  await agree();
  assert.deepEqual(await page.evaluate(() => writes.map(r => r.answers)), [[1, 2, 3, 4, 5]]);

  // 작은 화면에서 글자를 키워 경고가 길어져도 첫 문장부터 읽고 Tab으로 취소할 수 있습니다.
  await page.setViewportSize({ width: 320, height: 400 });
  const big = await page.addStyleTag({ content: '.dlgbox p{font-size:28px!important;line-height:1.6!important}' });
  await mount([{ ans: '-23-5', flags: [multi, faint], other: true }], by);
  await save();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'askm');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.a), '0');
  assert.ok(await page.evaluate(() => document.activeElement.getBoundingClientRect().bottom <= innerHeight));
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => writes.length), 0);
  await big.evaluate(e => e.remove());

  // 실제 판독기에서 겹마킹이 나온 한 줄로 돌아간 뒤 '빈칸'을 선택한 기록도 보존합니다.
  await page.setViewportSize({ width: 1100, height: 820 });
  await page.evaluate(async () => {
    const { SHEET, layout, codeBits } = await import('/js/lib/omrsheet.js');
    const c = document.createElement('canvas'), { W, H, MK, CS } = SHEET;
    c.width = 3 * W; c.height = 3 * H;
    const g = c.getContext('2d'), L = layout(5, 5), bits = codeBits('a', 'practice');
    g.scale(3, 3); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#111';
    const block = ([x, y], w) => g.fillRect(x - w / 2, y - w / 2, w, w);
    L.marks.forEach(pt => block(pt, MK));
    L.code.forEach((pt, i) => { if (bits[i]) block(pt, CS); });
    [...L.q.map((row, i) => row.b[i]), L.q[0].b[2]].forEach(([x, y]) => {
      g.beginPath(); g.ellipse(x, y, 1.85, 2.65, 0, 0, 2 * Math.PI); g.fill();
    });
    await mount({ shots: [{ name: '합성.png', pixels: () => g.getImageData(0, 0, c.width, c.height) }] });
  });
  assert.match(await notice(), /겹마킹 1개/);
  await page.click('.dlg [data-a="0"]');
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('accheck')), true);
  await page.click('[data-set="1"][data-v="0"]');
  assert.deepEqual(await page.evaluate(() => draft().scan[0].seen), [1]);
  await page.evaluate(() => mount());
  await save();
  assert.equal(await dialog.count(), 0);
  assert.deepEqual(await page.evaluate(() => writes.map(r => r.answers)), [[0, 2, 3, 4, 5]]);
  assert.deepEqual(errors, []);
  console.log('학원 사진 채점 · 미확인 표시, 취소와 복귀, 수정·재개, 기존 경고와 보존 검증 통과');
} finally { await browser.close(); }
