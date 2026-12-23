// 느린 응답이 다른 계정의 기기 사본이나 업로드를 뒤늦게 바꾸지 않는지 가짜 서버로 검사합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/js/', import.meta.url)), base = 'http://localhost';
const FAKE = `
  let auth, current = { id: 'a' }; window.upserts = []; window.hold = '';
  window.changeUser = id => { current = { id }; auth('SIGNED_IN', { user: current }); };
  const q = table => {
    const o = { select: () => o, order: () => o, eq: () => o,
      maybeSingle: async () => ({ data: null, error: null }),
      range: async () => { if (window.hold === table) await new Promise(r => { window.release = r; }); return { data: [], error: null }; },
      upsert: rows => { const job = (async () => { window.upserts.push({ account: current.id, table, rows }); if (window.hold === 'upsert') await new Promise(r => { window.release = r; }); return { error: null, data: rows.map(r => ({ [table === 'records' ? 'id' : 'key']: r[table === 'records' ? 'id' : 'key'] })) }; })(); return { then: (a,b) => job.then(a,b), select: () => job }; } };
    return o;
  };
  export const createClient = () => ({ from: q, auth: { onAuthStateChange(fn) { auth = fn; }, getSession: async () => ({ data: { session: { user: current } } }) } });
`;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block' }), p = await ctx.newPage();
  await ctx.route('**/*', r => {
    const { origin, pathname } = new URL(r.request().url());
    if (origin === 'https://esm.sh') return r.fulfill({ contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: FAKE });
    if (origin !== base) return r.abort();
    if (pathname === '/') return r.fulfill({ contentType: 'text/html', body: '<main></main>' });
    if (pathname === '/config.js') return r.fulfill({ contentType: 'application/javascript', body: "export const CONFIG = { SUPABASE_URL:'https://fixture.invalid', SUPABASE_ANON_KEY:'fixture' };" });
    const file = path.resolve(root, '.' + pathname);
    return file.startsWith(root) && file.endsWith('.js') ? r.fulfill({ path: file, contentType: 'application/javascript' }) : r.abort();
  });
  await p.goto(base);
  const result = await p.evaluate(async () => {
    const A = await import('./lib/account.js');
    // 동기화의 서버 호출은 가짜이며 실제 사용자나 기록을 쓰지 않습니다.
    const plain = { get: (k, d) => JSON.parse(localStorage.getItem('md.' + k)) ?? d, set: (k, v) => localStorage.setItem('md.' + k, JSON.stringify(v)) };
    await A.init();
    plain.set('records', [{ id: 'a-only', date: '2026-12-23', score: 90 }]);
    window.hold = 'records';
    const pending = A.sync(plain);
    while (!window.release) await new Promise(r => setTimeout(r, 0));
    const changed = new Promise(resolve => A.onAuth(resolve));
    window.changeUser('b'); await changed;
    plain.set('records', [{ id: 'b-only', date: '2026-12-23', score: 40 }]);
    const release = window.release; window.hold = ''; window.release = null; release();
    const skipped = await pending;
    return { skipped: skipped.skipped, records: plain.get('records', []).map(r => r.id), upserts: window.upserts };
  });
  assert.deepEqual(result, { skipped: true, records: ['b-only'], upserts: [] });
  const kv = await p.evaluate(async () => {
    const { syncKv } = await import('./lib/sync-kv.js');
    localStorage.setItem('md.notes', '{"b":{}}');
    let valid = true, release, uploaded;
    const job = syncKv({ rows: [], keys: ['notes'], uid: 'b', current: () => valid, upsert: data => { uploaded = data; return new Promise(r => { release = r; }); } });
    while (!release) await new Promise(r => setTimeout(r, 0));
    valid = false;
    localStorage.removeItem('md.kvBase'); localStorage.removeItem('md.kvStamp');
    release(); await job;
    return { accounts: uploaded.map(r => r.user_id), base: localStorage.getItem('md.kvBase'), stamp: localStorage.getItem('md.kvStamp') };
  });
  assert.deepEqual(kv, { accounts: ['b'], base: null, stamp: null });
  const quota = await p.evaluate(async () => {
    const { store, runSync } = await import('./core/store.js');
    const put = Storage.prototype.setItem;
    window.failNotes = true;
    Storage.prototype.setItem = function (k, v) { if (window.failNotes && k === 'md.notes') throw new DOMException('full', 'QuotaExceededError'); return put.call(this, k, v); };
    window.upserts.length = 0;
    store.set('notes', { newest: { memo: '메모리 편집' } });
    const blocked = await runSync(), noWrites = window.upserts.length === 0;
    window.failNotes = false;
    const synced = await runSync();
    const note = window.upserts.flatMap(x => x.rows).find(row => row.key === 'notes');
    return { blocked, noWrites, synced, note: note?.value, account: note?.user_id };
  });
  assert.deepEqual(quota, { blocked: false, noWrites: true, synced: true, note: { newest: { memo: '메모리 편집' } }, account: 'b' });
  console.log('ACCOUNT ISOLATION OK · 늦은 기록 응답과 동기화 완료 표시에 계정 보호 적용');
} finally { await browser.close(); }
