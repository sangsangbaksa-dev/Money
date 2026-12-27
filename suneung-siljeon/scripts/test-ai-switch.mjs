// 학생 AI 끄기(AI_STUDENT_OFF), 토큰 기록, 사진·파일 안내 문구, 줄임 과목 이름 테스트
// 계정 서버와 Gemini는 가짜 fetch로 대신하고 바깥 요청은 하지 않아요. 실행: suneung-siljeon/ 에서 `node scripts/test-ai-switch.mjs`
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMath } from '../api/_kinds.js';
import { isFact } from '../api/_item.js';
const root = fileURLToPath(new URL('../public/', import.meta.url)), src = f => readFileSync(root + f, 'utf8');
const OFF = '실전쌤은 지금 점검 중입니다. 채점과 오답노트는 그대로 쓸 수 있습니다.';
Object.assign(process.env, { GEMINI_API_KEY: 'test', AI_PER_USER: '10', AI_DAILY_CAP: '300', AI_PER_IP: '900', SUPABASE_URL: 'https://fake.invalid', SUPABASE_ANON_KEY: 'anon' }); delete process.env.GEMINI_MODEL;
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), token = n => `${b64({ alg: 'ES256' })}.${b64({ sub: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` })}.signature`;
const PLAN = { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '답변이에요.' }] } }], usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30, thoughtsTokenCount: 50, totalTokenCount: 200 } };
let ai = 0, who = 0, down = false, reply = () => PLAN, ver = 0, seq = 0, h;
globalThis.fetch = async (u, o) => {
  const url = new URL(String(u));
  if (url.hostname === 'fake.invalid') { who++; if (down) throw new Error('연결 끊김');
    if(url.pathname==='/rest/v1/ac_members'){const id=JSON.parse(Buffer.from(o.headers.authorization.split('.')[1],'base64url')).sub;return new Response(JSON.stringify([{user_id:id,role:'teacher'}]));}
    return new Response('false'); }
  assert.equal(url.hostname, 'generativelanguage.googleapis.com'); ai++;
  const r = reply(url.pathname, JSON.parse(o.body), ai); if (r instanceof Error) throw r;
  return typeof r === 'number' ? new Response('{}', { status: r }) : new Response(JSON.stringify(r));
};
const server = async off => { if (off === undefined) delete process.env.AI_STUDENT_OFF; else process.env.AI_STUDENT_OFF = off; h = (await import(`../api/ai.js?s=${++ver}`)).default; ai = who = 0; down = false; reply = () => PLAN; };
const logs = [], real = console.log;
const post = async (kind, payload, n = 0) => {
  const out = { headers: {} }, res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
  logs.length = 0; console.log = s => logs.push(String(s));
  try { await h({ method: 'POST', headers: { 'x-forwarded-for': '1.1.1.1', ...(n ? { authorization: `Bearer ${token(n)}` } : {}) }, body: { kind, payload, uid: 'app' } }, res); } finally { console.log = real; }
  return out;
};
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]).toString('base64');
const ask = () => ({ subject: '국어', question: `관형어와 부사어 차이 ${++seq}` });
const ACADEMY = {
  qtag: () => ({ subject: '수학', known: [], qs: [{ n: 1, t: `이차함수 y=x^2의 꼭짓점은? ${++seq}` }] }),
  misread: () => ({ subject: '사회', type: '수요와 공급', q: `다음 중 수요가 늘어나는 경우로 알맞은 것은? ${++seq}`, right: 3, pick: 2, k: 7, n: 20 }),
  retest: () => ({ subject: '사회', grade: '고1', types: ['수요와 공급'], samples: [], v: ++seq }),
  lesson: () => ({ subject: '사회', n: 20, min: 50, items: [{ q: 1, t: `수요 곡선이 오른쪽으로 움직이는 까닭은? ${++seq}`, rate: 40, min: 5, type: '수요', ans: 3, pick: 2, share: 35 }], home: [] }),
};
let pass = 0, fail = 0; const t = async (name, fn) => { try { await fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${String(e.message).split('\n').slice(0, 5).join(' ')}`); } };

