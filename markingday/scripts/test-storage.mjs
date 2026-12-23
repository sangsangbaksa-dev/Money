// node scripts/test-storage.mjs
// 저장 공간이 모자랄 때와 백업: 복원 실패·진행 중인 시험·간단 백업·화면 필기·업데이트 파일 섞임
import assert from 'node:assert/strict'; import vm from 'node:vm';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { localMode } from './mobile.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u)] || (u === '/' ? 'text/html' : 'application/octet-stream') }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [];
let n = 0; const ok = (name, v, more = '') => { assert.ok(v, `${name} ${more}`); n++; console.log('  ok  ', name); };
const day = k => { const x = new Date(); x.setDate(x.getDate() - k); return x.toLocaleDateString('sv'); };
const rec = (i, o = {}) => ({ id: 'r' + i, date: day(5 + i % 50), type: 'suneung', title: '국어 ' + i, subject: '국어', score: 84, max: 100, right: 20, total: 30, used: 3000, wrong: [{ q: 1, a: '2', k: '4' }], memo: '메모', ...o });
const many = Array.from({ length: 400 }, (_, i) => rec(i, { id: 'N' + i })), J = o => ({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o)) });
const whole = data => J({ app: 'markingday', version: 1, exportedAt: new Date().toISOString(), data: Object.fromEntries(Object.entries(data).map(([k, v]) => ['md.' + k, JSON.stringify(v)])) });
async function page(seed = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', acceptDownloads: true });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await localMode(ctx);
  await ctx.addInitScript(s => { if (sessionStorage.getItem('on')) return; sessionStorage.setItem('on', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, { seenWelcome: true, mig: 1, ...seed });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message));
  p.go = async v => { await p.evaluate(v => { location.hash = v; }, v); await p.waitForFunction(v => document.body.dataset.view === v, v); };
  p.ls = k => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k);
  // 남은 자리를 left 글자만 두고 채워요
  p.fill5 = left => p.evaluate(left => { let s = 'x'.repeat(1 << 20), v = ''; for (;;) { try { localStorage.setItem('other', v + s); v += s; } catch { if (s.length < 64) break; s = s.slice(0, s.length >> 1); } } localStorage.setItem('other', v.slice(0, v.length - left)); }, left);
  p.toasts = () => p.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '));
  await p.goto(base + '#home'); await p.waitForSelector('body[data-view] #app > *'); return p;
}
const restore = async (p, file) => { await p.go('lf-backup'); await p.uncheck('#lfbSafe').catch(() => {}); await p.setInputFiles('#lfbFile', file); await p.waitForSelector('.dlg'); await p.click('.dlg [data-a="1"]'); };
try {
  await Promise.all([
    (async () => {
      const p = await page({ records: [rec(1)], goals: { dday: { label: '수능', date: '' }, targets: {} } }); await p.go('lf-backup'); await p.fill5(20000);
      await restore(p, whole({ goals: { dday: { label: '바뀐 이름', date: '' }, targets: {} }, records: many })); await p.waitForSelector('#lfbMsg .lf-err'); await p.waitForTimeout(1200);
      ok('공간이 모자라면 복원 실패를 알리고 지금 데이터는 모두 그대로', /복원하지 못했습니다/.test(await p.textContent('#lfbMsg')) && (await p.ls('records')).length === 1 && (await p.ls('goals')).dday.label === '수능');
      await p.go('records'); await p.setInputFiles('#imp', J({ v: 2, records: many })); await p.waitForFunction(() => /다 불러오지 못했습니다/.test(document.body.textContent))
      ok('간단 백업도 못 넣었으면 불러왔다고 하지 않음', !/불러왔습니다/.test(await p.toasts()) && (await p.ls('records')).length === 1);
    })(),
    (async () => {
      const p = await page(); await p.go('home');
      await p.evaluate(async () => { const { S } = await import('/js/core/state.js'), D = await import('/js/exam/draft.js'); window.S = S; window.D = D; S.run = { mode: 'one', cfg: {}, i: 0, done: [], owner: D.startOwner(), queue: [{ key: 'math', q: 30, ans: { 1: 3, 2: 4 }, ink: { 1: 'x'.repeat(3000) } }] }; D.saveRun(true); });
      const kept = JSON.stringify(await p.ls('examRun'));
      await restore(p, whole({ examRun: null, studyRun: { subject: '수학', start: Date.now() - 3 * 864e5, t0: Date.now() - 3 * 864e5, acc: 0, days: {} }, notes: { a: { status: 'open' } } })); await p.waitForFunction(() => /복원했습니다/.test(document.body.textContent));
      ok('복원해도 진행 중인 시험은 그대로, 옛 타이머는 안 살아남', JSON.stringify(await p.ls('examRun')) === kept && await p.ls('studyRun') === null && (await p.ls('notes')).a);
      await p.waitForEvent('load'); await p.go('lf-backup'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#lfbExport')]);
      ok('백업 파일에도 진행 중인 시험을 넣지 않음', !('md.examRun' in JSON.parse(await readFile(await d.path(), 'utf8')).data));
    })(),
    (async () => {
      const p = await page(); await p.evaluate(async () => { const { S } = await import('/js/core/state.js'), D = await import('/js/exam/draft.js'); S.run = { mode: 'one', cfg: {}, i: 0, done: [], owner: D.startOwner(), queue: [{ key: 'math', q: 30, ans: { 1: 3 }, ink: { 1: 'x'.repeat(200000) } }] }; window.save = a => { S.run.queue[0].ans = a; D.saveRun(true); }; });
      await p.fill5(50000); await p.evaluate(() => window.save({ 1: 3, 2: 5 })); const x = await p.ls('examRun');
      ok('필기가 많아 못 담아도 답안은 남음', x.run.queue[0].ans[2] === 5 && !x.run.queue[0].ink && /답안만 임시 저장/.test(await p.toasts()));
      const r = await p.evaluate(async () => {
        const { store } = await import('/js/core/store.js'), at = k => localStorage.getItem('md.' + k), big = 'y'.repeat(200000), out = {};
        store.set('study', [{ id: 's', memo: big }]); out.held = at('study') === null && store.get('study').length === 1;
        localStorage.removeItem('other'); store.set('todos', {}); out.back = at('study')?.length > 200000;
        localStorage.setItem('other', ''); return out;
      });
      ok('공간이 생기면 메모리에만 있던 값도 기기에 저장', r.held && r.back, JSON.stringify(r));
      await p.fill5(1000); const w = await p.evaluate(async () => { const { store } = await import('/js/core/store.js'), A = await import('/js/lib/account.js'); store.set('cards', ['z'.repeat(5000)]); A.wipeLocal(); localStorage.removeItem('other'); store.set('todos', {}); return [store.get('cards', 'none'), localStorage.getItem('md.cards')]; });
      const two = await p.evaluate(async () => {
        const { store } = await import('/js/core/store.js'), put = (k, v) => localStorage.setItem('md.' + k, JSON.stringify(v)), at = k => localStorage.getItem('md.' + k), out = [], big = 'z'.repeat(5000);
        const full = () => { let s = 'x'.repeat(1 << 20), v = ''; for (;;) { try { localStorage.setItem('other', v + s); v += s; } catch { if (s.length < 64) break; s = s.slice(0, s.length >> 1); } } };
        put('goals', { a: 1 }); full(); store.set('goals', { a: big }); localStorage.removeItem('other'); put('goals', { a: 'B' }); store.set('todos', {}); out.push(at('goals'));
        put('owner', 'u1'); full(); store.set('lf.diary', { a: big }); localStorage.removeItem('other'); localStorage.removeItem('md.owner'); store.set('todos', {}); out.push(at('lf.diary')); return out;
      });
      ok('그사이 다른 탭이 새로 저장했거나 로그아웃했으면 옛 값을 쓰지 않음', two[0] === '{"a":"B"}' && two[1] === null, JSON.stringify(two).slice(0, 80));
      ok('기기를 비우면 메모리에 둔 값도 다음 사람에게 넘어가지 않음', w[0] === 'none' && w[1] === null, JSON.stringify(w).slice(0, 80));
    })(),
    (async () => {
      const ph = { id: 'p1', date: day(3), due: day(2), status: 'open', tries: 1, title: '문제', subject: '사진 문제', k: '3', mc: true, ai: '풀이', sim: '', memo: '메모', solved: '' };
      const p = await page({ records: [rec(1)], study: [{ id: 's1', date: day(0), subject: '수학', sec: 7200, manual: 1 }, { id: 's2', date: day(0), subject: '국어', sec: 600 }], photoNotes: [ph] });
      await p.go('records'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#exp')]), file = JSON.parse(await readFile(await d.path(), 'utf8'));
      const q = await page({ records: [rec(2)] }); await q.go('records'); for (let i = 0; i < 2; i++) { await q.setInputFiles('#imp', J(file)); await q.waitForFunction(() => /불러왔습니다/.test(document.body.textContent)); await q.waitForTimeout(150); }
      const st = await q.ls('study'), pn = await q.ls('photoNotes');
      ok('간단 백업에 사진 풀이와 직접 추가 표시가 남음(두 번 넣어도 하나)', pn.length === 1 && pn[0].memo === '메모' && st.length === 2 && st.find(x => x.id === 's1').manual === 1 && !st.find(x => x.id === 's2').manual, JSON.stringify([pn, st]));
    })(),
    (async () => {
      const src = await readFile(path.join(root, 'sw.js'), 'utf8'), data = new Map(); let left = Infinity;
      const cache = { match: async k => data.get(k) && new Response(data.get(k)), delete: async k => data.delete(k), put: async (k, r) => { const t = await r.text(); if (left-- <= 0) throw new Error('quota'); data.set(k, t); } };
      const self = { addEventListener() {}, clients: { matchAll: async () => [] }, registration: {} };
      const c = vm.createContext({ self, location: new URL(base + 'sw.js'), caches: { open: async () => cache }, URL, Request, Response, fetch: async () => new Response('new'), console, Promise, Set, Map, setTimeout, clearTimeout });
      vm.runInContext(src + ';globalThis.FILES_ = FILES; globalThis.swap_ = swap;', c); const keys = c.FILES_.map(f => new URL(f, base + 'sw.js').href), all = t => keys.every(k => data.get(k) === t);
      const fill = () => keys.forEach(k => data.set(k, 'old')), news = () => keys.map(() => new Response('new'));
      fill(); ok('업데이트: 다 들어가면 모두 새 파일', await c.swap_(news()) === true && all('new'));
      fill(); left = 40; const put = cache.put; let m = 0; cache.put = (k, r) => (++m > keys.length ? (left = Infinity, put(k, r)) : put(k, r));
      ok('업데이트: 중간에 막히면 모두 옛 파일로', await c.swap_(news()) === false && all('old')); cache.put = put;
      fill(); left = 40; ok('업데이트: 되돌리지도 못하면 비워서 섞이지 않음', await c.swap_(news()) === false && data.size === 0, String(data.size));
    })(),
  ]);
  assert.deepEqual(errs, []); console.log(`STORAGE OK (${n})`);
} catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
