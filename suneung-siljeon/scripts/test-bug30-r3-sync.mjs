// 새로 합치기 시작한 자료의 실제 저장 형식과 합치기 규칙 맞춰 보기: node suneung-siljeon/scripts/test-bug30-r3-sync.mjs
// 바깥 요청과 브라우저 없이 돌아요. 기기마다 저장소를 따로 두고, 서버는 메모리에 둡니다.
import assert from 'node:assert/strict';
let cur = new Map();
globalThis.localStorage = { getItem: k => cur.get(k) ?? null, setItem: (k, v) => cur.set(k, String(v)), removeItem: k => cur.delete(k), key: i => [...cur.keys()][i] ?? null, get length() { return cur.size; } };
const { hash, merge3, shape, SPEC } = await import('../public/js/lib/merge-kv.js');
const { syncKv } = await import('../public/js/lib/sync-kv.js');
const t = async (n, f) => { await f(); console.log('  ok  ', n); };
const cp = v => structuredClone(v);

// 두 기기: 함께 맞춘 뒤 따로 고치고 다시 맞춤. base가 undefined면 한 번도 안 맞춘 두 기기
const pair = async (key, base, a, b) => {
  let row = null, clock = Date.now();
  const dev = () => new Map(), put = (m, v) => { m.set('md.' + key, JSON.stringify(v)); const st = JSON.parse(m.get('md.kvStamp') ?? '{}'); st[key] = ++clock; m.set('md.kvStamp', JSON.stringify(st)); };
  const sync = async m => { cur = m; await syncKv({ rows: row ? [cp(row)] : [], keys: [key], uid: 'u', upsert: async l => { row = { key, value: cp(l[0].value), updated_at: l[0].updated_at }; } }); m.set('md.lastSync', '1'); };
  const A = dev(), B = dev();
  if (base !== undefined) { put(A, base); await sync(A); await sync(B); }
  put(A, a); put(B, b); await sync(A); await sync(B); await sync(A);
  assert.equal(A.get('md.' + key) && hash(JSON.parse(A.get('md.' + key))), hash(JSON.parse(B.get('md.' + key))), key + ': 두 기기가 같아야 합니다');
  return JSON.parse(A.get('md.' + key));
};
const rv = (d, id, ok) => ({ d: '2026-12-' + d, ok, id }), many = (n, at, p) => Array.from({ length: n }, (_, i) => ({ id: p + i, at: at - i }));

