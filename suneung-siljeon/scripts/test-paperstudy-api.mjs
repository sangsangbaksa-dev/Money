// 합성 요청을 실제 api/ai.js 핸들러에 넣는다. 공급자·계정으로 연결하지 않는다.
// node --permission --allow-fs-read=api --allow-fs-read=scripts scripts/test-paperstudy-api.mjs
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { message } from './response-fixture.mjs';

const original = { env: process.env, fetch: globalThis.fetch, log: console.log };
after(() => { process.env = original.env; globalThis.fetch = original.fetch; console.log = original.log; });

const subject = '수학';
const pages = n => Array.from({ length: n }, (_, i) => ({
  mime: 'image/jpeg', data: '/9j/' + Buffer.from('SYNTHETIC_PAGE_' + i).toString('base64'), name: 'DROP_NAME'
}));
const question = { prompt: '2 + 3의 값은?', choices: ['4', '5', '6'], answer: '2', concept: '덧셈' };
const target = { subject, ...question, mine: '1' };
const paper = { ...target, n: 12, page: 7, files: pages(2) };
const payloads = {
  readset: { subject, files: pages(1), text: '2 + 3의 값은? ① 4 ② 5 ③ 6\n정답: ②' },
  tutor: target, variant: target,
  paperread: { subject, startPage: 7, totalPages: 12, files: pages(4) },
  papertutor: paper, papervariant: paper
};
const kinds = Object.keys(payloads);
const tutor = { explanation: '2 + 3 = 5입니다. 4보다 1 커야 합니다.', concept: '덧셈' };
const variant = {
  question: { ...question, prompt: '4 + 5의 값은?', choices: ['7', '8', '9'], answer: '3' },
  explanation: '4 + 5 = 9입니다.\n정답: 3번'
};
const answers = {
  readset: { questions: [{ ...question, uncertain: false }], truncated: false }, tutor, variant,
  paperread: { questions: [{ ...question, n: 12, page: 7, uncertain: true }], truncated: false },
  papertutor: tutor, papervariant: variant
};
const ip = '192.0.2.1', guest = 'SYNTHETIC_GUEST';
let version = 0;

async function server(env = {}) {
  // 실제 환경 변수는 상속하지 않는다. 계정 설정을 비우고 모의 응답만 허용한다.
  process.env = {
    OPENAI_API_KEY: 'OFFLINE_FIXTURE', OPENAI_MODEL: 'gpt-6-luna', OPENAI_SOLVE_MODEL: 'gpt-6.2-sol',
    AI_ALLOW_GUEST: '1', SUPABASE_URL: '', SUPABASE_ANON_KEY: '', AI_PER_USER: '50',
    AI_PER_IP: '100', AI_DAILY_CAP: '200', ...env
  };
  const calls = [], logs = [];
  let unexpected = false, mock;
  globalThis.fetch = async (url, init) => {
    if (url !== 'https://api.openai.com/v1/responses' || !mock) {
      unexpected = true;
      throw new Error('외부 요청은 허용하지 않습니다.');
    }
    calls.push({ method: init.method, redirect: init.redirect, data: JSON.parse(init.body) });
    return mock();
  };
  const { default: handler } = await import('../api/ai.js?paperFixture=' + ++version);
  return async (kind, payload = payloads[kind], options = {}) => {
    const before = calls.length, audit = logs.length;
    const req = {
      method: 'POST',
      headers: { 'x-md-ai': 'openai-v1', 'x-forwarded-for': ip, ...options.headers },
      body: { kind, payload, uid: options.uid || guest }
    };
    const result = { headers: {} };
    const res = {
      setHeader(name, value) { result.headers[name.toLowerCase()] = value; },
      status(code) { result.code = code; return res; },
      json(body) { result.body = body; return res; }
    };
    mock = options.reply || (() => Response.json(message(answers[kind])));
    console.log = text => logs.push(text);
    try { await handler(req, res); }
    finally { mock = null; console.log = original.log; }
    assert.equal(unexpected, false);
    assert.equal(result.headers['cache-control'], 'no-store');
    return { ...result, calls: calls.slice(before), logs: logs.slice(audit) };
  };
}

function verifySchema(node) {
  if (node.type === 'object') {
    assert.equal(node.additionalProperties, false);
    assert.deepEqual(node.required, Object.keys(node.properties));
    Object.values(node.properties).forEach(verifySchema);
  } else if (node.type === 'array') verifySchema(node.items);
  else assert.ok(['string', 'integer', 'boolean'].includes(node.type));
}

function stopped(r, code, reason) {
  assert.equal(r.code, code);
  if (reason) assert.equal(r.body.reason, reason);
  assert.equal(r.calls.length, 0);
  assert.equal(r.logs.length, 0);
  assert.match(r.body.error, /[가-힣]/);
}

