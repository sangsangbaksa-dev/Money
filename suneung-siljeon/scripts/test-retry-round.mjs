// 계정이나 파일 없이 합성 답안만 사용해 오답 재도전을 검증한다.
import assert from 'node:assert/strict';
import { comparePaper, paperText } from '../public/intro/clock-mark.js';
import { startReview, nextReview } from '../public/intro/retry-round.js';
import { subjectSpec } from '../public/js/domain/data.js';

const row = (number, correct = '1', answer = '') => ({ number, correct, answer });
const range = length => Array.from({ length }, (_, i) => i + 1);
function reject(action) {
  assert.throws(action, error => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /[가-힣]/);
    assert.doesNotMatch(error.message, /PRIVATE|example\.invalid|[0-9]|<|>/);
    return true;
  });
}
function immutable(state) {
  for (const part of [state, state.rows, ...state.rows, state.wrong, state.remaining]) {
    assert.ok(Object.isFrozen(part));
  }
  assert.deepEqual(Object.keys(state).sort(), ['remaining', 'round', 'rows', 'wrong']);
}

// 25문항 중 3개를 틀리고, 복습 중 13번을 거듭 틀리는 상황. 처음 점수는 끝까지 그대로다.
const social = subjectSpec('y28', 'tam1');
const key = '32524 54153 43241 15323 15124';
const mine = [...key.replaceAll(' ', '')];
mine[2] = '1';
mine[12] = '0';
mine[24] = '5';
const graded = comparePaper(social, key, mine.join(''));
const snapshot = structuredClone(graded);
const first = startReview(graded.rows);
assert.deepEqual(graded, snapshot);
assert.deepEqual(first.wrong, [3,13,25]);
assert.deepEqual(first.remaining, first.wrong);
assert.deepEqual(first.rows[2], { number:3, correct:'5', answer:'1', last:'1', solved:null });
assert.deepEqual(first.rows[12], { number:13, correct:'2', answer:'', last:'', solved:null });
assert.deepEqual(first.rows[0], { number:1, correct:'3', answer:'3', last:'3', solved:0 });
graded.rows[2].answer = '5';
graded.rows[2].correct = '4';
graded.rows.pop();
const attempt = ['5','3','4'];
const second = nextReview(first, attempt);
assert.deepEqual(attempt, ['5','3','4']);
attempt.fill('2');
const third = nextReview(second, Object.freeze(['1']));
const last = nextReview(third, ['2']);
for (const [i, state] of [first, second, third, last].entries()) {
  immutable(state);
  assert.equal(state.round, i);
  assert.equal((state.rows.length - state.wrong.length) * 2, 44);
  assert.deepEqual(state.wrong, [3,13,25]);
  assert.deepEqual(state.remaining, [[3,13,25], [13], [13], []][i]);
  assert.deepEqual(state.rows.map(({number, correct, answer}) => ({number, correct, answer})), snapshot.rows);
  assert.equal(state.rows[12].last, ['', '3', '1', '2'][i]);
  assert.equal(state.rows[12].solved, i === 3 ? 3 : null);
  assert.equal(state.rows[24].solved, i === 0 ? null : 1);
}
assert.deepEqual(nextReview(first, ['5','3','4']), second);
assert.deepEqual(nextReview(second, ['2']).remaining, []);
reject(() => nextReview(last, []));
reject(() => nextReview(last, ['2']));
assert.throws(() => { first.rows[2].correct = '4'; }, TypeError);
assert.throws(() => { first.remaining.pop(); }, TypeError);

// 수학 두 배열의 단답 0과 빈칸은 다르다. 최초 정답은 복습에서 다시 요구하지 않는다.
for (const layout of ['sample28', undefined]) {
  const spec = subjectSpec('y28', 'math', layout);
  const correct = range(spec.q).map(n => spec.short.includes(n) ? '0' : '1');
  const answer = range(spec.q).map(n => spec.short.includes(n) ? '' : '1');
  const rows = comparePaper(spec, paperText(spec, 'key', correct), paperText(spec, 'mine', answer)).rows;
  const start = startReview(rows);
  assert.deepEqual(start.remaining, spec.short);
  const retry = nextReview(start, spec.short.map(() => ''));
  assert.deepEqual(retry.remaining, spec.short);
  const end = nextReview(retry, spec.short.map(() => '0'));
  assert.deepEqual(end.remaining, []);
  assert.deepEqual(end.rows.map(r => r.last), correct);
  assert.deepEqual(end.rows.map(r => r.answer), answer);
  assert.deepEqual(end.rows.map(r => r.solved), answer.map(a => a ? 0 : 2));
}
const single = startReview([row(45, '0', '0')]);
assert.deepEqual(single.wrong, []);
assert.deepEqual(single.remaining, []);
reject(() => nextReview(single, []));
const isolated = startReview([row(3, '999', '0'), row(17, '1', '1'), row(45, '0')]);
assert.deepEqual(isolated.remaining, [3,45]);
assert.deepEqual(nextReview(isolated, ['0','999']).remaining, [3,45]);
assert.deepEqual(nextReview(isolated, ['999','0']).remaining, []);