await t('같은 문항을 두 기기에서 다른 날 복습하면 기록이 둘 다 남고, 마지막 기록이 가장 나중 날짜', async () => {
  const b = rv(20, 'x', false), late = rv(28, 'x', false), early = rv(24, 'x', true);
  assert.deepEqual(await pair('st.reviewLog', [b], [b, late], [b, early]), [b, early, late]);
  assert.deepEqual(await pair('st.reviewLog', [b], [b, early], [b, late]), [b, early, late]);
});
await t('복습 기록 되돌리기는 다른 기기에 남은 다른 날 기록을 지우지 않음', async () => {
  const a = rv(20, 'x', false), b = rv(22, 'x', false), y = rv(28, 'y', true);
  assert.deepEqual(await pair('st.reviewLog', [a, b], [a], [a, b, y]), [a, y]);
});
await t('실전쌤 자료는 새것이 앞이라, 합친 뒤 하나 더 만들어 개수 제한에 걸려도 최근 자료가 남음', async () => {
  for (const k of ['ai2.quiz', 'ai2.quizWrong', 'ai2.vocab', 'ai2.essay', 'ai2.summary', 'ai2.pace']) {
    const fresh = many(20, 9000, 'n'), old = many(20, 1000, 'o');
    for (const [a, b] of [[fresh, old], [old, fresh]]) {
      const v = await pair(k, undefined, a, b); assert.equal(v.length, 40, k);
      assert.deepEqual(v.slice(0, 20).map(x => x.id), fresh.map(x => x.id), k);
    }
  }
});
await t('문제집 풀이는 날짜 차례라 마지막 기록이 가장 나중 날짜', async () => {
  const s = logs => ({ sets: [{ id: 's', subj: '수학', name: 'N제', total: 9, logs }] }), l = (d, n) => ({ d: '2026-12-' + d, n, ok: 1 });
  for (const [a, b] of [[l(24, 5), l(28, 6)], [l(28, 6), l(24, 5)]]) assert.deepEqual((await pair('psets', s([l(20, 4)]), s([l(20, 4), a]), s([l(20, 4), b]))).sets[0].logs.map(x => x.n), [4, 5, 6]);
});
await t('배지·끝난 챌린지·주간 계획·구간 목표·성적·목표·실수 유형은 실제 형식 그대로 합쳐짐', async () => {
  const bd = (id, at) => ({ id, title: 't', days: 3, min: 60, start: '2026-12-01', end: '2026-12-03', at });
  assert.deepEqual((await pair('st.badges', [bd('a', 1)], [bd('a', 1), bd('c', 3)], [bd('a', 1), bd('b', 2)])).map(x => x.id), ['a', 'b', 'c']);
  const ch = (id, end, ok = false) => ({ id, title: 't', start: '2026-12-01', end: '2026-12-' + end, ok, reached: 1 });
  assert.deepEqual((await pair('st.chalLog', [ch('a', '03')], [ch('a', '03'), ch('c', '20')], [ch('a', '03'), ch('b', '10')])).map(x => x.id), ['a', 'b', 'c']);
  assert.equal((await pair('st.badges', [], [bd('a', 1)], [bd('a', 2)])).length, 1, '같은 챌린지 완주는 배지 하나');
  assert.deepEqual(await pair('st.plan', { t: { 0: { 수학: 60 } } }, { t: { 0: { 수학: 90 } } }, { t: { 0: { 수학: 60, 국어: 30 }, 6: { 영어: 10 } } }), { t: { 0: { 수학: 90, 국어: 30 }, 6: { 영어: 10 } } });
  assert.deepEqual(await pair('cp', { kor: '20:15' }, { kor: '20:15', math: '30:15' }, { kor: '25:15' }), { kor: '25:15', math: '30:15' });
  const g = (cur, ...rows) => ({ sems: [{ id: 'sem1', name: '1학년 1학기', rows }], cuts: { n: 5, pct: [] }, cur }), r = (id, raw) => ({ id, subj: id, raw });
  assert.deepEqual((await pair('ex.grade', undefined, g('sem1', r('a', 1)), g('sem1', r('b', 2)))).sems[0].rows.map(x => x.id).sort(), ['a', 'b']);
  assert.deepEqual(await pair('ex.target', { goals: { 국어: 90 }, pts: {}, basis: 'last' }, { goals: { 국어: '' }, pts: {}, basis: 'last' }, { goals: { 국어: 90, 수학: 80 }, pts: { 수학: 4 }, basis: 'last' }), { goals: { 국어: '', 수학: 80 }, pts: { 수학: 4 }, basis: 'last' });
  assert.deepEqual((await pair('ex.mistake', { tags: { r: { 1: 'calc' } } }, { tags: { r: { 1: '-' } } }, { tags: { r: { 1: 'calc', 2: 'read' } }, check: { items: [{ t: 'a' }] } })).tags, { r: { 1: '-', 2: 'read' } });
});
await t('빈 값·글자·숫자·옛 형식이 섞여도 멈추지 않고, 같은 값끼리 합치면 그대로', async () => {
  const bad = [null, '', '옛 형식', 0, true, [], {}, [null], ['a', 'a', 3], [{ id: null, at: 1 }, { at: 'x' }, null], { t: null }, { t: [] }, { t: { 0: null, 1: 'a' } }, { sets: 'x' }, { sets: [null, { id: 1, logs: null }, { id: 1, logs: [null, 'a', { d: 3 }] }] },
    { sems: [{ rows: {} }, 5] }, { log: [1] }, { '2026-12-01': null, '2026-12-02': [null, 'a', { t: 3 }, { t: 'x' }] }, [{ d: '2026-12-01', id: 'x' }, { id: 'x' }], { books: [{ id: 'b', units: 'x' }] }, { decks: [{ id: 1, cards: null }], cards: 'x' }];
  for (const k of Object.keys(SPEC)) for (const a of bad) {
    assert.equal(hash(merge3(SPEC[k], a, cp(a), undefined, true)), hash(a), `${k} ${JSON.stringify(a)}`);
    for (const b of bad) { for (const c of [undefined, {}, 'zz', shape(SPEC[k], a), ...bad.slice(8, 12).map(x => shape(SPEC[k], x))]) merge3(SPEC[k], cp(a), cp(b), c, true); await pair(k, [], a, b); }
  }
});
console.log('sync r3: all ok');
