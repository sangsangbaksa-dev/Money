// 채점 레인: 붙여 넣은 답의 빈 칸, 짧은 시험의 정답표, 기본 배점, 전각 숫자. node 로만 돕니다.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseKey, layoutCheck } from '../public/js/domain/answer-key.js';
import { naesinSpec, subjectSpec } from '../public/js/domain/data.js';
import { normAns, pointsTotal, shortRecord } from '../public/js/lib/exam-record.js';
const t = (n, f) => { f(); console.log('  ok  ', n); };
const hist = subjectSpec('y28', 'hist'), kor = subjectSpec('y28', 'kor'), math = subjectSpec('y27', 'math'), n5 = naesinSpec({ q: 5 });
const read = (r, q) => Array.from({ length: q }, (_, i) => r.key[i + 1] ?? '');
const make = s => Array.from({ length: s.q }, (_, i) => (s.short || []).includes(i + 1) ? String((i * 137 + 5) % 1000) : String((i * 3 + i % 7) % 5 + 1));
const holes = (a, ...qs) => a.map((v, i) => qs.includes(i + 1) ? '' : v);

t('쉼표·탭·줄로 나눈 답의 빈 칸은 그 번호만 비우고 뒤가 밀리지 않음', () => {
  for (const [spec, qs] of [[hist, [5, 12]], [kor, [1, 20, 44]], [math, [4, 17, 29]]]) {
    const want = holes(make(spec), ...qs);
    for (const [name, sep] of [['쉼표', ','], ['쉼표와 띄어쓰기', ', '], ['탭', '\t'], ['줄', '\n']]) {
      const r = parseKey(want.join(sep), spec);
      assert.equal(r.why, undefined, name); assert.deepEqual(read(r, spec.q), want, `${spec.name} ${name}`);
    }
    assert.deepEqual(read(parseKey(want.join('\n') + '\n', spec), spec.q), want, '표 프로그램이 붙이는 마지막 줄바꿈');
  }
  // 다섯 칸씩 네 줄로 복사한 표. 줄 끝 칸이 비어도 다음 줄이 당겨지지 않아요
  const want = holes(make(hist), 5, 13), rows = [0, 5, 10, 15].map(i => want.slice(i, i + 5));
  for (const sep of [',', '\t']) assert.deepEqual(read(parseKey(rows.map(r => r.join(sep)).join('\n'), hist), 20), want);
});
t('손으로 적다 만 답도 빈 칸 자리를 지킴', () => assert.deepEqual(read(parseKey('1,5,4,,2,1', hist), 7), ['1', '5', '4', '', '2', '1', '']));
t('나누는 뜻의 빈 줄·줄 끝 쉼표는 문항으로 세지 않음', () => {
  const a = make(hist), five = [0, 5, 10, 15].map(i => a.slice(i, i + 5));
  for (const text of [five.map(r => r.join('\n')).join('\n\n'), five.map(r => r.join(',')).join(',\n'), five.map(r => r.join('\t')).join('\t\t'), a.join('\n\n'), five.map(r => r.join('')).join('\n\n'), five.map(r => r.join(',')).join(', , ')])
    assert.deepEqual(read(parseKey(text, hist), 20), a, text.slice(0, 40));
  // 앞의 열 문항만 다섯 개씩 띄워 적은 것
  assert.deepEqual(read(parseKey(five.slice(0, 2).map(r => r.join('\n')).join('\n\n'), hist), 10), a.slice(0, 10));
});
t('빈 줄이 몇 번인지 알 수 없으면 채우지 않고 알림', () => {
  const r = parseKey('1\n3\n\n5\n2\n4\n\n1', hist); // 줄 수가 문항 수와 다르고 간격도 들쭉날쭉함
  assert.deepEqual(r.key, {}); assert.match(r.why, /빈 칸이 몇 번 문항인지/);
});
t('빈 칸을 채운 답으로도 수학 배열 확인이 됨', () => {
  const s = subjectSpec('y28', 'math', 'sample28'), p = subjectSpec('y28', 'math', 'practice'), want = holes(make(s), 3);
  assert.equal(layoutCheck(want.join(','), s, p)?.swap, undefined); assert.deepEqual(read(parseKey(want.join(','), s), 30), want);
});
t('번호를 붙여 몇 문항만 적으면 번호를 답으로 읽지 않음', () => {
  for (const text of ['1번 5, 2번 3', '1) 4 2) 4 3) 1', '1. ③', '1:3 2:4 3:1', '1=3 2=4 3=1']) { const r = parseKey(text, hist); assert.deepEqual(r.key, {}, text); assert.ok(r.why, text); }
});
t('= 로 적은 표에 빈 문항이 있어도 밀리지 않음', () => {
  const a = make(math), full = a.map((v, i) => `${i + 1}=${v}`).join(' ');
  assert.deepEqual(read(parseKey(full, math), 30), a);
  const r = parseKey(holes(a, 20, 23).map((v, i) => `${i + 1}=${v}`).join(' '), math);
  assert.ok(r.why || r.extra || r.over.length, '조용히 밀린 답을 넣으면 안 돼요');
});
t('다섯 문항 시험: 가로 표와 범위의 번호를 답으로 읽지 않음', () => {
  const a = ['5', '2', '2', '4', '2'];
  assert.deepEqual(read(parseKey('1 2 3 4 5\n5 2 2 4 2', n5), 5), a);
  assert.deepEqual(read(parseKey('1-5: 5 2 2 4 2', n5), 5), a);
});
t('여섯 문항 시험에서 번호와 답을 쉼표로 나눠 적어도 복수 정답으로 비우지 않음', () => {
  const a = ['4', '1', '4', '1', '2', '5'];
  for (const f of ['-', ') ', '번 ', ' ']) { const r = parseKey(a.map((v, i) => `${i + 1}${f}${v}`).join(', '), naesinSpec({ q: 6 })); assert.deepEqual(read(r, 6), a, f); assert.deepEqual(r.multi, []); }
});
t('모든 과목의 기본 배점 합계는 만점', () => {
  for (const sys of ['y27', 'y28']) for (const key of ['kor', 'math', 'eng', 'hist', 'tam1', 'tam2', 'lang2']) for (const layout of ['practice', 'sample28']) {
    const s = subjectSpec(sys, key, layout);
    assert.equal(pointsTotal(Object.fromEntries(Array.from({ length: s.q }, (_, i) => [i + 1, s.defaultPts(i + 1)])), s.q), s.max, `${sys} ${key}`);
  }
});
t('2027까지 수학 기본 배점은 실제 수능 구성(공통 74점, 선택 26점)과 같음', () => {
  const at = p => Array.from({ length: 30 }, (_, i) => i + 1).filter(q => math.defaultPts(q) === p);
  assert.deepEqual(at(2), [1, 2, 23]);
  assert.deepEqual(at(3), [3, 4, 5, 6, 7, 8, 16, 17, 18, 19, 24, 25, 26, 27]);
  assert.deepEqual(at(4), [9, 10, 11, 12, 13, 14, 15, 20, 21, 22, 28, 29, 30]);
});
t('옛 내신 수학 기록은 수능 단답형 번호를 따르지 않음', () => {
  assert.equal(shortRecord({ type: 'naesin', subject: '수학' }, 16), false);
  assert.equal(shortRecord({ type: 'naesin', subject: '수학' }, 16, true), true);
  assert.equal(shortRecord({ type: 'suneung', subject: '수학' }, 16), true);
});
// 붙여 넣은 상자: 한 열로 복사한 답의 빈 칸이 상자에 -로 남아, 이어서 적어도 뒤가 밀리지 않아요
globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [] };
const { bindBulk } = await import('../public/js/exam/score-input.js');
t('한 열로 붙여 넣은 뒤 상자에 이어 적어도 빈 칸 자리가 남음', () => {
  const input = { value: '' }, msg = { textContent: '' }, target = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, ''])), want = holes(make(hist).slice(0, 18), 4, 11);
  bindBulk({ input, target, pts: {}, includePoints: false, spec: hist, msg, draw() {}, remember() {} });
  input.onfocus(); input.onpaste({ preventDefault() {}, clipboardData: { getData: () => want.concat('', '').join('\n') } });
  assert.deepEqual(Object.values(target).slice(0, 18), want); assert.match(msg.textContent, /16문항 입력 · 미응답 4칸/);
  input.value += ' 2'; input.oninput({ inputType: 'insertText' });
  assert.deepEqual(Object.values(target), [...want, '2', '']);
});
// 시험지로 만든 OMR 확인 화면: 전각으로 적은 번호와 단답형도 객관식처럼 받아요 (화면은 브라우저 검사에서 봅니다)
const scan = await readFile(new URL('../public/js/exam/scan.js', import.meta.url), 'utf8');
t('시험지로 만든 OMR의 전각 숫자', () => {
  assert.equal(normAns('１２'), '12');
  assert.ok(!/test\(r\.answer\)|\+r\.answer|String\(r\.n\)\) \? \+r\.n/.test(scan));
});
console.log('채점 버그 검사 통과');
