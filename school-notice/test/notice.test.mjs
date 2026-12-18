// 가정통신문 코치 테스트. 실제 AI는 부르지 않고 가짜 응답(samples/mock)으로 서버 함수를 확인해요.
// 실행: node --test school-notice/test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import handler, { cleanNotice, cleanDate, cleanAmount, parseGemini, resetLimits } from '../api/notice.js';
import { renderResult } from '../js/render.js';
import { SAMPLES, ROOT, mockText, sampleB64, geminiReply, jsonResponse } from '../scripts/mock.mjs';
import { example } from '../scripts/make-example.mjs';

const KEY = 'test-key-not-real';
function call(body, { method = 'POST', ip = '1.1.1.1' } = {}) {
  return new Promise(resolve => {
    const res = { headers: {}, code: 0, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(o) { resolve({ code: this.code, body: o, headers: this.headers }); } };
    handler({ method, body, headers: { 'x-forwarded-for': ip } }, res);
  });
}
// fetch를 가짜로 바꾸고, 보낸 요청을 기록해요
function fakeFetch(responder) {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init, body: JSON.parse(init.body) }); return responder(calls.length, url); };
  return calls;
}
test.beforeEach(() => { process.env.GEMINI_API_KEY = KEY; resetLimits(); });

// 기대 결과: 가상 통신문 사진을 직접 읽고 정한 정답이에요
const EXPECT = {
  'notice-1.png': {
    reply: { needed: true, date: '2027-04-07' }, total: 12000,
    todos: [['submit', '2027-04-07'], ['pay', '2027-04-09', 12000, 'once'], ['supply', '2027-04-16'], ['supply', '2027-04-16'], ['supply', '2027-04-16'], ['supply', '2027-04-16']],
    supplyKo: ['도시락', '물', '편한 운동화', '우비'],
  },
  'notice-2.png': {
    reply: { needed: true, date: '2027-03-05' }, total: 30000,
    todos: [['submit', '2027-03-05'], ['pay', '', 30000, 'month']],
    supplyKo: [],
  },
  'notice-3.png': {
    reply: { needed: false, date: '' }, total: 0,
    todos: [['supply', '2027-02-02'], ['supply', '2027-02-02'], ['supply', '2027-02-02']],
    supplyKo: ['방학 과제', '실내화', '필통'],
  },
};

for (const s of SAMPLES) {
  test(`가상 통신문 ${s.img} (${s.lang}) → 할 일 목록`, async () => {
    const image = sampleB64(s.img);
    const calls = fakeFetch(() => jsonResponse(geminiReply(mockText(s.mock))));
    const r = await call({ lang: s.lang, mime: 'image/png', image });
    assert.equal(r.code, 200, JSON.stringify(r.body));
    assert.equal(r.headers['Cache-Control'], 'no-store');
    // AI로 보낸 요청: 사진 그대로, 대상 언어, 키는 주소가 아니라 헤더에
    assert.equal(calls.length, 1);
    assert.ok(!calls[0].url.includes(KEY));
    assert.equal(calls[0].init.headers['x-goog-api-key'], KEY);
    const parts = calls[0].body.contents[0].parts;
    assert.equal(parts[0].inline_data.mime_type, 'image/png');
    assert.equal(parts[0].inline_data.data, image);
    assert.match(parts[1].text, { vi: /Vietnamese/, zh: /Chinese/, en: /English/ }[s.lang]);
    assert.equal(calls[0].body.generationConfig.responseMimeType, 'application/json');

    const e = EXPECT[s.img], o = r.body;
    assert.equal(o.lang, s.lang);
    assert.deepEqual({ needed: o.reply.needed, date: o.reply.date }, e.reply);
    assert.equal(o.total, e.total);
    assert.deepEqual(o.todos.map(t => t.kind === 'pay' ? [t.kind, t.date, t.amount, t.per] : [t.kind, t.date]), e.todos);
    assert.deepEqual(o.supplies.map(x => x.itemKo), e.supplyKo);
    assert.ok(o.translation.length > 100);
    // 결과 화면: 학교 확인 안내가 모국어와 한국어로 둘 다
    const html = renderResult(o);
    assert.match(html, /중요한 내용은 학교에 다시 확인하세요/);
    assert.match(html, { vi: /Hãy hỏi lại nhà trường/, zh: /重要内容请再向学校确认/, en: /double-check important details/ }[s.lang]);
  });
}

test('통신문 2: 금액이 "별도"인 교재비는 할 일 대신 확실하지 않은 부분으로', async () => {
  const { out } = cleanNotice(JSON.parse(mockText('notice-2.zh.json')), 'zh');
  assert.deepEqual(out.costs.map(x => x.amount), [30000]);
  assert.ok(out.unsure.includes('教材费'));
  assert.equal(out.unsure.length, 2);
});

test('응답이 ```json 으로 감싸져 와도 읽어요', () => {
  const p = parseGemini(geminiReply('```json\n' + mockText('notice-3.en.json') + '\n```'));
  assert.equal(p.obj.titleKo, '겨울방학 및 개학 안내');
  assert.ok(parseGemini(geminiReply('이건 JSON이 아니에요')).error);
  assert.ok(parseGemini({ candidates: [] }).error);
});