// 출처가 다른 상태, 구멍 배열, 강제 변환, 비정상 번호나 답은 전부 거부한다.
const trap = { [Symbol.toPrimitive]() { throw new Error('PRIVATE_9876'); } };
for (const state of [null, undefined, 1, Symbol(), {}, [], structuredClone(first), { ...first },
  Object.create(first), { ...second, remaining:[25] }, { ...third, round:0 }, { ...last, rows:[] }]) {
  reject(() => nextReview(state, ['1']));
}
for (const input of [null, undefined, '1', {}, [], Array(1), [null], [1], [[]], [{}], [trap],
  [{ number:1, answer:'1' }], [{ number:1, correct:'1' }], [Object.create(row(1))],
  [row(3), row(3)], [row(20), row(13)], [row(1), , row(3)], range(46).map(n => row(n))]) {
  reject(() => startReview(input));
}
for (const number of ['1', null, true, 0, -1, 46, 1.1, NaN, Infinity, 1n, trap]) {
  reject(() => startReview([row(number)]));
}
const pending = startReview([row(13, '0')]);
reject(() => startReview([row(13, '')]));
for (const value of [null, undefined, 0, 1, 1n, true, NaN, '00', '01', '000', '1000', '1.5', '②', '０', '-',
  '-1', '+1', '1e1', ' 1', '1 ', '1\n', '\t', 'PRIVATE@example.invalid', '<PRIVATE>', ['1'], trap, Symbol()]) {
  reject(() => startReview([{ number:1, correct:value, answer:'1' }]));
  reject(() => startReview([{ number:1, correct:'1', answer:value }]));
  reject(() => nextReview(pending, [value]));
}
for (const values of [null, '0', {}, { 0:'0', length:1 }, [], Array(1), ['1','0'], Object.setPrototypeOf(Array(1), ['0'])]) {
  reject(() => nextReview(pending, values));
}
let reads = 0;
const getter = { get() { reads++; return '0'; } };
reject(() => startReview([Object.defineProperty(row(1), 'correct', getter)]));
reject(() => nextReview(pending, Object.defineProperty([], 0, getter)));
assert.equal(reads, 0);
reject(() => nextReview(pending, new Proxy(['0'], {
  getOwnPropertyDescriptor() { throw new Error('PRIVATE_9876'); }
})));
assert.equal(nextReview(pending, ['0']).rows[0].solved, 1);

// 45문항에서 매 25회에 하나씩 뒤에서부터 해결해도 원문 번호와 첫 정답 회차가 유지된다.
const numbers = range(45);
const original = Object.freeze(numbers.map(n => Object.freeze(row(n, String(n * 17)))));
const initial = startReview(original);
let state = initial;
for (let i = 1; i <= 1125; i++) {
  const answers = state.remaining.map(n => i === (46 - n) * 25 ? String(n * 17) : i % 2 ? '0' : '');
  const old = state;
  state = nextReview(old, answers);
  assert.equal(old.round, i - 1);
  assert.equal(state.round, i);
  assert.deepEqual(state.wrong, numbers);
  assert.deepEqual(state.remaining, range(45 - Math.floor(i / 25)));
  for (const r of state.rows) {
    const solved = (46 - r.number) * 25;
    assert.equal(r.answer, '');
    assert.equal(r.solved, solved <= i ? solved : null);
    assert.equal(r.last, solved <= i ? r.correct : i % 2 ? '0' : '');
  }
}
immutable(state);
assert.deepEqual(initial.remaining, numbers);
assert.ok(initial.rows.every(r => r.last === '' && r.solved === null));
assert.deepEqual(state.remaining, []);
assert.ok(JSON.stringify(state).length < 5000);
console.log('오답 재도전 통과 · 첫 점수 보존, 미해결 번호, 수학 두 배열과 단답 0, 입력 검증, 45문항 1,125회');
