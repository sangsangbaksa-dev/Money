import { waitForResolved } from './wait-resolved.mjs';
// 계정 동기화 테스트: node suneung-siljeon/scripts/test-sync.mjs
// 진짜 서버 대신 이 파일 안의 가짜 서버를 두 기기(브라우저 두 개)가 같이 써요. 진짜 서버처럼
//  · 여러 줄을 한 번에 올릴 때 어떤 줄에 없는 칸은 null로 채우고(supabase-js upsert의 defaultToNull)
//  · records.deleted가 null이면 거절해요(not null 칸)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();

const db = { records: [], user_data: [] }; let reads = 0, conflicts = 0, barrier = '', waiting = [], holdDelete = '', holdAck = null;
const releaseRanges = () => { barrier = ''; waiting.splice(0).forEach(f => f()); };
// fetchAll은 빈 페이지까지 읽습니다. 첫 페이지만 동시에 읽히면 느린 기기가
// 다음 페이지에서 빠른 기기의 새 행을 발견해 충돌 없이 합칠 수 있습니다.
// 같은 행을 쓰는 요청 둘이 도착하면 가짜 서버에서 차례로 실제 조건을 검사합니다.
let writeRace;
const call = (t, op, a, b) => {
  if (t === writeRace?.table && op !== 'range') {
    const field = t === 'records' ? 'id' : 'key';
    const rows = op === 'update' ? [b] : [].concat(a);
    if (rows.some(r => r[field] === writeRace.id)) return new Promise(resolve => {
      const race = writeRace;
      race.queue.push(() => resolve(call(t, op, a, b)));
      if (race.queue.length === 2) race.release();
    });
  }
  if (!db[t]) return { data: [], error: null };
  if (op === 'range') {
    reads++; const result = { data: structuredClone(db[t].slice(a, b + 1)), error: null };
    if (t === barrier) return new Promise(resolve => {
      waiting.push(() => resolve(result)); if (waiting.length === 2) releaseRanges();
    });
    return result;
  }
  if (op === 'update') {
    const d = db[t], r = d.find(x => Object.entries(b).every(([k,v]) => x[k] === v));
    if (!r) { conflicts++; return { data: [], error: null }; }
    Object.assign(r, a); const k = t === 'records' ? 'id' : 'key', result = { data: [{ [k]: r[k] }], error: null };
    if (t === 'records' && r.id === holdDelete && a.deleted === true) return new Promise(resolve => { holdAck = () => { holdDelete = ''; holdAck = null; resolve(result); }; });
    return result;
  }
  const list = [].concat(a), cols = new Set(list.flatMap(x => Object.keys(x))), k = t === 'records' ? 'id' : 'key';
  const rows = list.map(x => Object.fromEntries([...cols].map(c => [c, x[c] ?? null])));
  if (t === 'records' && rows.some(x => cols.has('deleted') && x.deleted === null)) return { data: null, error: { message: 'null value in column "deleted" violates not-null constraint' } };
  const written = [];
  for (const x of rows) { const i = db[t].findIndex(r => r[k] === x[k]); if (i < 0) db[t].push({ ...(t === 'records' ? { deleted: false } : {}), ...x }); else if (b?.ignoreDuplicates) { conflicts++; continue; } else db[t][i] = { ...db[t][i], ...x }; written.push({ [k]: x[k] }); }
  return { data: written, error: null };
};
const FAKE = `const user = { id: 'u1', email: 'a@b.c', user_metadata: { kind: 'student' } };
const err = e => { if (!e) return null; const x = new Error(e.message); return x; };
const q = t => { const o = { select: () => o, order: () => o, eq: () => o, maybeSingle: async () => ({ data: null, error: null }),
  range: async (a, b) => { const r = await window.__db(t, 'range', a, b); return { data: r.data, error: err(r.error) }; },
  upsert: (l, opts) => { const job = window.__db(t, 'upsert', JSON.parse(JSON.stringify(l)), opts || {}).then(r => ({ ...r, error: err(r.error) })); return { then: (a,b) => job.then(a,b), select: () => job }; },
  update: v => { const f = {}, x = { eq: (k,v) => { f[k] = v; return x; }, select: () => window.__db(t, 'update', v, f).then(r => ({ ...r, error: err(r.error) })) }; return x; }, then: r => r({ data: [], error: null }) }; return o; };
export const createClient = () => ({ from: q, rpc: async () => ({ data: null, error: null }), channel: () => ({ on() { return this; }, subscribe() { return this; } }),
  auth: { onAuthStateChange: () => ({}), getSession: async () => ({ data: { session: { user, access_token: 'x' } } }) } });`;
