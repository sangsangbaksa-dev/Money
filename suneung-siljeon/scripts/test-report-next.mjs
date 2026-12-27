// 리포트의 다음 복습은 포함 시험 하나만 엽니다. 합성 기록과 로컬 파일만 씁니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch();
const p = await browser.newPage({ serviceWorkers: 'block', timezoneId: 'Asia/Seoul', reducedMotion: 'reduce' });
const errors = [];
p.on('pageerror', e => errors.push(e.message));
p.setDefaultTimeout(5000);
await p.clock.setFixedTime(new Date('2026-12-31T12:00:00+09:00'));
await p.route('**/*', route => {
  const url = new URL(route.request().url());
  if (url.origin !== base) return route.abort();
  if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'application/javascript', body: 'export const CONFIG={};' });
  const file = path.resolve(root, url.pathname === '/' ? 'index.html' : '.' + url.pathname);
  return file.startsWith(root) && /\.(html|css|js|svg|webmanifest|webp)$/.test(file) ? route.fulfill({ path: file }) : route.abort();
});

const exam = (id, subject, day, ...qs) => ({
  id, type: 'suneung', sys: 'y28', date: '2026-12-' + day, subject, max: 100, score: 80, total: 30,
  wrong: qs.map(q => ({ q, a: '1', k: '4' }))
});
const a = exam('a', '영어', 23, 6), b = exam('b', '국어', 28, '07', 7, 0, 99, 4, 16, 19, 20, 23);
const skipped = exam('x', '제외', 12, 1), unscored = { ...b, score: undefined };
const seed = {
  mig: 1, seenWelcome: true, goals: { targets: { 국어: 90 } }, records: [a, b, skipped], statSkip: { x: true },
  noteF: { s: '영어', st: 'done', u: '전체' },
  notes: { 'b:07': { status: 'done' }, 'b:16': { due: '2026-12-24' }, 'b:19': { due: '2027-01-01' } },
  'st.review': { 'b:23': { s: 4 }, 'b:20': { next: '2026-12-31' } }
};
const put = data => p.evaluate(data => {
  for (const [key, value] of Object.entries(data)) localStorage.setItem('md.' + key, JSON.stringify(value));
}, data);
const read = key => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), key);
const show = async (records, notes = {}) => {
  await put({ records, notes, 'st.review': {} });
  await p.evaluate(async () => (await import('/js/core/router.js')).go('report'));
};
const card = p.locator('#rp-next'), review = p.locator('#rp-review');
const ids = () => p.locator('.nlist .note').evaluateAll(nodes => nodes.map(n => n.dataset.id));

