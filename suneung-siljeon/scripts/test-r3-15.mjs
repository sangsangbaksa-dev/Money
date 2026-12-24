// 3차 레인 15: 학원 시험 점검·정답 미리보기·문자 경계값. node suneung-siljeon/scripts/test-r3-15.mjs
import assert from 'node:assert/strict';

const D = await import('../public/js/domain/academy.js');
const K = await import('../public/js/domain/academy-key.js');
const M = await import('../public/js/domain/academy-sms.js');
const V = await import('../public/js/domain/academy-move.js');

let pass = 0, fail = 0;
const test = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } };
const mk = (id, a, score) => ({ s: { id, name: id }, r: { answers: a, score } });

test('keyCheck(미리보기): 문항 수에 아주 큰 수를 쳐도 바로 끝나요', () => {
  const t = Date.now(), c = K.keyCheck('12345', 1e9, 5);
  assert.ok(Date.now() - t < 500, '너무 오래 걸림');
  assert.equal(c.a.length, 1000);
  assert.equal(K.keyCheck('12', -5, 5).a.length, 0);
  assert.equal(K.keyCheck('12', 'abc', 5).extra, 2);
  assert.equal(K.keyCheck('123', '3', 5).typed, 3);
});
test('keyCheck(미리보기): 1문항·100문항·4지', () => {
  assert.deepEqual(K.keyCheck('3', 1, 4).a, [3]);
  const c = K.keyCheck('1234'.repeat(25), 100, 4);
  assert.equal(c.typed, 100); assert.deepEqual(K.keyWarnings(c, 4), []);
  assert.deepEqual(K.keyCheck('5', 1, 4).over, [1]);
});
test('rushTail 회귀: 일부만 풀고 끝을 비운 학생은 계속 알리고, 백지는 빼요', () => {
  const key = Array.from({ length: 100 }, (_, i) => (i % 5) + 1), x = { n: 100, answers: key };
  const part = key.map((v, i) => (i < 60 ? v : 0)), blank = Array(100).fill(0);
  const R = D.rushTail(x, [mk('일부😀', part), mk('백지', blank), mk('정상', key), mk('정상2', key)]);
  assert.deepEqual(R.map(r => [r.s.name, r.from, r.len, r.v]), [['일부😀', 61, 40, 0]]);
  // 응시 1명이어도 그대로 알려요
  assert.equal(D.rushTail(x, [mk('혼자', part)]).length, 1);
  assert.equal(D.rushTail({ n: 1, answers: [1] }, [mk('a', [0])]).length, 0);
});
test('응시 1명·1문항: 오답 쏠림·정답 확인은 조용히 빈 결과', () => {
  const x = { n: 1, answers: [2] }, got = [mk('a', [3], 0)];
  assert.deepEqual(D.wrongCrowd(x, got), []);
  assert.deepEqual(D.keyCheck(x, got), []);
});
test('문자: 이모지 이름·응시 1명은 평균 없이', () => {
  const x = { n: 2, answers: [1, 2], title: '단원평가' }, s = { id: 'a', name: '김🙂' }, r = { score: 50, max: 100, wrong: [2] };
  const t = M.examSmsText(x, s, r, { got: [mk('a', [1, 1])], avg: 50 });
  assert.ok(t.startsWith('김🙂 학생 단원평가 결과입니다.'));
  assert.ok(!t.includes('반 평균'));
  assert.ok(t.includes('틀린 문항: 2번'));
});
test('명단 복사: 이모지 이름도 띄어쓰기만 다르면 같은 학생', () => {
  const { list, skipped } = V.moveList([{ name: '이 🌟' }, { name: '이🌟' }, null, { name: '  ' }], [{ name: '박' }]);
  assert.deepEqual(list.map(s => s.name), ['이 🌟']); assert.equal(skipped, 1);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
