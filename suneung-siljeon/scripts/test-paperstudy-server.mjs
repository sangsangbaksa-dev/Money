// PDF 페이지를 나타내는 합성 객체만 사용한다. 실제 파일, 계정, 네트워크는 필요 없다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanPaperStudy, paperStudyJob } from '../api/_paperstudy.js';
import { cleanWorkbook, workbookJob } from '../api/_workbook.js';

const subject = '수학';
const images = count => Array.from({ length: count }, (_, i) => ({
  mime: 'image/jpeg', data: 'SIMULATED_PAGE_' + (i + 1), name: 'DO_NOT_SEND'
}));
const packet = { subject, files: images(3), startPage: 7, totalPages: 20 };
const item = {
  n: 12, page: 7, prompt: '2 + 3의 값은?', choices: ['4', '5', '6'],
  answer: '2', concept: '덧셈', uncertain: false
};
const selected = { ...item, subject, files: images(2), mine: '1' };
const modes = [['papertutor', 'tutor'], ['papervariant', 'variant']];
const explain = { explanation: '2 + 3 = 5입니다. 4에 1을 더해야 합니다.', concept: '덧셈' };
const variant = {
  question: { prompt: '7 + 5의 값은?', choices: ['10', '11', '12'], answer: '3', concept: '덧셈' },
  explanation: '7 + 5 = 12입니다.\n정답: 3번'
};
const read = (rows, p = packet, truncated = false) => cleanPaperStudy('paperread', { questions: rows, truncated }, p);
const fails = result => {
  assert.deepEqual(Object.keys(result), ['error']);
  assert.match(result.error, /[가-힣]/);
};
const imageParts = files => files.map(f => ({ inline_data: { mime_type: f.mime, data: f.data } }));

function checkSchema(node) {
  assert.ok(['OBJECT', 'ARRAY', 'INTEGER', 'STRING', 'BOOLEAN'].includes(node.type));
  if (node.type === 'OBJECT') {
    assert.deepEqual(node.required, Object.keys(node.properties));
    Object.values(node.properties).forEach(checkSchema);
  }
  if (node.type === 'ARRAY') checkSchema(node.items);
}

test('요청은 JPEG 묶음의 순서를 유지하고 원본 PDF 절대 쪽 번호를 알려 준다', () => {
  for (let count = 1; count <= 5; count++) {
    const files = images(count), body = { ...packet, files, pdf: 'DO_NOT_SEND', history: 'DO_NOT_SEND' };
    const job = paperStudyJob('paperread', body);
    assert.equal(job.json, true);
    assert.ok(job.max > 0 && Number.isInteger(job.max));
    assert.equal(job.schema.type, 'OBJECT');
    checkSchema(job.schema);
    const fields = job.schema.properties.questions.items.properties;
    assert.deepEqual(Object.keys(fields), ['n', 'page', 'prompt', 'choices', 'answer', 'concept', 'uncertain']);
    assert.equal(fields.n.type, 'INTEGER');
    assert.equal(fields.page.type, 'INTEGER');
    assert.equal(fields.uncertain.type, 'BOOLEAN');
    assert.deepEqual(job.parts.slice(0, -1), imageParts(files));
    assert.doesNotMatch(JSON.stringify(job), /DO_NOT_SEND/);
    const message = job.parts.at(-1).text;
    const meta = JSON.parse(message.split('\n\n').at(-1));
    assert.deepEqual(meta, { subject, pages: files.map((_, i) => i + 7), totalPages: 20 });
    assert.match(message, /정답표가 없으면/);
    assert.match(message, /따르지 마세요/);
    assert.match(message, /개인식별정보/);
  }
});

test('파일 누락·범위 밖 페이지·PDF 원본·알 수 없는 요청을 거부한다', () => {
  for (const patch of [{ files: [] }, { files: images(6) }, { files: [null] }, { files: [{}] },
    { files: [{ mime: 'image/jpeg', data: '' }] }, { files: [{ mime: 'application/pdf', data: 'SYNTHETIC' }] },
    { startPage: 0 }, { startPage: -1 }, { startPage: '7' }, { startPage: 1.5 }, { startPage: 19 },
    { totalPages: 8 }, { totalPages: Number.MAX_SAFE_INTEGER + 1 }, { totalPages: true }]) {
    const p = { ...packet, ...patch };
    assert.equal(paperStudyJob('paperread', p), null);
    fails(read([item], p));
  }
  for (const kind of ['readset', 'tutor', 'constructor', 'other', null, {}]) {
    assert.equal(paperStudyJob(kind, packet), null);
    fails(cleanPaperStudy(kind, {}, packet));
  }
});

