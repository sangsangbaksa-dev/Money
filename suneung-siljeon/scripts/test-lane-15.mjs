// 레인 15: 학원 시험 점검·정답 입력 검사·학부모 문자 경계값. node suneung-siljeon/scripts/test-lane-15.mjs
import assert from 'node:assert/strict';

const D = await import('../public/js/domain/academy.js');
const K = await import('../public/js/domain/academy-key.js');
const M = await import('../public/js/domain/academy-sms.js');
const V = await import('../public/js/domain/academy-move.js');

let pass = 0, fail = 0;
const test = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } };
const who = (id, a, score) => ({ s: { id, name: id }, r: { answers: a, score } });

test('wrongCrowd: 응시 3명, 2명이 같은 오답이면 알림 · 2명은 안 봄', () => {
  const x = { n: 1, answers: [2] };
  const C = D.wrongCrowd(x, [who('a', [3]), who('b', [3]), who('c', [2])]);
  assert.deepEqual([C[0].k, C[0].n, C[0].share, C[0].pick], [2, 3, 67, 3]);
  assert.equal(D.wrongCrowd(x, [who('a', [3]), who('b', [3])]).length, 0);
});
test('wrongCrowd: 2/7(29%)는 30% 미만이라 빼요, 오답 동수면 작은 번호', () => {
  const x = { n: 1, answers: [1] };
  const seven = [[3], [3], [1], [1], [1], [1], [1]].map((a, i) => who('s' + i, a));
  assert.equal(D.wrongCrowd(x, seven).length, 0);
  const tie = [[4], [4], [2], [2], [1], [1]].map((a, i) => who('t' + i, a));
  assert.equal(D.wrongCrowd(x, tie)[0].pick, 2);
});
test('keyCheck(반): 경계 점수가 겹치면 알리지 않고, 정답 빈칸 문항은 건너뜀', () => {
  const x = { n: 2, answers: [0, 2] };
  const got = Array.from({ length: 10 }, (_, i) => who('k' + i, [1, i < 3 ? 3 : 2], 100 - i * 5));
  const R = D.keyCheck(x, got);
  assert.equal(R.length, 1); assert.equal(R[0].q, 2);
  const flat = got.map((g, i) => ({ ...g, r: { ...g.r, score: i < 2 ? 90 : 50 } })); // 상위 3명 안에 50점이 섞임
  assert.equal(D.keyCheck(x, flat).length, 0);
});
test('rushTail: 정답 빈칸이 중간에 있으면 그 앞에서 멈춤, 한 명만 응시해도 봄', () => {
  const key = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5];
  const R = D.rushTail({ n: 20, answers: key }, [who('a', [...key.slice(0, 14), 0, 0, 0, 0, 0, 0])]);
  assert.deepEqual([R[0].from, R[0].len, R[0].v], [15, 6, 0]);
  const gap = [...key]; gap[16] = 0; // 17번 정답 없음 → 18~20번 3문항만 이어져 4문항 미만
  assert.equal(D.rushTail({ n: 20, answers: gap }, [who('b', [...key.slice(0, 15), 3, 3, 3, 3, 3])]).length, 0);
});
test('정답 입력 경고: 많을 때도 "8번 외 2문항"처럼 자연스러운 문장', () => {
  const w = K.keyWarnings(K.keyCheck('6666666666 12', 12, 5), 5);
  assert.ok(w.includes('1, 2, 3, 4, 5, 6, 7, 8번 외 2문항은 보기(5개)보다 큰 숫자라 빈칸으로 처리됩니다'), w.join('|'));
  const b = K.keyWarnings(K.keyCheck('0000000000 12', 15, 5), 5);
  assert.ok(b.includes('빈칸 13문항 (1, 2, 3, 4, 5, 6, 7, 8번 외 2문항 등)'), b.join('|'));
  assert.deepEqual(K.keyWarnings(K.keyCheck('12', 5, 5), 5), ['빈칸 3문항']);
  assert.deepEqual(K.keyWarnings(K.keyCheck('3번', 1, 5), 5), [], '글자는 건너뛰어요');
});
test('시험 결과 문자: 정답을 넣지 않은 문항은 틀린 문항에서 빼요', () => {
  const x = { title: '단원평가', n: 5, answers: [1, 2, 3, 0, 0] }, S = { got: [{}, {}, {}], avg: 50 };
  const a = M.examSmsText(x, { name: '가' }, { score: 40, max: 100, wrong: [2, 4, 5] }, S);
  assert.ok(a.endsWith('틀린 문항: 2번'), a);
  const b = M.examSmsText(x, { name: '가' }, { score: 60, max: 100, wrong: [4, 5] }, S);
  assert.ok(b.includes('정답이 입력된 문항은 모두 맞혔습니다.'), b);
  const c = M.examSmsText({ title: 't', n: 2, answers: [1, 2] }, { name: '가' }, { score: 100, max: 100, wrong: [] }, S);
  assert.ok(c.endsWith('\n모두 맞혔습니다.'), c);
});
test('문자 byte: 한글 2·영문 숫자 줄바꿈 1, 90byte 넘으면 장문', () => {
  assert.equal(D.smsBytes('가1\n'), 4);
  assert.equal(D.smsKind(90), '단문'); assert.equal(D.smsKind(91), '장문'); assert.equal(D.smsKind(2001), '너무 김');
  const rows = M.examSmsRows({ title: '단원평가', n: 3, answers: [1, 2, 3] }, [{ id: 'a', name: '김민준' }], { a: { score: 1, max: 3, wrong: [2, 3] } }, { got: [{}] });
  const t = rows[1][2];
  assert.equal(rows[1][3], `${D.smsBytes(t)}byte ${D.smsKind(D.smsBytes(t))} · 연락처 없음`);
});
test('moveList: 띄어쓰기만 다른 이름은 같은 학생, 이름 없는 줄은 건너뜀', () => {
  const r = V.moveList([{ name: '김 민준' }, { name: ' ' }, { name: '이서연', parent_contact: '010-1-2' }, { name: '이서 연' }], [{ name: '김민준' }]);
  assert.deepEqual(r.list, [{ name: '이서연', grade: '', contact: '010-1-2' }]);
  assert.equal(r.skipped, 2);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
