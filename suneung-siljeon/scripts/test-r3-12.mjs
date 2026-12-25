// 3차 레인 12 확인: 깨진 마킹 연습 저장값(best 배열·음수, log 객체)을 읽어도 새 최고 기록이 막히지 않는지.
// 실행: node suneung-siljeon/scripts/test-r3-12.mjs
import assert from 'node:assert/strict';

const disk = new Map();
globalThis.localStorage = {
  getItem: k => (disk.has(k) ? disk.get(k) : null), setItem: (k, v) => disk.set(k, String(v)),
  removeItem: k => disk.delete(k), key: i => [...disk.keys()][i] ?? null, get length() { return disk.size; }, clear: () => disk.clear(),
};
const stub = () => ({ innerHTML: '', classList: { toggle() {}, add() {}, remove() {} }, addEventListener() {}, setAttribute() {}, style: {}, dataset: {} });
globalThis.document ??= { querySelector: stub, querySelectorAll: () => [], getElementById: stub, addEventListener() {}, documentElement: stub(), body: stub() };
globalThis.window ??= { addEventListener() {} };
const js = new URL('../public/js/', import.meta.url).href;
const { drillData } = await import('./retired-marking/views/replay.js');
const { mem } = await import(js + 'core/store.js');
const load = v => { for (const k of Object.keys(mem)) delete mem[k]; disk.set('md.drill', JSON.stringify(v)); return drillData(); };

// 음수·0·문자·무한대 최고 기록은 버리고, 올바른 값(문자 숫자 포함)은 남김
let D = load({ best: { 5: -3, 20: 0, 25: '12.5', 30: 'abc', 45: 40.2 }, log: [] });
assert.deepEqual(D.best, { 25: '12.5', 45: 40.2 });
// drill.js 의 판정: prev 가 음수면 elapsed < prev 가 늘 거짓이라 새 기록이 저장되지 않았음
const prev = n => +(D.best[n] || 0), isBest = (n, t) => !prev(n) || t < prev(n);
assert.equal(isBest(5, 8.1), true);
assert.equal(isBest(45, 50), false);
assert.equal(isBest(45, 30), true);

D = load({ best: [1, 2, 3], log: { a: 1 } });
assert.deepEqual(D.best, {}); assert.deepEqual(D.log, []); assert.equal(D.last, undefined);
D = load(null);
assert.deepEqual(D.best, {}); assert.deepEqual(D.log, []);
// 5칸·45칸 경계와 깨진 항목이 섞인 기록
D = load({ best: {}, log: [{ d: 'x', n: 45, sec: 60, miss: 0 }, 7, null, { n: 46, sec: 9, miss: 0 }, { n: 5, sec: -1, miss: 0 }] });
assert.equal(D.log.length, 3); assert.equal(D.last.n, 45);
console.log('test-r3-12 통과');
process.exit(0); // 가져온 모듈의 타이머가 프로세스를 붙잡지 않게 끝냄
