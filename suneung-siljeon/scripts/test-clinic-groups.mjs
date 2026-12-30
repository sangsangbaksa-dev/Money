// 합성 과제를 실제 배부표 파일로 만들었다가 다시 읽어 모든 배부 번호와 원문 번호를 대조한다.
import assert from 'node:assert/strict';
import { clinicGroups, planClinic } from '../public/js/lib/clinic-plan.js';
import { compareReturn, makeReturnFile, readReturnFile } from '../public/js/lib/packet-return.js';

const range = (size, first = 1) => Array.from({ length:size }, (_, i) => first + i);
const row = (seat, ...numbers) => ({ seat, numbers });
const sorted = values => [...new Set(values)].sort((a, b) => a - b);
const pair = (seat, number) => seat * 10000 + number;
let files = 0, pairs = 0;

async function verify(practice) {
  const groups = clinicGroups(practice);
  const items = sorted(practice.flatMap(r => r.numbers));
  const block = new Map(items.map((n, i) => [n, Math.floor(i / 25)]));
  const seats = Array.from({ length:Math.ceil(items.length / 25) }, () => new Set());
  const remaining = new Set();
  for (const { seat, numbers } of practice) {
    for (const n of numbers) {
      seats[block.get(n)].add(seat);
      remaining.add(pair(seat, n));
    }
  }
  assert.ok(groups.length <= 12);
  assert.equal(groups.reduce((sum, g) => sum + g.count, 0), remaining.size);
  let index = 0;
  for (const [i, assigned] of seats.entries()) {
    const recipients = sorted(assigned);
    for (let start = 0; start < recipients.length; start += 100) {
      const group = groups[index++];
      assert.deepEqual(Object.keys(group).sort(), ['count', 'numbers', 'personal']);
      assert.deepEqual(group.personal.map(r => r.seat), recipients.slice(start, start + 100));
      const file = await makeReturnFile(group.personal);
      assert.ok(file.size <= 16 * 1024);
      const restored = await readReturnFile(file);
      assert.deepEqual(restored, group.personal);
      const actual = restored.flatMap(r => r.numbers);
      assert.equal(group.count, actual.length);
      assert.deepEqual(group.numbers, sorted(actual));
      assert.ok(group.numbers.length > 0 && group.numbers.length <= 25);
      for (const { seat, numbers } of restored) {
        assert.deepEqual(numbers, sorted(numbers));
        for (const n of numbers) {
          assert.equal(block.get(n), i);
          assert.ok(remaining.delete(pair(seat, n)), '중복되거나 배부하지 않은 문항');
        }
      }
      files++;
      pairs += actual.length;
    }
  }
  assert.equal(groups.length, index);
  assert.equal(remaining.size, 0, '배부표에서 누락된 문항');
  return groups;
}

const five = [row(1,8,13), row(2,8,13), row(3,8,13), row(4,18), row(5,18)];
const personal = compareReturn([...five, row(6,13), row(7,18)], [...five, row(6)]).personal;
assert.deepEqual(await verify(planClinic(personal, 10, 5).practice), [
  { numbers:[13], personal:[row(1,13), row(2,13), row(3,13)], count:3 }
]);
assert.deepEqual(await verify(planClinic(personal, 5, 10).practice), [
  { numbers:[8,13,18], personal:five, count:8 }
]);
assert.deepEqual(await verify(planClinic(personal, 15, 5).practice), []);
assert.deepEqual(await verify([]), []);

// 홀수와 짝수 배부 번호가 서로 다른 원문을 받는다. 201번만 원문 두 묶음에 걸친다.
const sparse = range(200).map(s => row(s, s % 2 ? 1 : 26));
sparse.push(row(201, ...range(25,2).reverse()));
const split = await verify(sparse.reverse());
assert.deepEqual(split.map(g => [g.numbers, g.personal.length, g.count]), [
  [[1], 100, 100], [range(24,2), 1, 24], [[26], 100, 100], [[26], 1, 1]
]);
assert.deepEqual(split[1].personal, [row(201, ...range(24,2))]);
assert.deepEqual(split[3].personal, [row(201, 26)]);

// 최대 배부 번호 5000과 원문 9999를 포함해 100명, 25문항 경계의 앞뒤를 모두 확인한다.
for (const students of [1,99,100,101,199,200,201,299,300]) {
  for (const questions of [1,24,25,26,49,50,51,74,75,76,99,100]) {
    const numbers = Object.freeze(range(questions, 10000 - questions).reverse());
    const rows = Object.freeze(range(students, 5001 - students).reverse().map(seat => Object.freeze({ seat, numbers })));
    const groups = await verify(rows);
    assert.equal(groups.length, Math.ceil(students / 100) * Math.ceil(questions / 25));
    if (students === 300 && questions === 100) {
      assert.equal(groups.length, 12);
      assert.ok(groups.every(g => g.count === 2500));
      groups[0].personal[0].numbers.pop();
      groups[0].numbers.pop();
      assert.equal(groups[0].personal[1].numbers.length, 25);
      assert.equal(groups[1].numbers.length, 25);
      assert.equal(clinicGroups(rows)[0].personal[0].numbers.length, 25);
      assert.equal(numbers.length, 100);
    }
  }
}

// 번호가 이어지지 않고 학생마다 다른 자료에서도 입력 순서와 무관하게 같은 파일 구성이 나와야 한다.
let seed = 484;
function random(limit) {
  seed = seed * 16807 % 2147483647;
  return seed % limit;
}
for (let i = 0; i < 80; i++) {
  const pool = range(1 + random(100)).map(n => n * 97 + random(97));
  const rows = range(1 + random(300)).map(s => {
    const subset = pool.filter(() => random(10) <= i % 6);
    return row(s * 16 + random(16), ...(subset.length ? subset : [pool[random(pool.length)]]));
  });
  const practice = planClinic(rows, 5 + random(56), 2 + random(9)).practice;
  const reversed = [...practice].reverse().map(r => row(r.seat, ...[...r.numbers].reverse()));
  const snapshot = structuredClone(reversed);
  assert.deepEqual(await verify(reversed), clinicGroups(practice));
  assert.deepEqual(reversed, snapshot);
}

// 개인 식별자나 잘못된 배부표는 일부만 내보내지 않는다.
let reads = 0;
for (const input of [
  null, undefined, {}, [null], [row(0,1)], [row(5001,1)], [row(1)], [row(1,0)], [row(1,10000)],
  [row(1,'1')], [row(1,1,1)], [row(1,1), row(1,2)], [row(1, ...range(100)), row(2,101)],
  [row(1, ...range(101))], range(301).map(s => row(s,1)), [{ seat:1, numbers:Array(2) }],
  [...five, { ...row(6,1), name:'가상학생' }], [Object.defineProperty(row(1,1), 'phone', { value:'010-9876' })],
  [Object.defineProperty(row(1,1), 'seat', { get() { reads++; throw Error('가상학생'); } })]
]) {
  assert.throws(() => clinicGroups(input), error => {
    assert.match(error.message, /배부 번호/);
    assert.doesNotMatch(error.message, /가상학생|010-9876/);
    return true;
  });
}
assert.equal(reads, 0);
console.log('개별 연습 묶음 통과 · 경계 조합 108건과 임의 반 80개, 배부표 ' + files + '개, 과제 ' + pairs + '건 왕복');
