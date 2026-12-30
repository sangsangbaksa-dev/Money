// 합성 답안만 사용한다. 화면에서 편집한 값, 붙여 넣은 원문과 채점 결과가 모두 같은지 확인한다.
import assert from 'node:assert/strict';
import { SUBJECTS28, subjectSpec } from '../public/js/domain/data.js';
import { comparePaper, paperDraft, paperText } from '../public/intro/clock-mark.js';

const sample = key => subjectSpec('y28', key, 'sample28');
const specs = [...Object.keys(SUBJECTS28).map(sample), subjectSpec('y28', 'math')];
const history = sample('hist'), math = specs.filter(s => s.short?.length);
const fields = ['key', 'mine'];
const range = n => Array.from({ length:n }, (_, i) => i + 1);
const group = (digits, sep) => (digits.match(/.{1,5}/g) || []).join(sep);
const invalid = (run, field, reason = /[가-힣]/) => assert.throws(run, error => {
  assert.ok(error instanceof Error);
  assert.equal(error.field, field);
  assert.match(error.message, field === 'key' ? /^정답표/ : /^내 답/);
  assert.match(error.message, reason);
  assert.doesNotMatch(error.message, /PRIVATE|example\.invalid|12345|9999|<|>/);
  return true;
});
assert.equal(specs.length, 8);
assert.deepEqual(math.map(s => s.short), [[22,23,24,25,26,27,28,29,30], [16,17,18,19,20,21,22,29,30]]);

// 첫 문항부터 마지막 문항까지 어디에서 입력을 멈추더라도 앞쪽 번호를 바꾸지 않는다.
for (const spec of specs) for (const field of fields) {
  const { q, short } = spec;
  const expected = range(q).map(n => field === 'mine' && n % 4 === 0 ? '' :
    short?.includes(n) ? String(n === short.at(-1) ? 0 : n * 13) : String(n % 5 + 1));
  const full = paperText(spec, field, Object.freeze(expected));
  const plain = expected.map(v => v || (short ? '-' : '0'));
  assert.equal(full, short ? plain.join(' ') : group(plain.join(''), ' '));
  for (let i = 0; i <= q; i++) {
    const part = plain.slice(0, i);
    const entries = [part.join(' '), part.join('，'), part.join(' , '), part.join('\r\n'),
      '\uFEFF' + part.join('\t') + '\r\n', part.join('　').replace(/[0-9-]/g, x => String.fromCharCode(x.charCodeAt(0) + 0xfee0))];
    if (!short) {
      const digits = part.join('');
      entries.push(digits, group(digits, ' '), group(digits, '\t'), group(digits, '\r\n'),
        group(digits.replace(/[0-5]/g, c => '⓪①②③④⑤'[c]), ','));
    }
    const padded = [...expected.slice(0, i), ...Array(q - i).fill(null)];
    for (const text of entries) assert.deepEqual(paperDraft(spec, field, text), padded);
    if (i < q) invalid(() => paperText(spec, field, padded), field, new RegExp((i + 1) + '번'));
  }
  const changed = paperDraft(spec, field, full);
  changed.fill(null);
  assert.deepEqual(paperDraft(spec, field, full), expected);
  for (const i of [0, Math.floor(q / 2), q - 1]) {
    const sparse = [...expected];
    delete sparse[i];
    invalid(() => paperText(spec, field, sparse), field, new RegExp((i + 1) + '번'));
    Object.setPrototypeOf(sparse, expected);
    invalid(() => paperText(spec, field, sparse), field);
  }
}

// 내 답의 '0'은 객관식일 때만 빈칸이다. 수학은 반드시 한 문항씩 구분한다.
for (const spec of math) {
  const { q, short } = spec;
  const mine = range(q).map(n => short.includes(n) ? '０００' : '０');
  const zeroes = range(q).map(n => short.includes(n) ? '0' : '');
  assert.deepEqual(paperDraft(spec, 'mine', mine.join('\t')), zeroes);
  const marked = paperText(spec, 'mine', zeroes);
  assert.equal(marked, range(q).map(n => short.includes(n) ? '0' : '-').join(' '));
  assert.deepEqual(paperDraft(spec, 'mine', '- '.repeat(q)), Array(q).fill(''));
  for (const field of fields) {
    for (const compact of ['12', '12345 12345', '1'.repeat(q)]) {
      invalid(() => paperDraft(spec, field, compact), field, /1번.*문항마다/);
    }
    for (const n of short) {
      const prefix = '1 '.repeat(n - 1);
      for (const token of ['007', '７', '０', '999']) {
        const answer = token === '999' ? '999' : token === '０' ? '0' : '7';
        const draft = paperDraft(spec, field, prefix + token);
        assert.equal(draft[n - 1], answer);
        assert.deepEqual(draft.slice(n), Array(q - n).fill(null));
      }
      for (const token of ['1234', '1000', '-1', '0.5', '①', '2e2', '+1', '1/2', 'PRIVATE']) {
        invalid(() => paperDraft(spec, field, prefix + token), field, new RegExp(n + '번.*단답형'));
      }
      if (field === 'key') invalid(() => paperDraft(spec, field, prefix + '-'), field, /단답형/);
      for (const value of [null, 0, 1, true, ['1'], '⓪', '-', '000', '1000', '3.5', '-1']) {
        const answers = Array(q).fill('1');
        answers[n - 1] = value;
        invalid(() => paperText(spec, field, answers), field, new RegExp(n + '번'));
      }
    }
  }
}

