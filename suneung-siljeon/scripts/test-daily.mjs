// node scripts/test-daily.mjs
// 공부 도구: 자정을 넘긴 뽀모도로, 복습 두 번 누름, 목표 저장, 분 단위 목표, 긴 글 폭, 기상 기록 지우기, 회고 검색
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { localMode } from './mobile.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u)] || (u === '/' ? 'text/html' : 'application/octet-stream') }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [];
let n = 0; const ok = (name, v, more = '') => { assert.ok(v, `${name} ${more}`); n++; console.log('  ok  ', name); };
const NOW = '2026-12-23T10:00:00+09:00', T = '2026-12-23';
async function page(seed = {}, at = NOW) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 360, height: 740 }, timezoneId: 'Asia/Seoul', locale: 'ko-KR', reducedMotion: 'reduce' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await localMode(ctx);
  await ctx.addInitScript(s => { if (sessionStorage.getItem('on')) return; sessionStorage.setItem('on', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, { seenWelcome: true, mig: 1, ...seed });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date(at) });
  p.go = async v => { await p.evaluate(v => { location.hash = v; }, v); await p.waitForFunction(v => document.body.dataset.view === v, v); };
  p.ls = k => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k); p.wide = () => p.evaluate(() => document.documentElement.scrollWidth);
  await p.goto(base + '#home'); await p.waitForSelector('body[data-view] #app > *'); return p;
}
const rec = (id, o) => ({ id, date: '2026-12-01', type: 'suneung', title: id, subject: '국어', score: 84, max: 100, right: 20, total: 45, used: 3000, wrong: [], ...o });
const LONG = '오늘은수학문제를풀었는데너무어려워서계속틀렸다그래도끝까지다시풀어보고내일한번더보기로했다';
try {
  await Promise.all([
    (async () => {
      const go = async (start, min) => { const p = await page({ 'st.pomoSet': { focus: min } }, start); await p.go('st-pomo'); await p.click('#st-pgo'); const actualStart = (await p.ls('st.pomoRun')).start; await p.clock.fastForward((min * 60 + 5) * 1000); await p.waitForFunction(() => (JSON.parse(localStorage.getItem('md.st.pomo')) || []).length); return { rows: (await p.ls('st.pomo')).map(x => [x.date, x.sec, x.full]), beforeMidnight: Math.round((Date.parse('2027-01-01T00:00:00+09:00') - actualStart) / 1000) }; };
      const [ar, br, cr] = await Promise.all([go('2026-12-31T23:20:00+09:00', 50), go('2026-12-31T23:35:30+09:00', 25), go('2026-12-31T20:00:00+09:00', 25)]);
      const [a,b,c] = [ar.rows,br.rows,cr.rows];
      ok('자정을 넘긴 집중은 날짜별로 나누고 횟수는 한 번', a.length === 2 && a[0][0] === '2026-12-31' && a[0][1] === ar.beforeMidnight && !a[0][2] && a[1][0] === '2027-01-01' && a[0][1] + a[1][1] === 3000 && a[1][2], JSON.stringify(a));
      ok('1분 미만 날짜 조각도 실제 날짜별 보존', b.length === 2 && b[0][0] === '2026-12-31' && b[0][1] === br.beforeMidnight && b[1][1] < 60 && !b[0][2] && b[1][0] === '2027-01-01' && b[0][1] + b[1][1] === 1500 && b[1][2], JSON.stringify(b));
      ok('하루 안에 끝난 집중은 그대로', c.length === 1 && c[0][0] === '2026-12-31' && c[0][1] === 1500, JSON.stringify(c));
    })(),
    (async () => {
      const p = await page({ records: [rec('r0', { wrong: [3, 7, 9].map(q => ({ q, a: '1', k: '2' })) })] }); await p.go('notes'); await p.clock.runFor(600);
      await p.dblclick('.nlist .note [data-try="2"]'); const one = (await p.ls('st.reviewLog')).length; await p.clock.runFor(2000); await p.click('.nlist .note [data-try="2"]');
      ok('답을 두 번 눌러도 한 문제만', one === 1 && (await p.ls('st.reviewLog')).length === 2, String(one));
    })(),
    (async () => {
      const p = await page({ records: [rec('a', { subject: '사회', score: 15, max: 20 })], goals: { dday: { label: '수능', date: '' }, targets: { 사회: 90 } } }); await p.go('goals');
      await p.fill('#gf [name=date]', '2027-11-18'); await p.click('#gf [type=submit]'); await p.waitForFunction(() => document.body.dataset.view === 'home'); const g = await p.ls('goals');
      ok('만점이 작은 기록이 있어도 D-day와 목표가 저장됨', g.dday.date === '2027-11-18' && g.targets['사회'] === 90, JSON.stringify(g));
      await p.go('st-streak'); await p.fill('#st-goal', '45'); await p.click('#st-goalf .btn'); await p.go('st-plan'); await p.fill('#st-pf [name="수학"]', '45'); await p.press('#st-pf [name="수학"]', 'Enter');await p.waitForFunction(()=>document.querySelector('#st-pf')?.getAttribute('aria-busy')!=='true');
      ok('45분 같은 목표도 저장됨', (await p.ls('st.streak')).goal === 45 && Object.values((await p.ls('st.plan')).t).some(d => d['수학'] === 45));
    })(),
    (async () => {
      const p = await page({ 'lf.mood': { [T]: { m: 3, f: 3, s: 7, n: LONG } }, 'lf.diary': { [T]: { p: LONG, r: '' }, '2026-12-20': { p: "'도형' 3문제 & I'm ready", r: '' } }, cards: { decks: [], cards: [{ id: 'c', deck: '', front: LONG, back: 'b', due: T }] } }), w = {};
      for (const v of ['lf-mood', 'lf-diary', 'cards']) { await p.go(v); w[v] = await p.wide(); }
      ok('띄어쓰기 없는 긴 글도 화면을 밀어내지 않음', Object.values(w).every(x => x <= 360), JSON.stringify(w));
      await p.go('lf-diary'); const find = async q => { await p.fill('input[type=search], #lfdQ', q); await p.clock.runFor(500); return p.evaluate(() => [document.querySelector('[data-dday="2026-12-20"] span').textContent, [...document.querySelectorAll('[data-dday="2026-12-20"] mark')].map(m => m.textContent).join()]); };
      const a = await find('3'), b = await find('a'); ok('회고 검색에서 따옴표와 &가 깨지지 않음', a[0].includes("'도형' 3문제 & I'm ready") && a[1] === '3' && b[0].includes("& I'm ready") && b[1] === 'a', JSON.stringify([a, b]));
    })(),
    (async () => {
      const p = await page(); await p.go('lf-sleep'); await p.click('#lfsWakeNow'); const had = (await p.ls('lf.sleep')).log[T].wake; await p.fill('#lfsWake', ''); await p.dispatchEvent('#lfsWake', 'change');
      ok('기상 시각을 비우면 기록이 지워짐', had === '10:00' && !(await p.ls('lf.sleep')).log[T], JSON.stringify(await p.ls('lf.sleep')));
    })(),
  ]);
  assert.deepEqual(errs, []); console.log(`DAILY OK (${n})`);
} catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