test('문제집과 PDF의 판독·풀이·변형은 모델 요청 한 건과 정제한 응답으로 이어진다', async () => {
  const post = await server();
  for (const kind of kinds) {
    const source = { ...payloads[kind], owner: 'DROP_NAME', history: 'DROP_HISTORY', model: 'DROP_MODEL' };
    const r = await post(kind, source);
    assert.equal(r.code, 200, kind);
    assert.deepEqual(r.body, answers[kind]);
    assert.equal(r.calls.length, 1, kind);
    const { method, redirect, data } = r.calls[0];
    assert.equal(method, 'POST');
    assert.equal(redirect, 'error');
    assert.equal(data.model, ['readset', 'paperread'].includes(kind) ? 'gpt-6-luna' : 'gpt-6.2-sol');
    assert.equal(data.store, false);
    assert.ok(data.max_output_tokens > 0 && data.max_output_tokens <= 16000);
    assert.equal(data.text.format.type, 'json_schema');
    assert.equal(data.text.format.strict, true);
    verifySchema(data.text.format.schema);
    assert.deepEqual([...data.text.format.schema.required].sort(), Object.keys(answers[kind]).sort());
    assert.equal(data.input.length, 1);
    const content = data.input[0].content;
    assert.equal(content.at(-1).type, 'input_text');
    assert.deepEqual(content.slice(0, -1), (source.files || []).map(f => ({
      type: 'input_image', detail: 'high', image_url: 'data:image/jpeg;base64,' + f.data
    })));
    if (kind === 'paperread') assert.match(content.at(-1).text, /\[7,8,9,10\]/);
    if (kind === 'papertutor' || kind === 'papervariant') assert.match(content.at(-1).text, /7쪽.*12번/);
    assert.doesNotMatch(JSON.stringify(data), /DROP_|SYNTHETIC_GUEST|192\.0\.2\.1|OFFLINE_FIXTURE/);
    assert.equal(r.logs.length, 1);
    assert.deepEqual(JSON.parse(r.logs[0]), { kind, model: data.model, calls: 1, in: 0, out: 0 });
  }
});

test('붙여넣기는 첨부 없이 6,500자까지 지원하고 판독 불확실성을 유지한다', async () => {
  const post = await server();
  const r = await post('readset', { subject, text: '가'.repeat(6500) });
  assert.equal(r.code, 200);
  assert.equal(r.body.questions[0].uncertain, true);
  assert.deepEqual(r.calls[0].data.input[0].content.map(x => x.type), ['input_text']);
  stopped(await post('readset', { subject, text: '가'.repeat(6501) }), 400);
  stopped(await post('readset', { subject, text: ' ' }), 400);
});

test('모든 경로에서 전송 확인·서비스 설정·로그인이 필요한 상태를 모델 호출 전에 확인한다', async () => {
  const open = await server();
  for (const k of kinds) stopped(await open(k, undefined, { headers: { 'x-md-ai': '' } }), 428, 'consent');
  for (const [env, code, reason] of [
    [{ AI_STUDENT_OFF: '1' }, 503, 'off'], [{ OPENAI_API_KEY: '' }, 503, 'off'], [{ AI_ALLOW_GUEST: '0' }, 401, 'auth']
  ]) {
    const post = await server(env);
    for (const k of kinds) stopped(await post(k), code, reason);
  }
});

test('원본 PDF·다른 문항 사진·누락된 쪽·형식 오류가 있으면 해당 요청을 보내지 않는다', async () => {
  const post = await server();
  for (const k of kinds) stopped(await post(k, { ...payloads[k], image: '/9j/AAAA' }), 400);
  for (const k of ['tutor', 'variant']) stopped(await post(k, { ...target, files: pages(1) }), 400);
  for (const k of ['paperread', 'papertutor', 'papervariant']) {
    for (const files of [[], pages(k === 'paperread' ? 6 : 3), [{ mime: 'application/pdf', data: 'JVBERi0x' }],
      [{ mime: 'image/jpeg', data: 'BAD_SHAPE' }], [{ mime: 'image/jpeg', data: 'iVBORw0KGgo=' }]]) {
      stopped(await post(k, { ...payloads[k], files }), 400);
    }
  }
  stopped(await post('paperread', { ...payloads.paperread, startPage: 11 }), 400);
  stopped(await post('papertutor', { ...paper, n: 101 }), 400);
  stopped(await post('papervariant', { ...paper, page: 0 }), 400);
});

test('첨부 총량과 본문 제한을 넘으면 사용자의 하루 몫을 차감하지 않는다', async () => {
  const post = await server({ AI_PER_USER: '1' });
  const tooLarge = { mime: 'image/jpeg', data: '/9j/' + 'A'.repeat(1_750_000) };
  stopped(await post('paperread', { ...payloads.paperread, files: [tooLarge, tooLarge] }), 413);
  stopped(await post('paperread', undefined, { headers: { 'content-length': '6000001' } }), 413);
  stopped(await post('papertutor', { ...paper, memo: 'a'.repeat(120001) }), 413);
  assert.equal((await post('paperread')).code, 200);
  stopped(await post('papertutor'), 429, 'user');
});

