// 합성 종이 시험을 두 번 치른 뒤, 저장된 ‘여기까지’ 시각과 최종 오답 수가 맞는지 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({ args: ['--mute-audio'] }), errors = [];
const begin = Date.parse('2026-12-29T10:00:00+09:00');
const rec = (id, ago, fields = {}) => ({
  id, date: new Date(begin - ago * 864e5).toISOString().slice(0, 10), subject: '국어', type: 'suneung', sys: 'y28',
  total: 45, right: 43, wrong: [{ q: 20 }, { q: 21 }], score: 96, max: 100, used: 4500, limit: 4800,
  laps: [{ q: 20, t: 1800 + ago }], ...fields
});

try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 },
    hasTouch: true, isMobile: true, serviceWorkers: 'block', timezoneId: 'Asia/Seoul', reducedMotion: 'reduce' });
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== base) return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    return file.startsWith(root) ? r.fulfill({ path: file }) : r.abort();
  });
  await p.addInitScript(() => {
    if (location.protocol !== 'http:' || localStorage.getItem('md.cfg')) return;
    localStorage.setItem('md.cfg', JSON.stringify({ sys: 'y28', subject: 'kor', scope: 'one', prep: '0',
      omr: 'paper', events: 'off', voice: 'off', noise: 'off' }));
  });
  const at = seconds => p.clock.setFixedTime(new Date(begin + seconds * 1000));
  const read = key => p.evaluate(key => JSON.parse(localStorage.getItem('md.' + key)), key);
  await at(0);
  await p.goto(base + '/#setup');
  assert.equal(await p.inputValue('[name=omr]'), 'paper');
  for (const [start, sec, wrong] of [[0, 2060, 2], [4500, 1910, 3]]) {
    await at(start);
    await p.tap(start ? '#again' : '#f [type=submit]');
    await p.waitForSelector('.watch-only');
    await at(start + sec);
    await p.tap('#lap');
    await p.fill('#lapq', '20');
    await p.tap('.lapbox [type=submit]');
    await at(start + 3600);
    await p.tap('#submit');
    await p.tap('.dlg [data-a="1"]');
    await p.fill('#paste', '1'.repeat(45));
    await p.fill('#mine', '2'.repeat(wrong) + '1'.repeat(45 - wrong));
    await p.tap('#grade-btn');
    await p.waitForSelector('.scorebig');
  }
  const actual = await read('records');
  assert.deepEqual(actual.map(r => r.laps), [[{ q: 20, t: 2060 }], [{ q: 20, t: 1910 }]]);
  assert.ok(actual.every(r => !r.cp));
  await p.goto(base + '/#ex-compare');
  const review = p.locator('.ex-lap'), next = p.locator('.ex-lap-next');
  const times = () => review.locator('td time').allTextContents();
  const counts = () => review.locator('tbody tr td:nth-child(3)').allTextContents();
  await review.waitFor();
  assert.match(await review.innerText(), /12월 29일 기준 최근 30일 중 2회/);
  assert.deepEqual(await times(), ['34:20', '31:50']);
  assert.deepEqual(await counts(), ['2개', '3개']);
  assert.match(await review.innerText(), /직전 기록보다 2분 30초 일찍.*오답은 1개 늘었습니다/);
  assert.deepEqual(await review.locator('tbody small').allTextContents(), ['기록 1', '기록 2']);
  for (const width of [195, 320, 390, 768, 1280]) {
    await p.setViewportSize({ width, height: 900 });
    await p.emulateMedia({ colorScheme: width === 390 || width === 768 ? 'dark' : 'light' });
    assert.ok(await review.evaluate(el => {
      const area = el.querySelector('.ex-tablewrap');
      const localScroll = innerWidth < 320 && area.tabIndex === 0 && getComputedStyle(area).overflowX === 'auto';
      return el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 1 &&
        (area.scrollWidth <= area.clientWidth + 1 || localScroll);
    }), '표 넘침 ' + width);
  }
  await p.emulateMedia({ media: 'print', colorScheme: 'light' });
  assert.ok(await review.isVisible());
  assert.equal(await p.locator('#exc-a, #exc-b').evaluateAll(els => els.some(el => el.offsetWidth)), false,
    '사용자가 입력한 시험 제목이 담긴 선택 칸은 인쇄에서 감춥니다.');
  assert.deepEqual(await times(), ['34:20', '31:50']);
  await p.emulateMedia({ media: 'screen' });
  await p.click('#exc-swap');
  assert.equal(await review.count(), 0, 'B 시험 뒤의 회차를 가져오지 않습니다.');
  assert.match(await next.innerText(), /다음 국어 시험에서도 20번/);
  await p.click('#exc-swap');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'exc-swap');
  assert.deepEqual(await read('records'), actual);

  const redraw = async (rows, skip = {}, selector = '.ex-cmp') => {
    await p.evaluate(([rows, skip]) => {
      localStorage.setItem('md.records', JSON.stringify(rows));
      localStorage.setItem('md.statSkip', JSON.stringify(skip));
    }, [rows, skip]);
    await p.reload();
    await p.waitForSelector(selector);
    assert.deepEqual(await read('records'), rows);
    assert.deepEqual(await read('statSkip'), skip);
  };
  await redraw([actual[0]], {}, '.ex-empty');
  assert.match(await next.innerText(), /20번에서 ‘여기까지’/);
  assert.equal(await p.locator('.ex-empty [data-go=setup]').count(), 1);
  await redraw([rec('one', 1, { laps: [{ t: 600, q: null }] })], {}, '.ex-empty');
  assert.equal(await next.count(), 0);
  const cp = [{ q: 15, min: 30, ok: true }];
  await redraw([rec('b', 0, { cp, laps: [{ q: 5, t: 600 }, { q: 20, t: 1800 }] }),
    rec('a', 1, { cp, wrong: [{ q: '01' }, { q: 20 }] }), ...[5, 2, 4, 3].map(i => rec('r' + i, i))], { r2: true });
  assert.deepEqual(await times(), ['30:04', '30:03', '30:01', '30:00']);
  assert.deepEqual(await counts(), ['1개', '1개', '2개', '1개']);
  assert.match(await review.innerText(), /1초 일찍.*오답은 1개 줄었습니다/);
  assert.match(await p.innerText('.ex-recap'), /30분 안에 15번 도달 · 2회 중 2회/);
  await p.selectOption('#exc-b', 'r3');
  assert.match(await review.innerText(), /12월 26일 기준 최근 30일 중 3회/);
  assert.deepEqual(await times(), ['30:05', '30:04', '30:03']);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'exc-b');

  // 두 번 이상 기록한 번호만 골라 보고, 선택을 바꿔도 원본과 시험 선택은 유지합니다.
  const repeated = [
    rec('old', 4, { laps: [{ q: '010', t: 540 }, { q: 20, t: 1220 }] }),
    rec('middle', 3, { laps: [{ q: 20, t: 1240 }] }),
    rec('new', 1, { laps: [{ q: 10, t: 540 }, { q: 20, t: 1270 }, { q: 25, t: 1500 }] })
  ];
  await redraw(repeated);
  assert.equal(await p.inputValue('#exc-lap-q'), '20');
  assert.deepEqual(await p.locator('#exc-lap-q option').allTextContents(), ['10번', '20번']);
  assert.match(await review.innerText(), /30초 늦게/);
  await p.selectOption('#exc-lap-q', '10');
  assert.deepEqual(await times(), ['09:00', '09:00']);
  assert.match(await review.innerText(), /같은 시간에 눌렀습니다.*오답 수는 같습니다/);
  assert.equal(await p.inputValue('#exc-b'), 'new');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'exc-lap-q');
  await p.emulateMedia({ media: 'print' });
  assert.match(await review.locator('h3').innerText(), /10번/);
  assert.equal(await p.isVisible('#exc-lap-q'), false);
  const pdf = await p.pdf({ format: 'A4' });
  assert.equal(pdf.toString('ascii', 0, 5), '%PDF-');
  await p.emulateMedia({ media: 'screen' });
  assert.deepEqual(await read('records'), repeated);

  // 이전 자료에 오답 근거가 없어도 시각을 지어내거나 오답 0개로 바꾸지 않습니다.
  await redraw([rec('no-list', 3, { wrong: null }), rec('duplicate', 2, { wrong: [{ q: '01' }, { q: 1 }] }),
    rec('conflict', 1, { right: 45 }), rec('right', 0, { right: 45, wrong: [] })]);
  assert.deepEqual(await counts(), ['—', '—', '—', '0개']);
  assert.equal(await review.locator('[aria-label="오답 번호 확인 필요"]').count(), 3);
  assert.doesNotMatch(await review.locator('.ex-lap-delta').innerText(), /오답/);
  await redraw([rec('unknown', 29, { right: null }), rec('invalid', 0, { wrong: [{ q: 0 }, { q: 99 }] })]);
  assert.deepEqual(await times(), ['30:29', '30:00']);
  assert.equal(await review.locator('thead th').count(), 2);

  const invalid = [{ sys: 'y27' }, { choice: '언어와 매체' }, { limit: 4815 }, { type: 'naesin' },
    { mathLayout: 'sample28' }, { max: 120 }, { total: 46 }, { used: 4801 }, { used: 300 }, { used: '3600' },
    { laps: [{ q: 20, t: -1 }] }, { laps: [{ q: 20, t: 1800.5 }] }, { laps: [{ q: 20, t: '600' }] },
    { laps: [{ q: 20, t: 100 }, { q: 20, t: 200 }] }, { laps: [{ q: 20, t: 100 }, { q: 21, t: 100 }] },
    { laps: [{ q: 20, t: 100 }, { q: 21, t: 90 }] }, { laps: [{ q: null, t: 100 }] },
    { laps: [{ q: 21, t: 600 }] }, { date: '2026-11-31' }, { examAt: begin + 864e5 }, { examAt: begin },
    { laps: [{ q: '020', t: 500 }, { q: 20, t: 700 }] }];
  await redraw([rec('current', 0), rec('stale', 30), ...invalid.map((fields, i) => rec('bad' + i, i + 1, fields))]);
  await p.selectOption('#exc-b', 'current');
  assert.equal(await review.count(), 0);
  assert.equal(await next.count(), 1);
  for (const times of [[begin, begin], [begin, begin + 1200e3], [null, null]]) {
    await redraw(times.map((examAt, i) => rec('same' + i, 0, { examAt })));
    assert.equal(await review.count(), 0);
  }
  await redraw([rec(1, 1), rec('1', 0)], {}, '.ex-empty');
  assert.equal(await review.count(), 0);
  assert.match(await p.innerText('.ex-empty'), /2개는 비교에서 제외/);
  // 분석에서 고른 과목을 유지합니다. 한 번만 응시한 과목도 다른 과목으로 바꾸지 않습니다.
  await p.setViewportSize({ width: 390, height: 844 });
  const math = (id, ago) => rec(id, ago, { subject: '수학', total: 30, right: 28, limit: 6000 });
  const fromRecords = async rows => {
    await p.evaluate(rows => {
      localStorage.setItem('md.records', JSON.stringify(rows));
      localStorage.setItem('md.recPick', JSON.stringify('수학'));
      location.hash = 'records';
    }, rows);
    await p.tap('.rtools [data-go="ex-compare"]');
    await p.waitForSelector('.ex-chiprow');
    assert.equal(await p.locator('[data-cs][aria-pressed=true]').getAttribute('data-cs'), '수학');
    assert.equal(await p.evaluate(() => location.hash), '#ex-compare');
  };
  const korean = [rec('k1', 1), rec('k2', 0)];
  await fromRecords([...korean, { ...math('unscored', 3), score: null }]);
  assert.match(await p.innerText('.ex-empty'), /점수와 만점을 확인/);
  assert.equal(await review.count(), 0);
  await p.goBack();
  await p.waitForSelector('.rtools');
  await fromRecords([...korean, math('m1', 3)]);
  assert.match(await next.innerText(), /다음 수학 시험/);
  await p.tap('[data-cs="국어"]');
  await p.tap('#exc-swap');
  await p.tap('.head [aria-label="뒤로"]');
  await p.waitForSelector('.rtools');
  assert.equal(await read('recPick'), '수학');
  const mix = [...korean, math('m1', 3), math('m2', 2)];
  await fromRecords(mix);
  assert.match(await review.innerText(), /수학 100분/);
  await p.tap('.head [aria-label="뒤로"]');
  await p.waitForSelector('.rtools');
  assert.match(await p.innerText('.flow h3'), /수학/);
  await p.goto(base + '/#tools');
  await p.fill('#toolq', '시험 비교');
  await p.tap('#toolhits [data-go="ex-compare"]');
  await p.waitForSelector('#exc-swap');
  await p.tap('.head [aria-label="뒤로"]');
  await p.waitForSelector('#toolq');
  assert.deepEqual(await read('records'), mix);
  assert.equal(await read('recPick'), '수학');
  assert.deepEqual(errors, []);
  console.log('LAP COMPARE OK · 종이 재응시·최대 4회·목표 병행·과목·복귀·같은 날·오답 근거·제외 조건·인쇄·5개 화면');
} finally { await browser.close(); }
