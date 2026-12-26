// 답안지 인적사항: 자리마다 인쇄된 숫자, 빈칸 안내, 자동 기입, 손글씨. 화면 없이 확인합니다.
import assert from 'node:assert/strict';
import { ID_DIGITS, candidateIssues, fillCandidate, identityGaps, inspectCandidate, practicedIdentity } from '../public/js/exam/candidate.js';

const sheet = extra => ({ key: 'kor', marks: {}, ...extra });
const line = [.1, .2, .3, .4];

assert.equal(ID_DIGITS.length, 8);
assert.equal(ID_DIGITS.join('').length, 68, '2027 견본의 수험번호 동그라미 수');
assert.equal(identityGaps(sheet()), '성명, 수험번호, 수험번호 마킹, 문형, 필적 확인란');
assert.equal(identityGaps(sheet({ key: 'tam1' })), '성명, 수험번호, 수험번호 마킹, 필적 확인란', '탐구 답안지에는 문형이 없습니다');

// 어떤 난수에서도 답안지에 있는 숫자만 쓰고, 채운 뒤에는 빈칸이 없습니다
for (const r of [0, .1, .34, .5, .67, .999]) {
  const s = sheet(), number = fillCandidate(s, { name: '홍길동', hand: '문구' }, () => r);
  assert.equal(identityGaps(s), ''); assert.deepEqual(candidateIssues(s), []);
  [...number].forEach((d, k) => { assert.ok(ID_DIGITS[k].includes(d), `${k + 1}번째 자리 ${d}`); assert.deepEqual(s.marks['id' + k], [+d]); });
}
// 이미 적은 칸은 바꾸지 않고, 하루 시험에서는 앞 교시 번호를 이어 씁니다
const mine = sheet({ name: '직접 쓴 이름', hw: '직접 쓴 문구', marks: { id0: [3], form: [1], 5: [2] } });
fillCandidate(mine, { name: '계정 이름', hand: '다른 문구', number: '12345618' }, () => 0);
assert.equal(mine.name, '직접 쓴 이름'); assert.equal(mine.hw, '직접 쓴 문구'); assert.deepEqual(mine.marks.id0, [3]); assert.deepEqual(mine.marks.form, [1]); assert.deepEqual(mine.marks[5], [2]);
const next = sheet(); assert.equal(fillCandidate(next, { number: '12345618' }), '12345618'); assert.deepEqual(next.marks.form, [2], '짝수 번호는 짝수형');
// 답안지에 없는 숫자를 적으면 알려 줍니다
const wrong = sheet({ name: '가', hw: '나', idText: [...'12345678'] });
assert.match(candidateIssues(wrong).find(i => i.field === 'wid6').text, /0~2만 있습니다/);

// 손글씨도 기재로 봅니다. 시험지 필기(ink)와는 다른 자리에 두고, 손상된 획만 버립니다
const pen = sheet({ idInk: { nm: [line], hw: [line] }, ink: { 0: [{ t: 'pen', p: line }] } });
assert.equal(identityGaps(pen), '수험번호, 수험번호 마킹, 문형'); assert.equal(practicedIdentity(pen), true);
inspectCandidate(pen); assert.deepEqual(pen.idInk, { nm: [line], hw: [line] }); assert.equal(pen.ink[0].length, 1, '시험지 필기를 건드리면 안 됩니다');
for (const bad of ['깨짐', { nm: '깨짐' }, { nm: [[1, null]] }, { other: [line] }]) {
  const s = sheet({ idInk: bad, ink: { 0: [{ p: line }] } }); inspectCandidate(s);
  assert.equal(s.idInk, undefined); assert.equal(s.candidateRecoveryWarning, true); assert.equal(s.ink[0].length, 1);
}
console.log('CANDIDATE SHEET OK · 자리별 숫자, 자동 기입, 손글씨 분리');
