// 실제 서버를 사용하지 않는 내용 기반 충돌 감지 검사.
import assert from 'node:assert/strict';
import { hash, shape, SPEC } from '../public/js/lib/merge-kv.js';
import { syncKv } from '../public/js/lib/sync-kv.js';
const m = new Map(), value = k => JSON.parse(m.get('md.' + k) ?? 'null'), put = (k, v) => m.set('md.' + k, JSON.stringify(v));
globalThis.localStorage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) };
const t = 2000, row = (key, value, updated = t) => ({ key, value, updated_at: new Date(updated).toISOString() });
const sync = async (keys, rows) => { const pushes = []; const pulled = await syncKv({ keys, rows, uid: 'fake', upsert: async p => pushes.push(...p) }); return { pulled, pushes }; };
const old = [{ id: 'a', sec: 30 }], mine = [...old, { id: 'b', sec: 60 }], theirs = [...old, { id: 'c', sec: 90 }];
put('study', mine); put('kvStamp', { study:t }); put('kvBase', { study: { t, h: shape(SPEC.study, old) } });
let result = await sync(['study'], [row('study', theirs)]);
assert.equal(result.pushes.length, 1);
assert.deepEqual(value('study').map(x => x.id).sort(), ['a', 'b', 'c']);
assert.equal(value('kvBase').study.d, hash(value('study')));
result = await sync(['study'], [row('study', value('study'), t+123)]);
assert.equal(result.pushes.length, 0); assert.equal(value('kvStamp').study, t+123);
const cfg = { sys: 'y28' };
put('cfg', { sys:'y27' }); put('kvStamp', { cfg:t }); put('kvBase', { cfg:{ t, d:hash(cfg) } });
result = await sync(['cfg'], [row('cfg', cfg)]);
assert.deepEqual(result.pushes[0].value, { sys:'y27' });
put('kvStamp', JSON.parse('{"__proto__":2000}')); put('kvBase', JSON.parse('{"__proto__":{"t":2000}}')); put('__proto__', { enabled:true });
result = await sync(['__proto__'], [row('__proto__', { enabled:false })]);
assert.equal(result.pushes.length, 1); assert.ok(Object.hasOwn(value('kvBase'), '__proto__')); assert.ok(Object.hasOwn(value('kvStamp'), '__proto__'));
m.set('md.cfg', '{ broken json');
result = await sync(['cfg'], [row('cfg', cfg)]);
assert.equal(result.pushes.length, 0); assert.deepEqual(value('cfg'), cfg);
// 동기화 비교 기준 자체의 쿼터 실패: 이전 기준을 삭제하면 다음 양방향 편집이 유실됩니다.
m.clear();put('study',old);put('kvStamp',{study:1000});put('kvBase',{study:{t:1000,d:hash(old),h:shape(SPEC.study,old)}});
const prior=value('kvBase'), set=localStorage.setItem;localStorage.setItem=(k,v)=>{if(k==='md.kvBase')throw Error('quota');return set(k,v);};
await assert.rejects(sync(['study'],[row('study',old,1000)]),e=>e.kvSyncStorage===true);
assert.deepEqual(value('kvBase'),prior,'기기 저장 실패로 이전 비교 기준 유실');
localStorage.setItem=set;put('study',mine);put('kvStamp',{study:2000});
result=await sync(['study'],[row('study',theirs,3000)]);
assert.equal(result.pushes.length,1);assert.deepEqual(value('study').map(x=>x.id).sort(),['a','b','c'],'비교 기준 저장 오류 뒤 동시 공부 기록 유실');
// 가입 전에 쓰던 기기에서 처음 로그인: 나중에 저장한 쪽만 남기지 않고 양쪽 공부 기록을 합칩니다. 한 번이라도 맞춘 기기는 예전 규칙 그대로입니다.
m.clear();put('study',mine);put('kvStamp',{study:9000});
result=await sync(['study'],[row('study',theirs,3000)]);
assert.deepEqual(value('study').map(x=>x.id).sort(),['a','b','c'],'처음 로그인할 때 계정의 공부 기록 유실');
m.clear();put('study',mine);put('kvStamp',{study:1000});put('lastSync',1);
await sync(['study'],[row('study',theirs,3000)]);assert.deepEqual(value('study'),theirs);
// 맞춰 쓰던 두 기기에서 같은 기능을 따로 처음 쓴 경우: 다른 자료의 기준은 있고 이 자료만 기준이 없습니다. 나중에 저장한 쪽이 앞 기기의 자료를 지우면 안 됩니다.
for(const stamp of [1000,9000]){
  m.clear();put('study',mine);put('kvStamp',{study:stamp,cfg:500});put('lastSync',1);put('cfg',cfg);put('kvBase',{cfg:{t:500,d:hash(cfg)}});
  await sync(['study','cfg'],[row('study',theirs,3000),row('cfg',cfg,500)]);
  assert.deepEqual(value('study').map(x=>x.id).sort(),['a','b','c'],'두 기기에서 따로 처음 만든 공부 기록 유실');
}

