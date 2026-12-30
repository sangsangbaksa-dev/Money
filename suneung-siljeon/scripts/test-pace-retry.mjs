// 같은 설정으로 다시 응시하면 원래의 구간 목표만 이어지고 도달 여부와 답안은 새로 시작합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { fillCandidate } from './candidate-fixture.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({ args: ['--mute-audio'] }), errors = [];
const first = [{ q: 3, min: 1 }, { q: 15, min: 20 }];
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    serviceWorkers: 'block', reducedMotion: 'reduce' });
  ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    return file.startsWith(root) ? route.fulfill({ path: file }) : route.abort();
  });
  await ctx.addInitScript(() => {
    if (location.protocol !== 'http:' || localStorage.getItem('md.cfg')) return;
    localStorage.setItem('md.cfg', JSON.stringify({ sys: 'y28', subject: 'kor', scope: 'one', prep: '0', voice: 'off', noise: 'off' }));
    localStorage.setItem('md.cp', JSON.stringify({ kor: '3:1,15:20,3번 1분' }));
  });
  const p = await ctx.newPage();
  await p.clock.install({ time: new Date() });
  await p.goto(base + '/#setup');
  await p.selectOption('[name=omr]', 'digital');
  await p.tap('#f [type=submit]');
  const read = key => p.evaluate(key => JSON.parse(localStorage.getItem('md.' + key)), key);
  const session = async () => (await read('examRun')).run.queue[0];
  const mark = q => p.tap('#omr .b[data-q="' + q + '"][data-v="3"]');
  // 손상된 보조 정보 하나 때문에 정상 답안이나 이미 판정한 목표를 잃지 않습니다.
  const damage = async () => {
    await p.evaluate(() => {
      const draft = JSON.parse(localStorage.getItem('md.examRun'));
      draft.run.queue[0].cps.push(null, {}, { q: 99, min: 1, done: 1, ok: true });
      localStorage.setItem('md.examRun', JSON.stringify(draft));
    });
    await p.reload();
  };
  const submit = async (answers = '333' + '1'.repeat(42)) => {
    await p.tap('#submit');
    await p.tap('.dlg [data-a="1"]');
    await p.waitForSelector('#paste');
    await damage();
    await p.fill('#paste', answers);
    await p.tap('#grade-btn');
    await p.waitForSelector('#again');
  };
  await p.waitForSelector('#omr');
  await fillCandidate(p);
  const firstId = (await session()).recordId;
  await mark(1); await mark(3);
  await p.clock.fastForward(62000);
  await p.goto(base + '/#setup');
  await p.waitForSelector('#resume');
  await damage();
  await p.tap('#resume'); await p.waitForSelector('#omr');
  assert.equal((await session()).recordId, firstId);
  assert.deepEqual((await session()).marks['3'], [3]);
  await submit();
  assert.deepEqual((await read('records'))[0].cp, [{ ...first[0], ok: true }]);

  // 기존 목표가 다른 탭에서 달라져도 실제로 막 본 시험의 목표를 사용합니다.
  const other = await ctx.newPage();
  await other.goto(base + '/#setup');
  await other.tap('.stage-aid summary');
  await other.fill('[name=cpt]', '10:2');
  await other.tap('[data-period=math]');
  assert.equal((await read('cp')).kor, '10:2');
  await p.tap('#again');
  await p.waitForSelector('#omr');
  const next = await session();
  assert.notEqual(next.recordId, firstId);
  assert.deepEqual(next.cps, first, '완료·성공 표시를 지우고 아직 도달하지 않은 구간까지 복원합니다');
  assert.deepEqual(next.marks, {});
  await fillCandidate(p); await mark(1);
  await p.clock.fastForward(62000);
  await mark(2); await mark(3);
  await submit();
  const rows = await read('records');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1].cp, [{ ...first[0], ok: false }]);
  assert.equal((await read('cp')).kor, '10:2');
  await p.goto(base + '/#ex-compare');
  await p.waitForSelector('.ex-recap');
  assert.match(await p.innerText('.ex-recap h3'), /2회 중 1회/);
  assert.deepEqual(await p.locator('.ex-recap li span').allTextContents(), ['오답 1개', '오답 0개']);
  // 목표 없이 본 내신에 새로 저장한 목표가 섞이지 않아야 합니다.
  await p.evaluate(() => {
    localStorage.setItem('md.naesinPreview', 'true');
    localStorage.setItem('md.lastMode', JSON.stringify('naesin'));
  });
  await p.goto(base + '/#setup');
  await p.fill('[name=nq]', '5'); await p.fill('[name=nmin]', '10');
  await p.tap('#f [type=submit]'); await p.waitForSelector('#omr');
  assert.deepEqual((await session()).cps, []);
  await fillCandidate(p); await mark(1); await submit('33333');
  await other.evaluate(() => {
    const all = JSON.parse(localStorage.getItem('md.cp'));
    localStorage.setItem('md.cp', JSON.stringify({ ...all, naesin: '1:2' }));
  });
  await p.tap('#again'); await p.waitForSelector('#omr');
  assert.deepEqual((await session()).cps, []);
  assert.equal((await read('cp')).naesin, '1:2');
  // 국어를 푸는 동안 다른 탭이 바꾼 수학·영어 목표는 다음 시험에만 반영됩니다.
  await fillCandidate(p); await mark(1); await submit('33333');
  await p.goto(base + '/#setup'); await p.tap('[data-m=suneung]');
  await p.selectOption('[name=scope]', 'day'); await p.selectOption('[name=real]', '0');
  await p.tap('.stage-aid summary'); await p.selectOption('[name=cpk]', 'math');
  await p.fill('[name=cpt]', '10:25,20:60');
  await p.tap('#f [type=submit]'); await p.waitForSelector('#omr');
  const math = (await read('examRun')).run.queue.find(s => s.key === 'math');
  await fillCandidate(p); await mark(1);
  await other.evaluate(() => {
    const all = JSON.parse(localStorage.getItem('md.cp'));
    localStorage.setItem('md.cp', JSON.stringify({ ...all, math: '5:10', eng: '7:15' }));
  });
  await p.tap('#submit'); await p.tap('.dlg [data-a="1"]');
  await p.waitForSelector('#skip'); await p.reload(); await p.tap('#skip'); await p.waitForSelector('#omr');
  const day = (await read('examRun')).run;
  assert.equal(day.queue[day.i].recordId, math.recordId);
  assert.deepEqual(day.queue[day.i].cps, [{ q: 10, min: 25 }, { q: 20, min: 60 }]);
  assert.deepEqual(day.queue.find(s => s.key === 'eng').cps, []);
  assert.deepEqual(day.done[0].marks['1'], [3]);
  assert.equal((await read('cp')).math, '5:10');
  assert.deepEqual(errors, []);
  console.log('PACE RETRY OK · 같은 구간 목표, 새 답안, 판정 초기화, 전과목 재개와 다른 탭 설정 보존');
} finally {
  await browser.close();
}
