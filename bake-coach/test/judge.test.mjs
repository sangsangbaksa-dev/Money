// 제빵 실기 코치 테스트. 실제 AI는 부르지 않고 가짜 응답으로 서버 함수를 확인해요.
// 실행: node --test bake-coach/test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler, { badRequest, cleanJudge, parseGemini, resetLimits, buildRequest } from '../api/judge.js';
import { renderResult } from '../js/render.js';
import { MOCK_REPLY, geminiReply } from '../scripts/dev.mjs';

const JPG = '/9j/' + 'A'.repeat(40);
const ok = (extra = {}) => ({ item: '소보로빵', count: 12, shape: '', mime: 'image/jpeg', image: JPG, ...extra });
function call(body, { method = 'POST', ip = '1.1.1.1' } = {}) {
  return new Promise(resolve => {
    const res = { code: 0, setHeader() {}, status(c) { this.code = c; return this; }, json(o) { resolve({ code: this.code, body: o }); } };
    handler({ method, body, headers: { 'x-forwarded-for': ip } }, res);
  });
}
const reply = (o, status = 200) => async () => new Response(JSON.stringify(geminiReply(o)), { status });
test.beforeEach(() => { process.env.GEMINI_API_KEY = 'test-key-not-real'; resetLimits(); });

test('요청 검사', () => {
  assert.equal(badRequest(ok()), '');
  assert.match(badRequest(ok({ item: '  ' })), /품목/);
  assert.match(badRequest(ok({ count: 0 })), /개수/);
  assert.match(badRequest(ok({ count: 1.5 })), /개수/);
  assert.match(badRequest(ok({ mime: 'image/gif' })), /JPG/);
  assert.match(badRequest(ok({ image: 'iVBORw0KGgo' })), /JPG/);
  assert.match(badRequest(ok({ image: 'x'.repeat(2_000_001) })), /사진을 읽을|너무 커요/);
  assert.match(badRequest(null), /읽지 못했어요/);
});

test('개수 판정은 서버가 계산해요', () => {
  const base = { isBread: true, countSure: true, shape: 'ok', color: 'even', size: 'even', defects: 0, tips: [], retake: false };
  assert.equal(cleanJudge({ ...base, seen: 12 }, 12).out.count.result, 'ok');
  assert.equal(cleanJudge({ ...base, seen: 13 }, 12).out.count.result, 'over');
  assert.equal(cleanJudge({ ...base, seen: 10 }, 12).out.count.result, 'under');
  const u = cleanJudge({ ...base, seen: 12, countSure: false }, 12).out;
  assert.equal(u.count.result, 'unsure');
  assert.equal(u.retake, true);
});

test('AI가 이상한 값을 줘도 정리해요', () => {
  const o = cleanJudge({ isBread: true, seen: -3, countSure: true, shape: 'great', color: 'gold', size: 1, defects: 'a', tips: ['  a  ', '', 'b', 'c', 'd', 'e'] }, 12).out;
  assert.equal(o.count.seen, null);
  assert.equal(o.count.result, 'unsure');
  assert.equal(o.shape, 'unsure');
  assert.equal(o.color, 'unsure');
  assert.equal(o.size, 'unsure');
  assert.equal(o.defects, 0);
  assert.deepEqual(o.tips, ['a', 'b', 'c', 'd']);
  assert.match(cleanJudge({ isBread: false }, 12).error, /빵 사진/);
  assert.match(cleanJudge([], 12).error, /모양/);
});

test('Gemini 답 읽기', () => {
  assert.deepEqual(parseGemini(geminiReply({ a: 1 })).obj, { a: 1 });
  assert.deepEqual(parseGemini({ candidates: [{ content: { parts: [{ text: '```json\n{"a":2}\n```' }] } }] }).obj, { a: 2 });
  assert.ok(parseGemini({}).error);
  assert.ok(parseGemini({ candidates: [{ content: { parts: [{ text: '{' }] } }] }).error);
});

test('요구사항 글은 길이를 자르고 사진과 함께 보내요', () => {
  const r = buildRequest(ok({ shape: '가'.repeat(500) }));
  const parts = r.contents[0].parts;
  assert.equal(parts[0].inline_data.data, JPG);
  assert.ok(parts[1].text.length < 400);
  assert.match(r.system_instruction.parts[0].text, /합격 여부/);
});

test('서버 함수 전체 흐름', async () => {
  globalThis.fetch = reply(MOCK_REPLY);
  const r = await call(ok());
  assert.equal(r.code, 200);
  assert.equal(r.body.count.result, 'over');
  assert.equal(r.body.defects, 1);
});

test('키 없음·잘못된 요청·방식', async () => {
  delete process.env.GEMINI_API_KEY;
  assert.equal((await call(ok())).code, 503);
  process.env.GEMINI_API_KEY = 'k';
  assert.equal((await call(ok({ count: 'x' }))).code, 400);
  assert.equal((await call(ok(), { method: 'GET' })).code, 405);
});

test('하루 횟수 제한', async () => {
  globalThis.fetch = reply(MOCK_REPLY);
  for (let i = 0; i < 10; i++) assert.equal((await call(ok(), { ip: '9.9.9.9' })).code, 200);
  assert.equal((await call(ok(), { ip: '9.9.9.9' })).code, 429);
  assert.equal((await call(ok(), { ip: '8.8.8.8' })).code, 200);
});

test('AI 오류는 사용자 말로 바꿔요', async () => {
  globalThis.fetch = async () => new Response('{}', { status: 429 });
  assert.equal((await call(ok())).code, 429);
  globalThis.fetch = async () => new Response('{}', { status: 400 });
  assert.equal((await call(ok())).code, 502);
  globalThis.fetch = async () => { throw new Error('net'); };
  assert.equal((await call(ok())).code, 502);
});

test('결과 화면은 글자를 이스케이프하고 예시를 그려요', () => {
  const html = renderResult({ count: { need: 1, seen: 1, result: 'ok' }, shape: 'ok', color: 'even', size: 'even', defects: 0, tips: ['<b>x</b>'], retake: false });
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
  const ex = JSON.parse(readFileSync(new URL('../samples/example.json', import.meta.url)));
  assert.match(renderResult(ex), /개수가 많아요/);
});
