// 실전쌤 답: 응답 모양마다 안내와 횟수, 끊긴 답 저장, 큰 파일 전송 시간, 투명한 사진, 학생용 AI 점검 중
// OpenAI와 계정 서버는 가짜 fetch로 대신해요. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-r2-ai.mjs`
import assert from 'node:assert/strict';
import { message, ok } from './response-fixture.mjs';
import { FIXTURE_AUTH, actorHeaders, fakeAuth } from './fixture-academy-api-auth.mjs';
Object.assign(process.env, { OPENAI_API_KEY: 'fixture', AI_PER_USER: '1', AI_DAILY_CAP: '500', ...FIXTURE_AUTH }); delete process.env.AI_STUDENT_OFF;

let reply = () => ok('답변이에요.'), calls = 0, ver = 0, seq = 0, h;
const server = async (u, o) => { const auth = fakeAuth(u, o); if (auth) return auth; assert.equal(String(u), 'https://api.openai.com/v1/responses'); calls++; return reply(calls); };
globalThis.fetch = server;
const load = async (off = '') => { process.env.AI_STUDENT_OFF = off; h = (await import(`../api/ai.js?r2=${++ver}`)).default; calls = 0; reply = () => ok('답변이에요.'); };
const call = async (method, headers, body) => { const out = { headers: {} }, res = { setHeader(k, v) { out.headers[k] = v; }, status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; }, end() { return res; } }; await h({ method, headers, body }, res); return out; };
const post = (kind, payload, who) => call('POST', { 'x-md-ai': 'openai-v1', 'x-forwarded-for': '1.2.3.4', ...actorHeaders(who) }, { kind, payload, uid: 'app' });
const Q = () => ({ subject: '국어', question: `관형어와 부사어 ${++seq}` });
let pass = 0, fail = 0; const real = console.log;
const test = async (name, f) => { console.log = () => {}; let bad; try { await load(); await f(); } catch (e) { bad = e; } console.log = real; if (bad) { fail++; console.log(`  FAIL ${name}: ${String(bad.message).split('\n').slice(0, 4).join(' ')}`); } else { pass++; console.log('  ok   ' + name); } };

await test('답을 못 받으면 횟수가 그대로이고, 받으면 한 번만 줄어듦', async () => {
  const usage = { input_tokens: 5, output_tokens: 5 }, body = o => () => Response.json({ usage, ...o });
  const shapes = {
    '빈 output': body({ status: 'completed', output: [] }), 'output 없음': body({ status: 'completed' }), 'output이 null': body({ status: 'completed', output: null }),
    '도구 호출만': body({ status: 'completed', output: [{ type: 'function_call', name: 'x', arguments: '{}' }] }), '생각만': body({ status: 'completed', output: [{ type: 'reasoning', summary: [] }] }),
    '진행 중': body({ status: 'in_progress', output: [] }), '실패': body({ status: 'failed', error: { code: 'server_error', message: 'x' } }), '다른 까닭의 미완성': body({ ...message('반쯤', 'other') }),
    '거절': () => ok('', 'refusal'), '내용 걸러짐': () => ok('반쯤', 'content_filter'), '빈 채로 잘림': () => ok('', 'max_output_tokens'),
    '글 대신 웹 문서': () => new Response('<html>502</html>'), '본문이 중간에 끊김': () => new Response('{"status":"comp'), '배열': () => Response.json([]), 'null': () => Response.json(null),
    '429': () => Response.json({}, { status: 429 }), '500': () => new Response('', { status: 500 }), '503': () => Response.json({}, { status: 503 }), '401': () => Response.json({}, { status: 401 }),
    '시간 초과': () => { throw new DOMException('t', 'TimeoutError'); }, '연결 끊김': () => { throw new TypeError('fetch failed'); },
  };
  for (const [name, f] of Object.entries(shapes)) {
    await load(); const who = name; reply = f;
    const r = await post('ask', Q(), who); assert.ok(r.status >= 400 && r.body.error, `${name}: ${r.status}`); assert.doesNotMatch(r.body.error, /undefined|null|\[object/, name);
    reply = () => ok('답'); assert.equal((await post('ask', Q(), who)).status, 200, `${name}: 실패했는데 횟수가 줄었습니다`);
    const last = await post('ask', Q(), who); assert.equal(last.status, 429, name); assert.equal(last.body.reason, 'user');
  }
});

await test('할 일이 하나도 없는 AI 계획은 실패로 알리고 횟수를 쓰지 않음', async () => {
  for (const o of [{}, { items: [] }, { items: null, note: '화이팅' }, { items: [{ min: 30 }] }]) {
    await load(); reply = () => ok(o); const r = await post('plan', { dday: '수능 D-100' }, 'plan');
    assert.equal(r.status, 502, JSON.stringify(r.body)); assert.match(r.body.error, /다시 눌러/);
    reply = () => ok({ items: [{ t: '수학 오답 5문항 다시 풀기', min: 40 }], note: '' });
    const good = await post('plan', { dday: '수능 D-100' }, 'plan'); assert.equal(good.status, 200); assert.equal(good.body.items.length, 1);
  }
});

await test('중간에 끊긴 답은 일부임을 표시하고 저장하지 않아, 다시 누르면 새로 받음', async () => {
  process.env.AI_PER_USER = '10';
  try {
    const cases = [['qtag', { subject: '수학', known: [], qs: [{ n: 1, t: '이차함수의 최댓값은?' }, { n: 2, t: '함수의 극한값은?' }] }, '1|이차함수\n2|함수의 극', '1|이차함수\n2|함수의 극한'],
      ['cards', { subject: '국어', text: '관형어 부사어' }, '{"cards":[{"front":"가","back":"1"},{"front":"나","ba', { cards: [{ front: '가', back: '1' }, { front: '나', back: '2' }] }]];
    for (const [kind, p, half, whole] of cases) {
      await load(); reply = () => ok(half, 'max_output_tokens');
      const a = await post(kind, p, 'cut'); assert.equal(a.status, 200); assert.equal(a.body.cut, true, `${kind}: 일부만 받은 표시가 없습니다`);
      reply = () => ok(whole); const b = await post(kind, p, 'cut'); assert.equal(b.body.cached, undefined, `${kind}: 끊긴 답이 저장돼 다시 나왔습니다`); assert.equal(b.body.cut, undefined);
      assert.equal((await post(kind, p, 'cut')).body.cached, true);
    }
  } finally { process.env.AI_PER_USER = '1'; }
});

// ───── 앱 쪽 ─────
const noop = () => {}, mem = {}, said = [];
const el = (o = {}) => ({ innerHTML: '', textContent: '', value: '', style: {}, dataset: {}, isConnected: true, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, setAttribute: noop, removeAttribute: noop, append: noop, remove: noop, addEventListener: noop, focus: noop, querySelector: () => el(), querySelectorAll: () => [], ...o });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
globalThis.document = { querySelector: s => (s === '#tabs' || s === '#app' ? el() : null), querySelectorAll: () => [], getElementById: () => null, createElement: () => el(), addEventListener: noop, body: el({ append: x => said.push(x.textContent || x.innerHTML || '') }) };
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }) });
const A = await import('../public/js/services/ai.js'), { aiNotice } = await import('../public/js/services/ai-notice.js'), confirm = aiNotice.confirm;

