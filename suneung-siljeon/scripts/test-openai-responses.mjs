// 실제 외부 연결이나 유료 토큰 없이 운영 기본값을 별도로 확인합니다.
import assert from 'node:assert/strict';
import { message } from './response-fixture.mjs';
import { responseBody } from '../api/_openai.js';

for (const k of ['AI_ALLOW_GUEST', 'AI_STUDENT_OFF', 'OPENAI_MODEL', 'OPENAI_API_KEY']) delete process.env[k];
Object.assign(process.env, { SUPABASE_URL: 'https://account.invalid', SUPABASE_ANON_KEY: 'fixture' });
const { default: serve, build } = await import('../api/ai.js');
const id = '01234567-1234-1234-1234-0123456789ab';
const fakeToken = 'test.' + Buffer.from(JSON.stringify({ sub: id })).toString('base64url') + '.fixture';
const headers = { authorization: 'Bearer ' + fakeToken, 'x-md-ai': 'openai-v1' };
const fixture = { kind: 'ask', payload: { subject: '국어', question: '직유법은 무엇인가요?' }, uid: 'local-fixture' };
const calls = [], logs = [];
const log = console.log;
console.log = s => logs.push(s);
globalThis.fetch = async (url, opts) => {
  calls.push({ url, ...opts });
  if (url === 'https://account.invalid/rest/v1/rpc/is_pro') return Response.json(false);
  if (String(url).startsWith('https://api.openai.com/v1/models/')) return Response.json({ id: String(url).split('/').at(-1) });
  return Response.json({ ...message('직유법은 비유하는 말로 대상을 직접 견줍니다.'), usage: { input_tokens: 41, output_tokens: 18 } });
};
async function send(body = fixture, fields = headers, method = 'POST') {
  const out = { headers: {} };
  const response = {
    setHeader(k, v) { out.headers[k] = v; },
    status(s) { out.code = s; return response; },
    json(v) { out.body = v; }, end() {},
  };
  await serve({ method, headers: fields, body }, response);
  return out;
}

assert.equal((await send()).code, 503);
assert.equal((await send({}, {}, 'HEAD')).headers['X-MD-AI'], 'off');
assert.equal((await send({ kind: 'mental', payload: { text: '죽고 싶어요' } })).body.crisis, true);
assert.equal(calls.length, 0);
process.env.OPENAI_API_KEY = 'fixture-server-only';
const check = await send({}, {}, 'HEAD');
assert.equal(check.code, 204);
assert.equal(check.headers['Cache-Control'], 'no-store');
assert.equal(check.headers['X-MD-AI'], 'openai-v1');
assert.equal((await send(fixture, { authorization: headers.authorization })).code, 428);
assert.equal((await send(fixture, { 'x-md-ai': 'openai-v1' })).code, 401);
assert.equal(calls.length, 0);
const result = await send();
assert.equal(result.code, 200);
assert.equal(calls.length, 2);
const req = calls[1];
assert.equal(req.url, 'https://api.openai.com/v1/responses');
assert.equal(req.method, 'POST');
assert.equal(req.redirect, 'error');
assert.equal(req.headers.authorization, 'Bearer fixture-server-only');
const body = JSON.parse(req.body);
assert.equal(body.store, false);
assert.equal(body.model, 'gpt-6-luna');
assert.equal(body.input[0].content[0].type, 'input_text');
assert.match(body.safety_identifier, /^[a-f0-9]{64}$/);
assert.ok(body.input[0].content[0].text.includes(fixture.payload.question));
assert.match(result.headers['X-AI'], /calls=1 end=ok tok=41\/18/);
assert.equal((await send()).body.cached, true);
assert.equal(calls.length, 3, '저장한 답도 계정은 다시 확인합니다.');
assert.equal((await send(fixture, {})).code, 428);
const input = { files: [{ mime: 'image/png', data: 'iVBORw0KGgo=' }, { mime: 'application/pdf', data: 'JVBERi0=' }] };
const scan = responseBody(body.model, build('omrscan', input), {}, id);
const [photo, paper] = scan.input[0].content;
assert.equal(photo.type, 'input_image');
assert.equal(photo.image_url, 'data:image/png;base64,iVBORw0KGgo=');
assert.deepEqual(paper, { type: 'input_file', filename: 'paper-2.pdf', file_data: 'data:application/pdf;base64,JVBERi0=' });
const fmt = scan.text.format;
assert.equal(fmt.type, 'json_schema');
assert.equal(fmt.strict, true);
assert.equal(fmt.schema.additionalProperties, false);
assert.deepEqual(fmt.schema.required, Object.keys(fmt.schema.properties));
assert.deepEqual(fmt.schema.properties.questions.items.properties.points.type, ['number','null']);
const cards = responseBody(body.model, build('cards', { subject: '국어', text: '비유하는 문장입니다.' }), {}, id);
assert.equal(cards.text.format.type, 'json_object');
assert.match(cards.instructions, /JSON/);
process.env.VERCEL_ENV = 'production';
await import('../../markingday/check-model.mjs?test');
assert.equal(calls[3].method, 'GET');
assert.equal(calls[3].url, 'https://api.openai.com/v1/models/gpt-6-luna');
assert.equal(calls[3].body, undefined);
assert.equal(calls[4].method,'GET');
assert.equal(calls[4].url, 'https://api.openai.com/v1/models/gpt-6.2-sol');
assert.equal(calls[4].body, undefined);
assert.ok(logs.includes('AI model metadata: confirmed gpt-6-luna'));
assert.ok(logs.includes('AI model metadata: confirmed gpt-6.2-sol'));
for (const token of [fakeToken, id, fixture.uid, 'fixture-server-only']) {
  assert.ok(![req.body, JSON.stringify(result), ...logs].some(x => x.includes(token)));
}
assert.ok(!logs.join().includes(fixture.payload.question));
console.log = log;
log('PASS OpenAI 학생 전송, 로그인, 메타데이터 조회, JSON, 이미지·PDF, 로그 최소화');
