// 합성 오답만 사용합니다. 로그인·계정 동기화·외부 요청 없이 첫 복습과 다음 방문을 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const record = (id, subject, n = 1, date = '2026-12-30') => ({
  id, subject, date, type: 'suneung', title: subject + ' 모의고사', score: 80, max: 100, total: 45,
  wrong: Array.from({ length: n }, (_, i) => ({ q: i + 1, a: '1', k: '4' })),
});
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 760 }, reducedMotion: 'reduce', hasTouch: true, serviceWorkers: 'block', timezoneId: 'Asia/Seoul' });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== 'http://localhost') return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    return file.startsWith(root) ? r.fulfill({ path: file }).catch(() => r.fulfill({ status: 404, body: '' })) : r.abort();
  });
  await p.clock.setFixedTime(new Date('2026-12-31T03:00:00Z'));
  await p.goto('http://localhost/#notes');
  await p.waitForSelector('body[data-view=notes]');
  const read = k => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k);
  const seed = (data, view = 'notes') => p.evaluate(async ({ data, view }) => {
    const { store } = await import('/js/core/store.js'), { go } = await import('/js/core/router.js');
    for (const [key, value] of Object.entries({ records: [], notes: {}, noteF: null, 'st.reviewLog': [], photoNotes: [], ...data })) store.set(key, value);
    go(view);
  }, { data, view });

  // 채점 당일에는 복습을 마쳤다고 하지 않고 가장 이른 날짜의 건수를 안내합니다.
  const first = record('a', '국어', 3, '2026-12-31'), filter = { st: 'due', s: '전체', u: '전체' };
  await seed({ records: [first], notes: { 'a:3': { due: '2027-01-03' } }, noteF: filter });
  const plan = p.locator('.note-next');
  assert.match(await plan.innerText(), /2027\. 1\. 1\. \(내일\)/);
  assert.match(await plan.innerText(), /국어 2문항/);
  assert.equal(await p.locator('[data-s]').count(), 0);
  await p.tap('[data-next=open]');
  assert.equal(await p.locator('.note:focus').getAttribute('data-id'), 'a:1');
  assert.deepEqual(await read('noteF'), filter);
  await p.keyboard.press('Space');
  assert.deepEqual(await read('st.reviewLog'), []);

  // 홈에서 직접 연 복습은 다른 시험에서 저장한 필터를 읽거나 바꾸지 않습니다.
  const saved = { st: 'done', r: 'b', s: '수학', u: '기하' };
  const records = [record('a', '국어', 32), record('b', '수학'), record('c', '영어')];
  const notes = Object.fromEntries(first.wrong.map(w => ['a:' + w.q, { unit: '단원 ' + w.q, tags: ['계산 실수'] }]));
  for (let q = 4; q <= 32; q++) notes['a:' + q] = { unit: '단원 ' + q, tags: ['개념 부족'] };
  await seed({ records, notes, noteF: saved }, 'home');
  await p.tap('#review-today');
  await p.waitForSelector('.note');
  assert.equal(await p.locator('.note').count(), 30);
  const firstAnswer = await p.locator('.note [data-try]').first().boundingBox();
  assert.ok(firstAnswer.y + firstAnswer.height < 680, '32개 단원 아래에서도 첫 문항이 바로 보입니다.');
  await p.click('#nmore');
  assert.equal(await p.locator('.note').count(), 34);
  assert.equal(await p.locator('.note:focus').getAttribute('data-id'), 'a:31');
  await p.keyboard.press('Space');
  assert.deepEqual(await read('st.reviewLog'), []);
  await p.click('[data-s="국어"]');
  await p.selectOption('[data-filter=t]', '계산 실수');
  assert.equal(await p.locator('.note').count(), 3);
  await p.selectOption('[data-filter=u]', '단원 1');
  assert.equal(await p.locator('.note').count(), 1);
  assert.deepEqual(await read('noteF'), saved);

  // 상태와 과목별로 고른 버튼이 한 개이고, 실제 선택과 접근성 트리가 일치해야 합니다.
  const checkPicked = async (selector, count) => {
    const states = await p.locator(selector).evaluateAll(nodes => nodes.map(b => [b.classList.contains('on'), b.getAttribute('aria-pressed')]));
    assert.equal(states.length, count);
    assert.equal(states.filter(([on]) => on).length, 1);
    for (const [on, pressed] of states) assert.equal(pressed, String(on));
  };
  await checkPicked('[data-st]', 3);
  await checkPicked('[data-s]', 4);
  for (const [label, value] of [['단원', '단원 1'], ['유형', '계산 실수']]) {
    assert.equal(await p.getByRole('combobox', { name: label, exact: true }).inputValue(), value);
  }
  await seed({ records: [...records, record('d', '한국사')], notes });
  const subjects = p.getByRole('combobox', { name: '과목', exact: true });
  await subjects.selectOption('한국사');
  assert.equal(await subjects.inputValue(), '한국사');
  assert.equal(await subjects.evaluate(el => el === document.activeElement), true);
  assert.equal(await p.locator('.note').count(), 1);
  assert.equal(await p.locator('.note').getAttribute('data-id'), 'd:1');

  // 필터 밖 문항이 남으면 오늘 풀 수 있는 목록으로 이어집니다.
  await seed({ records: [first, record('b', '수학')], noteF: { st: 'due', r: 'a' } });
  assert.match(await plan.innerText(), /오늘 복습 1문항/);
  await p.click('[data-next=today]');
  assert.equal(await p.locator('.note:focus').getAttribute('data-id'), 'b:1');
  await p.click('[data-try="2"]');
  assert.equal(await p.innerText('[data-st=due]'), '오늘 복습 0');
  assert.equal(await p.innerText('.note .due'), '1일 뒤');
  await p.click('.note .res button');
  await plan.waitFor();
  await p.locator('.toast button').press('Enter');
  assert.deepEqual(await read('st.reviewLog'), []);
  await p.click('[data-try="4"]');
  await p.waitForSelector('.note-next:focus');
  assert.match(await plan.innerText(), /오답 4문항/);
  assert.deepEqual(await read('noteF'), { st: 'due', r: 'a' });

  // 확대·모바일·태블릿·데스크톱에서 사진과 정리하기 버튼이 겹치지 않습니다.
  await seed({ records: [record('x', '국어')] });
  for (const width of [195, 240, 280, 320, 360, 768, 1280]) {
    await p.setViewportSize({ width, height: 760 });
    assert.ok(await p.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect(), a = box('.note .shot label'), b = box('.note summary');
      return document.documentElement.scrollWidth <= innerWidth && (a.right <= b.left || a.bottom <= b.top);
    }), '단추 겹침 또는 가로 넘침 ' + width);
  }
  const photo = { id: 'p', date: '2026-12-30', due: '2026-12-31', subject: '수학', title: '가상 문제', k: '3', mc: true, ai: '풀이', status: 'open', tries: 0 };
  await seed({ photoNotes: [photo] });
  await checkPicked('[data-st]', 4);
  await p.click('[data-next=photo]');
  await checkPicked('[data-st]', 4);
  await p.waitForSelector('[data-pid=p] [data-try="3"]');
  assert.deepEqual(await read('photoNotes'), [photo]);
  assert.deepEqual(errors, []);
  console.log('STUDY GROWTH OK · next review, saved filters, 34 questions, retry, undo, focus, 7 widths, photo');
} finally { await browser.close(); }
