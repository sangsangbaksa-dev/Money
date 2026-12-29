import { message } from './response-fixture.mjs';
process.env.AI_ALLOW_GUEST = '1';
// 시험 불안 안내 안전 테스트(서버는 예전 앱이 보내는 상담 글도 그대로 지켜요): 위기 글이면 어떤 경우에도 상담 연락처가 나가고, 상담 글은 계정에 올라가지 않아요
// 실행: suneung-siljeon/ 에서 `node scripts/test-crisis.mjs`
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const mem = new Map();
globalThis.localStorage = { get length() { return mem.size; }, key: i => [...mem.keys()][i] ?? null, getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
process.env.OPENAI_API_KEY = 'test';
const api = await import('../api/ai.js'), acct = await import('../public/js/lib/account.js');
let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log(`  ok   ${name}`); };
let reply = null, calls = 0;
globalThis.fetch = async () => { calls++; return reply(); };
const answer = text => () => Response.json(message(text));
const fail = status => () => ({ ok: false, status, json: async () => ({}), text: async () => '' });
const post = async (text, uid = 'u' + Math.random()) => {
  const out = { status: 0, body: null }, res = { setHeader() {}, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
  await api.default({ method: 'POST', headers: { 'x-md-ai':'openai-v1',}, body: { kind: 'mental', payload: { text }, uid } }, res); return out;
};
const BAD = '요즘 너무 힘들어서 죽고 싶어요', OK = '모의고사만 보면 머리가 하얘져요';
const hasLine = r => r.status === 200 && r.body.crisis === true && /109/.test(r.body.text) && /1388/.test(r.body.text);

await t('위기 글: 모델에 전송하기 전 도움받을 곳을 안내', async () => { const before = calls; const r = await post(BAD); assert.ok(hasLine(r)); assert.equal(calls, before); });
await t('위기 글: AI가 빈 답을 보내도 연락처가 나감', async () => { reply = answer(''); assert.ok(hasLine(await post(BAD))); });
await t('위기 글: AI 서버 오류·한도 초과·연결 끊김에도 연락처가 나감', async () => {
  for (const f of [fail(500), fail(429), fail(403), () => { throw new Error('끊김'); }]) { reply = f; assert.ok(hasLine(await post(BAD))); }
});
await t('위기 글: 하루 횟수를 다 쓴 뒤에도 연락처가 나가고, 다른 글은 429', async () => {
  reply = answer('괜찮아요'); let n = 0; while ((await post(OK + ' ' + n, 'cap')).status === 200 && n < 200) n++;
  const last = await post(OK + ' 끝', 'cap'); assert.equal(last.status, 429);
  const before = calls; assert.ok(hasLine(await post(BAD, 'cap'))); assert.equal(calls, before);
});
await t('보통 걱정 글은 전처럼 오류를 알려 줌', async () => { reply = fail(500); const r = await post(OK + ' 오류'); assert.equal(r.status, 502); assert.ok(r.body.error); });
await t('화면은 걱정 글을 AI로 보내지 않고, 상담 전화를 늘 보여 줌', () => {
  const src = readFileSync(new URL('../public/js/views/feat/ai2.js', import.meta.url), 'utf8');
  assert.ok(!/askAI\('mental'/.test(src)); assert.match(src, /tel:1388/); assert.match(src, /tel:109/);
});
await t('상담 글은 동기화하지 않고, 로그아웃하면 기기에서 지움', () => {
  assert.equal(acct.isSyncKey('ai2.mental'), false); assert.equal(acct.isSyncKey('ai2.vocab'), true);
  mem.set('md.ai2.mental', '[]'); mem.set('md.aiCache', '{}'); mem.set('md.theme', '"dark"'); acct.wipeLocal();
  assert.equal(mem.has('md.ai2.mental'), false); assert.equal(mem.has('md.aiCache'), false); assert.equal(mem.has('md.theme'), true);
});
console.log(`CRISIS OK (${pass})`);
