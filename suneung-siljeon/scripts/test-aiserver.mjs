// AI 서버 함수(api/ai.js)의 하루 횟수 규칙 테스트. 계정 서버와 Gemini는 가짜 fetch로 대신하고 바깥 요청은 하지 않아요
// 실행: suneung-siljeon/ 에서 `node scripts/test-aiserver.mjs`
import assert from 'node:assert/strict';
import { CONFIG } from '../public/js/config.js';
const CFG_HOST = CONFIG.SUPABASE_URL ? new URL(CONFIG.SUPABASE_URL).hostname : 'none';

const ENV = { GEMINI_API_KEY: 'test', AI_PER_USER: '10', AI_PLUS_PER_USER: '40', AI_DAILY_CAP: '300', AI_PER_IP: '60' };
const AUTH = { SUPABASE_URL: 'https://fake.invalid', SUPABASE_ANON_KEY: 'anon' };
let ai = 0, reply = 'ok', auth = 'ok', ver = 0, seq = 0;
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const token = (n, plan = 'free') => `${b64({ alg: 'ES256' })}.${b64({ sub: uuid(n), plan })}.signature`;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status });
globalThis.fetch = async (u, o) => {
  const url = new URL(String(u));
  if (url.hostname === 'fake.invalid' || url.hostname === CFG_HOST) { // 가짜 응답만 돌려줘요
    if (auth === 'down') throw new Error('연결 끊김');
    const t = o.headers.authorization.slice(7);
    return auth === 'ok' && t.endsWith('.signature') ? json(JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).plan === 'pro') : json({ message: 'JWT' }, 401);
  }
  assert.equal(url.hostname, 'generativelanguage.googleapis.com'); ai++;
  if (reply === 'throw') throw new Error('연결 끊김');
  if (reply === 'slow') throw new DOMException('시간 초과', 'TimeoutError');
  if (reply === 'empty') return json({ candidates: [] });
  if (reply === 'scan') return json({candidates:[{content:{parts:[{text:JSON.stringify({subject:'가상 시험',minutes:50,questions:[{n:1,type:'mc',choices:5,points:100,answer:'1'}]})}]}}]});
  return reply === 'ok' ? json({ candidates: [{ content: { parts: [{ text: '답변' }] } }] }) : json({}, 500);
};
// 서버를 새로 켠 것처럼 횟수가 0인 함수를 하나 만들어요
async function server(env = {}) {
  for (const k of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'GEMINI_MODEL']) delete process.env[k];
  Object.assign(process.env, ENV, AUTH, env); for (const k in env) if (env[k] === undefined) delete process.env[k]; for (const k in env) if (env[k] === null) process.env[k] = ''; // 빈 값 = 계정 서버 끔(안 넣으면 config.js를 써요)
  const { default: h } = await import(`../api/ai.js?v=${++ver}`); ai = 0; reply = 'ok'; auth = 'ok';
  return async ({ uid = 'app', ip = '1.1.1.1', tk = '', kind = 'ask', text = `질문 ${++seq}`, body } = {}) => {
    const out = {}, res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { Object.assign(out, b); return res; } };
    await h({ method: 'POST', headers: { 'x-forwarded-for': ip, ...(tk ? { authorization: `Bearer ${tk}` } : {}) }, body: body ?? { kind, payload: { q: text, question: text, text }, uid } }, res);
    return out;
  };
}
const many = async (n, fn) => { const c = {}; for (let i = 0; i < n; i++) { const r = await fn(i), k = r.status + (r.reason ? ':' + r.reason : ''); c[k] = (c[k] || 0) + 1; } return c; };
const t = async (name, fn) => { await fn(); console.log(`  ok   ${name}`); };

