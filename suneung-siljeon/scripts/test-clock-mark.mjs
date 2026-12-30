// 회원 자료 없이 종이 시험의 두 답안만 합성해서 대조한다.
import assert from 'node:assert/strict';
import { SUBJECTS28, subjectSpec } from '../public/js/domain/data.js';
import { comparePaper } from '../public/intro/clock-mark.js';

const range = n => Array.from({ length:n }, (_, i) => i + 1);
const sample = key => subjectSpec('y28', key, 'sample28');
const group = (digits, sep) => digits.match(/.{5}/gu).join(sep);
const reject = (spec, key, mine, field, reason = /[가-힣]/) => {
  assert.throws(() => comparePaper(spec, key, mine), error => {
    assert.ok(error instanceof Error);
    assert.equal(error.field, field);
    assert.ok(error.message.length <= 80);
    assert.match(error.message, field === 'key' ? /정답/ : /내 답/);
    assert.match(error.message, reason);
    assert.doesNotMatch(error.message, /가상학생|example\.invalid|<|>|12345|54321|9999/);
    return true;
  });
};

// 각 문항에서 하나씩 오답, 미표시, 정답을 대조한다. 두 수학 배열의 경계도 모두 확인한다.
const subjects = Object.keys(SUBJECTS28).map(sample);
const math = sample('math'), alternate = subjectSpec('y28', 'math');
assert.equal(subjects.length, 7);
assert.deepEqual(math.short, [22,23,24,25,26,27,28,29,30]);
assert.deepEqual(alternate.short, [16,17,18,19,20,21,22,29,30]);
for (const spec of [...subjects, alternate]) {
  const numbers = range(spec.q);
  const values = numbers.map(n => spec.short?.includes(n) ? String(n * 9) : String((n - 1) % 5 + 1));
  const key = values.join(' ');
  const expected = values.map((correct, i) => ({ number:i+1, correct, answer:correct }));
  assert.deepEqual(comparePaper(spec, key, values.join('\t')), { rows:expected, wrong:[] });
  assert.deepEqual(comparePaper(spec, key, numbers.map(() => '-').join('\n')).wrong, numbers);
  for (const n of numbers) {
    const short = spec.short?.includes(n);
    for (const token of [short ? '000' : '0', '-', short ? '999' : String(n % 5 + 1)]) {
      const mine = [...values];
      mine[n-1] = token;
      const answer = token === '-' || token === '0' ? '' : String(Number(token));
      const rows = [...expected];
      rows[n-1] = { number:n, correct:values[n-1], answer };
      assert.deepEqual(comparePaper(spec, key, mine.join('\r\n') + '\r\n'), { rows, wrong:[n] });
    }
  }
  for (const partial of [values.slice(1), [...values, '1']]) {
    reject(spec, partial.join(' '), key, 'key', new RegExp(spec.q + '개'));
    reject(spec, key, partial.join('\t'), 'mine', new RegExp(spec.q + '개'));
  }
  if (spec.short) continue;
  const chunks = spec.q / 5;
  const compact = values.join('');
  for (const text of [compact, '\uFEFF' + group(compact, ' '), group(compact, '\t'), group(compact, '\n'),
    group('①②③④⑤'.repeat(chunks), '，'), '❶❷❸❹❺'.repeat(chunks), '➀➁➂➃➄'.repeat(chunks),
    '➊➋➌➍➎'.repeat(chunks), '⓵⓶⓷⓸⓹'.repeat(chunks), [...'１２３４５'.repeat(chunks)].join('　'),
    range(chunks).map(() => '1\t2\t3\t4\t5').join('\r\n') + '\r\n', values.join(' , '), values.join('\u00a0')]) {
    assert.deepEqual(comparePaper(spec, text, text), { rows:expected, wrong:[] });
  }
  const mine = '①０③－⑤'.repeat(chunks);
  const wrong = numbers.filter(n => n % 5 === 2 || n % 5 === 4);
  assert.deepEqual(comparePaper(spec, compact, group(mine, '\n')), {
    rows:expected.map(r => wrong.includes(r.number) ? { ...r, answer:'' } : r), wrong
  });
  assert.deepEqual(comparePaper(spec, compact, '⓪'.repeat(spec.q)).wrong, numbers);
  reject(spec, compact, compact.slice(1), 'mine', new RegExp((spec.q - 1) + '개'));
}

