// 실전쌤 답을 만드는 AI 회사와 주고받는 부분 (api/ai.js가 씀). 회사마다 다른 주소·요청 모양·오류 번호·토큰 이름을 여기서만 다뤄요
// 환경 변수 AI_PROVIDER 로 골라요. 없으면 'gemini'(지금 그대로), 'anthropic' 이면 Claude. 모르는 이름이면 null 이고 AI를 안 켠 것과 같아요.
// 고른 회사의 키가 없어도 다른 회사로 넘어가지 않아요
import { readAnswer } from './_answer.js';
import { SYSTEM } from './_voice.js';

const int = v => Math.max(0, Math.round(+v) || 0);
const obj = v => (v && typeof v === 'object' ? v : null);

// ───────── 구글 Gemini ─────────
// 생각(thinking)에 쓴 토큰도 출력 한도에서 빠져요. 그만큼 한도를 더 줘서 답이 잘리지 않게 해요
const ROOM = { '': 800, low: 3000, medium: 6000 };
const gemini = {
  name: 'gemini',
  get model() { return process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'; },
  fallback: 'gemini-3.1-flash-lite',
  key: () => process.env.GEMINI_API_KEY || '',
  refuse: () => '',
  body(m, o, job) {
    const v3 = /gemini-(?:[3-9]|\d\d)/.test(m), gc = { maxOutputTokens: Math.round(job.max * (o.more ? 1.5 : 1)) + ROOM[o.think] };
    // 3.x는 temperature를 보내지 말라는 공식 안내를 따라요. 글자를 그대로 옮기는 일(copy)만 낮게 둬요
    if (!v3 || job.copy) gc.temperature = job.temp ?? 0.5;
    if (job.json) gc.responseMimeType = 'application/json';
    if (job.schema) gc.responseSchema = job.schema;
    if (/2\.5/.test(m)) gc.thinkingConfig = { thinkingBudget: 0 }; else if (v3 && o.think) gc.thinkingConfig = { thinkingLevel: o.think };
    return JSON.stringify({ system_instruction: { parts: [{ text: job.sys || SYSTEM }] }, contents: [{ role: 'user', parts: job.parts }], generationConfig: gc });
  },
  request(m, o, job, key) {
    return [`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: gemini.body(m, o, job) }];
  },
  answer: readAnswer,
  // 원가 계산용. out에는 생각에 쓴 토큰도 들어가요(값을 같이 받아요)
  usage(d) { const u = obj(d?.usageMetadata); return u && { in: int(u.promptTokenCount) + int(u.toolUsePromptTokenCount), out: int(u.candidatesTokenCount) + int(u.thoughtsTokenCount) }; },
  // 실패한 응답 → { status, gone 이 모델을 쓸 수 없음, daily 하루 한도, again 이렇게 바꿔 같은 모델을 한 번 더 }
  fail(status, t, o) {
    return { status, gone: status === 404 || ([400, 403].includes(status) && /not found|not supported|is not available|unsupported model/i.test(t)), daily: /PerDay/i.test(t), again: status === 400 && o.think && /thinking/i.test(t) ? { think: '' } : null }; // 생각 단계를 고를 수 없는 모델
  },
};

// ───────── Anthropic Claude (Messages API) ─────────
// 공식 문서(platform.claude.com, 2026-12-27 확인): temperature·top_p는 새 버전에서 400이라 보내지 않아요. 생각은 effort로만 조절하고, 생각에 쓴 토큰도 max_tokens에서 빠져요.
// 같은 한국어 글도 토큰 수가 더 많이 세어져서 한도를 두 배로 잡아요. 한도는 쓴 만큼만 값을 내서 크게 잡아도 비싸지지 않아요
const A_VERSION = '2026-10-21', A_ROOM = { '': 1500, low: 4000, medium: 8000 }, A_BUDGET = { low: 2000, medium: 5000 };
// effort를 모르는 예전 모델. 생각할 토큰 수를 직접 적어요
const oldThink = m => /^claude-(?:haiku|sonnet|opus)-4-[0-5](?:-|$)|^claude-[23]/.test(m);
const A_IMG = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
// Gemini 스키마(대문자 이름, nullable) → JSON Schema. 순서는 그대로 두고, 객체마다 additionalProperties: false 를 붙여요. 모르는 낱말은 400이 나서 옮기지 않아요
export function jsonSchema(s) {
  const type = String(s?.type || 'string').toLowerCase(), out = { type };
  if (type === 'object') { out.properties = Object.fromEntries(Object.entries(s.properties || {}).map(([k, v]) => [k, jsonSchema(v)])); out.required = [...(s.required || [])]; out.additionalProperties = false; }
  if (type === 'array') out.items = jsonSchema(s.items);
  if (Array.isArray(s?.enum)) out.enum = [...s.enum];
  if (typeof s?.description === 'string') out.description = s.description;
  if (!s?.nullable) return out;
  return out.enum ? { anyOf: [out, { type: 'null' }] } : { ...out, type: [type, 'null'] };
}
// 사진·PDF·글 조각을 옮겨요. 받지 못하는 파일(소리 등)이면 null
function block(p) {
  if (typeof p?.text === 'string') return { type: 'text', text: p.text };
  const mime = p?.inline_data?.mime_type, source = { type: 'base64', media_type: mime, data: p?.inline_data?.data };
  return A_IMG.has(mime) ? { type: 'image', source } : mime === 'application/pdf' ? { type: 'document', source } : null;
}
const JSON_ONLY = '이번 답은 JSON 객체 하나만 출력하세요. 앞뒤에 설명이나 ``` 표시를 붙이지 마세요.';
const anthropic = {
  name: 'anthropic',
  get model() { return process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5'; },
  get fallback() { return process.env.ANTHROPIC_FALLBACK_MODEL || 'claude-haiku-4-5'; },
  key: () => process.env.ANTHROPIC_API_KEY || '',
  refuse: job => (job.parts.every(block) ? '' : 'JPG·PNG 사진 또는 PDF만 올릴 수 있습니다'),
  body(m, o, job) {
    const old = oldThink(m), oc = {}, b = { model: m, max_tokens: Math.round(job.max * (o.more ? 1.5 : 1) * 2) + A_ROOM[o.think] };
    const shaped = job.schema && !o.loose; // loose 는 스키마를 못 받는다고 할 때 글로만 부탁해요
    b.system = (job.sys || SYSTEM) + (job.json && !shaped ? '\n\n' + JSON_ONLY + (job.schema ? '\nJSON 모양: ' + JSON.stringify(jsonSchema(job.schema)) : '') : '');
    b.messages = [{ role: 'user', content: job.parts.map(block) }];
    if (old) { if (o.think) b.thinking = { type: 'enabled', budget_tokens: A_BUDGET[o.think] }; }
    else { b.thinking = { type: 'adaptive' }; oc.effort = o.think === 'medium' ? 'medium' : 'low'; }
    if (shaped) oc.format = { type: 'json_schema', schema: jsonSchema(job.schema) };
    if (Object.keys(oc).length) b.output_config = oc;
    return JSON.stringify(b);
  },
  request(m, o, job, key) {
    return ['https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'anthropic-version': A_VERSION, ...(process.env.ANTHROPIC_WORKSPACE_ID ? { 'anthropic-workspace-id': process.env.ANTHROPIC_WORKSPACE_ID } : {}) }, body: anthropic.body(m, o, job) }];
  },
  // 거절(refusal)은 200으로 와요. 반쯤 쓴 글이 있어도 버려요. bad 는 답이 JSON 모양에 끝내 맞지 않은 것이라 다시 부르면 나아질 수 있어요
  answer(d) {
    const why = String(d?.stop_reason || ''), text = (Array.isArray(d?.content) ? d.content : []).filter(x => x?.type === 'text' && typeof x.text === 'string').map(x => x.text).join('').trim();
    const end = why === 'refusal' ? 'blocked' : why === 'schema_enforcement_failed' ? 'bad' : /^(max_tokens|model_context_window_exceeded)$/.test(why) ? 'cut' : text ? 'ok' : 'empty';
    return { text: end === 'blocked' || end === 'bad' ? '' : text, end };
  },
  usage(d) { const u = obj(d?.usage); return u && { in: int(u.input_tokens) + int(u.cache_creation_input_tokens) + int(u.cache_read_input_tokens), out: int(u.output_tokens) }; },
  fail(status, t, o, job) {
    let e = null; try { e = JSON.parse(t)?.error; } catch {}
    // 한 달 지출 한도에 닿은 429는 기다려도 풀리지 않고 대체 모델도 같이 막혀서 설정 문제(403)로 봐요. 402는 결제 문제
    if (status === 402 || (status === 429 && e?.details?.error_code === 'enforced_spend_limit_reached')) return { status: 403, gone: false, daily: false, again: null };
    const file = status === 400 && job.parts.some(p => p.inline_data) && /\b(?:pdf|image|document)s?\b/i.test(String(e?.message || ''));
    return { status: status === 529 || status === 504 ? 503 : status, gone: status === 404, daily: false, ...(file ? { file } : {}), again: status === 400 && !file && job.schema && !o.loose ? { ...o, loose: true } : null };
  },
};

const ALL = { gemini, anthropic };
export function pickProvider(name = process.env.AI_PROVIDER) { const n = String(name ?? '').trim().toLowerCase() || 'gemini'; return Object.hasOwn(ALL, n) ? ALL[n] : null; }
