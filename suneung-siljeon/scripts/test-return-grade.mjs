// 합성 배부표만 사용한다. 채점 결과를 기존 복습 확인표에 넘기는 경계까지 확인한다.
import assert from 'node:assert/strict';
import { orderedItems, parseReturnPaste, gradeReturn } from '../public/intro/return-grade.js';
import { compareReturn } from '../public/js/lib/packet-return.js';

const range = (n, start = 1) => Array.from({ length:n }, (_, i) => start + i);
const student = (seat, ...numbers) => ({ seat, numbers });
const entry = (seat, answer) => ({ seat, answer });
const example = [student(1, 8, 18), student(2, 8, 13), student(3, 18)];
const reject = (run, { key, seat, pattern = /[가-힣]/ } = {}) => assert.throws(run, error => {
  assert.ok(error instanceof Error);
  assert.ok(error.message.length <= 80);
  assert.match(error.message, /[가-힣]/);
  assert.match(error.message, pattern);
  assert.doesNotMatch(error.message, /가상학생|example\.invalid|010|5555|1234|<|>/);
  assert.equal(error.key, key);
  assert.equal(error.seat, seat);
  return true;
});

const paste = text => parseReturnPaste(example, text);
const grade = (entries, key = '121') => gradeReturn(example, key, entries);
const submitted = [entry(1, '12'), entry(2, '12')];
const expected = [student(1, 18), student(2)];
assert.deepEqual(orderedItems([...example].reverse()), [8, 13, 18]);
for (const text of ['1 12\n2 1 2', '2\t1\t2\r\n01\t12\r\n', '\uFEFF\n２　①， ②\r １ ➊❷ ',
  '② １ ２\n0001,⓵,⓶', '2\u00a0➀➁\n\t\t\n1, 1, 2', '❷ １２\n➀ 1  2']) {
  assert.deepEqual(paste(text), submitted);
}
for (const key of ['121', '①②①', '１，２，１', '1 2 1', '1\t2\t1', '1 2 1 ']) {
  assert.deepEqual(grade([entry(3, ''), entry(2, '1 2'), entry(1, '１②')], key), expected);
}
const rows = grade(submitted);
assert.deepEqual(rows, expected);
const report = compareReturn(example, rows);
assert.deepEqual(report.personal, [student(1, 18)]);
assert.deepEqual(report.students.map(s => s.wrong), [[18], [], null]);
assert.deepEqual(report.questions.at(-1), { number:18, assigned:2, submitted:1, wrong:1 });
assert.deepEqual(grade(paste('3 ⓿\n1 ０①\n2 ⓪⓪')), [student(1, 8), student(2, 8, 13), student(3, 18)]);
assert.deepEqual(grade([entry(1, '   '), entry(3, '1')]), [student(3)]);
assert.deepEqual(parseReturnPaste([student(50, 9999)], '㊿ ⑤'), [entry(50, '5')]);

for (const key of ['', null, undefined, 121, '120', '①⓪①', '126', '11', '1121', '1\t\t2\t1',
  '1,2,1,', '1,,2,1', '1 21', '1 02 1', '1\n2\n1', '⑩11', '<가상학생>', ' '.repeat(513)]) {
  reject(() => gradeReturn(example, key, submitted), { key:true, pattern:/정답/ });
}
for (const invalid of ['1', '123', '1 23', '01 2', '1\t\t2', '\t12', '12\t', ',12', '1,,2', '1, ,2',
  '1,2,', '-', '1/2', '1\n2', '16', '⑩2', '1⑥', '1²', '1\u200b2', '가상학생', ' '.repeat(513), 12, null]) {
  reject(() => grade([entry(2, '12'), entry(1, invalid)]), { seat:1 });
}
for (const invalid of ['1', '1,', '1\t', '1 1', '1 123', '1 12 3', '1 1 22', '1,1,,2', '1,1, ,2',
  '1 1\t\t2', '1\t\t12', '1\t12\t', '1 1\t2\t', '1 22,', '1,,12', '1 -', '1 가상학생@example.invalid']) {
  reject(() => paste('2 12\n\n' + invalid), { seat:1, pattern:/^3행/ });
}
for (const text of ['', '  \t', '\n', '가상학생 11', '0 12', '5001 12', '1.0 12', '00001 12',
  '\t1\t1\t2', '１번 １２', '1-12', '1 12\n' + ' '.repeat(64000), 12, null]) reject(() => paste(text));