test('판독 응답은 캐시하지 않고 풀이 캐시는 같은 문항·사용자·파일에서만 재사용한다', async () => {
  const post = await server();
  for (const k of ['readset', 'paperread']) {
    for (let n = 0; n < 2; n++) {
      const r = await post(k);
      assert.equal(r.calls.length, 1);
      assert.equal(r.body.cached, undefined);
    }
  }
  assert.equal((await post('papertutor')).calls.length, 1);
  const repeated = await post('papertutor');
  assert.equal(repeated.body.cached, true);
  assert.equal(repeated.calls.length, 0);
  assert.equal((await post('papertutor', { ...paper, n: 13 })).calls.length, 1);
  assert.equal((await post('papertutor', { ...paper, files: pages(2).reverse() })).calls.length, 1);
  assert.equal((await post('papertutor', paper, { uid: 'SYNTHETIC_OTHER' })).calls.length, 1);
});

test('범위 밖 쪽·같은 원문·유효하지 않은 계산은 모델을 다시 부르지 않고 거절한다', async () => {
  const post = await server();
  for (const [kind, output] of [
    ['paperread', { questions: [{ ...question, n: 12, page: 1, uncertain: false }], truncated: false }],
    ['papervariant', { ...variant, question }], ['papertutor', { ...tutor, explanation: '2 + 3 = 6입니다.' }]
  ]) {
    const r = await post(kind, undefined, { reply: () => Response.json(message(output)) });
    assert.equal(r.code, 502);
    assert.equal(r.calls.length, 1);
    assert.match(r.body.error, /[가-힣]/);
  }
});

test('공급자 사용 한도·시간 초과·필터 거절 시 재전송하지 않고 개인 몫을 복구한다', async () => {
  for (const [reply, code] of [
    [() => Response.json({ error: { code: 'insufficient_quota', message: 'DROP_PRIVATE' } }, { status: 400 }), 429],
    [() => Response.json({}, { status: 429 }), 429],
    [() => { throw new DOMException('DROP_PRIVATE', 'TimeoutError'); }, 502],
    [() => Response.json(message('', 'refusal')), 422]
  ]) {
    const post = await server({ AI_PER_USER: '1' });
    const fail = await post('paperread', undefined, { reply });
    assert.equal(fail.code, code);
    assert.equal(fail.calls.length, 1);
    assert.doesNotMatch(JSON.stringify([fail.body, fail.logs]), /DROP_PRIVATE/);
    assert.equal((await post('paperread')).code, 200);
    stopped(await post('paperread'), 429, 'user');
  }
});

test('최대 출력 길이에 걸리면 빈 답이든 부분 답이든 같은 자료를 자동 재전송하지 않는다', async () => {
  const post = await server(), retried = [];
  for (const kind of kinds) {
    for (const output of [answers[kind], '']) {
      const r = await post(kind, undefined, { reply: () => Response.json(message(output, 'max_output_tokens')) });
      assert.equal(r.code, 502, kind);
      if (r.calls.length !== 1) retried.push({ kind, empty: !output, calls: r.calls.length });
    }
  }
  assert.deepEqual(retried, []);
});

test('6쪽을 4쪽과 2쪽으로 나누면 각 묶음의 이미지만 보내고 표지 묶음도 재시도하지 않는다', async () => {
  const post = await server({ AI_PER_USER: '2' }), all = pages(6);
  const seen = [];
  for (const startPage of [1, 5]) {
    const files = all.slice(startPage - 1, startPage + 3);
    const questions = startPage === 1 ? [] : [{ ...question, n: 1, page: 5, uncertain: true }];
    const reply = () => Response.json(message({ questions, truncated: false }));
    const r = await post('paperread', { subject, files, startPage, totalPages: 6 }, { reply });
    assert.equal(r.code, 200);
    assert.equal(r.calls.length, 1);
    assert.deepEqual(r.body.questions, questions);
    const parts = r.calls[0].data.input[0].content;
    assert.equal(parts.length, files.length + 1);
    seen.push(...parts.slice(0, -1).map(x => x.image_url));
  }
  assert.deepEqual(seen, all.map(x => 'data:image/jpeg;base64,' + x.data));
  stopped(await post('paperread'), 429, 'user');
});

test('첨부 허용 경계에서도 한 번만 전송하고 과도한 이미지나 PDF는 전송 전에 차단한다', async () => {
  const post = await server();
  const files = pages(5).map(f => ({ ...f, data: '/9j/' + 'A'.repeat(699996) }));
  const r = await post('paperread', { ...payloads.paperread, files });
  assert.equal(r.code, 200);
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].data.input[0].content.filter(x => x.type === 'input_image').length, 5);
  const pdf = { mime: 'application/pdf', data: 'JVBER' + 'A'.repeat(3999995) };
  stopped(await post('readset', { subject, files: [pdf] }), 413);
  stopped(await post('readset', { subject, files: pages(7) }), 413);
});

test('모델이 응답했지만 정제에 실패한 경우 개인 몫은 복원하고 전체 호출은 센다', async () => {
  const post = await server({ AI_PER_USER: '1', AI_DAILY_CAP: '2' });
  const bad = await post('paperread', undefined, { reply: () => Response.json(message('not-json')) });
  assert.equal(bad.code, 502);
  assert.equal(bad.calls.length, 1);
  assert.equal((await post('paperread')).code, 200);
  stopped(await post('paperread', undefined, { uid: 'SYNTHETIC_OTHER' }), 429, 'all');
});