const rec = (id, date, score) => ({ id, date, type: 'suneung', title: id, subject: '국어', score, max: 100, right: 40, total: 45, wrong: [{ q: 7, a: '2', k: '4' }], used: 4000 });
const errs = [];
async function device(seed) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.exposeFunction('__db', call);
  await ctx.route(/^https:/, r => r.abort());
  await ctx.route(/esm\.sh/, r => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }));
  await ctx.addInitScript(s => { if (localStorage.getItem('md.seenWelcome')) return; for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, { seenWelcome: true, mig: 1, owner: 'u1', ...seed });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  p.ready = () => waitForResolved(p, async () => !!(await import('/js/lib/account.js')).currentUser(), null, { timeout: 15000 });
  await p.goto(base + '#home'); await p.ready();
  // 앱이 스스로 하는 동기화와 겹치면 끝날 때까지 다시 해요
  p.sync = () => p.evaluate(async () => { const s = await import('/js/core/store.js'); for (let i = 0; i < 40; i++) { if (await s.runSync()) return true; await new Promise(r => setTimeout(r, 50)); } return false; });
  p.ids = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.records') || '[]').map(r => r.id).sort().join());
  p.nav = v => p.evaluate(v => { location.hash = v; }, v);
  p.del = async id => { await p.nav('home'); await p.nav('records'); await p.waitForSelector(`[data-del="${id}"]`, { state: 'attached' }); await p.evaluate(id => { document.querySelector(`[data-del="${id}"]`).click(); }, id); await p.click('.dlg .btn.pri, .dlg .btn.danger'); await p.waitForSelector(`[data-del="${id}"]`, { state: 'detached' }); };
  return p;
}
const srvIds = () => db.records.filter(r => !r.deleted).map(r => r.id).sort().join();
const t = async (n, f) => { await f(); console.log('  ok  ', n); };
try {
  const R = [rec('r1', '2026-12-01', 70), rec('r2', '2026-12-02', 75), rec('r3', '2026-12-03', 80)];
  const A = await device({ records: R });
  await t('첫 동기화로 서버에 올라감', async () => { assert.ok(await A.sync()); assert.equal(srvIds(), 'r1,r2,r3'); });
  const B = await device({});
  await t('두 번째 기기가 기록을 받음', async () => { assert.ok(await B.sync()); assert.equal(await B.ids(), 'r1,r2,r3'); });
  await t('기록 하나를 지우고 하나를 더한 뒤 동기화', async () => {
    await A.evaluate(() => { const R = JSON.parse(localStorage.getItem('md.records')); localStorage.setItem('md.records', JSON.stringify([...R, { ...R[0], id: 'r4', date: '2026-12-04' }])); });
    await A.del('r1');
    assert.ok(await A.sync(), '동기화 실패'); assert.equal(srvIds(), 'r2,r3,r4'); assert.ok(await B.sync()); assert.equal(await B.ids(), 'r2,r3,r4');
  });
  await t('채점 뒤에 넣은 등급·코칭·메모가 양쪽에 남음', async () => {
    await A.evaluate(async () => { const m = await import('/js/domain/model.js'), { store } = await import('/js/core/store.js'); m.setGrade('r3', 2); m.setMemo('r3', '잠 부족'); const R = store.get('records', []); R.find(x => x.id === 'r3').coach = '코칭'; store.set('records', R); });
    assert.ok(await A.sync()); assert.ok(await A.sync()); assert.ok(await B.sync());
    for (const p of [A, B]) assert.deepEqual(await p.evaluate(() => { const r = JSON.parse(localStorage.getItem('md.records')).find(x => x.id === 'r3'); return [r.grade, r.memo, r.coach]; }), [2, '잠 부족', '코칭']);
  });
  await t('지운 기록을 백업 파일로 되살리면 동기화 뒤에도 남음', async () => {
    await A.nav('home'); await A.nav('records'); await A.waitForSelector('#imp', { state: 'attached' });
    await A.setInputFiles('#imp', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ v: 2, records: R })) });
    await A.waitForFunction(() => /"r1"/.test(localStorage.getItem('md.records')));
    assert.ok(await A.sync()); assert.equal(await A.ids(), 'r1,r2,r3,r4'); assert.equal(srvIds(), 'r1,r2,r3,r4'); assert.ok(await B.sync()); assert.equal(await B.ids(), 'r1,r2,r3,r4');
  });
  await t('되살린 기록을 다른 기기에서 다시 지우면 양쪽에서 사라짐', async () => {
    await B.del('r1'); assert.ok(await B.sync()); assert.ok(await A.sync()); assert.equal(srvIds(), 'r2,r3,r4'); assert.equal(await A.ids(), 'r2,r3,r4'); assert.ok(await B.sync()); assert.equal(await B.ids(), 'r2,r3,r4');
  });
  await t('다른 계정에서 만든 전체 백업을 복원해도 지워지지 않음', async () => {
    const data = { 'md.owner': '"옛계정"', 'md.deleted': '["r2"]', 'md.records': JSON.stringify([...R, rec('r9', '2026-12-09', 90)]), 'md.cards': JSON.stringify({ decks: [], cards: [{ id: 'c1', deck: '', front: 'a', back: '가' }] }) };
    await B.nav('lf-backup'); await B.waitForSelector('#lfbFile', { state: 'attached' }); await B.evaluate(() => { document.querySelector('#lfbSafe').checked = false; });
    await B.setInputFiles('#lfbFile', { name: 'all.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'markingday', version: 1, exportedAt: '2026-12-10T00:00:00Z', data })) });
    await Promise.all([B.waitForEvent('load', { timeout: 10000 }), B.click('.dlg .btn.pri')]); await B.ready();
    assert.ok(await B.sync()); assert.equal(await B.ids(), 'r1,r2,r3,r4,r9'); assert.equal(srvIds(), 'r1,r2,r3,r4,r9');
    assert.equal(await B.evaluate(() => JSON.parse(localStorage.getItem('md.cards')).cards.length), 1); assert.equal(db.user_data.find(x => x.key === 'cards')?.value.cards.length, 1);
    assert.ok(await A.sync()); assert.equal(await A.ids(), 'r1,r2,r3,r4,r9');
  });
  const local = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k);
  const edit = (p, k, f) => p.evaluate(async ([k, f]) => { const { store } = await import('/js/core/store.js'); store.set(k, new Function('v', 'return ' + f)(store.get(k, null))); }, [k, f]);
  // 예약된 자동 동기화가 먼저 달려가면 경쟁을 아예 재현하지 못하므로 해당 구간에서만 예약을 취소합니다.
  const quiesce = p => p.evaluate(async () => {
    const s = await import('/js/core/store.js'); clearTimeout(s.syncT);
    for (let i = 0; s.syncing && i < 100; ++i) await new Promise(r => setTimeout(r, 30));
    clearTimeout(s.syncT); return !s.syncing;
  });
  const raceEdit = (p, k, f) => p.evaluate(async ([k, f]) => {
    const s = await import('/js/core/store.js'), store = s.store;
    store.set(k, new Function('v', 'return ' + f)(store.get(k, null))); clearTimeout(s.syncT);
  }, [k, f]);
  const prepRace = async () => assert.ok((await Promise.all([quiesce(A), quiesce(B)])).every(Boolean));
  const compete = async (table, id) => {
    const n = conflicts;
    const race = writeRace = { table, id, queue: [], release() {
      if (writeRace !== race) return;
      writeRace = null;
      for (const save of race.queue) save();
    } };
    const stop = setTimeout(race.release, 6000);
    try { assert.ok((await Promise.all([A.sync(), B.sync()])).every(Boolean)); }
    finally { clearTimeout(stop); race.release(); }
    assert.equal(race.queue.length, 2, id + ': 두 기기가 모두 쓰기 전에 대기해야 함');
    assert.ok(conflicts > n, id + ': 실제 조건부 쓰기 충돌을 재현해야 함');
  };
  const both = async () => { assert.ok(await A.sync()); assert.ok(await B.sync()); assert.ok(await A.sync()); };
  const agree = async k => { const [a, b] = [await local(A, k), await local(B, k)]; assert.deepEqual(a, b, k + ': 두 기기가 다름'); assert.deepEqual(db.user_data.find(x => x.key === k).value, a, k + ': 서버가 다름'); return a; };
  await t('두 기기에서 따로 적은 공부 시간·카드·오답노트·할 일이 모두 남음', async () => {
    await edit(A, 'study', "[{ id: 's1', date: '2026-12-20', subject: '국어', sec: 600 }]");
    await edit(A, 'cards', "({ decks: [], cards: ['1', '2', '3'].map(id => ({ id, deck: '', front: 'f' + id, back: 'b' + id, ivl: 0 })) })");
    await edit(A, 'notes', "({ 'r2:7': { status: 'open', memo: '' }, 'r3:7': { status: 'open', memo: '' } })"); await edit(A, 'todos', "({ '2026-12-20': [{ t: 'x', done: false }] })");
    await both();
    await edit(A, 'study', "[...v, { id: 'phone', date: '2026-12-21', subject: '수학', sec: 1200 }]"); await edit(A, 'cards', "({ ...v, cards: v.cards.map(c => (c.id === '1' ? { ...c, ivl: 3 } : c)) })"); await edit(A, 'notes', "({ ...v, 'r2:7': { ...v['r2:7'], memo: '휴대폰' } })"); await edit(A, 'todos', "({ '2026-12-20': [{ t: 'x', done: true }] })");
    await edit(B, 'study', "[...v, { id: 'laptop', date: '2026-12-21', subject: '영어', sec: 1800 }]"); await edit(B, 'cards', "({ ...v, cards: v.cards.filter(c => c.id !== '3').map(c => (c.id === '2' ? { ...c, ivl: 8 } : c)) })"); await edit(B, 'notes', "({ ...v, 'r3:7': { ...v['r3:7'], memo: '노트북' } })"); await edit(B, 'todos', "({ ...v, '2026-12-21': [{ t: 'y', done: false }] })");
    await both();
    assert.deepEqual((await agree('study')).map(x => x.id).sort(), ['laptop', 'phone', 's1']); assert.deepEqual((await agree('cards')).cards.map(x => [x.id, x.ivl]), [['1', 3], ['2', 8]]);
    const n = await agree('notes'); assert.deepEqual([n['r2:7'].memo, n['r3:7'].memo], ['휴대폰', '노트북']); assert.deepEqual(await agree('todos'), { '2026-12-20': [{ t: 'x', done: true }], '2026-12-21': [{ t: 'y', done: false }] });
  });
  await t('같은 오답노트의 해결 이력과 다른 기기의 메모를 모두 보존',async()=>{
    await edit(A,'notes',"({...v,'r2:7':{status:'open',tries:0,memo:'',unit:'수열',due:'2026-12-24'}})");await both();
    await edit(A,'notes',"({...v,'r2:7':{...v['r2:7'],status:'done',tries:1,solved:'2026-12-25'}})");
    await edit(B,'notes',"({...v,'r2:7':{...v['r2:7'],memo:'복습 메모',unit:'미적분'}})");
    await both();
    assert.deepEqual((await agree('notes'))['r2:7'],{status:'done',tries:1,solved:'2026-12-25',memo:'복습 메모',unit:'미적분',due:'2026-12-24'});
  });
  await t('시계가 1시간 느린 기기에서 바꾼 것도 올라감', async () => {
    await B.evaluate(() => { const now = Date.now; Date.now = () => now() - 3600000; }); await edit(B, 'goals', "({ dday: { label: '기말', date: '2026-12-30' }, targets: { 국어: 91 } })"); await both();
    assert.equal((await agree('goals')).dday.label, '기말'); await edit(B, 'goals', "({ ...v, targets: { 국어: 95 } })"); await both(); assert.equal((await agree('goals')).targets.국어, 95);
  });
  await t('바뀐 것이 없으면 서버에 아무것도 올리지 않음', async () => { const s = JSON.stringify(db); await both(); assert.equal(JSON.stringify(db), s); });
  await t('맞춘 표시(kvBase)가 없는 예전 기기도 그대로 이어짐', async () => {
    const s = JSON.stringify(db.user_data); await A.evaluate(() => localStorage.removeItem('md.kvBase')); assert.ok(await A.sync()); assert.equal(JSON.stringify(db.user_data), s);
    await edit(A, 'study', "v.filter(x => x.id !== 's1')"); await both(); assert.deepEqual((await agree('study')).map(x => x.id).sort(), ['laptop', 'phone']);
  });
  await t('두 기기가 같은 서버 값을 동시에 읽고 올려도 서로의 공부 시간을 덮지 않음', async () => {
    await prepRace();
    await raceEdit(A, 'study', "[...v, { id: 'parallel-a', date: '2026-12-22', subject: '수학', sec: 180 }]");
    await raceEdit(B, 'study', "[...v, { id: 'parallel-b', date: '2026-12-22', subject: '국어', sec: 240 }]");
    await compete('user_data', 'study');
    await both(); const l = await agree('study');
    assert.ok(l.some(x => x.id === 'parallel-a') && l.some(x => x.id === 'parallel-b'));
  });
  await t('새 목록도 두 기기가 동시에 만들면 두 쪽에서 만든 항목을 합침', async () => {
    await prepRace();
    assert.ok(!db.user_data.some(x => x.key === 'blank'));
    await raceEdit(A, 'blank', "[{ id:'first-a', topic:'수학', d:'2026-12-22' }]");
    await raceEdit(B, 'blank', "[{ id:'first-b', topic:'국어', d:'2026-12-22' }]");
    await compete('user_data', 'blank'); await both();
    assert.deepEqual((await agree('blank')).map(x => x.id).sort(), ['first-a', 'first-b']);
  });
  await t('같은 시험 기록의 메모와 등급을 두 기기에서 동시에 수정해도 모두 남음', async () => {
    await prepRace();
    await A.evaluate(async () => { (await import('/js/domain/model.js')).setMemo('r3', '동시 메모'); clearTimeout((await import('/js/core/store.js')).syncT); });
    await B.evaluate(async () => { (await import('/js/domain/model.js')).setGrade('r3', 4); clearTimeout((await import('/js/core/store.js')).syncT); });
    await compete('records', 'r3'); await both();
    for (const p of [A, B]) {
      const r = (await local(p, 'records')).find(x => x.id === 'r3');
      assert.equal(r.memo, '동시 메모'); assert.equal(r.grade, 4);
    }
  });
  await t('다른 기기에서 메모를 쓰는 중 시험 기록을 지워도 되살아나지 않음', async () => {
    await A.del('r4');
    await B.evaluate(async () => (await import('/js/domain/model.js')).setMemo('r4', '삭제 경쟁'));
    barrier = 'records'; const stop = setTimeout(releaseRanges, 3000);
    try { assert.ok((await Promise.all([A.sync(), B.sync()])).every(Boolean)); } finally { clearTimeout(stop); releaseRanges(); }
    await both(); assert.ok(db.records.find(x => x.id === 'r4').deleted);
    for (const p of [A,B]) assert.ok(!(await local(p,'records')).some(r => r.id === 'r4'));
  });
  for(const phase of ['before-write','after-write'])await t('삭제 동기화 중 백업으로 되살린 시험을 보존: '+phase, async () => {
    const revivedRecord=rec('race-restore-'+phase,'2026-12-10',83),id=revivedRecord.id;
    await prepRace();await raceEdit(A,'records',`[...v, ${JSON.stringify(revivedRecord)}]`);await both();
    await prepRace();await A.del(id);assert.ok(await quiesce(A));
    if(phase==='before-write')barrier='records';else holdDelete=id;
    const flight=A.sync();
    try{
      for(let i=0;i<150&&!(phase==='before-write'?waiting.length:holdAck);i++)await new Promise(r=>setTimeout(r,20));
      assert.ok(phase==='before-write'?waiting.length===1:holdAck,'동기화 중 대기 미재현');
      if(phase==='after-write')assert.equal(db.records.find(x=>x.id===id).deleted,true,'서버 삭제 뒤 응답 대기');
      await A.setInputFiles('#imp',{name:'revive.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[{...revivedRecord,memo:'복원한 메모'}]}))});
      await A.waitForFunction(id=>JSON.parse(localStorage.getItem('md.records')).some(r=>r.id===id),id);
      await A.evaluate(async()=>clearTimeout((await import('/js/core/store.js')).syncT));
    }finally{releaseRanges();holdAck?.();holdDelete='';}
    assert.ok(await flight);
    const current=await local(A,'records');
    assert.equal(current.find(r=>r.id===id)?.memo,'복원한 메모','동기화 중 복원한 시험이 사라짐');
    assert.ok((await local(A,'revived')).includes(id),'복원 전송 표시 유실');
    if(phase==='before-write')assert.equal(db.records.find(x=>x.id===id).deleted,false,'사용자가 취소한 삭제를 서버에 전송');
    await both();assert.equal(db.records.find(x=>x.id===id).deleted,false);
    for(const p of [A,B])assert.equal((await local(p,'records')).find(r=>r.id===id)?.memo,'복원한 메모');
  });
  await t('기기 저장 실패 시 동기화 기록과 삭제 표시를 같은 상태로 유지', async () => {
    await prepRace();await raceEdit(A,'records',`[...v,${JSON.stringify(rec('atomic-delete','2026-12-20',82))}]`);await both();
    await prepRace();await A.del('atomic-delete');assert.ok(await quiesce(A));
    await raceEdit(B,'records',`[...v,${JSON.stringify(rec('atomic-new','2026-12-21',84))}]`);assert.ok(await B.sync());
    const before=[await local(A,'records'),await local(A,'deleted')];
    await A.evaluate(()=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.blockRecordSync===k&&this===localStorage)throw new DOMException('full','QuotaExceededError');return set.call(this,k,v)};});
    for(const k of ['md.records','md.deleted']){
      await A.evaluate(k=>window.blockRecordSync=k,k);
      const ok=await A.evaluate(async()=>(await import('/js/core/store.js')).runSync());
      assert.equal(ok,false);assert.deepEqual([await local(A,'records'),await local(A,'deleted')],before,'동기화 일부만 저장됨: '+k);
      assert.deepEqual(await A.evaluate(async()=>(await import('/js/core/store.js')).store.get('records')),before[0],'메모리에만 부분 동기화됨');
    }
    await A.evaluate(()=>window.blockRecordSync='');await both();
    assert.ok((await local(A,'records')).some(r=>r.id==='atomic-new'));assert.ok(!(await local(A,'deleted')).includes('atomic-delete'));
  });
  await t('비교 기준 저장 공간 부족 뒤 두 기기의 공부 기록을 유지', async()=>{
    await prepRace();await both();await prepRace();
    const base=await local(A,'kvBase');assert.ok(base.study);
    await A.evaluate(()=>{const set=Storage.prototype.setItem;window.blockKvBase=true;Storage.prototype.setItem=function(k,v){if(window.blockKvBase&&this===localStorage&&k==='md.kvBase')throw new DOMException('full','QuotaExceededError');return set.call(this,k,v)};});
    const ok=await A.evaluate(async()=>(await import('/js/core/store.js')).runSync());assert.equal(ok,false);
    assert.deepEqual(await local(A,'kvBase'),base,'쿼터 실패 뒤 기존 비교 기준 삭제됨');
    await A.evaluate(()=>window.blockKvBase=false);
    await raceEdit(A,'study',"[...v,{id:'quota-a',date:'2026-12-22',subject:'수학',sec:180}]");
    await A.evaluate(()=>{const stamp=JSON.parse(localStorage.getItem('md.kvStamp'));stamp.study=1;localStorage.setItem('md.kvStamp',JSON.stringify(stamp));});
    await raceEdit(B,'study',"[...v,{id:'quota-b',date:'2026-12-22',subject:'국어',sec:240}]");assert.ok(await B.sync());
    await both();const l=await agree('study');assert.ok(l.some(x=>x.id==='quota-a')&&l.some(x=>x.id==='quota-b'),'기준 저장 실패 이후 한 기기의 기록 유실');
  });
  await t('집중 타이머는 기기별로 유지되고 서버에 올리지 않음', async () => {
    await edit(A, 'focus', "({ start: Date.now(), end: Date.now() + 1500000, sub:'수학' })");
    await both();
    assert.ok(!db.user_data.some(x => x.key === 'focus'));
    assert.equal(await local(B, 'focus'), null);
  });
  await t('동기화 자체가 끝없는 새 동기화를 예약하지 않음', async () => {
    await both();
    // 앞선 편집으로 예약했던 마지막 동기화가 마무리될 때까지 기다립니다.
    await A.waitForTimeout(1900);
    const before = reads; await A.waitForTimeout(2000);
    assert.equal(reads, before, '편집하지 않았는데 계속 서버를 조회함');
  });
  assert.deepEqual(errs, []);
  console.log('SYNC OK');
} finally { await browser.close(); srv.close(); }
