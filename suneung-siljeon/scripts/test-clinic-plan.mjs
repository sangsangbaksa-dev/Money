// 다시 틀린 학생·문항 쌍이 수업 또는 개별 연습에 정확히 한 번 들어가는지 합성 자료로 확인한다.
import assert from 'node:assert/strict';
import { planClinic } from '../public/js/lib/clinic-plan.js';
import { compareReturn, makeReturnFile, readReturnFile } from '../public/js/lib/packet-return.js';

const row = (seat, ...numbers) => ({ seat, numbers });
const range = (size, start = 1) => Array.from({ length:size }, (_, i) => start + i);
const ascending = (a, b) => a - b;
const reject = (rows, minutes = 10, per = 5) => assert.throws(() => planClinic(rows, minutes, per), error => {
  assert.ok(error instanceof Error);
  assert.match(error.message, /[가-힣]/);
  assert.doesNotMatch(error.message, /가상학생|example\.invalid|010-|9876|<|>/);
  assert.ok(error.message.length <= 80);
  return true;
});

const five = [row(1,8,13), row(2,8,13), row(3,8,13), row(4,18), row(5,18)];
const personal = compareReturn([...five, row(6,13), row(7,18)], [...five, row(6)]).personal;
const plan = planClinic(personal, 10, 5);
assert.deepEqual(plan, {
  minutes:10, per:5, students:5, reached:5, count:8, taught:5,
  steps:[{ number:8, seats:[1,2,3], added:3 }, { number:18, seats:[4,5], added:2 }],
  practice:[row(1,13), row(2,13), row(3,13)]
});
assert.deepEqual(await readReturnFile(await makeReturnFile(plan.practice)), plan.practice);
const shuffled = [...five].reverse().map(r => row(r.seat, ...[...r.numbers].reverse()));
assert.deepEqual(planClinic(shuffled, 10, 5), plan);
assert.deepEqual(planClinic(shuffled, 5, 10), {
  minutes:5, per:10, students:5, reached:0, count:8, taught:0, steps:[], practice:five
});
assert.deepEqual(planClinic([], 60, 2), {
  minutes:60, per:2, students:0, reached:0, count:0, taught:0, steps:[], practice:[]
});
assert.deepEqual(planClinic([row(5000,9999)], 5, 5), {
  minutes:5, per:5, students:1, reached:1, count:1, taught:1,
  steps:[{ number:9999, seats:[5000], added:1 }], practice:[]
});

// 40번을 고른 뒤 20번과 5번은 새로 포함되는 인원이 같다. 전체 인원이 더 많은 20번을 먼저 다룬다.
// 전원이 한 번씩 포함된 뒤에는 30번, 이어서 같은 인원의 2번과 3번을 번호순으로 고른다.
const tie = [row(6,40), row(4,20), row(5,5), row(2,40,20,30), row(1,40,20,30,3,2), row(3,40,30)];
const full = planClinic(tie, 60, 10);
assert.deepEqual(full.steps, [
  { number:40, seats:[1,2,3,6], added:4 }, { number:20, seats:[1,2,4], added:1 },
  { number:5, seats:[5], added:1 }, { number:30, seats:[1,2,3], added:0 },
  { number:2, seats:[1], added:0 }, { number:3, seats:[1], added:0 }
]);
assert.equal(full.taught, full.count);
assert.deepEqual(full.practice, []);
for (let minutes = 5; minutes <= 60; minutes++) {
  for (let per = 2; per <= 10; per++) {
    const result = planClinic(tie, minutes, per);
    assert.deepEqual(result.steps, full.steps.slice(0, Math.floor(minutes / per)));
    assert.equal(result.reached, result.steps.reduce((sum, step) => sum + step.added, 0));
    assert.equal(result.count, result.practice.reduce((sum, r) => sum + r.numbers.length, result.taught));
  }
}

// 최대 크기의 입력을 역순으로 고정한다. 반환된 배열을 수정해도 원본과 다음 계산에는 영향이 없다.
const seats = range(300, 4701), items = range(100, 9900);
const max = Object.freeze([...seats].reverse().map(seat =>
  Object.freeze({ seat, numbers:Object.freeze([...items].reverse()) })));