// ───── 학생 AI 끄기 ─────
await t('값이 없거나 1이 아니면 학생 요청이 그대로 됨', async () => {
  for (const v of [undefined, '', '0', 'false']) { await server(v); const r = await post('ask', ask(), 1); assert.equal(r.status, 200, String(v)); assert.equal(r.body.text, '답변이에요.'); assert.equal((await post('ask', ask())).status, 200); assert.equal(ai, 2); }
});
await t("'1'이면 화면이 보내는 학생 요청은 모두 503과 안내 문구, AI도 계정 서버도 부르지 않음", async () => {
  await server('1');
  const student = {
    ask, photosolve: () => ({ subject: '수학', image: PNG, mime: 'image/png' }), omrscan: () => ({ files: [{ mime: 'image/png', data: PNG }] }),
    diagnose: () => ({ subject: '국어', scores: ['80/100'] }), quiz: () => ({ subject: '사회', unit: '시장', level: '보통', seed: 1 }), cards: () => ({ subject: '영어', text: 'apple 사과' }),
    reflect: () => ({ subject: '국어', wrong: [{ q: 3, mine: '1', answer: '2' }] }), plan: () => ({ dday: '수능 D-100' }), coach: () => ({ subject: '국어', score: 80, max: 100 }),
  };
  for (const [kind, p] of Object.entries(student)) for (const n of [0, 1]) { const r = await post(kind, p(), n); assert.equal(r.status, 503, `${kind} ${r.body.error}`); assert.equal(r.body.error, OFF); }
  assert.equal(ai, 0); assert.equal(who, 0);
});
await t("'1'이어도 로그인한 학원 요청은 그대로, 학생 요청은 횟수를 쓰지 않음", async () => {
  await server('1');
  for (let i = 0; i < 12; i++) assert.equal((await post('ask', ask(), 7)).status, 503);
  for (let i = 0; i < 10; i++) assert.equal((await post('qtag', ACADEMY.qtag(), 7)).status, 200, `${i + 1}번째`);
  assert.equal((await post('qtag', ACADEMY.qtag(), 7)).status, 429); assert.equal(ai, 10);
  let n = 20; for (const [kind, p] of Object.entries(ACADEMY)) { const before = ai, r = await post(kind, p(), ++n); assert.notEqual(r.status, 503, kind); assert.ok(ai > before, kind); }
});
await t("'1'이면 로그인하지 않은 학원 종류 요청도 막고, 계정 서버가 잠깐 안 될 때도 확인되지 않은 학원 요청은 막음", async () => {
  await server('1');
  const r = await post('qtag', ACADEMY.qtag()); assert.equal(r.status, 503); assert.equal(r.body.error, OFF); assert.equal(ai, 0);
  down = true; assert.equal((await post('qtag', ACADEMY.qtag(), 3)).status, 503); assert.equal(ai, 0);
});
await t("'1'이어도 위기 글에는 상담 연락처를 보냄", async () => {
  await server('1');
  const r = await post('mental', { text: '너무 힘들어서 죽고 싶어요' }); assert.equal(r.status, 200); assert.equal(r.body.crisis, true); assert.match(r.body.text, /109/); assert.equal(ai, 0);
  const b = await post('mental', { text: '시험 전날이면 너무 떨려요' }); assert.equal(b.status, 503); assert.equal(b.body.error, OFF);
});
await t('학원 화면이 보내는 종류는 모두 열려 있고, 학생 화면은 그 종류를 쓰지 않음', async () => {
  const files = readdirSync(root + 'js', { recursive: true }).filter(f => f.endsWith('.js')), school = new Set(), student = new Set();
  for (const f of files) for (const m of src('js/' + f).matchAll(/askAI\('([a-z]+)'/g)) (/academy/.test(f) ? school : student).add(m[1]);
  assert.deepEqual([...school].sort(), Object.keys(ACADEMY).sort()); assert.ok(student.size > 10); for (const k of school) assert.ok(!student.has(k), k);
});
await t('화면은 서버가 보낸 오류 문구를 그대로 띄움', () => {
  const s = src('js/services/ai.js'); assert.match(s, /if \(!r\.ok\) throw Object\.assign\(new Error\(j\.error \|\| /); assert.match(s, /toast\(e\.http \? e\.message/);
});

// ───── 토큰 기록 ─────
await t('요청마다 토큰 한 줄을 남기고, 문제·답·아이디는 넣지 않음', async () => {
  await server();
  const r = await post('ask', { subject: '국어', question: '비밀 질문입니다' }, 5);
  assert.deepEqual(logs.map(x => JSON.parse(x)), [{ kind: 'ask', model: 'gemini-3.5-flash-lite', calls: 1, in: 120, out: 80 }]);
  assert.match(r.headers['X-AI'], /^gemini-3\.5-flash-lite calls=1 end=ok tok=120\/80$/);
  assert.equal((await post('ask', { subject: '국어', question: '비밀 질문입니다' }, 5)).body.cached, true); assert.deepEqual(logs, []); // 저장해 둔 답은 AI를 부르지 않아요
});
await t('여러 번 부르면 더하고, 대체 모델이 답했으면 그 이름을 남김', async () => {
  await server();
  reply = (path, body, i) => (i === 1 ? { ...PLAN, candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '끊긴 답이에요. 그리고' }] } }] } : PLAN);
  await post('photosolve', { subject: '수학', image: PNG, mime: 'image/png' }, 6);
  const a = JSON.parse(logs[0]); assert.equal(logs.length, 1); assert.ok(a.calls >= 2); assert.equal(a.in, 120 * a.calls); assert.equal(a.out, 80 * a.calls);
  await server(); reply = path => (/3\.5/.test(path) ? 503 : PLAN);
  await post('ask', ask(), 6); assert.deepEqual(JSON.parse(logs[0]), { kind: 'ask', model: 'gemini-3.1-flash-lite', calls: 2, in: 120, out: 80 });
});
await t('실패하거나 사용량이 없는 응답이어도 오류 없이 0으로 남김', async () => {
  await server(); reply = () => new Error('연결 끊김');
  assert.equal((await post('ask', ask(), 8)).status, 502); assert.deepEqual(JSON.parse(logs[0]), { kind: 'ask', model: 'gemini-3.5-flash-lite', calls: 1, in: 0, out: 0 });
  reply = () => ({ candidates: PLAN.candidates, usageMetadata: { promptTokenCount: 'x' } });
  assert.equal((await post('ask', ask(), 8)).status, 200); assert.deepEqual(JSON.parse(logs[0]), { kind: 'ask', model: 'gemini-3.5-flash-lite', calls: 1, in: 0, out: 0 });
});