await test('느린 연결에서 큰 시험지를 올리는 시간은 답을 기다리는 30초에 넣지 않음', async () => {
  const native = globalThis.setTimeout; let waits = [], limit = 0;
  aiNotice.confirm = async () => true;
  globalThis.setTimeout = (fn, ms, ...a) => { waits.push(ms); return native(fn, ms, ...a); };
  globalThis.fetch = async () => { limit = waits.at(-1); return Response.json({ text: '읽은 결과' }); }; // 보내는 순간 걸려 있는 앱의 기다림 한도
  const sent = async (kind, p) => { waits = []; assert.equal((await A.askAI(kind, p))?.text, '읽은 결과'); return limit; }, pdf = n => ({ files: [{ mime: 'application/pdf', data: 'JVBER' + 'A'.repeat(n) }] });
  try {
    const big = await sent('omrscan', pdf(3_400_000)); assert.ok(big >= 60_000, `3.4MB인데 ${big / 1000}초 만에 끊습니다`);
    assert.ok(await sent('omrscan', pdf(30_000_000)) <= 90_000); // 끝없이 기다리지는 않아요
    assert.equal(await sent('ask', Q()), 30_000); // 짧은 글은 그대로 30초
  } finally { globalThis.setTimeout = native; aiNotice.confirm = confirm; globalThis.fetch = server; }
});

await test('배경이 투명한 문제 사진은 흰 바탕에 그려 보냄', async () => {
  const steps = [], make = document.createElement;
  document.createElement = () => ({ width: 0, height: 0, getContext: () => ({ set fillStyle(v) { steps.push(v); }, fillRect: (...a) => steps.push(a), drawImage: () => steps.push('그림') }), toDataURL: () => 'data:image/jpeg;base64,/9j/AAA' });
  globalThis.createImageBitmap = async () => ({ width: 2048, height: 1024, close: noop });
  try { assert.equal(await A.shrinkImage({ type: 'image/png', size: 1000 }), '/9j/AAA'); assert.deepEqual(steps, ['#fff', [0, 0, 1024, 512], '그림']); } finally { document.createElement = make; }
});

