// 백업에서 읽은 시험 기록 정리 테스트: node markingday/scripts/test-backup.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanRecord } from '../public/js/lib/clean-record.js';
const t = (n, f) => { f(); console.log('  ok  ', n); };
const full = {
  id: '1766000000000ab12', date: '2026-12-20', type: 'suneung', title: '6월 모의', subject: '수학', choice: '미적분', sys: 'y27', score: 84.5, max: 100, right: 25, total: 30, grade: 2, used: 5712, edits: 3,
  wrong: [{ q: 15, a: '3', k: '1', s: false }, { q: 30, a: '-', k: '126', s: true }], pace: [{ s: 1, e: 10, sec: 900 }, { s: 11, e: 20, sec: null }],
  memo: '시간 부족', memoAt: 1766000001000, editAt: 1766000002000, coach: '1. 진단: 계산 실수', qt: { 1: 30, 15: 400 }, short: [22, 23, 24, 25, 26, 27, 28, 29, 30], flag: [15, 22], cp: [{ q: 15, min: 30, ok: true }], laps: [{ t: 600, q: 8 }, { t: 1200 }],
  slow: [{ q: 15, sec: 400, ok: false }], away: { n: 2, sec: 45 }, events: 3, reserve: 10, limit: 6000, transfer: 180, mis: [{ q: 22, s: '4', o: '3', lost: 4 }],
};
t('앱이 만든 기록은 한 칸도 빠지지 않음', () => assert.deepEqual(cleanRecord(JSON.parse(JSON.stringify(full))), full));
t('채점 화면이 기록에 넣는 칸을 모두 앎', () => {
  const src = readFileSync(new URL('../public/js/exam/score.js', import.meta.url), 'utf8') + readFileSync(new URL('../public/js/domain/model.js', import.meta.url), 'utf8');
  for (const k of new Set([...src.matchAll(/\brec\.([a-zA-Z]+)\s*=[^=]/g)].map(m => m[1]))) assert.ok(k in full, `rec.${k}: clean-record.js와 이 테스트에 더해 주세요`);
});
t('칸이 없는 옛 기록에는 새 칸을 만들지 않음', () => {
  const o = cleanRecord({ id: 1, date: '2025-01-01', score: '70', total: 45, wrong: null });
  assert.deepEqual(o, { id: '1', date: '2025-01-01', type: 'suneung', title: '', subject: '기타', choice: null, score: 70, max: 100, right: 0, total: 45, grade: null, used: 0, edits: 0, wrong: [], pace: null });
});
t('옮겨 적기 실수가 0개인 기록도 유지', () => { const o = cleanRecord({ ...full, mis: [], transfer: null }); assert.deepEqual(o.mis, []); assert.equal(o.transfer, null); });
t('이상한 값은 숫자로 바꾸거나 버림', () => {
  const X = '<img src=x onerror=alert(1)>';
  const o = cleanRecord({ ...full, events: X, reserve: X, limit: X, away: { n: X, sec: X }, flag: [X, -1, 1.5, 201, 7, 7], cp: [{ q: X }, { q: 3, min: X, ok: X }], laps: [{ t: X, q: X }, null], slow: X, qt: { [X]: 1, 2: X, 3: 1e9 }, mis: [{ q: X }, { q: 4, s: X, o: null, lost: X }], editAt: X, pace: [{ s: X, e: X, sec: X }], edits: [5], used: { a: 1 } });
  assert.ok(!('events' in o) && !('reserve' in o) && !('limit' in o) && !('away' in o) && !('slow' in o) && !('editAt' in o));
  assert.deepEqual(o.flag, [7]); assert.deepEqual(o.cp, [{ q: 3, min: 0, ok: true }]); assert.deepEqual(o.laps, [{ t: 0 }]); assert.deepEqual(o.qt, { 3: 36000 });
  assert.equal(o.mis.length, 1); assert.equal(o.mis[0].s.length, 12); assert.equal(o.mis[0].lost, 0); assert.deepEqual(o.pace, [{ s: 0, e: 0, sec: 0 }]); assert.equal(o.edits, 0); assert.equal(o.used, 0);
});
console.log('BACKUP OK');