// ───── 보내기 전 안내 ─────
await t('사진·파일 안내가 처리방침과 같은 사실을 말함', () => {
  assert.match(src('privacy.html'), /Google은 받은 내용을 서비스 개선에 쓸 수 있고 사람이 검토할 수도 있습니다/);
  for (const f of ['exam/scan.js', 'exam/score-file.js', 'views/photo.js', 'views/academy-types.js']) {
    const s = src('js/' + f); assert.match(s, /Google의 AI로 보/, f); assert.match(s, /Google은 [^<]*서비스 개선에 쓰거나 사람이 검토할 수 있습니다/, f); assert.doesNotMatch(s, /읽는 동안만|만들 때만 보내/, f);
  }
  const s = src('js/exam/score-file.js'); assert.match(s, /파일을 고르면 바로 Google의 AI로 보냅니다/); assert.ok(s.indexOf('파일을 고르면 바로') < s.indexOf('id="keyfile-in"')); // 고르는 버튼보다 앞에 보여요
});

// ───── 줄임 과목 이름 ─────
await t('줄여 적은 과목 이름도 수학·과학, 사회·역사로 봄', () => {
  for (const s of ['수학', '수1', '수2', '수Ⅰ', '수 2', '고2 수1', '수상', '수하', '미적분', '확통', '기하', '물1', '화1', '생1', '지2', '물리', '과탐', '통과', '대수']) assert.ok(isMath(s), s);
  for (const s of ['국어', '영어', '한국사', '생윤', '사문', '통사', '사탐', '점수1', '대수능 국어', '통과의례', '언매', '화작', '']) assert.ok(!isMath(s), s);
  for (const s of ['생윤', '윤사', '사문', '정법', '한지', '세지', '세사', '동사', '통사', '사탐', '고2 생윤', '한국사', '경제', '법과 정치']) assert.ok(isFact(s), s);
  for (const s of ['국어', '영어', '영어 동사', '영문법', '수1', '물1', '확통', '문법', '']) assert.ok(!isFact(s), s);
});
console.log(fail ? `AI-SWITCH ${pass} ok, ${fail} fail` : `AI-SWITCH OK (${pass})`); process.exit(fail ? 1 : 0);
