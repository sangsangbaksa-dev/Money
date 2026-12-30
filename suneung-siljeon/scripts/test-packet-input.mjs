// 배부 번호와 답안은 모두 합성 자료다. 표를 만드는 순수 함수만 호출한다.
import assert from 'node:assert/strict';
import { parsePackets } from '../public/intro/packet-input.js';

const wrong = text => parsePackets({ mode:'wrong', text });
const answers = (key, text) => parsePackets({ mode:'answers', key, text });
const students = (...pairs) => pairs.map(([seat,...numbers]) => ({ seat, numbers }));
const counts = (...pairs) => pairs.map(([number,count]) => ({ number, count }));
const range = (n, offset = 1) => Array.from({length:n}, (_, i) => i + offset);
const fail = (fn, pattern, keyError = false) => assert.throws(fn, err => {
  assert.ok(err instanceof Error);
  assert.ok(err.message.length <= 80);
  assert.match(err.message, /[가-힣]/);
  assert.match(err.message, pattern);
  // 화면은 '정답'이 있는 오류일 때만 정답표로 초점을 옮긴다.
  assert.equal(err.message.includes('정답'), keyError);
  assert.doesNotMatch(err.message, /가상학생|example\.invalid|4321|3987|검사자료|<|>/);
  return true;
});

const worked = {
  rows: students([2,8,13,18], [5,8,13], [7,8,9,10], [9]),
  stats: counts([8,3],[9,1],[10,1],[13,2],[18,1]),
};
assert.deepEqual(wrong('2 8 13 18\n5 8,13\n7 8-10\n9 -'), worked);
assert.deepEqual(wrong('\uFEFF 09\t - \r\n ７　８～１０ \r\n\r\n　\t\t \n5, 13， 8\r 02 \t 18  ⑬\t⑧  \n'), worked);
assert.deepEqual(wrong('９ －\n⑦ 8 - 10\n05 8,13\n2 018,008,13'), worked);
assert.deepEqual(wrong(' 5000 9999,2,1\n0001 9~11'), {
  rows:students([1,9,10,11],[5000,1,2,9999]), stats:counts([1,1],[2,1],[9,1],[10,1],[11,1],[9999,1]),
});
assert.deepEqual(wrong('1 -\n2 -'), {rows:students([1],[2]), stats:[]});
const expected = {
  rows:students([2,4],[5],[10,1,2,3,4,5]),
  stats:counts([1,1],[2,1],[3,1],[4,2],[5,1]),
};
for (const key of ['31425','3 1 4 2 5','３，１，４，２，５','③①④②⑤','❸❶❹❷❺','➌➊➍➋➎','⓷⓵⓸⓶⓹','➂➀➃➁➄','\n3\r\n1\r\n4\r\n2\r\n5\r\n']) {
  assert.deepEqual(answers(key, ' 2 31405\n5 3 1 4 2 5\n10 00000'), expected);
  assert.deepEqual(answers(key, '１０\t⓪⓪⓪⓪⓪ \r\n\t\n 02\t③\t①\t④\t０\t⑤\n\n ５, ３１４２５'), expected);
}
assert.deepEqual(answers('1', '1 0\n2 1'), { rows:students([1,1],[2]), stats:counts([1,1]) });
assert.deepEqual(answers('12','2 1 2\n1 12'), {rows:students([1],[2]), stats:[]});

