// 두 기기 데이터 합치기 테스트: node suneung-siljeon/scripts/test-mergekv.mjs
import assert from 'node:assert/strict';
import { hash, merge3, shape, shapeForBase, SPEC } from '../public/js/lib/merge-kv.js';
import { decide, mergeStamp } from '../public/js/lib/sync-kv.js';
const t = (n, f) => { f(); console.log('  ok  ', n); };
const cp = v => JSON.parse(JSON.stringify(v));
// 서버(jsonb)처럼 칸 순서를 바꿔요
const jsonb = v => (Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(v[k])])) : v);
const go = (k, base, A, B, mineNewer = true) => { const m = merge3(SPEC[k], cp(A), jsonb(B), shape(SPEC[k], jsonb(base)), mineNewer), n = merge3(SPEC[k], cp(B), jsonb(A), shape(SPEC[k], base), !mineNewer); assert.equal(hash(sorted(m)), hash(sorted(n)), '어느 기기에서 합쳐도 같은 내용'); return m; };
const sorted = v => (Array.isArray(v) ? v.map(sorted).sort((a, b) => (hash(a) < hash(b) ? -1 : 1)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sorted(x)])) : v);
const S = (id, sec = 60) => ({ id, date: '2026-12-22', subject: '국어', sec });

t('공부 시간: 양쪽에서 더한 것이 모두 남고 순서 유지', () => {
  assert.deepEqual(go('study', [S('a'), S('b')], [S('a'), S('b'), S('p')], [S('a'), S('b'), S('q')]).map(x => x.id), ['a', 'b', 'q', 'p']);
});
t('한쪽에서 지운 것은 다른 쪽이 안 건드렸으면 지워짐, 고쳤으면 남음', () => {
  assert.deepEqual(go('study', [S('a'), S('b')], [S('b')], [S('a'), S('b'), S('q')]).map(x => x.id), ['b', 'q']);
  assert.deepEqual(go('study', [S('a'), S('b')], [S('b')], [S('a', 99), S('b')]).map(x => x.id).sort(), ['a', 'b']);
});
t('카드: 각자 복습한 카드가 모두 반영, 둘 다 복습한 카드는 나중 것', () => {
  const c = (id, ivl) => ({ id, deck: '', front: id, back: id, ivl }), d = l => ({ decks: [], cards: l });
  const m = go('cards', d([c('1', 0), c('2', 0), c('3', 0)]), d([c('1', 3), c('2', 0), c('3', 5)]), { decks: [{ id: 'k', name: '덱' }], cards: [c('1', 0), c('2', 4), c('3', 9)] });
  assert.deepEqual(m.cards.map(x => x.ivl), [3, 4, 5]); assert.equal(m.decks.length, 1);
});
t('단어장: 같은 덱 안의 카드도 하나씩 합침', () => {
  const w = l => ({ decks: [{ id: 'd', name: 'x', cards: l }], cur: 'd' });
  const m = go('st.words', w([{ id: 1, box: 0 }, { id: 2, box: 0 }]), w([{ id: 1, box: 2 }, { id: 2, box: 0 }]), w([{ id: 1, box: 0 }, { id: 2, box: 1 }, { id: 3, box: 0 }]));
  assert.deepEqual(m.decks[0].cards.map(x => x.box), [2, 1, 0]);
});
t('오답노트·할 일: 문항·날짜별로 합침', () => {
  const m = go('notes', { 'r:1': { memo: '' }, 'r:2': { memo: '' } }, { 'r:1': { memo: 'A' }, 'r:2': { memo: '' } }, { 'r:1': { memo: '' }, 'r:2': { memo: 'B' }, 'r:3': { memo: 'C' } });
  assert.deepEqual([m['r:1'].memo, m['r:2'].memo, m['r:3'].memo], ['A', 'B', 'C']);
  assert.deepEqual(go('todos', { d1: [{ t: 'x', done: false }] }, { d1: [{ t: 'x', done: true }] }, { d1: [{ t: 'x', done: false }], d2: [{ t: 'y' }] }), { d1: [{ t: 'x', done: true }], d2: [{ t: 'y' }] });
});
t('목표: 과목 목표와 디데이를 따로 비교', () => {
  const g = (label, targets) => ({ dday: { label, date: '' }, targets });
  assert.deepEqual(go('goals', g('수능', { 국어: 90 }), g('기말', { 국어: 90 }), g('수능', { 국어: 90, 수학: 88 })), g('기말', { 국어: 90, 수학: 88 }));
});
t('아이디가 없거나 겹치는 줄도 잃지 않음', () => {
  const o = sec => ({ date: '2026-01-01', sec }), D = [o(1), o(1), S('a')];
  assert.equal(go('study', D, [...D, o(2)], [...D, o(3)]).length, 5);
  assert.equal(go('study', D, [o(1), S('a')], D).length, 2);
});
t('모양이 이상하면 나중 것을 통째로, 이상한 이름도 안전', () => {
  assert.deepEqual(merge3(SPEC.study, null, [S('a')], shape(SPEC.study, []), false), [S('a')]); assert.equal(merge3(SPEC.study, 'x', [S('a')], 'h', true), 'x');
  assert.deepEqual(go('study', [], [S('constructor')], [S('toString')]).map(x => x.id).sort(), ['constructor', 'toString']);
  assert.deepEqual(Object.keys(go('notes', {}, { constructor: { memo: 1 } }, { valueOf: { memo: 2 } })).sort(), ['constructor', 'valueOf']);
});
t('같은 내용이면 칸 순서가 달라도 같음 · 큰 데이터도 빠름', () => {
  assert.equal(hash({ a: 1, bb: [{ c: 1, d: undefined }] }), hash({ bb: [{ c: 1 }], a: 1 })); assert.notEqual(hash({ a: 1 }), hash({ a: '1' }));
  const L = Array.from({ length: 2000 }, (_, i) => S('s' + i)), A = [...L, S('x')], B = L.map((x, i) => (i % 3 ? x : { ...x, sec: 5 })), n = process.cpuUsage();
  assert.equal(go('study', L, A, B).length, 2001); const ms = process.cpuUsage(n).user / 1000; assert.ok(ms < 1500, `${ms}ms`); // 다른 검사와 동시에 돌아도 흔들리지 않게 이 계산이 쓴 CPU 시간만 재요
});
t('무엇을 할지: 맞춘 뒤 바뀐 쪽만 보고, 시계가 틀려도 같음', () => {
  const d = (lt, rt, base, spec = SPEC.study) => decide({ has: true, remote: true, lt, rt, base, spec }), b = { t: 5, h: {} };
  assert.equal(d(5, 5, b), 'same'); assert.equal(d(9, 5, b), 'give'); assert.equal(d(2, 5, b), 'give', '느린 시계'); assert.equal(d(5, 9, b), 'take'); assert.equal(d(5, 2, b), 'take'); assert.equal(d(7, 9, b), 'merge');
  assert.equal(d(7, 9, b, null), 'take'); assert.equal(d(9, 7, b, null), 'give'); assert.equal(d(7, 9, { t: 5 }), 'take'); assert.equal(d(5, 9, undefined), 'take'); assert.equal(d(9, 5, undefined), 'give'); assert.equal(d(5, 5, undefined), 'same');
  assert.equal(decide({ has: true, remote: false, lt: 0, rt: 0 }), 'give'); assert.equal(decide({ has: false, remote: true, lt: 0, rt: 5 }), 'take'); assert.equal(decide({ has: false, remote: false, lt: 0, rt: 0 }), 'same');
});
t('올리는 동안 또 바뀐 키는 다음에 올라감', () => assert.deepEqual(mergeStamp({ a: 1, b: 9 }, { a: 5, b: 5, c: 5 }, { a: 1, b: 1 }), { a: 5, b: 9, c: 5 }));
t('같은 오답노트의 메모·단원과 복습 상태는 독립적으로 합치되 복습 결과는 한 묶음',()=>{
  const id='r:1',base={[id]:{memo:'',unit:'수열',status:'open',tries:0,due:'2026-12-24'}};
  const a={[id]:{...base[id],status:'done',tries:1,solved:'2026-12-25'}};
  const b={[id]:{...base[id],memo:'인수분해 복습',unit:'미적분'}};
  assert.deepEqual(go('notes',base,a,b)[id],{...a[id],memo:'인수분해 복습',unit:'미적분'});
  const c={[id]:{...base[id],status:'open',tries:2,due:'2026-12-27'}};
  assert.deepEqual(go('notes',base,a,c)[id],a[id]);
  assert.deepEqual(go('notes',base,{},base),{});
  assert.deepEqual(go('notes',base,{},b),b);
  // Previous versions saved only the whole note hash; detect an unchanged note
  // and never turn deletion into a resurrection during the shape migration.
  const legacy={[id]:hash(base[id])};
  assert.deepEqual(shapeForBase(SPEC.notes,base,legacy),legacy);
  assert.deepEqual(merge3(SPEC.notes,{},base,legacy,true),{});
  assert.deepEqual(merge3(SPEC.notes,base,b,legacy,true),b);
  assert.deepEqual(merge3(SPEC.notes,a,b,legacy,false),b,'without old field hashes the conservative previous rule remains');
});
console.log('MERGEKV OK');
