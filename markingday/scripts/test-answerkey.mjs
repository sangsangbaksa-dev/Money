// 정답 붙여넣기 테스트: node markingday/scripts/test-answerkey.mjs
import assert from 'node:assert/strict';
import { keyNote, parseKey } from '../public/js/domain/answer-key.js';
const t = (n, f) => { f(); console.log('  ok  ', n); };
const kor = { q: 45 }, math = { q: 30, short: [16, 17, 18, 19, 20, 21, 22, 29, 30] };
const vals = r => Object.values(r.key).join(',');
t('한 줄 정답: 붙여 쓰기·띄어쓰기·동그라미', () => {
  assert.equal(vals(parseKey('13524', { q: 5 })), '1,3,5,2,4');
  assert.equal(vals(parseKey('13 5 24', { q: 5 })), '1,3,5,2,4');
  assert.equal(vals(parseKey('①③⑤②④', { q: 5 })), '1,3,5,2,4');
  assert.equal(vals(parseKey('1,3,5,2,4', { q: 5 })), '1,3,5,2,4');
});
t('모르는 문항(-, x, 0)은 비우고 자리는 지킴', () => assert.equal(vals(parseKey('1-5x0', { q: 5 })), '1,,5,,'));
t('보기에 없는 숫자·넘친 개수 알림', () => {
  const r = parseKey('1652431', { q: 5, nch: { 3: 4 } });
  assert.deepEqual(r.over, [2, 3]); assert.equal(r.extra, 2);
  assert.match(keyNote(r, 5), /2, 3번은 보기에 없는 숫자/); assert.match(keyNote(r, 5), /2개 더/);
});
t('수학: 쉼표로 하나씩', () => {
  const k = [...'135241352413524', 12, 3, 24, 5, 18, 40, 7, ...'352413', 28, 110];
  const r = parseKey(k.join(','), math);
  assert.equal(vals(r), k.join(',')); assert.equal(r.extra, 0);
});
t('수학: 객관식은 붙여 쓰고 단답형은 띄어쓰기', () => {
  const r = parseKey('13524 13524 13524 12 3 24 5 18 40 7 352413 28 110', math);
  assert.equal(r.key[15], '4'); assert.equal(r.key[16], '12'); assert.equal(r.key[22], '7'); assert.equal(r.key[23], '3'); assert.equal(r.key[28], '3'); assert.equal(r.key[29], '28'); assert.equal(r.key[30], '110');
});
t('정답표: 번호·정답·배점 (단을 나눠 뒤섞인 순서)', () => {
  const rows = [...Array(15)].flatMap((_, i) => [i + 1, i + 16, i + 31].map(q => `${q}\t${'①②③④⑤'[q % 5]}\t${q % 9 === 0 ? 3 : 2}`));
  const r = parseKey('문항번호 정답 배점\n' + rows.join('\n'), kor);
  assert.equal(r.table, true); assert.equal(Object.keys(r.key).length, 45);
  assert.equal(r.key[1], '2'); assert.equal(r.key[45], '1'); assert.equal(r.pts[9], 3); assert.equal(r.pts[10], 2);
  assert.match(keyNote(r, 45), /정답표에서 45문항.*배점 포함/);
});
t('정답표: "1번 ③", "1) 3" 처럼 번호와 정답만', () => {
  const r = parseKey([...Array(20)].map((_, i) => `${i + 1}번 ${'①②③④⑤'[i % 5]}`).join('\n'), { q: 20 });
  assert.equal(r.table, true); assert.equal(r.key[20], '5'); assert.deepEqual(r.pts, {});
  assert.equal(parseKey('1) 3 2) 5 3) 1 4) 2 5) 4 6) 4', { q: 25 }).key[6], '4');
});
t('정답표: 소수 배점(2028 탐구 1.5점)과 수학 단답형', () => {
  const r = parseKey([...Array(25)].map((_, i) => `${i + 1} ${i % 5 + 1} ${i % 5 ? 2 : 1.5}`).join(' '), { q: 25 });
  assert.equal(r.pts[1], 1.5); assert.equal(r.pts[2], 2);
  const m = parseKey([...Array(30)].map((_, i) => `${i + 1} ${math.short.includes(i + 1) ? (i + 1) * 4 : 3} 4`).join(' '), math);
  assert.equal(m.key[30], '120'); assert.equal(m.key[1], '3');
});
t('한 줄 정답을 정답표로 잘못 읽지 않음', () => {
  assert.equal(parseKey('1 2 3 4 5 1 2 3 4 5 1 2 3 4 5 1 2 3 4 5', { q: 20 }).table, false);
  assert.equal(parseKey('3,1,5,2,4,1,3,2,5,4,1,2', { q: 45 }).table, false);
});
t('빈 글·글자뿐이면 안내', () => { assert.match(keyNote(parseKey('', kor), 45), /읽을 수 없습니다/); assert.match(keyNote(parseKey('정답', kor), 45), /읽을 수 없습니다/); });
console.log('ANSWERKEY OK');
