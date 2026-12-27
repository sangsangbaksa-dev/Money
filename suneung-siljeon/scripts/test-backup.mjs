// 백업에서 읽은 시험 기록 정리 테스트: node suneung-siljeon/scripts/test-backup.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanRecord } from '../public/js/lib/clean-record.js';
const t = (n, f) => { f(); console.log('  ok  ', n); };
const full = {
  id: '1766000000000ab12', date: '2026-12-20', type: 'suneung', sys: 'y28', mathLayout: 'sample28', title: '6월 모의', subject: '수학', choice: null, score: 84.5, max: 100, right: 25, total: 30, grade: 2, used: 5712, edits: 3,
  wrong: [{ q: 15, a: '3', k: '1', s: false }, { q: 30, a: '-', k: '126', s: true }], pace: [{ s: 1, e: 10, sec: 900 }, { s: 11, e: 20, sec: null }],
  memo: '시간 부족', memoAt: 1766000001000, editAt: 1766000002000, coach: '1. 진단: 계산 실수', qt: { 1: 30, 15: 400 }, flag: [15, 22], cp: [{ q: 15, min: 30, ok: true }], laps: [{ t: 600, q: 8 }, { t: 1200, q: null }],
  slow: [{ q: 15, sec: 400, ok: false }], away: { n: 2, sec: 45 }, events: 3, reserve: 10, limit: 6000, transfer: 180, mis: [{ q: 15, s: '1', o: '3', lost: 4 }],
};
t('앱이 만든 기록은 한 칸도 빠지지 않음', () => assert.deepEqual(cleanRecord(JSON.parse(JSON.stringify(full))), full));
t('채점 화면이 기록에 넣는 칸을 모두 앎', () => {
  const src = readFileSync(new URL('../public/js/exam/score.js', import.meta.url), 'utf8') + readFileSync(new URL('../public/js/domain/model.js', import.meta.url), 'utf8');
  for (const k of new Set([...src.matchAll(/\brec\.([a-zA-Z]+)\s*=[^=]/g)].map(m => m[1]))) assert.ok(k in full, `rec.${k}: clean-record.js와 이 테스트에 더해 주세요`);
});
t('만점이 없는 옛 기록은 100점으로 추정하지 않음', () => {
  const o = cleanRecord({ id: 1, date: '2025-01-01', score: '70', total: 45, wrong: null });
  assert.deepEqual(o, { id: '1', date: '2025-01-01', type: 'suneung', title: '', subject: '기타', choice: null, score: 70, max: null, right: null, total: 45, grade: null, used: 0, edits: 0, wrong: [], pace: null });
});
t('옮겨 적기 실수가 0개인 기록도 유지', () => { const o = cleanRecord({ ...full, mis: [], transfer: null }); assert.deepEqual(o.mis, []); assert.equal(o.transfer, null); });
t('검토 코치를 끈 시험도 제한 시간 유지', () => {
  assert.equal(cleanRecord({ ...full, reserve: null, limit: 3600 }).limit, 3600);
  assert.ok(!('reserve' in cleanRecord({ ...full, reserve: 80, limit: 3600 })));
});
t('정수 아닌 등급과 범위 밖 등급을 복원하지 않음', () => {
  for (const grade of [2.5, 0, 10, [2], {}]) assert.equal(cleanRecord({ ...full, grade }).grade, null);
  assert.equal(cleanRecord({ ...full, grade: '3' }).grade, 3);
});
t('이상한 값은 숫자로 바꾸거나 버림', () => {
  const X = '<img src=x onerror=alert(1)>';
  const o = cleanRecord({ ...full, events: X, reserve: X, limit: X, away: { n: X, sec: X }, flag: [X, -1, 1.5, 201, 7, 7], cp: [{ q: X }, { q: 3, min: X, ok: X }], laps: [{ t: X, q: X }, null], slow: X, qt: { [X]: 1, 2: X, 3: 1e9 }, mis: [{ q: X }, { q: 4, s: X, o: null, lost: X }], editAt: X, pace: [{ s: X, e: X, sec: X }], edits: [5], used: { a: 1 } });
  assert.ok(!('events' in o) && !('reserve' in o) && !('limit' in o) && !('away' in o) && !('slow' in o) && !('editAt' in o));
  assert.deepEqual(o.flag, [7]); assert.equal(o.cp, undefined); assert.equal(o.laps, undefined); assert.deepEqual(o.qt, { 3: 36000 });
  assert.equal(o.mis, undefined); assert.deepEqual(o.pace, [{ s: 0, e: 0, sec: 0 }]); assert.equal(o.edits, 0); assert.equal(o.used, 0);
});
t('옛 기록의 문항 수가 없거나 0이면 오답과 진단을 보존하고 분모는 모르는 상태', () => {
  const wrong=[{q:22,a:'4',k:'7',s:true},{q:201,a:'1',k:'2'}];
  for(const total of [undefined,0,30]){
    const row=cleanRecord({...full,total,wrong,qt:{22:42,201:20},flag:[22,201],slow:[{q:22,sec:42}],mis:[]});
    assert.equal(row.total,total||0);
    assert.deepEqual(row.wrong,[wrong[0]]);
    assert.deepEqual(row.qt,{22:42});assert.deepEqual(row.flag,[22]);
    assert.deepEqual(row.slow,[{q:22,sec:42,ok:false}]);
  }
  const small=cleanRecord({...full,total:20,wrong,qt:{22:42},flag:[22],slow:[{q:22,sec:42}]});
  assert.deepEqual(small.wrong,[]);assert.equal(small.qt,undefined);assert.equal(small.flag,undefined);assert.equal(small.slow,undefined);
});
console.log('BACKUP OK');
