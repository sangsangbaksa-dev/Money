// 계정 동기화에서 기록 합치기 테스트: node suneung-siljeon/scripts/test-merge.mjs
import assert from 'node:assert/strict';
import { mergeRecord as m } from '../public/js/lib/merge-record.js';
import { cleanRecord } from '../public/js/lib/clean-record.js';
import { subjectSpec } from '../public/js/domain/data.js';
import { gradeDraftIssue, pointsTotal, previousExam, replayFor, shortRecord, validMark } from '../public/js/lib/exam-record.js';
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
t('지난번 시험: 밀린 채점이 더 나중에 본 시험과 비교되지 않음', () => {
  const e = (id, date, score, x = {}) => ({ id, date, score, type: 'suneung', sys: 'y28', subject: '국어', max: 100, total: 45, ...x });
  const list = [e('a', '2026-12-01', 70), e('c', '2026-12-20', 90), e('d', '2026-12-10', 60, { max: 50 }), e('b1', '2026-12-10', 75), e('b2', '2026-12-10', 80)];
  const of = id => previousExam(list, list.find(r => r.id === id))?.id;
  assert.equal(of('a'), undefined); assert.equal(of('b1'), 'a'); assert.equal(of('b2'), 'b1'); assert.equal(of('c'), 'b2'); assert.equal(of('d'), undefined);
  assert.equal(previousExam(list, e('new', '2026-12-10', 1)).id, 'b2');
});
t('2028 수학 예시 배열과 옛 배열: 채점 번호, 배점 합계, 복기, 백업이 각각 제 배열을 따름', () => {
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i), old = [...range(16, 22), 29, 30];
  for (const [layout, short] of [['sample28', range(22, 30)], [undefined, old]]) {
    const spec = subjectSpec('y28', 'math', layout), pts = Object.fromEntries(range(1, 30).map(q => [q, spec.defaultPts(q)]));
    assert.deepEqual(spec.short, short); assert.equal(pointsTotal(pts, 30), 100);
    for (const q of range(1, 30)) assert.equal(validMark('123', spec, q), short.includes(q), `${layout} ${q}`);
    const key = Object.fromEntries(range(1, 30).map(q => [q, short.includes(q) ? '12' : '3'])); assert.equal(gradeDraftIssue({ key, mine: {}, pts }, spec, false), null);
    // 문항 유형을 따로 남기지 않은 기록도 배열 이름만으로 구분하고, 시험지에서 맞힌 객관식만 다시 마킹해요
    const rec = { id: 'x', date: '2026-12-24', type: 'suneung', sys: 'y28', subject: '수학', total: 30, max: 100, score: 0, ...(layout ? { mathLayout: layout } : {}),
      wrong: range(1, 30).map(q => ({ q, a: '2', k: '3', s: short.includes(q) })), mis: range(1, 30).map(q => ({ q, s: '3', o: '2', lost: 1 })) };
    for (const r of [rec, cleanRecord(rec)]) {
      assert.deepEqual(range(1, 30).filter(q => shortRecord(r, q)), short); assert.deepEqual(replayFor(r).map(x => x.q), range(1, 30).filter(q => !short.includes(q)));
    }
  }
  const tam = subjectSpec('y28', 'tam1'); assert.equal(pointsTotal(Object.fromEntries(range(1, 25).map(q => [q, tam.defaultPts(q)])), 25), 50);
});
console.log('MERGE OK');