test('날짜·금액 정리', () => {
  assert.equal(cleanDate('2027-4-7'), '2027-04-07');
  assert.equal(cleanDate('2027-02-30'), '');
  assert.equal(cleanDate('4월 7일'), '');
  assert.equal(cleanAmount('12,000원'), 12000);
  assert.equal(cleanAmount(' ₩30 000 '), 30000);
  assert.equal(cleanAmount('별도'), null);
  assert.equal(cleanAmount(-5), null);
  assert.equal(cleanAmount(99_000_000), null);
});

test('통신문이 아니면 422', async () => {
  fakeFetch(() => jsonResponse(geminiReply(JSON.stringify({ isNotice: false, title: '', summary: '', translation: '', supplies: [], submits: [], reply: { needed: false }, costs: [] }))));
  const r = await call({ lang: 'en', mime: 'image/png', image: sampleB64('notice-3.png') });
  assert.equal(r.code, 422);
});

test('요청 확인: 메서드·키·언어·사진 형식·크기', async () => {
  const calls = fakeFetch(() => { throw new Error('부르면 안 돼요'); });
  const png = sampleB64('notice-1.png');
  assert.equal((await call({}, { method: 'GET' })).code, 405);
  delete process.env.GEMINI_API_KEY;
  assert.equal((await call({ lang: 'vi', mime: 'image/png', image: png })).code, 503);
  process.env.GEMINI_API_KEY = KEY;
  assert.equal((await call({ lang: 'ko', mime: 'image/png', image: png })).code, 400);
  assert.equal((await call({ lang: 'vi', mime: 'image/gif', image: png })).code, 400);
  assert.equal((await call({ lang: 'vi', mime: 'image/jpeg', image: png })).code, 400); // 머리 바이트가 PNG
  assert.equal((await call({ lang: 'vi', mime: 'image/png', image: 'not base64!' })).code, 400);
  assert.equal((await call({ lang: 'vi', mime: 'image/png', image: 'iVBORw0KGgo' + 'A'.repeat(2_000_000) })).code, 413);
  assert.equal((await call('{broken')).code, 400);
  assert.equal(calls.length, 0);
});

test('AI가 붐비면(503) 대체 모델로 한 번 더, 429면 안내', async () => {
  const calls = fakeFetch(n => n === 1 ? jsonResponse({}, 503) : jsonResponse(geminiReply(mockText('notice-3.en.json'))));
  const r = await call({ lang: 'en', mime: 'image/png', image: sampleB64('notice-3.png') });
  assert.equal(r.code, 200);
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0].url, calls[1].url);
  fakeFetch(() => jsonResponse({}, 429));
  assert.equal((await call({ lang: 'en', mime: 'image/png', image: sampleB64('notice-3.png') })).code, 429);
});

test('하루 횟수 제한(기본 10번)', async () => {
  fakeFetch(() => jsonResponse(geminiReply(mockText('notice-3.en.json'))));
  const b = { lang: 'en', mime: 'image/png', image: sampleB64('notice-3.png') };
  for (let i = 0; i < 10; i++) assert.equal((await call(b, { ip: '9.9.9.9' })).code, 200);
  assert.equal((await call(b, { ip: '9.9.9.9' })).code, 429);
  assert.equal((await call(b, { ip: '8.8.8.8' })).code, 200);
});

test('사진을 저장하지 않아요: 서버 함수에 파일 쓰기·DB·캐시 코드가 없음', () => {
  const src = readFileSync(path.join(ROOT, 'api/notice.js'), 'utf8');
  assert.doesNotMatch(src, /from ['"](node:)?fs|writeFile|createWriteStream|supabase|localStorage|memoSet|new Map\(\)\.set\(.*image/);
});

test('결과 화면은 AI 글을 그대로 HTML로 넣지 않아요', () => {
  const { out } = cleanNotice({ isNotice: true, title: '<img src=x onerror=alert(1)>', summary: '<b>x</b>', translation: 'a\n<script>', supplies: [{ item: '<i>', itemKo: '물' }], submits: [], reply: { needed: false }, costs: [] }, 'en');
  const html = renderResult(out);
  assert.doesNotMatch(html, /<img|<script|<i>|<b>x/);
});

test('랜딩 예시(samples/example-vi.json)가 가짜 응답 1번과 같음', () => {
  const file = JSON.parse(readFileSync(path.join(ROOT, 'samples/example-vi.json'), 'utf8'));
  assert.deepEqual(file, example());
});

test('가상 표시: 예시 통신문·가짜 응답·페이지 맨 위에 가상임을 밝힘', () => {
  for (const f of ['samples/make_samples.py', ...SAMPLES.map(s => 'samples/mock/' + s.mock)]) {
    assert.match(readFileSync(path.join(ROOT, f), 'utf8').slice(0, 200), /가상/, f);
  }
  for (const f of ['index.html', 'app.html']) {
    const html = readFileSync(path.join(ROOT, f), 'utf8');
    assert.match(html.slice(0, 300), /가상/, f);
    assert.match(html, /중요한 내용은 학교에 다시 확인하세요/, f);
  }
});