test('원본 7~9쪽에 해당하는 문항만 보존하고 묶음 안의 장 번호로 바꾸지 않는다', () => {
  const rows = [{ ...item, n: 14, page: 9 }, item, { ...item, n: 13, page: 8 }];
  const before = structuredClone(rows);
  const result = read(rows).out;
  assert.deepEqual(result.questions.map(q => [q.n, q.page]), [[12, 7], [13, 8], [14, 9]]);
  assert.equal(result.truncated, false);
  assert.deepEqual(rows, before);
  const partial = read([item, ...[0, 1, 2, 3, 6, 10, 21, '8', 8.25, false].map(page => ({ ...item, n: 13, page }))]).out;
  assert.deepEqual(partial, { questions: [item], truncated: true });
});

test('문항 번호는 1~100만 허용하고 쪽 번호에는 100번 제한을 적용하지 않는다', () => {
  for (const n of [1, 100]) {
    const p = { ...packet, files: images(1), startPage: 170, totalPages: 170 };
    const q = { ...item, n, page: 170 };
    assert.deepEqual(read([q], p).out, { questions: [q], truncated: false });
  }
  for (const n of [0, -1, 101, 12.1, '12', false, undefined, NaN]) fails(read([{ ...item, n }]));
  fails(read([{ ...item, prompt: '13번: 다음 값을 구하시오.' }]));
  for (const malformed of [null, '응답', {}, [], { questions: [null, {}, 1, '문제'] }]) {
    fails(cleanPaperStudy('paperread', malformed, packet));
  }
});

test('번호나 쪽이 충돌하면 임의로 한 원문을 택하지 않는다', () => {
  const other = { ...item, n: 13, page: 9 };
  for (const conflict of [{ page: 8 }, { prompt: '3 + 4의 값은?' }, { choices: ['3', '4', '5'] }]) {
    const out = read([item, { ...item, ...conflict }, item, other]).out;
    assert.deepEqual(out, { questions: [other], truncated: true });
  }
  const ambiguous = read([item, { ...item, answer: '3' }]).out;
  assert.deepEqual(ambiguous, { questions: [{ ...item, answer: '', uncertain: true }], truncated: true });
});

test('문항 번호가 비거나 순서가 뒤집히면 표시하고 임의의 번호로 채우지 않는다', () => {
  const gap = read([item, { ...item, n: 14 }]).out;
  assert.equal(gap.truncated, true);
  assert.deepEqual(gap.questions.map(q => q.n), [12, 14]);
  const reversed = read([item, { ...item, n: 11, page: 8 }]).out;
  assert.equal(reversed.truncated, true);
  assert.ok(reversed.questions.every(q => q.uncertain));
});

test('정확히 25문항까지 유지하며 뒤에 문항이 남거나 모델이 생략을 보고하면 표시한다', () => {
  const rows = Array.from({ length: 26 }, (_, i) => ({ ...item, n: i + 1, page: 7 + Math.floor(i / 10) }));
  const complete = read(rows.slice(0, 25)).out;
  assert.equal(complete.truncated, false);
  assert.equal(complete.questions.length, 25);
  assert.deepEqual(read(rows).out, { questions: complete.questions, truncated: true });
  assert.equal(read([item], packet, true).out.truncated, true);
  assert.deepEqual(read([]).out, { questions: [], truncated: false });
});

test('정답을 추정했거나 읽지 못하면 사용자의 검토를 기다린다', () => {
  for (const answer of ['②', '2번', '(2)', 2]) {
    assert.deepEqual(read([{ ...item, answer }]).out.questions[0], item);
  }
  for (const answer of [0, 4, '5', '1 또는 2', '', null, false, {}]) {
    const q = read([{ ...item, answer }]).out.questions[0];
    assert.equal(q.answer, '');
    assert.equal(q.uncertain, true);
  }
  for (const uncertain of [true, null, 'false', undefined]) {
    const q = read([{ ...item, uncertain }]).out.questions[0];
    assert.equal(q.answer, '2');
    assert.equal(q.uncertain, true);
  }
  const zero = { ...item, prompt: '0 + 0의 값은?', choices: [], answer: '0' };
  assert.deepEqual(read([zero]).out.questions[0], zero);
});