// ── 진짜 account.js와 store.js를 가짜 서버에 붙여 봅니다(바깥 요청 없음).
const { registerHooks } = await import('node:module');
if (!registerHooks) console.log('  건너뜀: 이 Node에는 registerHooks가 없음');
else {
  const db = { records: [], user_data: [] }, calls = [], auth = { user: { id: 'u1', email: 'a@b.kr', user_metadata: {} }, cb: null };
  let down = true, hold = null;
  // 서버 제한 흉내: 사진 메모와 기록 'big'은 한 줄이 너무 크고(23514), full이면 계정 전체 한도(008의 P0001)가 참
  let full = false, posts = 0;
  // 진짜 서버(jsonb)처럼 반쪽 난 그림 글자나 빈 글자가 있으면 묶음 전체를 22P02로 거절
  const torn = v => { let hit = false; JSON.stringify(v, (k, x) => { if (/[\ud800-\udfff\0]/u.test(k) || typeof x === 'string' && /[\ud800-\udfff\0]/u.test(x)) hit = true; return x; }); return hit ? { code: '22P02', message: 'invalid input syntax for type json' } : null; };
  const bad = r => (r.key === 'photoNotes' || r.id === 'big' && !r.deleted ? { code: '23514', message: 'new row violates check constraint "value_size"' } : null);
  globalThis.__sb = { createClient: () => ({
    from: t => { const k = t === 'records' ? 'id' : 'key', f = {}; let up = null; const o = {
      select: () => (up ? up() : o), order: () => o, eq: (a, b) => { f[a] = b; return o; }, maybeSingle: async () => ({ data: null, error: null }),
      range: async (a, b) => { if (hold && t === 'records') await hold; return { data: structuredClone(db[t].slice(a, b + 1)), error: null }; },
      upsert: rows => { up = async () => { posts++; const e = torn(rows) || (full ? { code: 'P0001', message: 'storage limit' } : rows.map(bad).find(Boolean)); if (e) return { data: null, error: e }; const fresh = rows.filter(r => !db[t].some(x => x[k] === r[k])); db[t].push(...structuredClone(fresh)); return { data: fresh.map(r => ({ [k]: r[k] })), error: null }; }; return o; },
      update: v => { up = async () => { const r = db[t].find(x => Object.entries(f).every(([a, b]) => x[a] === b)); if (!r) return { data: [], error: null }; const e = torn(v) || bad({ ...r, ...v }); if (e) return { data: null, error: e }; Object.assign(r, structuredClone(v)); return { data: [{ [k]: r[k] }], error: null }; }; return o; } }; return o; },
    auth: { onAuthStateChange: f => { auth.cb = f; }, getSession: async () => (auth.lost ? { data: { session: null }, error: Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError' }) } : { data: { session: { user: auth.user } }, error: null }), signOut: async o => { calls.push(o); return {}; } } }) };
  registerHooks({
    resolve: (s, c, next) => (s.startsWith('https://esm.sh/') ? { url: s, format: 'module', shortCircuit: true } : next(s, c)),
    load: (u, c, next) => { if (!u.startsWith('https://esm.sh/')) return next(u, c); if (down) throw new TypeError('Failed to fetch'); return { format: 'module', shortCircuit: true, source: 'export const createClient = () => globalThis.__sb.createClient();' }; } });
  const events = {}, on = (n, f) => (events[n] ||= []).push(f), fire = n => (events[n] || []).forEach(f => f());
  localStorage.key = i => [...m.keys()][i] ?? null; Object.defineProperty(localStorage, 'length', { get: () => m.size });
  globalThis.addEventListener = on; globalThis.dispatchEvent = () => true;
  let fields = []; const el = { classList: { add() {}, remove() {} }, append() {}, remove() {}, setAttribute() {}, style: {} };
  globalThis.document = { visibilityState: 'visible', addEventListener: on, querySelector: () => null, querySelectorAll: () => fields, createElement: () => ({ ...el }), body: el };
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true });
  m.clear(); m.set('sb-oqcousmcmsabxnqigmfo-auth-token', JSON.stringify({ user: auth.user }));
  const acct = await import('../public/js/lib/account.js'), S = await import('../public/js/core/store.js'), wait = ms => new Promise(r => setTimeout(r, ms));

  // 인터넷 없이 연 앱: 처음 확인은 실패하고, 연결되면 다시 켜지 않아도 계정을 확인합니다. 적던 칸이 있으면 화면을 옮길 때까지 기다립니다.
  let told = 0; acct.onAuth(u => { if (u) told++; });
  await assert.rejects(acct.init()); assert.equal(acct.currentUser(), null); assert.ok(acct.signedIn()); assert.ok(!acct.leftover());
  // 로그인 시간이 지난 기기에서 계정 서버가 답하지 않으면(세션 없음 + 오류) 로그아웃이 아니라 확인 실패입니다. null로 답하면 main.js가 보던 시험을 닫습니다.
  down = false; auth.lost = true; await assert.rejects(acct.init(), /Failed to fetch/, '확인하지 못한 로그인을 로그아웃으로 알림');
  assert.equal(acct.currentUser(), null); assert.ok(acct.signedIn()); assert.equal(told, 0);
  // 서버가 로그인을 거절하면 저장된 로그인도 지워집니다. 이때는 그대로 로그아웃입니다.
  const token = m.get('sb-oqcousmcmsabxnqigmfo-auth-token'); m.delete('sb-oqcousmcmsabxnqigmfo-auth-token');
  assert.equal(await acct.init(), null); assert.ok(!acct.signedIn()); m.set('sb-oqcousmcmsabxnqigmfo-auth-token', token); auth.lost = false;
  fields = [{ type: 'textarea', value: '쓰던 글', defaultValue: '' }]; fire('online'); await wait(20); assert.equal(acct.currentUser(), null, '적던 글이 있는데 화면을 다시 그림');
  // 재확인과 알림은 별도 타이머에서 실행됩니다. 속도를 추측하지 않고 알림을 기다립니다.
  fields = [];
  await new Promise((resolve, reject) => {
    const limit = setTimeout(() => reject(new Error('연결 뒤 로그인 알림이 오지 않음')), 1500);
    acct.onAuth(u => { if (u) { clearTimeout(limit); resolve(); } });
    fire('hashchange');
  });
  await wait(0);
  assert.equal(acct.currentUser()?.id, 'u1', '연결된 뒤 계정을 다시 확인하지 않음'); assert.equal(told, 1);

  // 서버가 받지 않는 자료가 하나 있어도 나머지는 모두 올라가고, 못 올린 것은 기기에 남아 다시 시도합니다.
  const rec = id => ({ id, date: '2026-12-20', score: 80, max: 100 });
  S.store.set('records', [rec('r1'), rec('big'), rec('r2')]); S.store.set('photoNotes', [{ id: 'p1', memo: '큰 메모' }]); S.store.set('study', old); S.store.set('goals', { targets: { 국어: 90 } }); clearTimeout(S.syncT);
  assert.equal(await S.runSync(), false); assert.match(S.syncProblem, /시험 기록/); assert.equal(value('lastSync'), null);
  assert.deepEqual(db.records.map(r => r.id).sort(), ['r1', 'r2']); assert.deepEqual(db.user_data.map(r => r.key).sort(), ['goals', 'study']);
  assert.deepEqual(value('records').map(r => r.id).sort(), ['big', 'r1', 'r2']); assert.equal(value('photoNotes').length, 1); assert.ok(!value('kvBase').photoNotes && value('kvBase').study);
  S.store.set('photoNotes', [], {}); m.delete('md.photoNotes'); S.store.set('records', value('records').filter(r => r.id !== 'big')); clearTimeout(S.syncT);
  assert.equal(await S.runSync(), true); assert.equal(S.syncProblem, ''); assert.ok(value('lastSync'));

  // 글자 수로 자르다 반쪽 난 그림 글자 하나가 전체 동기화를 막지 않고, 멀쩡한 그림 글자는 그대로 올라가며, 기기 값도 서버 값과 같아집니다.
  const half = '메모 😀 끝😀'.slice(0, -1);
  S.store.set('notes', { n1: { text: half } }); S.store.set('todos', { '2026-12-24': [{ t: '빈\0글자', done: false }] }); S.store.set('records', [...value('records'), { ...rec('torn'), memo: half, memoAt: 5 }]); clearTimeout(S.syncT);
  assert.equal(await S.runSync(), true, '깨진 글자 하나 때문에 동기화가 멈춤');
  assert.equal(db.user_data.find(r => r.key === 'notes').value.n1.text, '메모 😀 끝'); assert.equal(db.user_data.find(r => r.key === 'todos').value['2026-12-24'][0].t, '빈글자'); assert.equal(db.records.find(r => r.id === 'torn').data.memo, '메모 😀 끝');
  assert.equal(await S.runSync(), true); assert.equal(value('notes').n1.text, '메모 😀 끝'); assert.equal(value('records').find(r => r.id === 'torn').memo, '메모 😀 끝');
  const sent = JSON.stringify(db); assert.equal(await S.runSync(), true); assert.equal(JSON.stringify(db), sent, '같은 값을 계속 다시 올림');
  S.store.set('records', value('records').filter(r => r.id !== 'torn')); S.store.set('deleted', ['torn']); clearTimeout(S.syncT); await S.runSync(); db.records = db.records.filter(r => r.id !== 'torn');

  // 이미 맞추는 중에 "지금 맞추기"나 로그아웃을 눌러도 실패로 알리지 않고, 그사이 적은 것까지 올린 뒤 답합니다.
  let open; hold = new Promise(r => { open = r; }); const one = S.runSync(); await wait(5);
  S.store.set('study', mine); clearTimeout(S.syncT); const two = S.runSync(); open(); hold = null;
  assert.deepEqual(await Promise.all([one, two]), [true, true]); clearTimeout(S.syncT);
  assert.deepEqual(db.user_data.find(r => r.key === 'study').value.map(x => x.id), ['a', 'b']);

  // 서버가 답하지 않을 때: 앞의 동기화가 1분을 다 기다리고 끝났으면 로그아웃 확인이 1분을 또 기다리지 않습니다.
  const timer = globalThis.setTimeout; let waits = 0; globalThis.setTimeout = (f, ms, ...a) => timer(f, ms === 60000 ? (waits++, 20) : ms, ...a);
  hold = new Promise(() => {}); assert.deepEqual(await Promise.all([S.runSync(), S.runSync()]), [false, false]); assert.equal(waits, 1, '무응답 뒤 또 기다림');
  hold = null; globalThis.setTimeout = timer; assert.equal(await S.runSync(), true);

  // 계정 한도가 찼을 때: 기록은 기기에 남고, 한 줄씩 끝없이 다시 보내지 않으며, 자리가 나면 모두 올라갑니다.
  full = true; posts = 0; S.store.set('records', [...value('records'), ...Array.from({ length: 120 }, (_, i) => rec('n' + i))]); clearTimeout(S.syncT);
  assert.equal(await S.runSync(), false); assert.ok(posts < 12, '요청 ' + posts); assert.equal(value('records').length, 122);
  full = false; assert.equal(await S.runSync(), true); assert.equal(db.records.length, 122); clearTimeout(S.syncT);

  // 로그아웃은 이 기기만. 사본은 지워지고, 로그인이 저절로 풀린 때에는 사본이 남아 안내합니다.
  auth.cb('SIGNED_OUT', null); m.delete('sb-oqcousmcmsabxnqigmfo-auth-token'); await wait(5); assert.ok(acct.leftover()); assert.equal(value('records').length, 122);
  auth.cb('SIGNED_IN', { user: auth.user }); await wait(5); clearTimeout(S.syncT);
  // 앞 계정의 '양이 많아' 안내는 로그아웃한 뒤 다음 계정에 보이지 않습니다.
  full = true; S.store.set('records', [...value('records'), rec('last')]); clearTimeout(S.syncT); assert.equal(await S.runSync(), false); assert.ok(S.syncProblem);
  await acct.signOut(); assert.deepEqual(calls, [{ scope: 'local' }]); assert.equal(value('records'), null); assert.ok(!acct.leftover()); assert.equal(S.syncProblem, '');

  // 가입·로그인 오류 문구
  const { readFileSync } = await import('node:fs'), src = readFileSync(new URL('../public/js/views/account.js', import.meta.url), 'utf8');
  const { authMsg } = await import('data:text/javascript,' + encodeURIComponent(src.slice(src.indexOf('export function authMsg'))));
  for (const [e, want] of [['Load failed', '인터넷'], ['Importing a module script failed.', '인터넷'], ['Failed to fetch', '인터넷'], ['network', '인터넷'], ['Invalid login credentials', '맞지 않습니다'], ['Email address "a@b" is invalid', '이메일 주소'],
    ['Unable to validate email address: invalid format', '이메일 주소'], ['New password should be different from the old password.', '지금 쓰는 비밀번호와 같습니다'], ['Password should be at least 8 characters.', '8자 이상'], ['Auth session missing!', '재설정 시간'],
    ['Error sending confirmation email', '메일을 보내지 못했습니다'], ['email rate limit exceeded', '잠시 뒤'], ['For security purposes, you can only request this after 43 seconds.', '잠시 뒤'], ['User already registered', '이미 가입된']])
    assert.ok(authMsg(new Error(e)).includes(want), `${e} → ${authMsg(new Error(e))}`);
}
console.log('SYNC CONTENT OK · 늦은 stamp, 같은 시각 충돌, 일반 설정, 깨진 로컬 JSON, 특수 키, 비교 기준 쿼터 보호, 처음 로그인 합치기, 서버 제한, 깨진 글자, 오프라인·만료 재확인, 로그아웃, 오류 문구');
process.exit(0);