// 분량 제한은 표 검토 후 선택하는 25문항과 별개다. 큰 번호도 사전순으로 재정렬하지 않는다.
for (const n of [25,26,100]) {
  const full = wrong('1 1-' + n);
  assert.deepEqual(full.rows[0].numbers, range(n));
  assert.deepEqual(full.stats, range(n).map(number => ({number,count:1})));
  assert.deepEqual(answers('1'.repeat(n), '1 ' + '0'.repeat(n)), full);
}
const many = range(100).reverse();
const all = wrong(many.map(s => s + '\t9900~9999').join('\n'));
assert.deepEqual(all.rows, range(100).map(seat => ({seat,numbers:range(100,9900)})));
assert.deepEqual(all.stats, range(100,9900).map(number => ({number,count:100})));
const none = answers('2'.repeat(100), many.map(s => s + ' ' + '2'.repeat(100)).join('\n'));
assert.deepEqual(none.rows, range(100).map(seat => ({seat,numbers:[]})));
assert.deepEqual(none.stats,[]);
assert.deepEqual(wrong('1 -'.padEnd(64000)), {rows:students([1]),stats:[]});
assert.deepEqual(answers('1','1 1'.padEnd(63999)), {rows:students([1]),stats:[]});
fail(() => wrong('1 -'.padEnd(64001)), /64,?000/);
fail(() => answers('1','1 1'.padEnd(64000)), /64,?000/);
fail(() => wrong(range(101).map(s => s + ' -').join('\n')), /100명/);
fail(() => wrong('1 1-101'), /100문항/);
fail(() => wrong('1 ' + range(101).join(' ')), /100문항/);
fail(() => wrong('1 1-100\n2 9999'), /나눠/);
fail(() => answers('1'.repeat(101),'1 1'), /100문항/, true);
fail(() => answers('1'.repeat(100),'1 ' + '2'.repeat(101)), /100문항/);

for (const data of [null, undefined, {mode:'invalid',text:'1 8'}, {mode:'wrong',text:3}]) {
  fail(() => parsePackets(data), /입력|선택/);
}
for (const empty of ['', '   \t\t\n\n', '\n　']) {
  fail(() => wrong(empty), /배부/);
  fail(() => answers('123',empty), /배부/);
}
for (const key of [null,undefined,'', '1\t\t2','1\t \t2', '\t123', '123\t','12\n\n3', '1,2,',
  '0','6','⑩','⓪','①⑥','1 23','123-4','1~3','1 2 검사자료']) {
  fail(() => answers(key,'2 123'), /정답/, true);
}
for (const row of ['3', '31345', '0 8', '5001 8', '00001 5', '⓪ 1', '\t3\t4', '4\t', '3,', '3 - 4',
  '3 -,-', '3,,7', '3 8, ,3', '3 1\t\t2', '3 1\t \t2', '3 1\t', '3 1,', '3 0', '3 10000', '3 ① 1',
  '3 8 08', '3 5-8,8', '3 8-5', '3 1~1','3 1-2~3','3 2-','3 +3','3 1.5','3 1e2','3 1;7','3 1번',
  '가상학생\t1\t8', '3\t가상학생\t8', '3 010-4321-3987', '3 010 4321 3987', '010 4321 3987',
  '3,검사자료@example.invalid,7', '3 <검사자료>']) {
  fail(() => wrong('1 2\r\n\r\n' + row + '\n9 8'), /3행/);
}
for (const row of ['3','312345','3 12 345','3 1234','3 123455','3 12346','3 1234⑩','3 1234-',
  '3 1, ,2,3,4,5','3 1 2 3 4 5\t','3\t\t12345','3\t1\t2\t\t3\t4\t5','3 1,2,3,4,5,',
  '3\t가상학생\t12345','3 010-4321-3987','3 12345,검사자료']) {
  fail(() => answers('12345','1 12345\n' + row), /2행/);
}
fail(() => wrong('01 -\n2 8\n１ 3'), /3행.*중복/);
fail(() => answers('123','02 123\n② 113'), /2행.*중복/);
fail(() => answers('1'.repeat(11),'1 01011112222'), /1행.*연락처/);
assert.deepEqual(answers('1'.repeat(11),'1 0 1 0 1 1 1 1 2 2 2 2').rows, students([1,1,3,8,9,10,11]));

// 서로 다른 호출의 결과와 입력 자료가 섞이지 않는다. 규칙적으로 만든 두 종류의 표가 같아야 한다.
const key = range(100).map(i => (i % 5) + 1);
const response = many.map(s => key.map((n,i) => (i+s)%7 ? n : 0));
const raw = many.map((s,i) => s + '\t' + response[i].join('')).join('\n');
const byNumber = many.map((s,i) => s + '\t' + range(100).filter(n => !response[i][n-1]).join(',')).join('\n');
const first = answers(key.join(''), raw);
assert.deepEqual(first, wrong(byNumber));
first.rows[0].numbers.length = 0;
first.stats.pop();
assert.deepEqual(answers(key.join(''), raw), wrong(byNumber));
console.log('배부 자료 검사 통과 · 오답 번호·답안 대조, 전각·동그라미·빈칸, 100명·100문항, 중복·개인정보 거절');
