// 대량 기록에서 오답률·평균 시간은 원래의 번호별 계산과 일치해야 합니다.
import assert from 'node:assert/strict';
import { heatData } from '../public/js/widgets/stats-parts.js';
const cases = Array.from({ length: 450 }, (_, i) => ({
  subject: i % 5 ? '수학' : '국어', total: i % 200 + 1,
  wrong: [{ q: i % 40 + 1 }, { q: i % 40 + 1 }, { q: '3' }, { q: 0 }, { q: 201 }, null],
  qt: i % 3 ? { 1: i % 15, 2: 0, 3: '25', 4: null, 5: '', 6: -1, 7: 'x', 8: 100 } : [],
}));
cases.push({ subject: '수학', total: 2.8, wrong: [{ q: 3 }], qt: { 3: 8 } }, null);
const rs = cases.filter(r => r?.subject === '수학' && +r.total > 0), data = heatData(cases, '수학');
assert.equal(data.n, rs.length);
assert.equal(data.cells.length, Math.max(...rs.map(r => Math.round(r.total))));
for (const cell of data.cells) {
  const q = cell.q, covered = rs.filter(r => r.total >= q);
  const w = covered.filter(r => r.wrong.some(x => +x?.q === q)).length;
  assert.equal(cell.n, covered.length);
  assert.equal(cell.w, w);
  assert.equal(cell.rate, covered.length ? w / covered.length : 0);
  const ts = rs.filter(r => !Array.isArray(r.qt)).map(r => r.qt[q]).filter(v => v != null && v !== '' && Number.isFinite(+v) && +v >= 0);
  assert.equal(cell.avg, ts.length ? Math.round(ts.reduce((s, t) => s + +t, 0) / ts.length) : undefined);
}
const large = Array.from({ length: 20000 }, (_, i) => ({ subject: '국어', total: 200, wrong: [{ q: i % 200 + 1 }, { q: i % 200 + 1 }], qt: { 1: 20, 200: 40 } }));
const result = heatData(large, '국어');
assert.equal(result.cells.length, 200);
assert.ok(result.cells.every(c => c.n === 20000 && c.w === 100 && c.rate === .005));
assert.equal(result.cells[199].avg, 40);
assert.equal(result.timed.count, 20000);
assert.deepEqual(result.top.map(c => c.q), [1, 2, 3, 4, 5]);
console.log('HEAT SCALE OK (20000 records, duplicates, malformed fields, mixed sizes)');