reject(() => paste('1 12\n０１ 12'), { seat:1, pattern:/중복/ });
reject(() => paste('1 12\n4 1'), { seat:4, pattern:/배부/ });
reject(() => grade([entry(3, ''), entry(3, '1')]), { seat:3, pattern:/중복/ });
reject(() => grade([entry(4, '')]), { seat:4, pattern:/배부/ });
reject(() => grade([{ ...entry(1, '12'), name:'가상학생' }]), { seat:1 });
for (const entries of [[], [entry(1, ''), entry(3, ' ')], null, {}, [null], [entry('1', '12')],
  [entry(1.5, '12')], [entry(0, '12')], [entry(5001, '12')], Array(1)]) reject(() => grade(entries));

// 정답표와 길이가 같아도 연락처처럼 보이는 연속 숫자는 화면으로 넘기지 않는다.
const eleven = [student(1, ...range(11))];
const spaced = '0 1 0 1 2 3 4 5 5 5 5';
for (const value of ['01012345555', '010-1234-5555', '010 1234 5555', '０１０１２３４５５５５', '⓪①⓪①②③④⑤⑤⑤⑤']) {
  reject(() => parseReturnPaste(eleven, '1 ' + value), { seat:1, pattern:/연락처/ });
  reject(() => gradeReturn(eleven, '1'.repeat(11), [entry(1, value)]), { seat:1, pattern:/연락처/ });
}
reject(() => parseReturnPaste(eleven, '1 ' + spaced), { seat:1, pattern:/연락처/ });
assert.deepEqual(gradeReturn(eleven, '1'.repeat(11), [entry(1, spaced)]), [student(1, 1, 3, 5, 6, 7, 8, 9, 10, 11)]);

const tooMany = range(101).map(seat => student(seat, 1));
for (const invalid of [null, [], {}, Array(4), [null], tooMany, [student(0, 1)], [student('1', 1)],
  [student(5001, 1)], [student(1.5, 1)]]) reject(() => orderedItems(invalid));
for (const invalid of [[student(1)], [student(1, 0)], [student(1, 10000)], [student(1, 2, 1)],
  [student(1, 2, 2)], [student(1, 1), student(1, 2)], [student(1, ...range(26))],
  [student(2, ...range(25)), student(1, 26)], [{ ...student(1, 8), name:'가상학생' }]]) {
  reject(() => orderedItems(invalid), { seat:1 });
}

// 각자 받는 문항 수를 바꾸면서 원문 번호별 정답을 따로 계산해 대조한다.
const seats = range(100, 4901);
const items = range(25).map(n => n * 400 - 1);
const correct = n => String(Math.floor(n / 400) % 5 + 1);
const key = items.map(correct).join('');
const all = seats.map(seat => student(seat, ...items));
const text = seats.map(seat => seat + '\t' + [...key].join('\t')).reverse().join('\r\n');
const received = parseReturnPaste(all, text);
assert.deepEqual(gradeReturn(all, key, received), seats.map(seat => student(seat)));
reject(() => parseReturnPaste(all, text + '\n1 1'), { pattern:/100명/ });
reject(() => gradeReturn(all, key, [...received, entry(1, '')]), { pattern:/100명/ });
reject(() => gradeReturn(all, key, [entry(5000, key.slice(1))]), { seat:5000, pattern:/25개/ });
for (const size of range(25)) {
  const selected = items.slice(0, size);
  const personal = [], entries = [], wrong = [], pasted = [];
  for (const seat of seats) {
    const numbers = selected.filter((_, i) => (i + seat) % 3 || size === 1);
    personal.push(student(seat, ...numbers));
    if (seat % 7 === 0) {
      entries.push(entry(seat, ''));
      continue;
    }
    const misses = numbers.filter(n => (n + seat) % 4 === 0);
    const answer = numbers.map(n => misses.includes(n) ? (seat % 2 ? '0' : String(+correct(n) % 5 + 1)) : correct(n));
    wrong.push(student(seat, ...misses));
    entries.push(entry(seat, answer.join('')));
    pasted.push(seat + '\t' + answer.join('\t'));
  }
  const snapshot = structuredClone({ personal, entries });
  const answers = selected.map(correct).join('');
  assert.deepEqual(orderedItems(personal), selected);
  const marked = gradeReturn(personal, answers, entries);
  assert.deepEqual(marked, wrong);
  const imported = parseReturnPaste(personal, pasted.reverse().join('\n'));
  assert.deepEqual(gradeReturn(personal, answers, imported), wrong);
  assert.deepEqual(compareReturn(personal, marked).personal, wrong.filter(r => r.numbers.length));
  marked[0].numbers.push(1);
  assert.deepEqual({ personal, entries }, snapshot);
}
console.log('개별 복습 채점 통과 · 배부표별 원문 대응, 미확인과 무응답, 입력 오류, 100명×1~25문항');
