// 할 일·문제집 풀이 기록을 두세 기기에서 따로 고친 뒤 맞추기, 로그인이 풀린 순간의 메모리 편집: node suneung-siljeon/scripts/test-bug30-r2-sync.mjs
// 바깥 요청과 브라우저 없이 돌아요. 기기마다 저장소를 따로 두고, 서버는 메모리에 둡니다.
import assert from 'node:assert/strict';
const mk = () => new Map(); let cur = mk(), room = Infinity;
globalThis.localStorage = { getItem: k => cur.get(k) ?? null, setItem: (k, v) => { if (String(v).length > room) throw new Error('QuotaExceeded'); cur.set(k, String(v)); }, removeItem: k => cur.delete(k), key: i => [...cur.keys()][i] ?? null, get length() { return cur.size; } };
const on = {}; globalThis.addEventListener = (k, f) => (on[k] ||= []).push(f); globalThis.removeEventListener = () => {}; globalThis.dispatchEvent = e => { (on[e.type] || []).forEach(f => f(e)); return true; };
const { hash, merge3, shape, shapeForBase, SPEC } = await import('../public/js/lib/merge-kv.js');
const { syncKv } = await import('../public/js/lib/sync-kv.js');
const { store, localChangesPending } = await import('../public/js/core/store.js');
const { wipeLocal } = await import('../public/js/lib/account.js');
const t = async (n, f) => { await f(); console.log('  ok  ', n); };
const cp = v => structuredClone(v), D = '2026-12-30';
// 서버(jsonb)는 칸 순서를 바꿔 돌려줘요
const jsonb = v => (Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(v[k])])) : v);
const td = (x, done = false) => ({ t: x, done }), lg = (n, ok = n) => ({ d: D, n, ok });

// 실제 syncKv로 맞추는 기기들
const world = key => {
  let row = null, clock = Date.now();
  const dev = () => { const m = mk(); m.set('md.owner', '"u"'); return m; };
  const get = m => JSON.parse(m.get('md.' + key) ?? 'null');
  const put = (m, v) => { m.set('md.' + key, JSON.stringify(v)); const st = JSON.parse(m.get('md.kvStamp') ?? '{}'); st[key] = Math.max(++clock, (st[key] || 0) + 1); m.set('md.kvStamp', JSON.stringify(st)); };
  const sync = async (m, { lost = false } = {}) => {
    cur = m;
    await syncKv({ rows: row ? [cp(row)] : [], keys: [key], uid: 'u', upsert: async l => { row = { key, value: jsonb(cp(l[0].value)), updated_at: l[0].updated_at }; if (lost) throw new Error('답을 못 받음'); } }).catch(e => { if (!lost) throw e; });
    m.set('md.lastSync', '1');
  };
  return { dev, get, put, sync, server: () => row?.value };
};
const pair = async (key, base, a, b) => {
  const w = world(key), A = w.dev(), B = w.dev(); w.put(A, base); await w.sync(A); await w.sync(B);
  w.put(A, a); w.put(B, b); await w.sync(A); await w.sync(B); await w.sync(A);
  assert.equal(hash(w.get(A)), hash(w.get(B)), '두 기기가 같아야 합니다'); return w.get(A);
};
const texts = v => v[D].map(x => x.t).sort(), sets = logs => ({ sets: [{ id: 's', subj: '수학', name: 'N제', total: 100, logs }] });

