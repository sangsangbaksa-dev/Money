// 실제 설정 화면에서 목표가 사라지거나 다른 탭의 최신 값을 덮지 않는지 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { FAKE } from './fake-account.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url)), base = 'http://localhost';
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [], input = '[name=cpt]', start = '#f [type=submit]';
try {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true,
    serviceWorkers: 'block', reducedMotion: 'reduce' });
  ctx.on('page', page => page.on('pageerror', e => errors.push(e.message)));
  const local = route => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/js/config.js') return route.fulfill({ contentType: 'text/javascript', body: 'export const CONFIG={};' });
    const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    return file.startsWith(root) ? route.fulfill({ path: file }) : route.abort();
  };
  await ctx.route('**/*', local);
  await ctx.addInitScript(() => {
    if (location.protocol !== 'http:' || localStorage.getItem('md.cfg')) return;
    localStorage.setItem('md.cfg', JSON.stringify({ sys: 'y28', scope: 'one', subject: 'kor', prep: '0', voice: 'off', noise: 'off' }));
    localStorage.setItem('md.cp', JSON.stringify({ kor: '15:30', math: '10:20' }));
    localStorage.setItem('md.naesinPreview', 'true');
  });
  const open = async () => {
    const page = await ctx.newPage();
    await page.goto(base + '/#setup');
    await page.tap('.stage-aid summary');
    return page;
  };
  const p = await open(), other = await open();
  const goals = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.cp')));
  await other.fill(input, '20번까지 45분');
  await other.tap('[data-period=math]');
  await p.tap('[data-period=math]');
  assert.deepEqual(await goals(), { kor: '20번까지 45분', math: '10:20' });
  await p.fill(input, '12:30');
  await other.fill(input, '13:33');
  await other.tap('[data-period=kor]');
  await p.tap('[data-period=eng]');
  await p.click('.dlg [data-a="0"]');
  assert.equal(await p.inputValue('[name=subject]'), 'math');
  assert.equal(await p.inputValue(input), '13:33');
  await p.fill(input, '12:30');
  await other.tap('[data-period=math]');
  await other.fill(input, '14:34');
  await other.tap('[data-period=kor]');
  await p.tap(start);
  await p.click('.dlg [data-a="1"]');
  assert.equal(await p.inputValue(input), '12:30');
  assert.equal((await goals()).math, '14:34', '확인 창을 닫아도 시험 전까지 입력을 유지합니다');
  await p.tap('[data-period=kor]');
  assert.equal((await goals()).math, '12:30');

  for (const invalid of ['46:5', '15번 80분', '15:30,30:0', '-1:5', '1.5:7', '잘못된 목표']) {
    await p.fill(input, invalid);
    await p.tap(start);
    await p.waitForSelector('#cp-error');
    assert.equal(await p.inputValue(input), invalid);
    assert.equal(await p.getAttribute(input, 'aria-invalid'), 'true');
    assert.equal((await goals()).kor, '20번까지 45분');
    assert.equal(await p.locator('.examtop').count(), 0);
  }
  await p.selectOption('[name=subject]', 'eng');
  assert.equal(await p.inputValue('[name=subject]'), 'kor');
  await p.fill(input, '15번 30분, 30번 60분');
  await p.selectOption('[name=scope]', 'day');
  await p.evaluate(() => {
    const all = JSON.parse(localStorage.getItem('md.cp'));
    localStorage.setItem('md.cp', JSON.stringify({ ...all, hist: '21:5' }));
  });
  await p.tap(start);
  assert.equal(await p.inputValue('[name=cpk]'), 'hist');
  assert.match(await p.innerText('#cp-error'), /1~20번/);
  await p.fill(input, '');
  await p.selectOption('[name=scope]', 'one');
  await p.tap('[data-m=naesin]');
  await p.tap('.stage-aid summary');
  await p.fill('[name=nq]', '12');
  await p.fill('[name=nmin]', '15');
  await p.fill(input, '13:14');
  await p.tap(start);
  assert.match(await p.innerText('#cp-error'), /1~12번.*1~14분/);
  await p.fill(input, '10:10');
  await p.tap('[data-m=suneung]');
  assert.equal((await goals()).naesin, '10:10');
  await p.tap(start);
  await p.waitForSelector('.examtop');
  const cps = await p.evaluate(() => JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].cps);
  assert.deepEqual(cps, [{ q: 15, min: 30 }, { q: 30, min: 60 }]);
  await ctx.close();
  // 과목명이 같아도 내신 점수와 구간 시간이 수능 수학에 섞이면 안 됩니다.
  const practice = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  practice.on('pageerror', e => errors.push(e.message));
  await practice.route('**/*', local);
  await practice.addInitScript(() => {
    if (location.protocol !== 'http:') return;
    localStorage.setItem('md.cfg', JSON.stringify({ sys: 'y28', scope: 'one', subject: 'math', mathLayout: 'sample28' }));
    const math = { id: 'exam', date: '2026-12-20', subject: '수학', type: 'suneung', sys: 'y28', mathLayout: 'sample28',
      score: 100, max: 100, total: 30, right: 30, wrong: [], used: 3600, limit: 6000,
      qt: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i + 1, 120])) };
    const school = { id: 'school', date: '2026-12-22', subject: '수학', type: 'naesin', score: 80, max: 100,
      total: 5, right: 4, wrong: [{ q: 3 }], used: 300, limit: 600, qt: { 1: 60, 2: 60, 3: 60, 4: 60, 5: 60 } };
    const damaged = { id: 'old', date: '2026-12-25', subject: '수학', qt: { a: 1, b: 2, c: 3, d: 4, e: 5 } };
    localStorage.setItem('md.records', JSON.stringify([math, school, damaged]));
  });
  await practice.goto(base + '/#setup');
  await practice.click('.stage-aid summary');
  assert.match(await practice.innerText('#lastline'), /100\/100점/);
  await practice.selectOption('[name=mathLayout]', 'practice');
  assert.equal(await practice.isVisible('#lastline'), false);
  assert.equal(await practice.isVisible('#cpfill'), false);
  await practice.selectOption('[name=mathLayout]', 'sample28');
  await practice.click('#cpfill');
  assert.equal(await practice.inputValue(input), '15번 30분, 23번 46분');
  // 시간 배분표는 이번 시험에서만 사용하고, 같은 이름의 다른 문제지는 자동 선택하지 않습니다.
  await practice.evaluate(() => {
    const plan = { id: 'math-plan', name: '수학 3구간', subj: '수학', q: 30, total: 100, buf: 10,
      segs: [{ to: 10, min: 25 }, { to: 20, min: 30 }, { to: 30, min: 35 }] };
    localStorage.setItem('md.ex.pace', JSON.stringify({ plans: [plan, { ...plan, id: 'other', q: 20 }] }));
  });
  await practice.selectOption('[name=subject]', 'kor');
  assert.equal(await practice.isVisible('#cp-preview'), false);
  await practice.selectOption('[name=subject]', 'math');
  assert.equal(await practice.locator('#cp-plan option').count(), 1);
  const preview = async () => {
    await practice.click('#cp-preview');
    assert.match(await practice.innerText('#askm'), /30문항.*100분[\s\S]*20번\s+55분/);
    await practice.click('.dlg [data-a="1"]');
  };
  await preview();
  assert.equal(await practice.inputValue(input), '10:25, 20:55, 30:90');
  assert.equal(await practice.inputValue('[name=mathLayout]'), 'sample28');
  await practice.click('#cp-preview');
  assert.equal(await practice.inputValue(input), '15번 30분, 23번 46분');
  await preview();
  await practice.evaluate(() => localStorage.setItem('md.cp', JSON.stringify({ math: '3:1' })));
  await practice.click(start);
  await practice.waitForSelector('.examtop');
  const run = await practice.evaluate(() => JSON.parse(localStorage.getItem('md.examRun')).run);
  assert.deepEqual(run.queue[0].cps, [{ q: 10, min: 25 }, { q: 20, min: 55 }, { q: 30, min: 90 }]);
  assert.equal(await practice.evaluate(() => JSON.parse(localStorage.getItem('md.cp')).math), '3:1');
  await practice.close();
  // 저장된 로그인 정보로 먼저 화면을 연 뒤 같은 학생의 계정 확인이 끝나는 경우입니다.
  for (const view of ['setup', 'ex-pace']) {
    const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
    page.on('pageerror', e => errors.push(e.message));
    let ready;
    const release = new Promise(resolve => { ready = resolve; });
    await page.route('**/*', local);
    await page.route('**/js/config.js', r => r.fulfill({ contentType: 'text/javascript',
      body: "export const CONFIG = { SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_ANON_KEY: 'test' };" }));
    await page.route('https://esm.sh/**', async r => {
      await release;
      await r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE });
    });
    await page.addInitScript(() => {
      const user = { id: 'exercise-student', user_metadata: { kind: 'student' } };
      localStorage.setItem('fake.user', JSON.stringify(user));
      localStorage.setItem('sb-fake-auth-token', JSON.stringify({ user }));
      localStorage.setItem('md.seenWelcome', 'true');
    });
    await page.goto(base + '/#' + view, { waitUntil: 'commit' });
    if (view === 'setup') await page.click('.stage-aid summary');
    await page.fill(view === 'setup' ? input : '#exp-name', '3:1');
    ready();
    await page.waitForFunction(() => !!localStorage.getItem('md.owner'));
    if (view === 'setup') {
      await page.click('[data-period=math]');
      assert.equal(await page.inputValue('[name=subject]'), 'math');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('md.cp')).kor), '3:1');
    } else {
      await page.click('#exp-save');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('md.ex.pace')).plans[0].name), '3:1');
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log('PACE SETUP OK · 과목별 목표, 두 탭 편집, 범위·형식, 하루 시험, 내신, 실제 시험 전달');
} finally {
  await browser.close();
}
