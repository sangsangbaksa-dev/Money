// 3차 레인 18 확인: 저장 공간이 가득 차 옛 기록을 기기에 못 쓰면 이전 표시(mig)를 남기지 않아 다음에 다시 옮김.
// 실행: node suneung-siljeon/scripts/test-r3-18.mjs
import assert from 'node:assert/strict';

const disk = new Map(); let limit = Infinity;
globalThis.localStorage = {
  getItem: k => (disk.has(k) ? disk.get(k) : null),
  setItem: (k, v) => { if (String(v).length > limit) throw new Error('QuotaExceededError'); disk.set(k, String(v)); },
  removeItem: k => disk.delete(k), key: i => [...disk.keys()][i] ?? null, get length() { return disk.size; }, clear: () => disk.clear(),
};
globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [] };
const js = new URL('../public/js/', import.meta.url).href;
const { migrateOld } = await import(js + 'domain/migrate.js');
const { store, mem } = await import(js + 'core/store.js');

const notes = {}; for (let i = 0; i < 30; i++) notes['r1:' + i] = { done: true, cause: '계산' };
disk.set('md.notes', JSON.stringify(notes)); disk.set('md.cfg', JSON.stringify({ noise: 'winter' }));
limit = 200; // 큰 값(오답 노트)만 못 씀
migrateOld();
assert.equal(disk.get('md.mig'), undefined, '반쯤 옮긴 채 표시가 남으면 안 됨');
assert.equal(JSON.parse(disk.get('md.cfg')).noise, 'loud'); // 쓸 수 있던 건 옮겨짐
assert.equal(store.get('notes')['r1:0'].status, 'done'); // 이번 실행에서는 옮긴 값을 씀
assert.equal(JSON.parse(disk.get('md.notes'))['r1:0'].status, undefined);

// 공간이 생긴 다음 실행에서 마저 옮기고 표시를 남김
for (const k of Object.keys(mem)) delete mem[k];
limit = Infinity; migrateOld();
assert.equal(JSON.parse(disk.get('md.notes'))['r1:0'].status, 'done');
assert.equal(JSON.parse(disk.get('md.cfg')).noise, 'loud');
assert.equal(store.get('mig'), 1);
console.log('레인 r3-18: 통과');