const large = planClinic(max, 60, 2);
assert.deepEqual(large, {
  minutes:60, per:2, students:300, reached:300, count:30000, taught:9000,
  steps:items.slice(0,30).map((number, i) => ({ number, seats, added:i ? 0 : 300 })),
  practice:seats.map(seat => row(seat, ...items.slice(30)))
});
large.steps[0].seats.pop();
large.practice[0].numbers.pop();
assert.equal(large.steps[1].seats.length, 300);
assert.equal(large.practice[1].numbers.length, 70);
assert.deepEqual(planClinic(max, 5, 10).practice, seats.map(seat => row(seat, ...items)));

for (const value of [null, false, '5', NaN, Infinity, -1, 0, 5.5, 10n, {}, Symbol('가상학생')]) {
  reject(five, value, 5);
  reject(five, 10, value);
  reject([row(value, 1)]);
  reject([row(1, value)]);
}
reject(five, 4, 2);
reject(five, 61, 2);
reject(five, 5, 1);
reject(five, 60, 11);
assert.throws(() => planClinic(five, 10), /시간/);
for (const rows of [
  undefined, null, '', {}, new Set(), [null], [[]], [1], [{}], [{ seat:1 }], [{ numbers:[1] }],
  [row(1)], [row(5001, 1)], [row(1, 10000)], [row(1, 1, 2, 1)], [row(1, 1), row(1, 2)],
  [row(1, ...range(101))], [row(1, ...range(100)), row(2, 101)], range(301).map(s => row(s, 1)),
  Array(2), [{ seat:1, numbers:Array(3) }], [{ seat:1, numbers:new Uint16Array([2]) }],
  [{ seat:1, numbers:'9876' }], [{ ...row(1, 1), name:'가상학생@example.invalid' }],
  [Object.assign(Object.create({ name:'가상학생' }), row(1, 1))],
  [Object.defineProperty(row(1, 1), 'name', { value:'가상학생' })],
  [Object.assign(row(1, 1), { [Symbol('이름')]:'가상학생' })],
  Object.assign([row(1, 1)], { name:'가상학생' }),
  [Object.assign(row(1), { numbers:Object.setPrototypeOf([1], { name:'가상학생' }) })],
  [{ seat:1, numbers:Object.assign([1], { phone:'010-9876' }) }]
]) reject(rows);
let reads = 0;
const accessor = { enumerable:true, get() { reads++; throw Error('가상학생'); } };
reject([Object.defineProperty(row(1, 1), 'seat', accessor)]);
reject([Object.defineProperty(row(1, 1), 'numbers', accessor)]);
reject(Object.defineProperty([row(1, 1)], 0, accessor));
reject([{ seat:1, numbers:Object.defineProperty([1], 0, accessor) }]);
assert.equal(reads, 0);

// 세 학생과 네 원문에서 가능한 15³개 배부표를 만든다. 단계마다 모든 후보를 별도로 정렬해 대조한다.
const pool = [2, 7, 10, 9999];
const sets = range(15).map(mask => pool.filter((_, i) => mask & (1 << i)));
let checked = 0;
for (const a of sets) for (const b of sets) for (const c of sets) {
  const rows = [row(10, ...a), row(2, ...b), row(5000, ...c)];
  const result = planClinic(rows, 10, 5);
  const candidates = pool.filter(n => rows.some(r => r.numbers.includes(n)));
  const selected = [], included = [];
  for (let i = 0; i < Math.min(candidates.length, 2); i++) {
    const choices = candidates.filter(n => !selected.includes(n)).map(number => {
      const seats = rows.filter(r => r.numbers.includes(number)).map(r => r.seat).sort(ascending);
      return { number, seats, added:seats.filter(s => !included.includes(s)).length };
    });
    choices.sort((x, y) => y.added - x.added || y.seats.length - x.seats.length || x.number - y.number);
    assert.deepEqual(result.steps[i], choices[0]);
    selected.push(choices[0].number);
    included.push(...choices[0].seats);
  }
  assert.equal(result.steps.length, selected.length);
  assert.equal(result.reached, new Set(included).size);
  assert.equal(result.count, a.length + b.length + c.length);
  assert.equal(result.taught, included.length);
  assert.deepEqual(result.practice, [rows[1], rows[0], rows[2]]
    .map(r => row(r.seat, ...r.numbers.filter(n => !selected.includes(n)))).filter(r => r.numbers.length));
  checked++;
}
assert.equal(checked, 3375);
console.log('보강 순서·개별 연습 통과 · 배부표 3,375가지, 시간 504가지, 300명×100문항, 잘못된 입력과 개인정보 거부');