try {
  await p.addInitScript(data => {
    for (const [key, value] of Object.entries(data)) localStorage.setItem('md.' + key, JSON.stringify(value));
  }, seed);
  await p.goto(base + '/#report');
  await review.waitFor();
  assert.match(await card.innerText(), /오늘 복습[\s\S]*12월 28일 국어 시험[\s\S]*3문항 · 16번, 4번, 20번/);
  assert.equal(await p.locator('.rprint #rp-next').count(), 0);
  assert.equal((await p.locator('.rp-target').textContent()).trim(), '목표 90');
  for (const width of [195, 320, 360, 421, 768, 1280]) for (const colorScheme of ['light', 'dark']) {
    await p.setViewportSize({ width, height: width < 700 ? 760 : 900 });
    await p.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    assert.equal(await card.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth), true, width + ' ' + colorScheme);
    if (width >= 320) assert.ok(await p.locator('.rp-table').evaluate(el => el.scrollWidth <= el.clientWidth), '마지막 점수까지 표시 ' + width);
    const size = await review.boundingBox();
    assert.ok(size.width >= 44 && size.height >= 44);
  }
  await p.emulateMedia({ media: 'print' });
  await p.evaluate(() => document.body.classList.add('printing-rp'));
  assert.ok(await card.isHidden());
  assert.ok(await p.locator('.rptable').isVisible());
  await p.evaluate(() => document.body.classList.remove('printing-rp'));
  await p.emulateMedia({ media: 'screen' });
  await review.focus();
  await p.keyboard.press('Enter');
  await p.locator('#nf-r').waitFor();
  assert.deepEqual(await ids(), ['b:16', 'b:4', 'b:20']);
  assert.deepEqual(await read('noteF'), seed.noteF);
  assert.deepEqual(await read('notes'), seed.notes);
  assert.deepEqual(await read('records'), seed.records);
  await p.locator('.note').first().locator('[data-try="4"]').click();
  await p.goBack();
  await review.waitFor();
  assert.match(await card.innerText(), /12월 23일 영어 시험/);

  await show([a, unscored], { 'a:6': { status: 'done' } });
  assert.match(await card.innerText(), /국어 시험[\s\S]*6문항/);
  await put({ statSkip: { b: true } });
  await review.click();
  await p.locator('#rp-next [data-go="setup"]').waitFor();
  assert.match(await card.innerText(), /1문항 해결/);
  assert.equal(await p.locator('body').getAttribute('data-view'), 'report');
  await put({ statSkip: {} });

  // 점수가 비어도 이 시험의 오답만 엽니다. 이전 필터와 제외한 시험은 그대로 둡니다.
  const single = { ...exam(0, '국어', 26, 8), score: null };
  await put({ statSkip: { x: true }, noteF: seed.noteF });
  await show([single, skipped]);
  assert.match(await card.innerText(), /국어 시험[\s\S]*1문항 · 8번/);
  assert.equal(await p.locator('.rptable, #rpprint').count(), 0);
  await review.focus(); await p.keyboard.press('Enter');
  assert.deepEqual(await ids(), ['0:8']);
  assert.deepEqual(await read('noteF'), seed.noteF);
  assert.deepEqual(await read('records'), [single, skipped]);
  await show([single, skipped], { '0:8': { due: '2027-01-02' } });
  assert.equal(await review.innerText(), '미리 풀기');
  await put({ notes: { '0:8': { status: 'done' } } });
  await review.click();
  assert.equal(await p.locator('body').getAttribute('data-view'), 'report');
  assert.equal(await review.count(), 0);
  assert.equal(await p.locator('#app [data-go=notes]').innerText(), '오답노트 보기');
  await show([single, { ...single, id: '0' }]);
  assert.equal(await review.count(), 0);
  await put({ statSkip: {} });

  await show([a], { 'a:6': { due: '2027-01-01' } });
  assert.match(await card.innerText(), /다음 복습 · 2027\. 1\. 1\.[\s\S]*미리 풀기/);
  await review.click();
  assert.deepEqual(await ids(), ['a:6']);
  assert.equal(await p.locator('[data-st="open"]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await read('noteF'), seed.noteF);

  await show([a, { ...b, id: 'a' }]);
  assert.equal(await review.count(), 0);
  await show([exam(0, '<img src=x>', 25, 3)]);
  assert.equal(await card.locator('img').count(), 0);
  assert.match(await card.innerText(), /<img src=x>/);
  await review.click();
  assert.deepEqual(await ids(), ['0:3']);

  // 띄어쓰기가 없는 긴 과목명이 있어도 표만 좌우로 움직이고 설명은 고정됩니다.
  await show([{ ...a, subject: '사회문화와사회탐구영역상세응용이론과지역간관계심화' }]);
  for (const width of [320, 360, 195]) {
    await p.setViewportSize({ width, height: 760 });
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  const table = p.getByRole('region', { name: '과목별 점수' });
  await table.focus();
  const heading = await p.locator('#rp-scores').boundingBox();
  await p.keyboard.press('ArrowRight');
  await p.waitForFunction(() => document.querySelector('[aria-labelledby="rp-scores"][role="region"]').scrollLeft > 0);
  assert.equal((await p.locator('#rp-scores').boundingBox()).x, heading.x);
  await p.setViewportSize({ width: 360, height: 760 });

  const custom = { ...a, title: '2026-12-23 2차 모의고사' };
  await show([custom], { 'a:6': { due: '2027-01-01' } });
  assert.match(await card.innerText(), /내일[\s\S]*12월 23일 영어 · 2차 모의고사/);
  await put({ records: [] });
  await review.click();
  assert.equal(await review.count(), 0);
  assert.equal(await p.locator('body').getAttribute('data-view'), 'report');

  const nums = Array.from({ length: 200 }, (_, n) => n + 1);
  const many = Array.from({ length: 121 }, (_, n) => ({ ...exam('many' + n, '모의', 21, ...nums), total: 200 }));
  await show(many);
  assert.match(await card.innerText(), /200문항 · 1번, 2번, 3번 외 197문항/);
  assert.match(await p.locator('.rprint').innerText(), /정리 안 한 오답 24200문항/);
  await review.click();
  assert.equal((await ids())[0], 'many120:1');

  await show([exam('ok', '수학', 21)]);
  await card.getByRole('button', { name: '시험 설정' }).click();
  await p.locator('body[data-view="setup"]').waitFor();
  assert.deepEqual(errors, []);
  console.log('REPORT NEXT OK · scoped review, queue, skip, refresh, keyboard, print, 6 widths × light/dark');
} finally {
  await browser.close();
}