await test('학생용 AI를 끄면 앱이 내용을 보내기 전에 멈추고 단추를 되돌리며, 학원용은 그대로 됨', async () => {
  await load('1'); let sent = 0;
  globalThis.fetch = async (u, o) => { if (String(u) !== 'api/ai') return server(u, o); if (o.method === 'POST') sent++; const r = await call(o.method, { ...o.headers, ...actorHeaders('teacher') }, o.body && JSON.parse(o.body)); return new Response(r.body ? JSON.stringify(r.body) : null, { status: r.status, headers: r.headers }); };
  try {
    for (const kind of ['ask', 'photosolve', 'omrscan', 'readset', 'paperread', 'papertutor', 'tutor', 'variant', 'quiz', 'vocab', 'essay', 'summary', 'pacecoach', 'plan', 'cards', 'coach', 'review', 'reflect', 'diagnose', 'mistakes', 'weakplan', 'explain', 'similar', 'follow', 'course']) {
      said.length = 0; const btn = { innerHTML: '풀이 받기', disabled: false }, used = A.aiUsed();
      assert.equal(await A.askAI(kind, Q(), btn), null, kind); assert.equal(sent, 0, kind); assert.equal(btn.disabled, false); assert.equal(btn.innerHTML, '풀이 받기'); assert.equal(A.aiUsed(), used);
      if (kind !== 'paperread') assert.match(said.join(' '), /직접 입력과 채점/, kind);
    }
    aiNotice.confirm = async () => true; reply = () => ok('1|이차함수');
    const j = await A.askAI('qtag', { subject: '수학', known: [], qs: [{ n: 1, t: '이차함수의 최댓값은?' }] }); assert.equal(j?.text, '1|이차함수'); assert.equal(calls, 1);
  } finally { aiNotice.confirm = confirm; globalThis.fetch = server; }
});

await test('이미 끊긴 챌린지에는 오늘 목표 달성이라고 알리지 않음', async () => {
  const C = await import('../public/js/views/challenge.js'), { store } = await import('../public/js/core/store.js'), { addDays, today } = await import('../public/js/core/util.js');
  const study = (n, sec) => ({ id: 's' + n, date: addDays(today(), -n), sec, subject: '수학' }), begin = n => { store.set('st.chal', { id: 'c' + n, start: addDays(today(), -n), days: 7, min: 60, title: '7일 연속 1시간' }); store.set('chalSaid', ''); };
  store.set('study', [study(2, 3600), study(0, 3600)]); begin(2); // 어제를 못 채움
  assert.equal(C.status().fail, 1); assert.equal(C.checkChallenge(), '');
  store.set('study', [study(2, 3600), study(1, 3600), study(0, 3600)]); begin(2); // 이어지는 챌린지는 그대로 알려요
  assert.equal(C.checkChallenge(), '챌린지 오늘 목표 달성 (3/7일)');
});

await test('음수 기호(−)와 전각 숫자로 쓴 답도 정답으로 읽음', async () => {
  const { parsePhoto, normPhotoAns } = await import('../public/js/domain/photo.js');
  const r = parsePhoto('문제: 최솟값\n**1. 단계별 풀이**\n1) x = −1\n**정답**: −3\n===\n연습'); assert.equal(r.k, '-3'); assert.equal(r.mc, false); assert.match(r.solve, /x = −1/); // 보이는 풀이는 그대로
  assert.equal(parsePhoto('정답: −1/2').k, '-0.5'); assert.equal(parsePhoto('정답: 3−√2').k, ''); assert.equal(parsePhoto('정답: −3 또는 2').k, ''); assert.equal(parsePhoto('정답: ③ (−5)').k, '3');
  assert.deepEqual(['−3', '－１２', '３', '１．５', '1/2', '③', '⑥', '3-2'].map(normPhotoAns), ['-3', '-12', '3', '1.5', '0.5', '3', '', '']);
});

await test('답이 음수 기호(−)로 적혀도 풀이 값과 다르면 확인 필요를 붙임', async () => {
  const { checkSolve } = await import('../api/_answer.js');
  for (const m of ['-', '−']) {
    const bad = checkSolve('photosolve', `문제: 최솟값\n**1. 단계별 풀이**\n검산: ${m}5\n**정답**: ${m}3`); assert.equal(bad.why, 'other', m); assert.match(bad.text, /확인 필요/);
    const good = checkSolve('photosolve', `문제: 최솟값\n**1. 단계별 풀이**\n검산: ${m}3\n**정답**: ${m}3`); assert.equal(good.why, ''); assert.doesNotMatch(good.text, /확인 필요|검산/);
    assert.equal(checkSolve('explain', `**1. 단계별 풀이**\n검산: ${m}3\n정답: ${m}3`, '12').why, 'key', m); // 채점에 쓴 정답과도 견줘요
  }
});

console.log(fail ? `BUG30-R2-AI ${pass} ok, ${fail} fail` : `BUG30-R2-AI OK (${pass})`); process.exit(fail ? 1 : 0);