for (const spec of [math, alternate]) {
  const numbers = range(spec.q), n = spec.short[0];
  const build = (index, token) => numbers.map(i => i === index ? token : spec.short.includes(i) ? '007' : '①');
  const key = build(n, '０００').join('\t');
  const mine = numbers.map(i => i === n ? '0' : spec.short.includes(i) ? '７' : '１');
  const result = comparePaper(spec, key, mine.join('，'));
  assert.deepEqual(result.wrong, []);
  assert.deepEqual(result.rows[n-1], { number:n, correct:'0', answer:'0' });
  assert.deepEqual(result.rows.at(-1), { number:30, correct:'7', answer:'7' });
  for (const text of [build(n, '0').join(''), '12345 '.repeat(6), '1'.repeat(30)]) {
    reject(spec, text, key, 'key', /문항마다/);
    reject(spec, key, text, 'mine', /문항마다/);
  }
  const invalid = new RegExp(n + '번.*단답형');
  reject(spec, build(n, '-').join(' '), key, 'key', invalid);
  for (const token of ['-1', '+2', '0000', '9999', '1000', '②', '²', '1e2', '12.0', '12/3', 'x', '가상학생']) {
    const answers = build(n, token).join(' ');
    reject(spec, answers, key, 'key', invalid);
    reject(spec, key, answers, 'mine', invalid);
  }
  reject(spec, key, build(n - 1, '007').join(' '), 'mine', new RegExp((n - 1) + '번'));
}

// 개수만 맞으면 통과시키지 않는다. 중간에 빈 셀이 생겨도 다음 답을 앞으로 당기지 않아야 한다.
for (const spec of [sample('hist'), math, alternate]) {
  const values = range(spec.q).map(n => spec.short?.includes(n) ? '0' : '2');
  const key = values.join(' ');
  for (const sep of ['\t', ',', '\n', '\r\n']) {
    const raw = values.join(sep);
    for (const text of [sep + raw, raw.replace(sep, sep + ' ' + sep), raw + sep + sep]) {
      reject(spec, text, key, 'key', /빈칸/);
      reject(spec, key, text, 'mine', /빈칸/);
    }
    if (sep === ',' || sep === '\t') reject(spec, key, raw + sep, 'mine', /빈칸/);
  }
  for (const text of ['', '  ', null, undefined, 12345, {}, ' '.repeat(4097) + key, '가상학생@example.invalid', '<가상학생>']) {
    reject(spec, text, key, 'key');
    reject(spec, key, text, 'mine');
  }
}

const history = sample('hist');
const key = '12345'.repeat(4);
for (const token of ['0', '⓪', '-', '－']) reject(history, token + key.slice(1), key, 'key', /1번/);
for (const token of ['6', '６', '⑩', '❻', '⑴', '²', 'x', '/', '?', '\u200b']) {
  reject(history, key.slice(0, -1) + token, key, 'key', /20번/);
  reject(history, key, token + key.slice(1), 'mine', /1번/);
}
for (const mixed of ['1234 51234 51234 512345', '1 2 3 4 5 12345 12345 12345', '1234512345,1234512345']) {
  reject(history, key, mixed, 'mine', /5개씩/);
}
for (const spec of [null, {}, { q:0 }, { q:46 }, { q:'20' }, { q:20.5 },
  ...[null, '2', [1,1], [2,1], [0], [21], [1.5], Array(2)].map(short => ({ q:20, short }))]) {
  reject(spec, key, key, 'key', /과목/);
}
const original = Object.freeze({ q:math.q, short:Object.freeze([...math.short]) });
const perfect = '1 '.repeat(30);
const first = comparePaper(original, perfect, perfect);
first.rows[0].answer = '';
first.wrong.push(1);
const next = comparePaper(original, perfect, perfect);
assert.deepEqual(next.wrong, []);
assert.deepEqual(next.rows[0], { number:1, correct:'1', answer:'1' });
console.log('시험 시계 답안 대조 통과 · 7과목, 수학 두 배열, 빈칸·0·미표시, 엑셀과 5개 묶음, 원문 보호');