// 중간의 빈 셀, 잘못된 범위, 배열 구멍과 암묵적인 문자열 변환은 그대로 거절한다.
const trap = { [Symbol.toPrimitive]() { throw new Error('PRIVATE'); } };
const ones = Array(history.q).fill('1');
for (const field of fields) {
  for (const text of ['', '  ', '\r\n', '\uFEFF　']) {
    assert.deepEqual(paperDraft(history, field, text), Array(history.q).fill(null));
  }
  for (const text of ['12345 1 2', '1 2345', '12 345', '1234 1234', '12345 123456', '12 3 4']) {
    invalid(() => paperDraft(history, field, text), field, /5개씩/);
  }
  for (const spec of [history, ...math]) {
    for (const sep of [',', '，', '\t', '\r\n', '\n']) {
      for (const text of [sep + '1', '1' + sep + ' ' + sep + '2', '1' + sep + sep]) {
        invalid(() => paperDraft(spec, field, text), field, /빈칸/);
      }
    }
    for (const text of [',', '\t', '1,', '1\t', '1, \t2', '1\t\n2']) {
      invalid(() => paperDraft(spec, field, text), field, /빈칸/);
    }
    for (const text of [null, undefined, 12345, trap, Symbol(), [], '<PRIVATE@example.invalid>', ' '.repeat(4097),
      '1 '.repeat(spec.q + 1), '①６', '6', '⑩', '1.5', '❻', '\u200b']) invalid(() => paperDraft(spec, field, text), field);
  }
  invalid(() => paperDraft(history, field, '12345'.repeat(4) + '1'), field, /21개/);
  for (const spec of [null, undefined, {}, { q:0 }, { q:46 }, { q:'20' }, { q:trap }, { q:20.5 },
    ...[null, {}, '1', [1,1], [2,1], [-1], [0], [1.5], [21], ['2'], [trap], Array(2)].map(short => ({ q:20, short }))]) {
    invalid(() => paperDraft(spec, field, ''), field, /과목/);
    invalid(() => paperText(spec, field, ones), field, /과목/);
  }
  for (const answers of [null, undefined, trap, ones.join(''), { ...ones, length:20 }, [], ones.slice(1), [...ones, '1']]) {
    invalid(() => paperText(history, field, answers), field);
  }
  for (const token of [0, 1, true, [], ['1'], null, undefined, trap, Symbol(), '0', '①', '-', '１', '01', '6', 'PRIVATE']) {
    invalid(() => paperText(history, field, [token, ...ones.slice(1)]), field, /1번/);
  }
  const partial = '12345 1234', complete = ones.join('');
  invalid(() => field === 'key' ? comparePaper(history, partial, complete) :
    comparePaper(history, complete, partial), field, /5개씩/);
}
for (const field of ['wrong', undefined, null, 1, trap]) {
  invalid(() => paperDraft(history, field, ''), 'key', /선택/);
  invalid(() => paperText(history, field, ones), 'key', /선택/);
}
invalid(() => paperText(history, 'key', ['', ...ones.slice(1)]), 'key', /1번/);
for (const token of ['０', '⓪', '-', '－']) invalid(() => paperDraft(history, 'key', token), 'key', /1번/);

// 수학의 각 단답 위치에서 0~999를 전부 거친다. 채점 결과와 원래 문항 번호도 대조한다.
let count = 0;
for (const spec of specs) {
  const numbers = range(spec.q);
  for (let i = 0; i < 1000; i++) {
    const key = numbers.map(n => String(spec.short?.includes(n) ? (i + 71 * n) % 1000 : (i + n) % 5 + 1));
    const mine = numbers.map(n => {
      if ((i + n) % 7 === 0) return '';
      if ((i + n) % 3 === 0) return key[n - 1] === '1' ? '2' : '1';
      return key[n - 1];
    });
    const keyText = paperText(spec, 'key', key), mineText = paperText(spec, 'mine', mine);
    assert.deepEqual(paperDraft(spec, 'key', keyText), key);
    assert.deepEqual(paperDraft(spec, 'mine', mineText), mine);
    const { rows, wrong } = comparePaper(spec, keyText, mineText);
    assert.deepEqual(rows.map(r => r.correct), key);
    assert.deepEqual(rows.map(r => r.answer), mine);
    assert.deepEqual(wrong, numbers.filter(n => mine[n - 1] !== key[n - 1]));
    count++;
  }
}
console.log('시험 시계 번호별 답안 통과 · 7과목, 수학 두 배열, 부분 입력·엑셀·빈칸·단답 0 및 ' + count + '회 왕복 채점');