await t('같은 날 할 일을 두 기기에서 더하면 둘 다 남음', async () => {
  assert.deepEqual(texts(await pair('todos', { [D]: [td('국어')] }, { [D]: [td('국어'), td('수학')] }, { [D]: [td('국어'), td('영어')] })), ['국어', '수학', '영어']);
  assert.deepEqual(texts(await pair('todos', {}, { [D]: [td('수학')] }, { [D]: [td('영어')] })), ['수학', '영어'], '그날 첫 할 일');
});
await t('완료 표시·지우기·더하기가 서로를 되돌리지 않음', async () => {
  const v = await pair('todos', { [D]: [td('국어'), td('수학'), td('영어')] }, { [D]: [td('국어', true), td('수학'), td('영어')] }, { [D]: [td('국어'), td('영어'), td('한국사')] });
  assert.deepEqual(v[D], [td('국어', true), td('영어'), td('한국사')]);
});
await t('같은 글의 할 일 두 개는 두 개로 남고, 양쪽에서 똑같이 가져온 일은 두 배가 되지 않음', async () => {
  assert.deepEqual(texts(await pair('todos', { [D]: [td('단어'), td('단어')] }, { [D]: [td('단어', true), td('단어')] }, { [D]: [td('단어'), td('단어'), td('수학')] })), ['단어', '단어', '수학']);
  assert.deepEqual(texts(await pair('todos', { [D]: [td('단어'), td('단어')] }, { [D]: [td('단어')] }, { [D]: [td('단어'), td('단어'), td('단어')] })), ['단어', '단어'], '하나 지우고 하나 더함');
  assert.deepEqual(texts(await pair('todos', {}, { [D]: [td('단어'), td('수학')] }, { [D]: [td('단어'), td('수학')] })), ['단어', '수학']);
  assert.deepEqual(texts(await pair('todos', {}, { [D]: [td('단어'), td('단어'), td('단어#2')] }, { [D]: [td('영어')] })), ['단어', '단어', '단어#2', '영어'], '#이 든 글');
});
await t('같은 문제집 풀이를 두 기기에서 적으면 둘 다 남고, 이름 고치기와 지우기도 함께 반영', async () => {
  const v = await pair('psets', sets([lg(10)]), sets([lg(10), lg(20, 15)]), sets([lg(10), lg(30, 5)]));
  assert.deepEqual(v.sets[0].logs.map(l => l.n).sort(), [10, 20, 30]);
  const u = await pair('psets', sets([lg(10), lg(10)]), sets([lg(10)]), sets([lg(10), lg(10), lg(7)])); assert.deepEqual(u.sets[0].logs.map(l => l.n).sort(), [10, 7]);
  assert.deepEqual((await pair('psets', sets([lg(10)]), { sets: [] }, sets([lg(10)]))).sets, []);
  assert.equal((await pair('psets', sets([lg(10)]), { sets: [] }, sets([lg(10), lg(5)]))).sets[0].logs.length, 2, '지운 사이에 적었으면 남깁니다');
});
await t('올린 뒤 답을 못 받아도 두 배로 늘지 않음', async () => {
  const w = world('psets'), A = w.dev(), B = w.dev(); w.put(A, sets([lg(10)])); await w.sync(A); await w.sync(B);
  w.put(A, sets([lg(10), lg(20)])); await w.sync(A, { lost: true }); await w.sync(B); const v = w.get(B); v.sets[0].logs.push(lg(30)); w.put(B, v); await w.sync(B); await w.sync(A);
  assert.deepEqual(w.get(A).sets[0].logs.map(l => l.n).sort(), [10, 20, 30]);
});
// 옛 버전이 남긴 기준은 하루·문제집을 짧은 값 하나로 적어 뒀어요
const OLD = { todos: { map: null }, psets: { in: { sets: { list: null } } } };
await t('옛 버전이 남긴 기준: 한쪽만 바꿨으면 지운 것이 되살아나지 않고, 양쪽이 바꿨으면 둘 다 남음', () => {
  const b = { [D]: [td('국어'), td('수학')] }, h = shape(OLD.todos, b);
  assert.deepEqual(shapeForBase(SPEC.todos, b, h), h, '안 바꾼 날을 바뀐 것으로 보지 않습니다');
  assert.deepEqual(merge3(SPEC.todos, { [D]: [td('국어')] }, b, h, false), { [D]: [td('국어')] }); assert.deepEqual(merge3(SPEC.todos, b, { [D]: [td('국어')] }, h, true), { [D]: [td('국어')] });
  assert.deepEqual(merge3(SPEC.todos, {}, b, h, false), {}); assert.deepEqual(texts(merge3(SPEC.todos, { [D]: [...b[D], td('영어')] }, { [D]: [...b[D], td('한국사')] }, h, true)), ['국어', '수학', '영어', '한국사']);
  const p = sets([lg(10)]), g = shape(OLD.psets, p); assert.deepEqual(shapeForBase(SPEC.psets, p, g), g);
  assert.deepEqual(merge3(SPEC.psets, { sets: [] }, p, g, false), { sets: [] }); assert.deepEqual(merge3(SPEC.psets, sets([lg(10), lg(3)]), sets([lg(10), lg(4)]), g, true).sets[0].logs.map(l => l.n).sort(), [10, 3, 4]);
});
await t('예전에는 통째로 견주던 자료(실전쌤 문제 등)도 새 버전으로 바뀐 첫 동기화에서 한쪽이 사라지지 않음', async () => {
  const w = world('ai2.quiz'), A = w.dev(), B = w.dev(), q = id => ({ id }), old = m => { const b = JSON.parse(m.get('md.kvBase')); delete b['ai2.quiz'].h; m.set('md.kvBase', JSON.stringify(b)); };
  w.put(A, [q('a')]); await w.sync(A); await w.sync(B); old(A); old(B);
  w.put(A, [q('a'), q('b')]); w.put(B, [q('a'), q('c')]); await w.sync(A); await w.sync(B); await w.sync(A);
  assert.deepEqual(w.get(A).map(x => x.id).sort(), ['a', 'b', 'c']); assert.deepEqual(w.get(B).map(x => x.id).sort(), ['a', 'b', 'c']);
  old(A); w.put(A, [q('b'), q('c')]); await w.sync(A); await w.sync(B); assert.deepEqual(w.get(B).map(x => x.id).sort(), ['b', 'c'], '한쪽만 지운 것은 지워집니다');
});
// 무작위: 옛 버전 기기는 예전 규칙(OLD)으로 맞춰요
let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
const merger = (key, d, S) => { // syncKv의 판단을 줄여 옮긴 것(새 규칙과 옛 규칙을 한 서버에 섞으려고 따로 둬요)
  const spec = d.old ? OLD[key] : SPEC[key], put = v => { d.v = cp(v); S.v = jsonb(cp(v)); };
  if (!S.v) put(d.v); else { const mine = hash(d.v) !== d.d, theirs = hash(S.v) !== d.d; if (mine && theirs) put(merge3(spec, d.v, S.v, d.h, rnd(2) === 0)); else if (mine) put(d.v); else d.v = cp(S.v); }
  d.d = hash(d.v); d.h = shape(spec, d.v);
};
for (const key of ['todos', 'psets']) await t(`무작위 ${key}: 새 버전끼리는 더한 것이 모두 남고 지운 것은 되살아나지 않음, 옛 버전이 섞여도 멈추거나 두 배가 되지 않음`, () => {
  const list = d => (key === 'todos' ? (d.v[D] ||= []) : (d.v.sets[0].logs));
  for (let run = 0; run < 1500; run++) {
    const mixed = run % 3 === 2, S = { v: null }, start = key === 'todos' ? { [D]: [] } : sets([]);
    const devs = [0, 1, 2].map(i => ({ v: cp(start), old: mixed && i > 0 })); devs.forEach(d => { merger(key, d, S); });
    let n = 0; const live = new Set(), dead = new Set(), touched = new Map(), id = x => (key === 'todos' ? x.t : x.n);
    for (let s = 0; s < 25; s++) {
      const d = devs[rnd(3)], l = list(d), what = rnd(10);
      if (what < 3) { const x = ++n; l.push(key === 'todos' ? td('일' + x) : lg(x, x)); live.add(key === 'todos' ? '일' + x : x); }
      else if (what < 5 && l.length) { const [x] = l.splice(rnd(l.length), 1); dead.add(id(x)); }
      else if (what < 7 && l.length && key === 'todos') { const x = l[rnd(l.length)]; x.done = !x.done; touched.set(x.t, 1); }
      else if (what === 7 && mixed && d.old && rnd(3) === 0) d.old = false; // 쓰던 기기가 새 버전으로 바뀜
      else merger(key, d, S);
    }
    for (let k = 0; k < 2; k++) devs.forEach(d => merger(key, d, S));
    const out = list(devs[0]).map(id); assert.equal(new Set(out).size, out.length, '같은 항목이 두 배'); assert.equal(hash(devs[0].v), hash(S.v));
    for (const x of out) assert.ok(live.has(x));
    if (mixed) continue;
    for (const x of live) if (!dead.has(x)) assert.ok(out.includes(x), `${run}: ${x} 사라짐`);
    for (const x of dead) if (!touched.has(x)) assert.ok(!out.includes(x), `${run}: ${x} 되살아남`);
  }
});
await t('무작위 같은 글: 지운 적 없는 할 일은 수가 줄지 않고, 더한 수보다 많아지지 않음', () => {
  for (let run = 0; run < 1500; run++) {
    const S = { v: null }, devs = [0, 1].map(() => ({ v: { [D]: [td('ㄱ'), td('ㄱ')] } })), add = [0, 0]; devs.forEach(d => merger('todos', d, S));
    const del = run % 2; for (let s = 0; s < 12; s++) { const i = rnd(2), l = devs[i].v[D], w = rnd(5); if (w < 2) { l.push(td('ㄱ')); add[i]++; } else if (w === 2 && l.length) l[rnd(l.length)].done = !!rnd(2); else if (w === 3 && del) l.splice(rnd(l.length), 1); else merger('todos', devs[i], S); }
    const most = Math.max(...devs.map(d => d.v[D].length)); for (let k = 0; k < 2; k++) devs.forEach(d => merger('todos', d, S));
    const out = devs[0].v[D].length; assert.ok(out <= 2 + add[0] + add[1]); if (!del) assert.ok(out >= most, `${run}: ${out} < ${most}`);
  }
});

