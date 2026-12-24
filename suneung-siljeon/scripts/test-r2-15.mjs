// 2차 레인 15: 시간 부족 의심에서 백지·결시(모두 0)와 전부 한 번호는 빼요. node suneung-siljeon/scripts/test-r2-15.mjs
import assert from 'node:assert/strict';

const D = await import('../public/js/domain/academy.js');
const key = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5], x = { n: 20, answers: key };
const mk = (id, a) => ({ s: { id, name: id }, r: { answers: a } });
let pass = 0, fail = 0;
const test = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } };

test('rushTail: 모두 비운 학생(결시를 0으로 입력)은 시간 부족으로 보지 않아요', () => {
  assert.equal(D.rushTail(x, [mk('백지', Array(20).fill(0)), mk('정상', key), mk('정상2', key)]).length, 0);
});
test('rushTail: 전부 한 번호로 칠한 학생도 끝부분 문제가 아니라 빼요', () => {
  assert.equal(D.rushTail(x, [mk('전부3', Array(20).fill(3)), mk('정상', key), mk('정상2', key)]).length, 0);
});
test('rushTail: 앞에서 한 문항이라도 풀고 끝을 비웠으면 그대로 알려요', () => {
  const a = [1, ...Array(19).fill(0)];
  assert.deepEqual(D.rushTail(x, [mk('한문항', a), mk('정상', key), mk('정상2', key)]).map(r => [r.from, r.len, r.v]), [[2, 19, 0]]);
});
test('parentReport: 백지 시험은 끝부분 몰아 칠한 횟수에 넣지 않아요', () => {
  const ex = [{ id: 'e1', n: 20, answers: key, exam_date: '2026-12-01', title: '1차' }];
  const rep = D.parentReport({ id: 's', name: '가' }, ex, { e1: { s: { score: 0, max: 100, answers: Array(20).fill(0) }, t: { score: 100, max: 100, answers: key } } });
  assert.equal(rep.rush, 0);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
