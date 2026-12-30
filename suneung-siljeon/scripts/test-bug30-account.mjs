// 계정 동기화와 뒤로 가기: node suneung-siljeon/scripts/test-bug30-account.mjs
// 두 기기(저장소 둘)와 두 탭(같은 저장소)을 메모리 안의 가짜 서버에 붙여, 만든 자료가 사라지거나 지운 자료가 되살아나지 않는지 봐요. 바깥 요청은 없어요
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { registerHooks } from 'node:module';
registerHooks({
  resolve: (s, c, next) => (s.startsWith('https://esm.sh/') ? { url: 'fake:sb', shortCircuit: true } : s.endsWith('/config.js') ? { url: 'fake:cfg', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === 'fake:sb' ? { format: 'module', source: 'export const createClient = () => globalThis.fakeServer();', shortCircuit: true }
    : u === 'fake:cfg' ? { format: 'module', source: "export const CONFIG = { SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_ANON_KEY: 'k' };", shortCircuit: true } : next(u, c)),
});
const als = new AsyncLocalStorage(), idle = { m: new Map(), i: 0 }, now = () => als.getStore() || idle;
globalThis.localStorage = { getItem: k => now().m.get(k) ?? null, setItem: (k, v) => { if (now().full?.(k)) throw new Error('QuotaExceeded'); now().m.set(k, String(v)); }, removeItem: k => now().m.delete(k), key: i => [...now().m.keys()][i] ?? null, get length() { return now().m.size; } };
// 같은 기기의 탭끼리만 차례를 기다리는 잠금
const locks = { asked: 0, request(name, opts, f) { locks.asked++; const d = now().m, run = (d.lock || Promise.resolve()).then(f); d.lock = run.catch(() => {}); return run; } };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, locks }, configurable: true });
globalThis.window = globalThis; const on = {}; globalThis.addEventListener = (k, f) => (on[k] ||= []).push(f); globalThis.matchMedia = () => ({ matches: true, addEventListener() {} }); globalThis.scrollTo = () => {};
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'isConnected' ? false : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : k in t ? t[k] : el()), set: (t, k, v) => { t[k] = v; return true; }, apply: () => el() });
globalThis.document = { title: '수능실전', body: { dataset: {}, classList: { remove() {}, add() {}, toggle() {}, contains: () => false } }, documentElement: el(), querySelector: () => el(), querySelectorAll: () => [], getElementById: () => null, createElement: () => el(), addEventListener() {}, activeElement: null };
// 방문 기록: 주소의 # 뒤만 흉내 내요
const visits = ['']; let at = 0, shown = '';
const hash = () => (visits[at] ? '#' + visits[at] : ''), moved = () => { const oldURL = 'http://x/' + shown; shown = hash(); (on.hashchange || []).forEach(f => f({ oldURL })); };
globalThis.location = { search: '', href: 'http://x/', get hash() { return hash(); }, set hash(v) { v = String(v).replace(/^#/, ''); if (v === visits[at]) return; visits.length = at + 1; visits.push(v); at++; moved(); } };
globalThis.history = { state: null, replaceState(s, t, u) { visits[at] = String(u).split('#')[1] ?? ''; shown = hash(); } };
const back = () => { at--; moved(); };

const db = { records: [], user_data: [] }; let rnd = () => 0;
const wait = async () => { for (let k = rnd() * 6 | 0; k >= 0; k--) await null; };
const call = async f => { await wait(); now().during?.(); const r = f(); await wait(); now().during?.(); return r; };
let user = { id: 'u', user_metadata: {} }, answer;
globalThis.fakeServer = () => ({ auth: { onAuthStateChange() {}, signOut: async () => {}, updateUser: ({ data }) => new Promise(ok => { answer = () => ok({ data: { user: { ...user, user_metadata: data } } }); }), getSession: async () => ({ data: { session: user && { user } } }) }, from: t => {
  const pk = t === 'records' ? 'id' : 'key', o = { select: () => o, order: () => o, eq: () => o, maybeSingle: async () => ({ data: { plan: 'free' } }),
    range: (a, b) => call(() => ({ data: structuredClone([...(db[t] || [])].sort((x, y) => (x[pk] < y[pk] ? -1 : 1)).slice(a, b + 1)) })),
    upsert: rows => ({ select: () => call(() => { const data = []; for (const r of rows) if (!db[t].some(x => x[pk] === r[pk])) { db[t].push(structuredClone(r)); data.push({ [pk]: r[pk] }); } return { data }; }) }),
    update: v => { const f = {}, x = { eq: (k, w) => { f[k] = w; return x; }, select: () => call(() => { const r = db[t].find(y => y[pk] === f[pk] && y.updated_at === f.updated_at); if (r) Object.assign(r, structuredClone(v)); return { data: r ? [{ [pk]: r[pk] }] : [] }; }) }; return x; } };
  return o; } });
const A = await import('../public/js/lib/account.js'), { store } = await import('../public/js/core/store.js'), { syncKv } = await import('../public/js/lib/sync-kv.js');
await A.init();
const device = () => new Map([['md.owner', '"u"']]), on1 = (m, f, more = {}) => als.run({ m, i: 0, ...more }, f);
const sync = (m, more) => on1(m, async () => { const r = await A.sync(store); if (r?.count >= 0) m.set('md.lastSync', '1'); return r; }, more);
const reset = () => { db.records = []; db.user_data = []; }, ids = l => l.map(x => x.id).sort();
const t = async (name, f) => { reset(); await f(); console.log('  ok  ', name); };

await t('두 기기에서 따로 만든 AI 자료·챌린지·성적 계산이 모두 남음', async () => {
  const L = l => l.map(id => ({ id })), M = l => Object.fromEntries(l.map(x => [x, '20번 10분']));
  const make = { 'ai2.quiz': L, 'ai2.quizWrong': L, 'ai2.vocab': L, 'ai2.essay': L, 'ai2.summary': L, 'ai2.pace': L, 'st.badges': L, 'st.chalLog': L, 'st.reviewLog': L, cp: M, acq: M,
    'ex.grade': l => ({ sems: [{ id: 'sem1', rows: L(l) }], cur: 'sem1' }), 'ex.pace': l => ({ plans: L(l) }), 'ex.target': l => ({ goals: M(l), pts: {} }), 'ex.mistake': l => ({ tags: { r: M(l) } }), 'st.plan': l => ({ t: { 0: M(l) } }), 'lf.breath': l => ({ log: M(l) }) };
  const a = device(), b = device(), put = (m, l) => on1(m, () => { for (const k in make) store.set(k, make[k](l)); });
  put(a, ['old']); await sync(a); await sync(b);
  put(a, ['p', 'old']); put(b, ['q', 'old']);
  await sync(a); await sync(b); await sync(a);
  for (const m of [a, b]) for (const k in make) for (const id of ['old', 'p', 'q']) assert.ok(m.get('md.' + k).includes(`"${id}"`), `${k}: ${id}`);
  on1(a, () => store.set('ai2.quiz', L(['p', 'q']))); await sync(a); await sync(b);
  assert.deepEqual(ids(on1(b, () => store.get('ai2.quiz'))), ['p', 'q'], '한쪽에서 지운 것은 지워짐');
});
await t('자료 없이 처음 맞춘 새 계정: 두 기기의 첫 공부 기록이 모두 남음', async () => {
  const a = device(), b = device(); await sync(a); await sync(b);
  assert.equal(a.get('md.kvBase'), '{}');
  on1(a, () => store.set('study', [{ id: 'a', date: '2026-12-30', sec: 60 }])); await new Promise(r => setTimeout(r, 5)); // 저장한 때가 같으면 원래도 합쳐요
  on1(b, () => store.set('study', [{ id: 'b', date: '2026-12-30', sec: 90 }]));
  await sync(a); await sync(b); await sync(a);
  for (const m of [a, b]) assert.deepEqual(ids(on1(m, () => store.get('study'))), ['a', 'b']);
});
await t('받은 뒤 올리기가 끊겨도, 그다음에 지운 항목이 되살아나지 않음', async () => {
  const row = (key, value, at) => ({ key, value, updated_at: new Date(at).toISOString() }), m = device(), rows = [row('study', [{ id: 'x' }, { id: 'y' }], 5000)];
  await on1(m, async () => {
    store.set('todos', { d: [{ t: '할 일' }] });
    const run = upsert => syncKv({ rows, keys: ['study', 'todos'], uid: 'u', upsert });
    await assert.rejects(run(async () => { throw new Error('Failed to fetch'); }));
    store.set('study', store.get('study').filter(r => r.id !== 'x'));
    let sent = []; await run(async p => { sent = p; });
    assert.deepEqual(ids(store.get('study')), ['y']); assert.deepEqual(ids(sent.find(r => r.key === 'study').value), ['y']);
  });
});
await t('일부만 올라가고 끊기면 올라간 것까지는 맞춘 것으로 봄', async () => {
  await on1(device(), async () => {
    store.set('study', [{ id: 'x' }, { id: 'y' }]); store.set('todos', { d: [] });
    let sent; await assert.rejects(syncKv({ rows: [], keys: ['study', 'todos'], uid: 'u', upsert: async p => { sent = p[0]; throw Object.assign(new Error('끊김'), { written: ['study'] }); } }));
    store.set('study', [{ id: 'y' }]);
    await syncKv({ rows: [structuredClone(sent)], keys: ['study'], uid: 'u', upsert: async () => {} });
    assert.deepEqual(ids(store.get('study')), ['y']);
  });
});
await t('비교 기준을 적을 자리가 없어도 이 기기 자료는 계정에 올라감', async () => {
  const a = device(), b = device();
  on1(a, () => store.set('study', [{ id: 'a', date: '2026-12-30', sec: 60 }])); await sync(a);
  on1(b, () => store.set('todos', { d: [{ t: 'b' }] }));
  await assert.rejects(sync(b, { full: k => k === 'md.kvBase' }), e => e.kvSyncStorage === true);
  assert.ok(db.user_data.some(r => r.key === 'todos'));
});
await t('한 기기의 두 탭은 차례로 맞춤 · 잠금이 없는 브라우저도 그대로 맞춤', async () => {
  const m = device(), was = locks.asked, one = () => on1(m, () => A.sync(store));
  on1(m, () => store.set('study', [{ id: 'a', date: '2026-12-30', sec: 60 }]));
  await Promise.all([one(), one()]); assert.equal(locks.asked - was, 2); assert.equal(db.user_data.filter(r => r.key === 'study').length, 1);
  navigator.locks = undefined; on1(m, () => store.set('study', [{ id: 'b', date: '2026-12-30', sec: 60 }]));
  await one(); navigator.locks = locks; assert.deepEqual(ids(db.user_data.find(r => r.key === 'study').value), ['b']);
  navigator.locks = { request: (n, { signal }) => new Promise((_, no) => { signal.addEventListener('abort', () => no(signal.reason)); }) };
  const real = setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 10000 ? 5 : ms, ...a);
  on1(m, () => store.set('study', [{ id: 'c', date: '2026-12-30', sec: 60 }]));
  try { await one(); } finally { globalThis.setTimeout = real; navigator.locks = locks; }
  assert.deepEqual(ids(db.user_data.find(r => r.key === 'study').value), ['c'], '멈춘 탭이 잠금을 쥐고 있어도 맞춤');
});
// 섞어 돌리기: 기기마다 탭이 하나나 둘, 동시에 맞추고, 서버를 기다리는 동안에도 더하고 지워요. 같은 숫자로 시작하면 늘 같은 순서예요
await t('동시에 맞추는 동안 더하고 지운 것이 모두 그대로 남음', async () => {
  const KEYS = { r: 'records', s: 'study', q: 'ai2.quiz', c: 'cards', n: 'notes' }, realNow = Date.now;
  const mk = seed => () => { seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  const read = k => { const v = store.get(KEYS[k], null); return k === 'c' ? v?.cards || [] : k === 'n' ? Object.keys(v || {}).map(id => ({ id })) : v || []; };
  const write = (k, l) => { const n = k === 'n' && store.get('notes', {}); store.set(KEYS[k], k === 'c' ? { decks: [], cards: l } : k === 'n' ? Object.fromEntries(l.map(x => [x.id, n[x.id] || { memo: x.id }])) : l); };
  try {
    for (let seed = 1; seed <= 150; seed++) {
      reset(); rnd = mk(seed); const devs = [device(), device()], skew = [0, (rnd() - .5) * 1e8], alive = {}, dead = {}; let n = 0, clock = 1.8e12;
      for (const k in KEYS) { alive[k] = new Set(); dead[k] = new Set(); }
      Date.now = () => Math.round(clock + skew[now().i]); // 두 기기의 시계가 하루 넘게 달라요
      const edit = () => { clock += 1 + rnd() * 5000; const k = Object.keys(KEYS)[rnd() * 5 | 0], l = read(k);
        if (rnd() < .6 || !l.length) { const id = k + ++n; write(k, [...l, { id, date: '2026-12-01', sec: n, score: 1, max: 2 }]); alive[k].add(id); }
        else { const { id } = l[rnd() * l.length | 0]; write(k, l.filter(y => y.id !== id)); if (k === 'r') store.set('deleted', [...store.get('deleted', []), id]); alive[k].delete(id); dead[k].add(id); } };
      const go = (i, live) => als.run({ m: devs[i], i, during: live ? () => { if (rnd() < .2) edit(); } : null }, async () => { try { await A.sync(store); devs[i].set('md.lastSync', '1'); } catch (e) { assert.equal(e.name, 'SyncConflict'); } });
      for (let s = 0; s < 12; s++) {
        const i = rnd() * 2 | 0; als.run({ m: devs[i], i }, () => { for (let e = rnd() * 3 | 0; e >= 0; e--) edit(); });
        const jobs = []; for (const d of [0, 1]) for (let tab = 0; tab <= seed % 2; tab++) if (rnd() < .45) jobs.push(go(d, rnd() < .6)); await Promise.all(jobs);
      }
      for (let i = 0; i < 6; i++) await go(i % 2, false);
      for (const i of [0, 1]) als.run({ m: devs[i], i }, () => { for (const k in KEYS) { const have = new Set(read(k).map(x => x.id));
        assert.deepEqual([[...alive[k]].filter(x => !have.has(x)), [...dead[k]].filter(x => have.has(x))], [[], []], `시작 숫자 ${seed}, 기기 ${i}, ${KEYS[k]}: [사라진 것, 되살아난 것]`); } });
    }
  } finally { Date.now = realNow; rnd = () => 0; }
});
await t('계정 종류를 바꾸는 중에 로그아웃하면 늦은 답이 앞 계정을 되살리지 않음', async () => {
  const tick = () => new Promise(r => setTimeout(r)), first = A.setKind('academy'); await tick(); answer(); assert.equal(await first, true); assert.equal(A.kind(), 'academy');
  const late = A.setKind('student'); await tick(); user = null; await A.signOut(); answer(); assert.equal(await late, false);
  assert.equal(A.currentUser(), null); assert.equal(A.signedIn(), false);
});
await t('주소에 #이 없는 첫 화면으로 뒤로 가기', async () => {
  idle.m.set('md.seenWelcome', 'true');
  const { go, render, registerViews } = await import('../public/js/core/router.js'), drawn = [], view = () => document.body.dataset.view;
  registerViews(Object.fromEntries(['home', 'setup', 'notes', 'welcome', 'account'].map(v => [v, () => drawn.push(v)])));
  render(); assert.equal(view() + hash(), 'home');
  go('setup'); go('notes'); back(); assert.equal(view() + hash(), 'setup#setup');
  back(); assert.equal(view() + hash(), 'home');
  // 로그인 링크의 토큰만 지워 주소가 빈 때는 화면을 옮기지 않아요
  go('account'); visits[at] = 'access_token=x&type=signup'; shown = hash(); visits[at] = ''; const n = drawn.length; moved(); assert.equal(view(), 'account'); assert.equal(drawn.length, n);
});
console.log('BUG30 ACCOUNT OK'); process.exit(0);
