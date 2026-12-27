// 합성 채점 기록으로 같은 구간 목표의 도달 여부와 앞 문항 오답만 비교합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const browser = await chromium.launch(), errors = [];
const day = n => new Date(Date.now() - n * 864e5).toLocaleDateString('sv');
const goal = { q: 15, min: 30, ok: true };
const rec = (id, ago, wrong, extra = {}) => ({
  id, date: day(ago), subject: '국어', type: 'suneung', sys: 'y27', choice: '언어와 매체',
  score: 100 - wrong.length * 2, max: 100, total: 45, right: 45 - wrong.length,
  wrong: wrong.map(q => ({ q, a: '1', k: '2' })), limit: 4800, used: 4400, cp: [goal], ...extra
});
const rows = [
  rec('b', 0, ['01', 15, 16], { title: day(0) + ' 국어', cp: [goal, goal] }),
  rec('old', 8, [1, 2, 3]), rec('a', 1, [17], { cp: [{ ...goal, ok: false }] }),
  rec('earlier', 7, [11]), rec('middle', 4, [1, 2, 4, 10])
];
try {
  const p = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost') return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    return file.startsWith(root) ? route.fulfill({ path: file }) : route.abort();
  });
  await p.addInitScript(rows => {
    localStorage.setItem('md.records', JSON.stringify(rows));
    localStorage.setItem('md.seenWelcome', 'true');
    localStorage.setItem('md.statSkip', JSON.stringify({ skip: true }));
  }, rows);
  await p.goto('http://localhost/#ex-compare');
  await p.waitForSelector('.ex-cmp');
  const review = p.locator('.ex-recap');
  const table = p.getByRole('region', { name: '두 시험 성적 비교' });
  assert.ok(!(await p.locator('#exc-b option:checked').innerText()).includes(day(0)), '자동 제목의 날짜가 두 번 나오지 않습니다.');
  await p.setViewportSize({ width: 195, height: 850 });
  await table.focus();
  await p.keyboard.press('ArrowRight');
  await p.waitForFunction(() => {
    const el = document.querySelector('.ex-cmp').parentElement;
    return el === document.activeElement && (el.scrollWidth <= el.clientWidth || el.scrollLeft > 0);
  });
  const redraw = async (records, target = '.ex-cmp') => {
    await p.evaluate(records => {
      localStorage.setItem('md.records', JSON.stringify(records));
      location.hash = 'home';
    }, records);
    await p.waitForSelector('#quick-go');
    await p.evaluate(() => { location.hash = 'ex-compare'; });
    await p.waitForSelector(target);
  };
  assert.match(await review.innerText(), /30분 안에 15번 도달 · 4회 중 3회/);
  assert.deepEqual(await review.locator('li span').allTextContents(), ['오답 1개', '오답 4개', '오답 0개', '오답 2개']);
  assert.deepEqual(await review.locator('li b').allTextContents(), ['도달', '도달', '미도달', '도달']);
  for (const width of [195, 360, 768, 1280]) {
    await p.setViewportSize({ width, height: 900 });
    await p.emulateMedia({ colorScheme: width === 360 || width === 1280 ? 'dark' : 'light' });
    assert.ok(await p.locator('#exc-swap').evaluate(b => b.offsetWidth >= 44 && b.offsetHeight >= 44), '시험 바꾸기 ' + width + 'px');
    assert.ok(await review.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 1), width + 'px');
    if (process.env.PACE_SHOTS) await review.screenshot({ path: path.join(process.env.PACE_SHOTS, width + '.png') });
  }
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('md.records'))), rows);
  await redraw([rows[0], rec('again', 0, [3])]);
  assert.equal(new Set(await review.locator('time').allTextContents()).size, 2, '같은 날 응시한 회차 구분');
  assert.match(await review.innerText(), /제한 80분 · B 시험 포함/);
  await redraw([rec('one', 2, []), rec('two', 1, [1]), rec('latest', 0, [], { limit: 5400 })]);
  assert.equal(await p.locator('#exc-b').inputValue(), 'latest');
  assert.match(await review.innerText(), /제한 80분 · B 시험 제외/);
  await p.selectOption('#exc-b', 'one');
  assert.match(await review.innerText(), /제한 80분 · B 시험 포함/);
  await redraw([rec('a-seconds', 2, [], { limit: 4815 }), rec('b-seconds', 1, [1], { limit: 4815 })]);
  assert.match(await review.innerText(), /제한 80분 15초 · B 시험 포함/);
  await redraw([rec('prior', 2, [3]), rec('same-day-a', 0, [2]), rec('same-day-b', 0, [5])]);
  const labels = await p.locator('#exc-a option').allTextContents();
  assert.equal(new Set(labels).size, 3, '날짜와 점수가 같은 시험도 구별');
  assert.deepEqual(labels.slice(0, 2).map(s => s.split(' · ')[0]), ['기록 2', '기록 1']);
  assert.deepEqual((await review.locator('time').allTextContents()).slice(-2).map(s => s.split(' · ').at(-1)), ['기록 1', '기록 2']);
  const previous = await p.locator('#exc-a').inputValue();
  await p.selectOption('#exc-b', previous);
  assert.equal(await p.locator('#exc-b').inputValue(), previous);
  assert.notEqual(await p.locator('#exc-a').inputValue(), previous);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'exc-b');
  await p.click('#exc-swap');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'exc-swap');
  const pair = [rec('early', 2, []), rec('middle', 1, []), rec('latest', 0, [])];
  await redraw(pair);
  await p.selectOption('#exc-b', 'early');
  await p.click('.ex-chiprow [aria-pressed=true]');
  assert.equal(await p.locator('#exc-b').inputValue(), 'early', '같은 과목을 다시 눌러도 선택 유지');
  await redraw([pair[0], pair[2]]);
  assert.equal(await p.locator('#exc-b').inputValue(), 'early', 'A만 사라져도 B는 유지');
  assert.equal(await p.locator('#exc-a').inputValue(), 'latest');
  const bad = [
    { cp: [] }, { cp: [{ ...goal, ok: 1 }] }, { cp: [goal, { ...goal, ok: false }] },
    { cp: [{ ...goal, q: 16 }] }, { cp: [{ ...goal, min: 31 }] },
    { limit: null }, { used: 1799 }, { used: 5000 }, { right: null }, { right: 44, wrong: [] },
    { wrong: [{ q: 99 }] }, { wrong: [{ q: 1 }, { q: '01' }], right: 43 },
    { wrong: null, right: 45 }, { score: null }, { date: day(30) }, { date: '잘못된 날짜' },
    { sys: 'y28' }, { id: 'other-choice', choice: '화법과 작문' }, { total: 44, right: 43 }, { mathLayout: 'sample28' },
    { id: 'skip' }, { id: 'same' }, { id: 'same' }
  ].map((extra, i) => rec('bad-' + i, 2, [1], extra));
  await redraw([...bad, rows[0]]);
  assert.equal(await review.count(), 0, '비교할 수 있는 회차가 한 번뿐입니다');
  await redraw([...bad, rows[0], rec('edge', 29, [])]);
  assert.match(await review.innerText(), /2회 중 2회/);
  await p.selectOption('#exc-b', 'other-choice');
  assert.equal(await review.count(), 0, 'B와 선택 과목이 같은 기록만 비교합니다');
  await p.click('#exc-swap');
  assert.equal(await p.locator('.ex-ov').count(), 1);
  // 같은 선택 값을 만드는 두 기록을 비교하거나 원본 ID를 임의로 고치지 않습니다.
  for (const ids of [[null, null], [undefined, undefined], ['x', 'x'], ['', ''], ['  ', '  '], [1, '1'], ['\n', '\r'], [false, true], [[], {}]]) {
    const input = ids.map((id, i) => rec(id, i, [1]));
    await redraw(input, '.ex-empty');
    assert.match(await p.locator('.ex-empty').innerText(), /2개는 비교에서 제외/);
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('md.records'))), JSON.parse(JSON.stringify(input)));
  }
  const mixed = [rec(0, 3, []), rec(1, 2, []), rec('1', 1, []), rec('정상', 0, [7])];
  await redraw(mixed);
  assert.deepEqual(await p.locator('#exc-a option').evaluateAll(l => l.map(e => e.value)), ['정상', '0']);
  assert.match(await review.innerText(), /2회 중 2회/);
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('md.records'))), mixed);
  await p.click('#exc-swap');
  assert.equal(await p.locator('#exc-b').inputValue(), '0');
  await redraw([rec(1, 1, [], { choice: '  ' }), rec(2, 0, [], { choice: '  ' })]);
  assert.equal(await review.count(), 0);
  assert.deepEqual(errors, []);
  console.log('PACE REVIEW OK · 30일, 최근 4회, 구간 도달·오답, 선택 과목과 미확인 기록 제외');
} finally {
  await browser.close();
}
