// AI 회사 고르기(api/_provider.js) 테스트: 아무것도 안 정하면 예전과 똑같은 Gemini 요청, AI_PROVIDER=anthropic 이면 Claude 요청
// 계정 서버와 AI는 모두 가짜 fetch로 대신하고 바깥 요청은 하지 않아요. 실행: suneung-siljeon/ 에서 `node scripts/test-ai-provider.mjs`
import assert from 'node:assert/strict';
import { SYSTEM } from '../api/_voice.js';
import { jsonSchema, pickProvider } from '../api/_provider.js';
import { FIXTURE_AUTH, actorHeaders, fakeAuth } from './fixture-academy-api-auth.mjs';
Object.assign(process.env, { AI_PER_USER: '99', AI_DAILY_CAP: '9999', AI_PER_IP: '9999', ...FIXTURE_AUTH });
let queue = [], sent = [], ver = 0, seq = 0, mod, h, logs = [];
globalThis.fetch = async (u, o) => { const auth = fakeAuth(u, o); if (auth) return auth; sent.push({ url: String(u), method: o.method, headers: o.headers, raw: o.body, body: JSON.parse(o.body) }); const r = queue.length > 1 ? queue.shift() : queue[0]; assert.ok(r, 'AI를 부르면 안 되는데 불렀어요'); return r(); };
const KEYS = ['AI_PROVIDER', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'ANTHROPIC_API_KEY', 'ANTHROPIC_MODEL', 'ANTHROPIC_FALLBACK_MODEL', 'AI_STUDENT_OFF'];
const server = async env => { for (const k of KEYS) delete process.env[k]; Object.assign(process.env, env); mod = await import(`../api/ai.js?p=${++ver}`); h = mod.default; };
const G = { GEMINI_API_KEY: 'g-test' }, A = { ...G, AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'a-test' };
const real = console.log;
const post = async (kind, payload, ...replies) => {
  queue = replies; sent = []; logs = []; const out = { headers: {} }, res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
  console.log = x => logs.push(String(x)); try { await h({ method: 'POST', headers: { ...actorHeaders('t' + ++seq), 'x-forwarded-for': '1.2.3.4' }, body: { kind, payload: kind === 'ask' ? { ...payload, question: `${payload.question} ${seq}` } : payload, uid: 'app' } }, res); } finally { console.log = real; } return out;
};
const J = (o, status = 200) => () => new Response(JSON.stringify(o), { status });
const gem = text => J({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] });
const U = { input_tokens: 100, cache_creation_input_tokens: 5, cache_read_input_tokens: 7, output_tokens: 40 };
const cl = (text, stop_reason = 'end_turn') => J({ type: 'message', role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 'x' }, ...(text == null ? [] : [{ type: 'text', text: typeof text === 'string' ? text : JSON.stringify(text) }])], stop_reason, usage: U });
const err = (status, type, message = '', details) => J({ type: 'error', error: { type, message, ...(details ? { details } : {}) } }, status);
let pass = 0, fail = 0; const t = async (name, fn) => { try { await fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${String(e.message).split('\n').slice(0, 6).join(' ')}`); } };

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]).toString('base64'), PDF = Buffer.from('%PDF-1.4 가짜').toString('base64');
// 앱이 보내는 요청 종류 전부
const KINDS = {
  ask: { subject: '국어', question: '관형어와 부사어 차이' }, 'ask:사진': { subject: '수학', question: '풀어 주세요', image: PNG, mime: 'image/png' },
  photosolve: { subject: '수학', image: PNG, mime: 'image/png' }, omrscan: { files: [{ mime: 'image/png', data: PNG }, { mime: 'application/pdf', data: PDF }], keyFiles: true, questionFileCount: 1 },
  'omrscan:정답표': { files: [{ mime: 'application/pdf', data: PDF }], keyOnly: { subject: '국어', choice: '', q: 45, short: [] } },
  explain: { subject: '수학', q: 3, mine: '1', answer: '3', unit: '함수' }, 'explain:사진': { subject: '수학', q: 3, mine: '1', answer: '3', image: PNG, mime: 'image/png' }, similar: { subject: '국어', q: 3, answer: '3', unit: '문법' },
  diagnose: { subject: '국어', scores: ['80/100'], bins: ['41~45번 20%'] }, review: { subject: '국어', score: 80, max: 100, right: 36, total: 45, wrong: ['3번'] }, plan: { dday: '수능 D-100' }, cards: { subject: '영어', text: 'apple 사과\nbanana 바나나' },
  mistakes: { tags: {}, wrong: {}, scores: [] }, reflect: { subject: '국어', wrong: [{ q: 3, mine: '1', answer: '2' }] }, weakplan: { subjects: {}, bins: {}, days: 9 }, coach: { subject: '국어', score: 80, max: 100 },
  course: { grade: 1, track: 'nat', plans: [{ title: '공학', sems: [{ s: '2-1', l: ['물리학'] }], pros: ['가'], cons: ['나'] }] }, quiz: { subject: '사회', unit: '시장', level: '보통', seed: 1 }, 'quiz:수학': { subject: '수학', unit: '함수', level: '보통', seed: 1 },
  vocab: { text: 'apple banana cherry' }, essay: { subject: '국어', question: '논하라', rubric: '근거', answer: '저는 이렇게 생각합니다. 근거는 두 가지입니다.' }, summary: { subject: '사회', text: '시장은 수요와 공급이 만나는 곳이다. '.repeat(4) },
  mental: { text: '시험 전날이면 너무 떨려요' }, pacecoach: { exams: [{ subject: '국어', score: 80, max: 100, used: 4000, limit: 4800 }], bins: [], pace: [] }, follow: { subject: '수학', q: '왜 그래요?', prev: '식을 먼저 정리해요. 값은 3이에요.' },
  qtag: { subject: '수학', known: [], qs: [{ n: 1, t: '이차함수 y=x^2의 꼭짓점은?' }] }, 'qtag:사진': { subject: '수학', known: [], qs: [], image: PNG, mime: 'image/png' }, misread: { subject: '사회', type: '수요와 공급', q: '다음 중 수요가 늘어나는 경우로 알맞은 것은?', right: 3, pick: 2, k: 7, n: 20 },
  retest: { subject: '사회', grade: '고1', types: ['수요와 공급'], samples: [], v: 1 }, lesson: { subject: '사회', n: 20, min: 50, items: [{ q: 1, t: '수요 곡선이 오른쪽으로 움직이는 까닭은?', rate: 40, min: 5, type: '수요', ans: 3, pick: 2, share: 35 }], home: [] },
};
const each = fn => Promise.all([]).then(async () => { for (const [k, p] of Object.entries(KINDS)) await fn(k.split(':')[0], p, k); });

// ───── 아무것도 안 정했을 때 ─────
// 회사를 나누기 전 api/ai.js의 요청 만들기를 그대로 옮긴 것. 고치지 않아요
const ROOM = { '': 800, low: 3000, medium: 6000 };
const before = (m, o, job) => {
  const v3 = /gemini-(?:[3-9]|\d\d)/.test(m), gc = { maxOutputTokens: Math.round(job.max * (o.more ? 1.5 : 1)) + ROOM[o.think] };
  if (!v3 || job.copy) gc.temperature = job.temp ?? 0.5;
  if (job.json) gc.responseMimeType = 'application/json';
  if (job.schema) gc.responseSchema = job.schema;
  if (/2\.5/.test(m)) gc.thinkingConfig = { thinkingBudget: 0 }; else if (v3 && o.think) gc.thinkingConfig = { thinkingLevel: o.think };
  return JSON.stringify({ system_instruction: { parts: [{ text: job.sys || SYSTEM }] }, contents: [{ role: 'user', parts: job.parts }], generationConfig: gc });
};
await t('기본값: 모든 요청이 예전 Gemini 요청과 글자까지 같음', async () => {
  for (const [env, m] of [[G, 'gemini-3.5-flash-lite'], [{ ...G, AI_PROVIDER: '' }, 'gemini-3.5-flash-lite'], [{ ...G, AI_PROVIDER: ' Gemini ', ANTHROPIC_API_KEY: 'a' }, 'gemini-3.5-flash-lite'], [{ ...G, GEMINI_MODEL: 'gemini-2.5-flash' }, 'gemini-2.5-flash']]) {
    await server(env); let n = 0;
    await each(async (kind, p, name) => {
      if (kind === 'ask') p = { ...p, question: `${p.question} ${seq + 1}` };
      const job = mod.build(kind, p); assert.ok(job, name); await post(kind, KINDS[name], gem('답이에요.')); n++;
      assert.equal(sent[0].url, `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, name); assert.deepEqual(sent[0].headers, { 'content-type': 'application/json', 'x-goog-api-key': 'g-test' });
      if (!/quiz|retest/.test(kind)) assert.equal(sent[0].raw, before(m, { think: job.think || '' }, job), name); else assert.deepEqual(sent[0].body.generationConfig, JSON.parse(before(m, { think: job.think || '' }, job)).generationConfig, name); // 퀴즈는 부를 때마다 섞는 말이 있어요
      for (const s of sent) assert.match(s.url, /generativelanguage/);
    }); assert.equal(n, Object.keys(KINDS).length);
  }
});
await t('기본값: 한도·대체 모델·생각 단계 오류 처리도 그대로', async () => {
  await server(G); const day = J({ error: { message: 'GenerateRequestsPerDayPerProject' } }, 429);
  let r = await post('ask', KINDS.ask, day); assert.equal(r.status, 429); assert.match(r.body.error, /모두 소진되었습니다/); assert.deepEqual(sent.map(s => /models\/([^:]+)/.exec(s.url)[1]), ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
  r = await post('ask', KINDS['ask:사진'], J({ error: { message: 'thinking level' } }, 400), gem('답이에요.')); assert.equal(r.status, 200); assert.ok(sent[0].body.generationConfig.thinkingConfig && !sent[1].body.generationConfig.thinkingConfig);
});
await t('고른 회사의 키가 없거나 모르는 이름이면 AI를 안 켠 것과 같고, 다른 회사로 넘어가지 않음', async () => {
  await server({}); const none = await post('ask', KINDS.ask); assert.equal(none.status, 503);
  for (const env of [{ ...G, AI_PROVIDER: 'anthropic' }, { ...G, AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: '' }, { ...G, ANTHROPIC_API_KEY: 'a', AI_PROVIDER: 'openai' }, { ...G, AI_PROVIDER: 'constructor' }, { ANTHROPIC_API_KEY: 'a' }]) {
    await server(env); const r = await post('ask', KINDS.ask); assert.equal(r.status, 503, JSON.stringify(env)); assert.deepEqual(r.body, none.body); assert.equal(sent.length, 0);
  }
});

// ───── Claude 요청 모양 ─────
const types = new Set(['object', 'array', 'string', 'integer', 'number', 'boolean', 'null']), words = new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'anyOf', 'description']);
const goodSchema = (s, at) => {
  for (const k of Object.keys(s)) assert.ok(words.has(k), `${at}.${k}`);
  if (s.anyOf) { assert.deepEqual(Object.keys(s), ['anyOf']); return s.anyOf.forEach((x, i) => goodSchema(x, `${at}|${i}`)); }
  for (const x of [].concat(s.type)) assert.ok(types.has(x), `${at} ${x}`);
  if (s.type === 'object') { assert.equal(s.additionalProperties, false, at); for (const r of s.required) assert.ok(Object.hasOwn(s.properties, r), `${at}.${r}`); for (const [k, v] of Object.entries(s.properties)) goodSchema(v, `${at}.${k}`); }
  if (s.type === 'array') goodSchema(s.items, at + '[]');
};
const goodBody = (s, name) => {
  const b = s.body; assert.equal(s.url, 'https://api.anthropic.com/v1/messages', name); assert.deepEqual(s.headers, { 'content-type': 'application/json', authorization: 'Bearer a-test', 'anthropic-version': '2026-10-21' });
  for (const k of Object.keys(b)) assert.ok(['model', 'max_tokens', 'system', 'messages', 'thinking', 'output_config'].includes(k), `${name} ${k}`); // temperature 등은 400
  assert.ok(Number.isInteger(b.max_tokens) && b.max_tokens > 1000 && b.max_tokens <= 64000, name); assert.ok(typeof b.system === 'string' && b.system.length > 50);
  assert.equal(b.messages.length, 1); assert.equal(b.messages[0].role, 'user'); assert.ok(b.messages[0].content.length);
  for (const c of b.messages[0].content) { if (c.type === 'text') assert.ok(c.text.trim()); else { assert.ok(c.type === 'image' && /^image\/(png|jpeg)$/.test(c.source.media_type) || c.type === 'document' && c.source.media_type === 'application/pdf', name); assert.equal(c.source.type, 'base64'); assert.ok(c.source.data && !/\s/.test(c.source.data)); } }
  assert.equal(b.messages[0].content.at(-1).type, 'text'); if (b.output_config?.format) { assert.equal(b.output_config.format.type, 'json_schema'); goodSchema(b.output_config.format.schema, name); }
};
await t('Claude: 모든 요청이 문서에 있는 모양이고, 글·사진·PDF·JSON 모양이 빠짐없이 옮겨짐', async () => {
  await server(A); let shaped = 0, files = 0;
  await each(async (kind, p, name) => {
    const job = mod.build(kind, p); await post(kind, p, cl('답이에요.')); assert.ok(sent.length, name); for (const s of sent) goodBody(s, name);
    const b = sent[0].body; assert.equal(b.model, 'claude-haiku-5-5'); assert.deepEqual(b.thinking, { type: 'adaptive' }); assert.equal(b.output_config.effort, 'low'); assert.equal(!!b.output_config.format, !!job.schema, name); shaped += !!job.schema;
    assert.equal(b.messages[0].content.length, job.parts.length); job.parts.forEach((x, i) => { const c = b.messages[0].content[i]; if (x.inline_data) { files++; assert.equal(c.source.data, x.inline_data.data); assert.equal(c.source.media_type, x.inline_data.mime_type); } });
    assert.ok(b.max_tokens > job.max * 2); if (job.json && !job.schema) assert.match(b.system, /JSON 객체 하나만/); if (!job.json) assert.equal(b.system, job.sys || SYSTEM);
  }); assert.ok(shaped >= 8 && files >= 7, `${shaped} ${files}`);
  await post('omrscan', KINDS.omrscan, cl('{}')); assert.deepEqual(sent[0].body.messages[0].content.map(c => c.type), ['image', 'document', 'text']);
});
await t('Claude: 스키마를 옮길 때 순서와 뜻이 그대로이고 nullable은 null을 받는 모양으로 바뀜', () => {
  assert.deepEqual(jsonSchema({ type: 'OBJECT', properties: { b: { type: 'INTEGER', nullable: true }, a: { type: 'STRING', enum: ['mc'], nullable: true }, c: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['b'] }),
    { type: 'object', properties: { b: { type: ['integer', 'null'] }, a: { anyOf: [{ type: 'string', enum: ['mc'] }, { type: 'null' }] }, c: { type: 'array', items: { type: 'string' } } }, required: ['b'], additionalProperties: false });
  assert.deepEqual(Object.keys(jsonSchema({ type: 'OBJECT', properties: { work: { type: 'STRING' }, value: { type: 'STRING' }, choices: { type: 'ARRAY', items: { type: 'STRING' } } } }).properties), ['work', 'value', 'choices']);
});
await t('Claude: 받지 못하는 파일(소리 등)은 보내지 않고 알림. 지금 앱이 보내는 파일은 모두 받음', () => {
  const c = pickProvider('anthropic'); assert.equal(c.refuse({ parts: [{ inline_data: { mime_type: 'audio/webm', data: 'AA' } }, { text: '받아 적기' }] }), 'JPG·PNG 사진 또는 PDF만 올릴 수 있습니다');
  assert.equal(c.refuse({ parts: [{ inline_data: { mime_type: 'application/pdf', data: 'AA' } }, { inline_data: { mime_type: 'image/jpeg', data: 'AA' } }, { text: 'x' }] }), ''); assert.equal(pickProvider('gemini').refuse({ parts: [{ inline_data: { mime_type: 'audio/webm' } }] }), '');
});

// ───── Claude 답과 오류 ─────
await t('Claude: 생각 칸을 뺀 글만 답으로 쓰고, 토큰을 더해 한 줄 남김', async () => {
  await server(A); const r = await post('ask', KINDS.ask, cl('관형어는 체언을 꾸며요.')); assert.equal(r.status, 200); assert.deepEqual(r.body, { text: '관형어는 체언을 꾸며요.' });
  assert.equal(r.headers['X-AI'], 'claude-haiku-5-5 calls=1 end=ok tok=112/40'); assert.deepEqual(JSON.parse(logs[0]), { kind: 'ask', model: 'claude-haiku-5-5', calls: 1, in: 112, out: 40 });
  const s = await post('omrscan', KINDS.omrscan, cl({ subject: '국어', minutes: null, questions: [{ n: 1, type: 'mc', choices: null, points: null, answer: '3' }] })); assert.equal(s.status, 200); assert.equal(s.body.questions[0].answer, '3'); assert.equal(s.body.minutes, null);
});
await t('Claude: 429·500·529·404면 대체 모델로 한 번 더. 대체 모델에는 그 모델이 아는 값만 보냄', async () => {
  await server(A);
  for (const e of [err(429, 'rate_limit_error'), err(500, 'api_error'), err(504, 'timeout_error'), err(529, 'overloaded_error'), err(404, 'not_found_error', 'model: x')]) {
    const r = await post('ask', KINDS['ask:사진'], e, cl('답이에요.')); assert.equal(r.status, 200); assert.deepEqual(sent.map(s => s.body.model), ['claude-haiku-5-5', 'claude-haiku-4-5']); sent.forEach(s => goodBody(s, 'fallback'));
    const b = sent[1].body; assert.equal(b.output_config, undefined); assert.equal(b.thinking.type, 'enabled'); assert.ok(b.thinking.budget_tokens >= 1024 && b.thinking.budget_tokens < b.max_tokens);
  }
  await post('ask', KINDS.ask, err(529, 'overloaded_error'), cl('답이에요.')); assert.equal(sent[1].body.thinking, undefined);
  let r = await post('ask', KINDS.ask, err(429, 'rate_limit_error')); assert.equal(r.status, 429); assert.equal(r.body.reason, 'all'); assert.match(r.body.error, /잠시 뒤에 다시/); assert.ok(!/오후/.test(r.body.error)); assert.equal(sent.length, 2); // Google 한도 시각을 말하지 않아요
  r = await post('ask', KINDS.ask, err(529, 'overloaded_error')); assert.equal(r.status, 502); assert.equal(sent.length, 2);
});
await t('Claude: 키·결제·지출 한도 문제는 설정 문제로 알리고 대체 모델을 부르지 않음', async () => {
  await server(A);
  for (const e of [err(401, 'authentication_error'), err(402, 'billing_error'), err(403, 'permission_error'), err(400, 'invalid_request_error', 'usage limits'), err(429, 'rate_limit_error', 'cap', { error_code: 'enforced_spend_limit_reached' })]) { const r = await post('ask', KINDS.ask, e); assert.equal(r.status, 502); assert.match(r.body.error, /연결 설정에 문제/); assert.equal(sent.length, 1); }
});
await t('Claude: 거절이면 반쯤 쓴 글을 버리고, 상담 글이면 오류 대신 상담 연락처', async () => {
  await server(A); let r = await post('ask', KINDS.ask, cl('쓰다 만 글', 'refusal')); assert.equal(r.status, 422); assert.match(r.body.error, /안전 기준/); assert.ok(!JSON.stringify(r.body).includes('쓰다 만')); assert.equal(sent.length, 1);
  r = await post('mental', KINDS.mental, cl(null, 'refusal')); assert.equal(r.status, 200); assert.equal(r.body.crisis, true); assert.match(r.body.text, /109/);
  for (const e of [err(529, 'overloaded_error'), err(401, 'authentication_error'), cl(null, 'refusal')]) { r = await post('mental', { text: '너무 힘들어서 죽고 싶어요' }, e); assert.equal(r.status, 200); assert.equal(r.body.crisis, true); assert.match(r.body.text, /109/); }
});
await t('Claude: 길이에서 잘리면 한도를 늘려 한 번 더, 그래도 잘리면 끝난 문장까지만', async () => {
  await server(A); let r = await post('ask', KINDS['ask:사진'], cl('첫 문장이에요. 끊긴', 'max_tokens'), cl('다 쓴 답이에요.')); assert.equal(r.status, 200); assert.equal(r.headers['X-AI'].includes('calls='), true);
  r = await post('photosolve', KINDS.photosolve, cl(null, 'max_tokens'), cl('수학 문제를 읽지 못했습니다')); assert.equal(r.status, 200); assert.ok(sent[1].body.max_tokens > sent[0].body.max_tokens); assert.equal(sent[1].body.output_config.effort, 'medium'); // 생각만 하다 끝난 경우
  r = await post('omrscan', KINDS.omrscan, cl('{"questions":[{"n":1,', 'max_tokens')); assert.equal(r.status, 502); assert.match(r.body.error, /끝까지 받지 못했습니다/);
  r = await post('ask', KINDS.ask, cl('첫 문장이에요. 끊긴', 'model_context_window_exceeded')); assert.equal(r.body.cut, true);
});
await t('Claude: JSON 모양을 못 받는다고 하면 글로 부탁해 한 번 더, 파일을 못 열면 그렇게 알림', async () => {
  await server(A); const ok = { subject: '국어', minutes: 80, questions: [{ n: 1, type: 'mc', answer: '3' }] };
  let r = await post('omrscan', KINDS['omrscan:정답표'], err(400, 'invalid_request_error', 'Schema is too complex for compilation.'), cl('```json\n' + JSON.stringify(ok) + '\n```')); assert.equal(r.status, 200); assert.equal(sent.length, 2);
  assert.equal(sent[1].body.output_config.format, undefined); assert.match(sent[1].body.system, /JSON 객체 하나만[\s\S]*"questions"/); goodBody(sent[1], 'loose');
  r = await post('omrscan', KINDS['omrscan:정답표'], err(400, 'invalid_request_error', 'messages.0.content.0: The PDF specified is password protected.')); assert.equal(r.status, 422); assert.match(r.body.error, /사진으로 다시 올려/); assert.equal(sent.length, 1);
  r = await post('summary', KINDS.summary, cl('{"title":', 'schema_enforcement_failed'), cl({ title: '시장', points: ['수요와 공급이 만나요', '가격이 정해져요', '균형이 생겨요'], traps: [] })); assert.equal(r.status, 200); assert.equal(sent.length, 2);
});
await t('Claude: 모델 이름을 바꿔 쓸 수 있고, 학생 AI 끄기와 학원 요청도 같게 됨', async () => {
  await server({ ...A, ANTHROPIC_MODEL: 'claude-sonnet-5-6', ANTHROPIC_FALLBACK_MODEL: 'claude-haiku-5-5' }); await post('ask', KINDS.ask, err(529, 'overloaded_error'), cl('답이에요.')); assert.deepEqual(sent.map(s => s.body.model), ['claude-sonnet-5-6', 'claude-haiku-5-5']); sent.forEach(s => { goodBody(s, 'model'); assert.deepEqual(s.body.thinking, { type: 'adaptive' }); });
  await server({ ...A, AI_STUDENT_OFF: '1' }); const r = await post('ask', KINDS.ask); assert.equal(r.status, 503); assert.equal(r.body.reason, 'off'); assert.equal(sent.length, 0); assert.equal((await post('qtag', KINDS.qtag, cl('1: 이차함수'))).status, 200);
});
console.log(fail ? `AI PROVIDER ${pass} ok, ${fail} fail` : `AI PROVIDER OK (${pass})`); process.exit(fail ? 1 : 0);
