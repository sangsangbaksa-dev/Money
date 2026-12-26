// node scripts/test-storage.mjs
// 저장 공간이 모자랄 때와 백업: 복원 실패·진행 중인 시험·간단 백업·화면 필기 (버전 캐시 분리는 test-sw-install.mjs)
import assert from 'node:assert/strict';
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
      const p = await page();
      const v = await p.evaluate(async () => {
        const { S } = await import('/js/core/state.js'), D = await import('/js/exam/draft.js');
        const pen = x => ({ t:'pen', c:'#1d2433', w:.004, p:[x,.2,x,.3] });
        const a = pen(.1), b = pen(.3), large = {...pen(.5), p:Array.from({length:20000}, (_, i) => i%2 ? .2 : .5)};
        const q = { recordId:'fixture-1', key:'math', marks:{1:[1]}, ink:{1:[a,b]} };
        S.run = { mode:'suneung', cfg:{}, i:0, done:[], queue:[q], owner:D.startOwner() }; D.saveRun(true);
        const old = localStorage.getItem('md.examRun'), set = Storage.prototype.setItem, limit = old.length+150;
        Storage.prototype.setItem = function(k,v) { if(k==='md.examRun' && v.length>limit) throw new DOMException('Quota','QuotaExceededError'); return set.call(this,k,v); };
        q.ink = {1:[b,large]}; q.marks[2] = [2]; D.saveRun(true);
        const saved = JSON.parse(localStorage.getItem('md.examRun')).run.queue[0], risk = D.draftAtRisk();
        const warned = !dispatchEvent(new Event('beforeunload',{cancelable:true}));
        const notices = [...document.querySelectorAll('.toast')].map(n=>n.textContent).join(' ');
        Storage.prototype.setItem = set; D.saveRun(true);
        const restored = JSON.parse(localStorage.getItem('md.examRun')).run.queue[0], recovered = !D.draftAtRisk();
        return {saved:saved.ink?.[1], marked:saved.marks[2], risk, warned, notices, restored:restored.ink[1].map(x=>x.p[0]), recovered};
      });
      ok('필기 용량 부족에서 지운 획은 복구하지 않고 이미 저장된 획과 최신 답안 보존', v.saved?.length===1 && v.saved[0].p[0]===.3 && v.marked[0]===2 && /일부 필기/.test(v.notices));
      ok('새 필기 미저장도 종료 경고, 공간 확보 후 최신 필기 전체 저장', v.risk && v.warned && v.recovered && JSON.stringify(v.restored)==='[0.3,0.5]');
      await p.close();
    })(),
    (async () => {
      const p = await page(); await p.evaluate(async () => { const { S } = await import('/js/core/state.js'), D = await import('/js/exam/draft.js'); S.run = { mode: 'one', cfg: {}, i: 0, done: [], owner: D.startOwner(), queue: [{ key: 'math', q: 30, ans: { 1: 3 }, ink: { 1: 'x'.repeat(200000) } }] }; window.save = a => { S.run.queue[0].ans = a; D.saveRun(true); }; window.risk = D.draftAtRisk; });
      await p.fill5(50000); await p.evaluate(() => window.save({ 1: 3, 2: 5 })); const x = await p.ls('examRun');
      ok('필기가 많아 못 담아도 답안은 남음', x.run.queue[0].ans[2] === 5 && !x.run.queue[0].ink && /답안만 임시 저장/.test(await p.toasts()));
      await p.fill5(1000);
      const danger = await p.evaluate(() => { window.save({ 1: 3, 2: 5, fixture: 'x'.repeat(200000) }); const e=new Event('beforeunload',{cancelable:true}); return [window.risk(), !dispatchEvent(e)]; });
      ok('답안 자체를 저장하지 못하면 새로고침·탭 종료를 경고', danger.every(Boolean));
      const recovered = await p.evaluate(() => { localStorage.removeItem('other'); window.save({1:3,2:5}); return !window.risk() && dispatchEvent(new Event('beforeunload',{cancelable:true})); });
      ok('저장 성공하면 종료 경고가 풀림', recovered);
      await p.fill5(50000);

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
      await p.go('records'); await p.click('.rbackup summary'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#exp')]), file = JSON.parse(await readFile(await d.path(), 'utf8'));
      const q = await page({ records: [rec(2)] }); await q.go('records'); for (let i = 0; i < 2; i++) { await q.setInputFiles('#imp', J(file)); await q.waitForFunction(() => /불러왔습니다/.test(document.body.textContent)); await q.waitForTimeout(150); }
      const st = await q.ls('study'), pn = await q.ls('photoNotes');
      ok('간단 백업에 사진 풀이와 직접 추가 표시가 남음(두 번 넣어도 하나)', pn.length === 1 && pn[0].memo === '메모' && st.length === 2 && st.find(x => x.id === 's1').manual === 1 && !st.find(x => x.id === 's2').manual, JSON.stringify([pn, st]));
    })(),
  ]);
  assert.deepEqual(errs, []); console.log(`STORAGE OK (${n})`);
} catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