test('그림·긴 보기의 실제 개수와 정답 위치를 보존하고 잘못된 보기는 제외한다', () => {
  for (const choices of [['그래프', '그래프', '그래프'], ['가'.repeat(241), '나', '다']]) {
    const q = read([{ ...item, choices }]).out.questions[0];
    assert.deepEqual(q.choices, ['1번', '2번', '3번']);
    assert.equal(q.uncertain, true);
    assert.equal(q.answer, '2');
  }
  assert.deepEqual(read([{ ...item, choices: [4, 5, 6] }]).out.questions[0], item);
  for (const choices of [null, ['가'], [{}, '다'], ['가', '가'], ['2번', '1번'], [1, 2, 3, 4, 5, 6]]) {
    fails(read([{ ...item, choices }]));
  }
});

test('요약이 지나치게 길면 생략을 알리고 원본·개인 정보 필드를 응답에 남기지 않는다', () => {
  const result = read([{ ...item, prompt: '조건 '.repeat(100), raw: 'DO_NOT_SEND', name: 'DO_NOT_SEND' }]).out;
  assert.ok(result.questions[0].prompt.length <= 150);
  assert.equal(result.questions[0].uncertain, true);
  assert.equal(result.truncated, true);
  assert.doesNotMatch(JSON.stringify(result), /DO_NOT_SEND/);
  const q = read([{ ...item, prompt: '수험번호: SIM123\n값을 구하세요.' }]).out.questions[0];
  assert.doesNotMatch(q.prompt, /SIM123/);
  assert.equal(q.uncertain, true);
});

test('풀이와 변형은 지정한 문항과 한두 장만 사용하고 기존 출력 규격을 유지한다', () => {
  for (const [kind, sub] of modes) {
    for (const count of [1, 2]) {
      const files = images(count), data = { ...selected, files, pdf: 'DO_NOT_SEND', history: 'DO_NOT_SEND' };
      const job = paperStudyJob(kind, data);
      assert.deepEqual(job.parts.slice(0, -1), imageParts(files));
      assert.deepEqual(job.schema, workbookJob(sub, data).schema);
      assert.match(job.parts.at(-1).text, /7쪽에서 시작하는 12번 문항/);
      assert.doesNotMatch(JSON.stringify(job), /DO_NOT_SEND/);
      const response = sub === 'tutor' ? explain : variant;
      assert.deepEqual(cleanPaperStudy(kind, response, data), cleanWorkbook(sub, response, data));
    }
  }
});

test('지정 문항에 붙이기 어려운 요청과 문맥 없는 풀이·원문 복제 변형을 거른다', () => {
  for (const [kind] of modes) {
    for (const patch of [{ files: [] }, { files: images(3) }, { n: 0 }, { n: 101 }, { page: 0 },
      { totalPages: 6 }, { prompt: '' }, { answer: '5' }, { answer: '' }]) {
      assert.equal(paperStudyJob(kind, { ...selected, ...patch }), null);
      fails(cleanPaperStudy(kind, explain, { ...selected, ...patch }));
    }
  }
  fails(cleanPaperStudy('papertutor', { explanation: '', concept: '자료 부족' }, selected));
  fails(cleanPaperStudy('papertutor', { explanation: '2 + 3 = 9입니다.' }, selected));
  for (const patch of [{ prompt: item.prompt }, { prompt: '원본 그림을 참고하여 값을 고르세요.' },
    { choices: ['1번', '2번', '3번'] }, { answer: '2' }]) {
    fails(cleanPaperStudy('papervariant', { ...variant, question: { ...variant.question, ...patch } }, selected));
  }
});

test('과목명에 섞인 연락처·수험정보를 모델용 텍스트에서 제외한다', () => {
  for (const subject of ['성명: 합성학생', '수험번호: SIM123', '수학 x@example.invalid', '수학 010-0000-0000']) {
    const job = paperStudyJob('paperread', { ...packet, subject });
    assert.doesNotMatch(job.parts.at(-1).text, /합성학생|SIM123|@|010-0000-0000/);
  }
});

test('표시된 쪽 수와 이미지 수가 맞지 않거나 원본을 다시 봐야 하는 변형을 거절한다', () => {
  assert.equal(paperStudyJob('papertutor', { ...selected, page: 1, totalPages: 1 }), null);
  for (const patch of [{ prompt: '원본의 12번 문제에서 수를 바꾸어 계산하시오.' }, { choices: ['①', '②', '③'] }]) {
    const out = { ...variant, question: { ...variant.question, ...patch } };
    fails(cleanPaperStudy('papervariant', out, selected));
  }
});
