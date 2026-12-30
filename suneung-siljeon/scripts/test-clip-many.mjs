// 실제 학생 자료 없이 문항 번호 입력, 필요한 쪽만 읽기, 단일 찾기와의 공유를 검사한다.
import assert from 'node:assert/strict';
import { ClipError } from '../public/js/lib/clip-document.js';
import { clipFinder } from '../public/js/lib/clip-find.js';
import { parseClipNumbers } from '../public/js/lib/clip-numbers.js';

const brief = e => e instanceof ClipError && e.message.length <= 80 && /[가-힣]/.test(e.message);
const numbers = (start, count) => Array.from({ length:count }, (_, i) => start + i);
const questions = list => list.map(number => ({ number }));
const parse = parseClipNumbers;
assert.deepEqual(parse('5\r\n2\r\n4\r\n88'), [5,2,4,88]);
assert.deepEqual(parse(' 5,\n2  4, 88\t9-11  1, 15~16 '), [5,2,4,88,9,10,11,1,15,16]);
assert.deepEqual(parse(' 002, 8 - 10, 9998 ~ 9999 '), [2,8,9,10,9998,9999]);
assert.deepEqual(parse('1-25'), numbers(1,25));
assert.deepEqual(parse('1' + ' '.repeat(178) + '2'), [1,2]);
assert.throws(() => parse('1' + ' '.repeat(179) + '2'), /180/);
for (const bad of [null, 9, {}, ['1'], '', ' ', '\n\t', ',1', '5,', '1,,2', '1, ,2', '3,4,0', '1\n0000',
  '-1', '+3', '1.2', '2e1', '2/3', '1;3', '5번', '10000', '3,4,5a', '3~', '~5', '4 -- 6', '4~7-9',
  '3-3', '8~6', '0-3', '2 2', '4\n04', '4,3-5', '6~8,8-9', '2~8, 4', '1 ~ -3', '5 -7',
  '1-9999', '1-26', '1~25 26', numbers(1,26).join('\n'), ' '.repeat(5000)]) {
  assert.throws(() => parse(bad), brief);
}

const word = (str,y,x = 36) => ({ str, width:180, transform:[13,0,0,13,x,800-y] });
const heads = (...list) => list.map((n, i) => word(n + '. 다음 문제의 답을 구하시오.', 94 + i * 176));
const mockPage = (items, extra = {}) => ({
  getViewport:() => ({ width:600, height:800, transform:[1,0,0,-1,0,800] }),
  streamTextContent() {
    let done = false;
    return { getReader:() => ({
      async read() {
        if (done) return { done:true };
        done = true;
        return { value:{ items } };
      },
      releaseLock() {},
    }) };
  },
  ...extra,
});
function book(numPages, entries) {
  const reads = [];
  return {
    reads, numPages,
    async getPage(n) {
      reads.push(n);
      if (!Number.isInteger(n) || n < 1 || n > numPages) throw Error('잘못된 쪽');
      const value = entries[n];
      if (value instanceof Error) throw value;
      return Array.isArray(value) || !value ? mockPage(value ?? []) : value;
    },
  };
}
const expected = (result, pairs, skipped = [], limited = false) => {
  assert.deepEqual(result.rows.map(r => [r.number,r.page]), pairs);
  assert.deepEqual(result.skipped, skipped);
  assert.equal(result.limited, limited);
  for (const row of result.rows) {
    assert.deepEqual(Object.keys(row).sort(), ['number','page','rect']);
    assert.deepEqual(Object.keys(row.rect).sort(), ['bottom','left','right','top']);
    const { left, top, right, bottom } = row.rect;
    assert.ok(0 <= left && left < right && right <= 1 && 0 <= top && top < bottom && bottom <= 1);
  }
};

const sample = book(2, { 1:heads(1,2,3), 2:heads(4,5,6) });
const finder = clipFinder(() => sample);
const single = await finder.locate(1, 2, {});
const result = await finder.many(questions(parse('5\n2\n88\n4\n3\n1')), 2, {});
expected(result, [[5,2],[2,1],[4,2],[1,1]], [88,3]);
assert.deepEqual(result.rows[1].rect, single.rect);
result.rows[1].rect.top = 0;
assert.deepEqual(await finder.find(2, 1, null, {}), single, '호출자가 바꾼 좌표를 재사용하지 않는다.');
assert.deepEqual(sample.reads, [1,2]);
for (const bad of [null, {}, [], [null], [{number:'1'}], questions([1,1]), questions([0]), questions([10000]),
  questions(numbers(1,26)), new Array(3)]) await assert.rejects(finder.many(bad, 1, {}), brief);
assert.equal(await finder.many(questions([2]), 1, { cancelled:true }), undefined);
assert.equal(await finder.locate(1, 2, { cancelled:true }), undefined);
assert.deepEqual(sample.reads, [1,2]);