await t('저장 공간이 모자라 메모리에만 있던 편집은 로그인이 풀려도 남고, 다른 계정·로그아웃에서는 지워짐', async () => {
  const lose = () => dispatchEvent(new Event('md-user')), fill = v => { room = 60; store.set('lf.diary', v); room = Infinity; };
  cur = mk(); cur.set('md.owner', '"u"'); cur.set('md.lf.diary', '{"a":"옛 글"}'); const long = { a: '새로 적은 글'.repeat(20) };
  fill(long); assert.equal(localChangesPending(), true); lose();
  assert.deepEqual(store.get('lf.diary'), long, '같은 사람 자료라 남아야 합니다'); assert.equal(localChangesPending(), true);
  store.set('x', 1); assert.deepEqual(JSON.parse(cur.get('md.lf.diary')), long, '자리가 나면 기기에 적습니다');
  // 다른 계정이 로그인하면 기기 사본과 함께 지워요
  fill({ a: '비밀'.repeat(60) }); lose(); wipeLocal(); cur.set('md.owner', '"v"'); lose(); assert.equal(store.get('lf.diary', null), null); assert.equal(localChangesPending(), false); store.set('x', 2); assert.equal(cur.has('md.lf.diary'), false);
  // 다른 탭이 계정을 바꾼 뒤에 이 탭이 알아도 남지 않아요
  fill({ a: '비밀'.repeat(60) }); cur = mk(); cur.set('md.owner', '"w"'); lose(); assert.equal(store.get('lf.diary', null), null); assert.equal(localChangesPending(), false);
  // 오답노트도 같은 규칙이에요
  room = 60; store.set('notes', { 'r:1': { memo: '메모'.repeat(60) } }); room = Infinity; lose(); assert.equal(store.get('notes')['r:1'].memo.length, 120); cur = mk(); cur.set('md.owner', '"z"'); lose(); assert.deepEqual(store.get('notes', {}), {}); assert.equal(localChangesPending(), false);
});
console.log('BUG30 R2 SYNC OK');
process.exit(0);