await t('로그인한 사람은 uid와 주소가 바뀌어도 계정으로 세요', async () => {
  const post = await server(), c = await many(15, i => post({ tk: token(1), uid: 'u' + i, ip: '2.2.2.' + i }));
  assert.deepEqual(c, { 200: 10, '429:user': 5 }); assert.equal(ai, 10);
});
await t('같은 와이파이의 로그인한 학생끼리 막지 않아요', async () => {
  const post = await server(), c = await many(100, i => post({ tk: token(100 + Math.floor(i / 10)), uid: 'same' })); assert.deepEqual(c, { 200: 100 });
});
await t('플러스는 계정 서버가 확인한 사람만 40번', async () => {
  const post = await server(); assert.deepEqual(await many(45, () => post({ tk: token(2, 'pro') })), { 200: 40, '429:user': 5 });
});
await t('게스트도 쓸 수 있고 한 사람 10번, 주소당 60번까지', async () => {
  const post = await server(); assert.deepEqual(await many(12, () => post({ uid: 'one', ip: '3.3.3.3' })), { 200: 10, '429:user': 2 });
  assert.deepEqual(await many(80, i => post({ uid: 'v' + i, ip: '4.4.4.4' })), { 200: 60, '429:ip': 20 });
});
await t('확인되지 않은 토큰과 계정 서버 장애는 거절하지 않고 게스트로 세요', async () => {
  const post = await server(), bad = token(3).replace('signature', 'other-value');
  assert.deepEqual(await many(12, () => post({ tk: bad, uid: 'x', ip: '5.5.5.5' })), { 200: 10, '429:user': 2 });
  auth = 'down'; assert.equal((await post({ tk: token(4), uid: 'y', ip: '6.6.6.6' })).status, 200);
});
await t('게스트는 전체 몫의 절반까지, 로그인한 사람 몫은 남아요', async () => {
  const post = await server(); const c = await many(200, i => post({ uid: 'g' + i, ip: '7.7.' + (i % 10) + '.1' })); assert.deepEqual(c, { 200: 150, '429:guest': 50 });
  assert.equal((await post({ tk: token(5) })).status, 200);
  assert.deepEqual(await many(160, i => post({ tk: token(200 + Math.floor(i / 10)) })), { 200: 149, '429:all': 11 }); assert.equal(ai, 300);
});
await t('AI가 고장이면 사람 몫과 전체 몫을 모두 돌려줘요', async () => {
  const post = await server({ AI_DAILY_CAP: '20', GEMINI_MODEL: 'gemini-3.1-flash-lite' }); reply = 'fail'; assert.deepEqual(await many(5, () => post({ tk: token(6) })), { 502: 5 });
  reply = 'throw'; assert.deepEqual(await many(3, () => post({ tk: token(6) })), { 502: 3 });
  reply = 'ok'; assert.deepEqual(await many(12, () => post({ tk: token(6) })), { 200: 10, '429:user': 2 });
  assert.deepEqual(await many(12, i => post({ tk: token(70 + i) })), { 200: 10, '429:all': 2 });
});
await t('답이 늦어 끊으면 연결 문제와 다르게 알려 주고 횟수를 돌려줘요', async () => {
  const post = await server(); reply = 'slow'; const slow = await post({ tk: token(8) });
  assert.equal(slow.status, 502); assert.match(slow.error, /오래 걸려/); assert.match(slow.error, /다시 눌러 주세요/);
  reply = 'throw'; assert.match((await post({ tk: token(8) })).error, /연결할 수 없습니다/);
  reply = 'ok'; assert.deepEqual(await many(11, () => post({ tk: token(8) })), { 200: 10, '429:user': 1 });
});
await t('AI가 빈 답을 보낸 것은 전체 몫에서 빼요', async () => {
  const post = await server({ AI_DAILY_CAP: '20' }); reply = 'empty'; assert.deepEqual(await many(8, () => post({ tk: token(6) })), { 502: 8 });
  reply = 'ok'; assert.deepEqual(await many(14, i => post({ tk: token(70 + i) })), { 200: 12, '429:all': 2 });
});
await t('계정 서버가 답하지 않는 동안에도 같은 학교의 로그인한 학생끼리 막지 않아요', async () => {
  const post = await server(); auth = 'down'; assert.deepEqual(await many(96, i => post({ tk: token(400 + i % 12), uid: 's' + i % 12, ip: '5.5.5.5' })), { 200: 96 });
  assert.deepEqual(await many(60, i => post({ tk: token(600 + i), uid: 'r' + i, ip: '5.5.5.5' })), { 200: 4, '429:lost': 56 }); // 그래도 한 곳에서 100번까지
  assert.deepEqual(await many(60, i => post({ tk: token(700 + i), uid: 'q' + i, ip: '5.5.5.6' })), { 200: 50, '429:lost': 10 }); // 다 합쳐 전체 몫의 절반까지
});
await t('실패만 되풀이해도 하루 30번에서 멈춰요', async () => {
  const post = await server({ GEMINI_MODEL: 'gemini-3.1-flash-lite' }); reply = 'fail';
  assert.deepEqual(await many(40, () => post({ tk: token(8) })), { 502: 30, '429:fail': 10 }); assert.equal(ai, 30);
});
await t('위기 글에는 어떤 한도에 걸려도 상담 연락처가 나가요', async () => {
  const sos = r => assert.ok(r.status === 200 && r.crisis === true && /109/.test(r.text) && /1388/.test(r.text), JSON.stringify(r)), BAD = '요즘 너무 힘들어서 죽고 싶어요';
  let post = await server(); const me = { tk: token(9) }; await many(10, () => post(me)); assert.equal((await post(me)).reason, 'user'); sos(await post({ ...me, kind: 'mental', text: BAD }));
  await many(60, i => post({ uid: 'w' + i, ip: '8.8.8.8' })); assert.equal((await post({ uid: 'z', ip: '8.8.8.8' })).reason, 'ip'); sos(await post({ uid: 'z', ip: '8.8.8.8', kind: 'mental', text: BAD }));
  await many(100, i => post({ uid: 'w' + i, ip: '9.9.' + (i % 10) + '.1' })); assert.equal((await post({ uid: 'z', ip: '9.8.7.6' })).reason, 'guest'); sos(await post({ uid: 'z', ip: '9.8.7.6', kind: 'mental', text: BAD }));
  await many(200, i => post({ tk: token(300 + i) })); assert.equal((await post({ tk: token(999) })).reason, 'all'); sos(await post({ tk: token(999), kind: 'mental', text: BAD }));
  post = await server({ GEMINI_MODEL: 'gemini-3.1-flash-lite' }); reply = 'fail'; await many(30, () => post(me)); assert.equal((await post(me)).reason, 'fail'); sos(await post({ ...me, kind: 'mental', text: BAD }));
});
await t('깨진 요청·긴 키·숫자 배열은 AI 호출 전에 제한', async () => {
  const post = await server();
  for (const [body, code] of [
    [{ kind: 'ask', payload: { question: '수학', ['x'.repeat(120001)]: 1 } }, 413],
    [{ kind: 'ask', payload: { question: '수학', extra: Array(120001).fill(0) } }, 413],
    [{ kind: 'ask', payload: { question: '수학', files: [{ data: 'x' }] } }, 400],
    [{ kind: 'omrscan', payload: { files: [{ mime: 'constructor', data: 'AAA' }] } }, 400],
    [{ kind: ['ask'], payload: {} }, 400],
    [{ kind: 'constructor', payload: {} }, 400],
    [{ kind: 'review', payload: { q: 1, score: { valueOf: null, toString: null } } }, 400],
    [' '.repeat(6000001), 413],
  ]) assert.equal((await post({ body })).status, code, `요청 형식 검사 ${code}`);
  assert.equal(ai, 0);
});
await t('상담 답변은 서버 메모에도 남기지 않음', async () => {
  const post = await server(), text = '시험 앞두고 긴장돼요';
  const a = await post({ kind: 'mental', text, tk: token(21) }), b = await post({ kind: 'mental', text, tk: token(22) });
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.equal(ai, 2); assert.notEqual(b.cached, true);
  const c = await post({ kind: 'ask', text, tk: token(21) }), d = await post({ kind: 'ask', text, tk: token(22) });
  assert.equal(c.status, 200); assert.equal(d.cached, true); assert.equal(ai, 3);
});
await t('계정 서버가 없는 배포는 예전처럼 uid와 주소로 세고, 전체 몫을 다 써요', async () => {
  const post = await server({ SUPABASE_URL: null, SUPABASE_ANON_KEY: null }); assert.deepEqual(await many(12, () => post({ uid: 'local' })), { 200: 10, '429:user': 2 });
  assert.deepEqual(await many(300, i => post({ uid: 'n' + i, ip: '10.0.' + (i % 20) + '.1' })), { 200: 290, '429:all': 10 });
});
await t('환경 변수를 안 넣어도 공개 설정(config.js)의 계정 서버로 로그인을 확인해요', async () => {
  if (CFG_HOST === 'none') return;
  const post = await server({ SUPABASE_URL: undefined, SUPABASE_ANON_KEY: undefined }), c = await many(70, i => post({ tk: token(500 + i), ip: '9.9.9.9' }));
  assert.deepEqual(c, { 200: 70 }); // 같은 와이파이의 로그인한 학생 70명이 서로 막지 않음
});
await t('시험지·정답지 파일 순서와 경계는 검증하고 캐시에서도 구분', async () => {
  const { build } = await import('../api/ai.js');
  const files=[{mime:'image/png',data:'iVBORw0KGgoAAA=='},{mime:'application/pdf',data:'JVBERA=='},{mime:'image/jpeg',data:'/9j/AAA='}];
  const payload={files,keyFiles:true,questionFileCount:1,keyText:'1'};
  const req=build('omrscan',payload);assert.deepEqual(req.parts.slice(0,3).map(x=>x.inline_data.mime_type),files.map(f=>f.mime));
  assert.match(req.parts[3].text,/앞 1개는 시험지, 나머지 2개는 정답지/);
  const post=await server();reply='scan';
  const send=q=>post({body:{kind:'omrscan',uid:'fixture',payload:{...payload,...q}}});
  for(const bad of [{questionFileCount:0},{questionFileCount:4},{questionFileCount:1.5},{keyFiles:false}])assert.equal((await send(bad)).status,400);
  assert.equal(ai,0);
  assert.equal((await send({})).status,200);
  assert.equal((await send({})).cached,true);assert.equal(ai,1);
  assert.equal((await send({questionFileCount:2})).status,200);assert.equal(ai,2);
});
console.log('AISERVER OK');