// 쪽을 알 때에는 다른 쪽의 같은 번호를 무시한다. 끝 문항이라 범위가 없어도 번호는 중복이다.
const repeated = book(3, { 1:heads(1,2,3), 2:heads(2,3,4), 3:heads(1) });
const duplicates = clipFinder(() => repeated);
expected(await duplicates.many([{number:2,page:1},{number:1,page:4}], 3, {}), [[2,1]], [1]);
assert.deepEqual(repeated.reads, [1]);
expected(await duplicates.many(questions([2,1,3]), 1, {}), [], [2,1,3]);
await assert.rejects(duplicates.find(2, 1, null, {}), /같은 번호/);
assert.equal((await duplicates.find(2, 1, 2, {})).page, 2);
const same = book(1, {1:heads(3,4,3)});
expected(await clipFinder(() => same).many(questions([3,4]), 1, {}), [], [3,4]);

// 지문이 앞 문제 끝에 붙거나 다음 쪽에 문제만 나오는 경우는 사람이 먼저 확인한다.
for (const marker of ['[2~3] 다음 글을 읽고 물음에 답하시오.', '［2～3］', '(2-3)', '2∼3번']) {
  const grouped = book(2, {1:[...heads(1,2), word(marker,190)], 2:heads(3,4,5)});
  expected(await clipFinder(() => grouped).many(questions([3,1,4,2]), 2, {}), [[4,2]], [3,1,2]);
}
const refer = book(1, {1:[word('1. 윗글의 내용과 일치하는 것은?',90), ...heads(2,3).map(w => ({ ...w,
  transform:w.transform.map((v,i) => i === 5 ? v - 180 : v) }))]});
expected(await clipFinder(() => refer).many(questions([1,2]), 1, {}), [[2,1]], [1]);

const small = book(32, {32:heads(8,9)});
expected(await clipFinder(() => small).many(questions([8]), 1, {}), [[8,32]]);
assert.deepEqual(small.reads, numbers(1,32));
const big = book(33, {1:heads(7,8), 9:heads(12,13), 33:heads(2,3,4)});
const restricted = clipFinder(() => big);
expected(await restricted.many([{number:12,page:9},{number:7,page:1}], 33, {}), [[12,9],[7,1]]);
assert.deepEqual(big.reads, [9,1]);
expected(await restricted.many([{number:12},{number:3},{number:7,page:1},{number:2}], 33, {}), [[3,33],[7,1],[2,33]], [12], true);
assert.deepEqual(big.reads, [9,1,33]);

// 한 쪽의 실패 때문에 쪽 정보가 별도로 주어진 다른 문제까지 버리지는 않는다.
for (const failed of [new Error('원문 없음'), mockPage([], { streamTextContent() { throw Error('중단'); } }),
  mockPage(heads(5,6), {rotate:90}), mockPage([word('가'.repeat(24001),200)])]) {
  const doc = book(2, {1:heads(1,2,3), 2:failed});
  expected(await clipFinder(() => doc).many([{number:5,page:2},{number:1,page:1},{number:2}], 1, {}), [[1,1]], [5,2]);
}
const scan = book(1, {1:[]});
expected(await clipFinder(() => scan).many(questions([1,23]), 1, {}), [], [1,23]);

// 공유한 읽기를 도중에 닫지 않는다. 취소한 요청은 버리고 나머지 요청에는 좌표만 넘긴다.
for (const mode of ['cancel','change','drain']) {
  const start = Promise.withResolvers(), proceed = Promise.withResolvers();
  let reads = 0, released = false, cancelled = false;
  const slow = mockPage([], { streamTextContent:() => ({ getReader:() => ({
    async read() {
      start.resolve();
      await proceed.promise;
      return ++reads === 1 ? { value:{ items:heads(1,2,3) } } : { done:true };
    },
    cancel() { cancelled = true; }, releaseLock() { released = true; },
  }) }) });
  const original = book(2, {1:slow, 2:heads(4,5)});
  let doc = original;
  const shared = clipFinder(() => doc), job = {};
  const batch = shared.many(questions([2,4]), 1, job);
  const one = shared.locate(1, 2, {});
  await start.promise;
  let drained;
  if (mode === 'cancel') job.cancelled = true;
  if (mode === 'change') doc = book(1, { 1:heads(8,9) });
  if (mode === 'drain') drained = shared.drain().then(() => assert.equal(released, true));
  proceed.resolve();
  assert.equal(await batch, undefined);
  if (mode === 'cancel') assert.deepEqual(await one, single);
  else assert.equal(await one, undefined);
  await drained;
  assert.deepEqual(original.reads, [1]);
  assert.ok(released && !cancelled);
  if (mode === 'change') expected(await shared.many(questions([2,8]), 1, {}), [[8,1]], [2]);
  if (mode === 'drain') {
    await shared.locate(1, 2, {});
    assert.deepEqual(original.reads, [1,1]);
  }
  await shared.drain();
}
console.log('여러 문항 검사 통과 · 세로 입력·범위·순서·중복·공통 지문·32쪽 제한·오류·취소·찾기 공유');
