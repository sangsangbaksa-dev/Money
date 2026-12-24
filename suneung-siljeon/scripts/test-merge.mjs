// 계정 동기화에서 기록 합치기 테스트: node suneung-siljeon/scripts/test-merge.mjs
import assert from 'node:assert/strict';
import { mergeRecord as m } from '../public/js/lib/merge-record.js';
const t = (n, f) => { f(); console.log('  ok  ', n); };
const base = { id: 'a', score: 80, grade: null };
t('한쪽만 있으면 그대로', () => { assert.deepEqual(m(undefined, base), { rec: base, up: false }); assert.deepEqual(m(base, null), { rec: base, up: false }); });
t('같으면 올리지 않음', () => assert.equal(m({ ...base }, { ...base }).up, false));
t('메모: 최근 것이 이김, 지운 것도 반영', () => {
  assert.deepEqual(m({ ...base, memo: '새', memoAt: 2 }, { ...base, memo: '옛', memoAt: 1 }), { rec: { ...base, memo: '새', memoAt: 2 }, up: true });
  assert.equal(m({ ...base, memo: '옛', memoAt: 1 }, { ...base, memo: '새', memoAt: 2 }).rec.memo, '새');
  assert.equal(m({ ...base, memoAt: 3 }, { ...base, memo: '새', memoAt: 2 }).rec.memo, undefined);
});
t('등급: 최근 것이 이김, 시각 없는 옛 데이터는 있는 쪽', () => {
  assert.equal(m({ ...base, grade: 2, editAt: 5 }, base).rec.grade, 2); assert.equal(m({ ...base, grade: 2, editAt: 5 }, base).up, true);
  assert.equal(m({ ...base, grade: 2, editAt: 5 }, { ...base, grade: 1, editAt: 9 }).rec.grade, 1);
  assert.equal(m({ ...base, grade: 3 }, base).rec.grade, 3); assert.equal(m(base, { ...base, grade: 3 }).rec.grade, 3);
});
t('코칭: 서버에 없으면 올리고, 있으면 서버 것', () => {
  assert.deepEqual(m({ ...base, coach: 'x' }, base), { rec: { ...base, coach: 'x' }, up: true });
  assert.equal(m(base, { ...base, coach: 'y' }).rec.coach, 'y'); assert.equal(m({ ...base, coach: 'x' }, { ...base, coach: 'y' }).up, false);
});
t('메모와 등급이 서로 다른 기기에서 바뀌어도 둘 다 남음', () => {
  const r = m({ ...base, grade: 2, editAt: 5 }, { ...base, memo: '폰', memoAt: 6 }).rec; assert.equal(r.grade, 2); assert.equal(r.memo, '폰');
});
console.log('MERGE OK');
