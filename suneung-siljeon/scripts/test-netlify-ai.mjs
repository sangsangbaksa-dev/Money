// Netlify SDK·서버·실제 계정 없이 웹 Request/Response와 공통 AI 처리기를 함께 검증한다.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { actorHeaders, fakeAuth, FIXTURE_AUTH } from './fixture-academy-api-auth.mjs';
import { ok } from './response-fixture.mjs';

const origin = 'https://exam.fixture.invalid', path = '/api/ai';
const api = new URL('../api/', import.meta.url).href;
const target = new URL('../hosting/netlify/functions/ai.mjs', import.meta.url).href;
const auth = actorHeaders('netlify-actor'), consent = { 'x-md-ai': 'openai-v1' };
const sample = { kind: 'ask', payload: { question: '합성 질문' } };
const tag = { kind: 'qtag', payload: { qs: [{ n: 1, t: '합성 문항' }] } };
const model = 'https://api.openai.com/v1/responses';
const original = globalThis.fetch;
let version = 0, current;
globalThis.fetch = async () => { throw new Error('OFFLINE_ONLY'); };
const inline = source => ({ url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true });

// 배포별 모듈 캐시를 분리하고 해당 모듈의 process 이름만 합성 환경으로 가린다.
// 호스트 환경과 공개 설정 파일에는 접근하지 않는다.
const hooks = registerHooks({
  resolve(spec, ctx, next) {
    if (spec === '../public/js/config.js') return inline('export const CONFIG=' + JSON.stringify(current.config));
    if (spec === '../../../api/ai.js' && ctx.parentURL?.startsWith(target)) {
      if (current.probe) return inline(current.probe);
      return next(spec + '?fixture=' + version, ctx);
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    const file = next(url, ctx);
    if (!url.startsWith(api) && !url.startsWith(target)) return file;
    const env = url.startsWith(api) ? current.core : current.env;
    const code = 'const process={env:' + JSON.stringify(env) + '};\n';
    return { ...file, source: code + Buffer.from(file.source).toString('utf8') };
  }
});
test.after(() => { hooks.deregister(); globalThis.fetch = original; });

async function deploy(options = {}) {
  const env = { ...FIXTURE_AUTH, OPENAI_API_KEY: 'MOCK_ONLY', AI_ALLOW_GUEST: '1',
    AI_SHARED_BUDGET: '1', ...options.env };
  current = { env, core: { ...env, ...options.core }, config: options.config ?? {}, probe: options.probe };
  const fn = await import(target + '?fixture=' + ++version);
  assert.equal(fn.config.path, path);
  return fn.default;
}

function mocks(t) {
  const s = { events: [], bad: [], role: false, login: true, grant: 'ok', answer: () => ok('합성 답변입니다.') };
  t.mock.method(console, 'log', () => {});
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { headers, body } = options;
    if (url === model) {
      if (s.expected && !body.includes(s.expected)) s.bad.push('text');
      s.events.push('model');
      if (headers.authorization !== 'Bearer MOCK_ONLY') s.bad.push('provider');
      return s.answer();
    }
    if (headers.authorization !== auth.authorization || headers.apikey !== FIXTURE_AUTH.SUPABASE_ANON_KEY) s.bad.push('actor');
    const rest = FIXTURE_AUTH.SUPABASE_URL + '/rest/v1/';
    if (url === rest + 'rpc/is_pro') {
      s.events.push('login');
      return s.login ? fakeAuth(url, options) : new Response(null, { status: 503 });
    }
    if (url.startsWith(rest + 'ac_members?')) {
      s.events.push('member');
      return s.role ? fakeAuth(url, options) : Response.json([]);
    }
    if (url === rest + 'rpc/md_ai_reserve') {
      const row = JSON.parse(body);
      if (Object.keys(row).sort().join() !== 'is_extra,request_day' || typeof row.is_extra !== 'boolean') {
        s.bad.push('reservation');
      }
      s.events.push(row.is_extra ? 'extra' : 'reserve');
      if (s.grant === 'lost') throw new Error('PRIVATE_DETAIL');
      return Response.json(s.grant);
    }
    s.bad.push('unknown');
    throw new Error('OFFLINE_ONLY');
  });
  t.after(() => assert.deepEqual(s.bad, []));
  return s;
}

function send(fn, { method = 'POST', route = path, headers, body = sample, ip = '192.0.2.13' } = {}) {
  const init = { method, headers: headers ?? { ...auth, ...consent, 'content-type': 'application/json' } };
  if (method === 'POST') {
    init.body = body instanceof ReadableStream || typeof body === 'string' ? body : JSON.stringify(body);
    init.duplex = 'half';
  }
  return fn(new Request(origin + route, init), { ip });
}

async function check(result, code, reason) {
  const response = await result;
  assert.ok(response instanceof Response);
  assert.equal(response.status, code);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-type'), /application\/json/);
  const data = await response.json();
  if (reason) assert.equal(data.reason, reason);
  assert.doesNotMatch(JSON.stringify(data), /MOCK_ONLY|PRIVATE_DETAIL|fixture.invalid|Bearer /);
  return data;
}

async function head(fn, mode, budget = 'shared') {
  const r = await send(fn, { method: 'HEAD' });
  assert.equal(r.status, 204);
  assert.equal(r.body, null);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('x-md-ai'), mode);
  assert.equal(r.headers.get('x-md-budget'), budget);
}

test('정확한 공개 경로만 허용하고 HEAD, 잘못된 메서드와 JSON 오류를 구별한다', async t => {
  const s = mocks(t), fn = await deploy();
  await head(fn, 'openai-v1');
  for (const route of ['/', '/api/ai/', '/api/AI', '/.netlify/functions/ai']) {
    await check(send(fn, { route }), 404);
    const missing = await send(fn, { method: 'HEAD', route });
    assert.equal(missing.status, 404);
    assert.equal(missing.body, null);
  }
  for (const method of ['GET', 'OPTIONS', 'PUT', 'DELETE']) await check(send(fn, { method }), 405);
  for (const body of ['', '{', null, [], { kind: 'unknown' }]) await check(send(fn, { body }), 400);
  assert.deepEqual(s.events, []);
});

test('현재 또는 모듈 시작 당시 shared 설정이 빠지면 개인별 로컬 한도로 전환하지 않는다', async t => {
  const s = mocks(t);
  for (const value of [undefined, '', '0', 'true', ' 1 ']) {
    const fn = await deploy({ env: { AI_SHARED_BUDGET: value } });
    await head(fn, 'off', 'instance');
    await check(send(fn), 503, 'off');
    await check(send(fn, { method: 'GET' }), 405);
  }
  for (const options of [{ core: { AI_SHARED_BUDGET: '0' } },
    { env: { AI_SHARED_BUDGET: undefined }, core: { AI_SHARED_BUDGET: '1' } }]) {
    await check(send(await deploy(options)), 503, 'off');
  }
  await head(await deploy({ env: { OPENAI_API_KEY: '' } }), 'off');
  await head(await deploy({ env: { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' } }), 'off');
  assert.deepEqual(s.events, []);
});

test('공개 CONFIG의 인증 설정을 유지하고 전송 확인·로그인을 예산 예약보다 먼저 검사한다', async t => {
  const s = mocks(t), fn = await deploy({ env: { SUPABASE_URL: undefined, SUPABASE_ANON_KEY: undefined }, config: FIXTURE_AUTH });
  await head(fn, 'openai-v1');
  await check(send(fn, { headers: auth }), 428, 'consent');
  await check(send(fn, { headers: consent }), 401, 'auth');
  assert.deepEqual(s.events, []);
  s.login = false;
  await check(send(fn), 503, 'lost');
  assert.deepEqual(s.events, ['login']);
});

test('허용된 요청은 공통 예약 뒤 응답과 진단 헤더를 보존한다. 캐시 재사용 전 로그인도 확인한다', async t => {
  const s = mocks(t), fn = await deploy();
  const result = await send(fn, { route: path + '?sample=1' });
  assert.match(result.headers.get('x-ai'), /calls=1/);
  const data = await check(result, 200);
  assert.equal(data.text, '합성 답변입니다.');
  const reused = await check(send(fn), 200);
  assert.equal(reused.cached, true);
  s.login = false;
  await check(send(fn), 503, 'lost');
  assert.deepEqual(s.events, ['login', 'reserve', 'model', 'login', 'login']);
});

test('예산 소진·개인 한도·예약 실패에는 모델을 부르지 않고 서버 코드와 사유를 유지한다', async t => {
  const s = mocks(t), fn = await deploy();
  for (const [grant, code, reason] of [['all', 429, 'all'], ['fail', 429, 'fail'],
    ['lost', 503, 'lost'], ['unexpected', 503, 'lost']]) {
    s.grant = grant;
    await check(send(fn), code, reason);
  }
  assert.deepEqual(s.events, Array(4).fill(['login', 'reserve']).flat());
});

test('학원 소속은 캐시 적중 전에도 다시 확인하며 학생 AI 중지 설정을 지킨다', async t => {
  const s = mocks(t), fn = await deploy();
  s.answer = () => ok('1|이차방정식');
  s.role = true;
  await check(send(fn, { body: tag }), 200);
  s.role = false;
  await check(send(fn, { body: tag }), 403, 'academy');
  const staff = await deploy({ env: { AI_STUDENT_OFF: '1' } });
  await head(staff, 'academy');
  await check(send(staff), 503, 'off');
  await check(send(staff, { body: tag }), 503, 'off');
  assert.deepEqual(s.events, ['login', 'member', 'reserve', 'model', 'login', 'member', 'login', 'member']);
  s.role = true;
  await check(send(staff, { body: tag }), 200);
  assert.deepEqual(s.events.slice(-4), ['login', 'member', 'reserve', 'model']);
});

test('Netlify가 제공한 단일 주소만 전달한다. 호출자가 보낸 주소와 부가 헤더는 버린다', async t => {
  const s = mocks(t);
  const fn = await deploy({ probe: `export default (req, res) => {
    res.setHeader('X-MD-Budget', 'shared');
    if (req.method === 'HEAD') return res.status(204).end();
    return res.status(202).json({ ip: req.headers['x-forwarded-for'], names: Object.keys(req.headers).sort() });
  }` });
  const headers = { ...auth, ...consent, 'x-forwarded-for': '198.51.100.1', 'x-real-ip': '198.51.100.2', cookie: 'ignored' };
  for (const ip of ['192.0.2.10', '2001:db8::1', '', null, '192.0.2.1, 192.0.2.2']) {
    const data = await check(send(fn, { headers, ip }), 202);
    assert.equal(data.ip, ip && !ip.includes(',') ? ip : '');
    assert.deepEqual(data.names, ['authorization', 'x-forwarded-for', 'x-md-ai']);
  }
  assert.deepEqual(s.events, []);
});

test('선언한 길이, 실제 UTF-8 바이트 수, 기존 본문과 필드 한도를 모두 적용한다', async t => {
  const s = mocks(t), fn = await deploy();
  const max = 6_000_000;
  const headers = { 'content-length': String(max + 1) };
  let cancelled = 0, stopped = false;
  const unfinished = () => new ReadableStream({
    start(c) { c.enqueue(Uint8Array.of(0xff)); }, cancel() { cancelled++; }
  });
  await check(send(fn, { headers, body: unfinished() }), 413);
  await check(send(fn, { body: unfinished() }), 400);
  assert.equal(cancelled, 2);
  const json = JSON.stringify(sample), exact = json + ' '.repeat(max - Buffer.byteLength(json));
  assert.equal(Buffer.byteLength(exact), max);
  await check(send(fn, { headers: {}, body: exact }), 428, 'consent');
  const body = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array(max - 2).fill(32));
      c.enqueue(new TextEncoder().encode('한'));
    },
    cancel() { stopped = true; }
  });
  await check(send(fn, { headers: { 'content-length': '1' }, body }), 413);
  assert.equal(stopped, true);
  await check(send(fn, { body: { kind: 'ask', payload: { question: '가'.repeat(120_001) } } }), 413);
  assert.deepEqual(s.events, []);
});

test('한글이 조각 사이에서 갈라져도 보존하고 읽기 실패는 내부 내용 없이 처리한다', async t => {
  const s = mocks(t), fn = await deploy();
  s.expected = sample.payload.question;
  const parts = new TextEncoder().encode(JSON.stringify(sample));
  const body = new ReadableStream({ start(c) {
    for (const byte of parts) c.enqueue(Uint8Array.of(byte));
    c.close();
  } });
  await check(send(fn, { body }), 200);
  const broken = new ReadableStream({ start(c) { c.error(new Error('PRIVATE_DETAIL')); } });
  await check(send(fn, { body: broken }), 400);
  assert.deepEqual(s.events, ['login', 'reserve', 'model']);
});

test('모델 실패 뒤 개인 몫은 복구하고 재시도는 공유 예산을 다시 예약한다', async t => {
  const s = mocks(t), fn = await deploy({ env: { AI_PER_USER: '1', AI_PLUS_PER_USER: '1' } });
  const answer = s.answer;
  s.answer = () => { throw new Error('PRIVATE_DETAIL'); };
  await check(send(fn), 502);
  s.answer = answer;
  await check(send(fn), 200);
  const other = { kind: 'ask', payload: { question: '다른 합성 질문' } };
  const blocked = await check(send(fn, { body: other }), 429, 'user');
  assert.equal(blocked.cap, 1);
  assert.deepEqual(s.events, ['login', 'reserve', 'model', 'login', 'reserve', 'model', 'login']);
});

test('추가 검산에도 예약이 필요하고 거절 시 기존 결과에 미검산 표시를 붙인다', async t => {
  const s = mocks(t);
  const body = { kind: 'similar', payload: { subject: '수학', q: 8, unit: '제곱', answer: '4', short: true } };
  for (const grant of ['all', 'ok']) {
    const fn = await deploy(), start = s.events.length;
    s.grant = 'ok';
    s.answer = () => {
      s.grant = grant;
      s.answer = () => ok({ items: [{ n: 1, work: '제곱을 확인했습니다.', right: [], value: '12', fit: true, leak: false }], typos: [] });
      return ok('x^2=144를 만족하는 자연수 x는?\n---\n12의 제곱은 144입니다.\n검산: 12\n정답: 12');
    };
    const result = await send(fn, { body });
    const data = await check(result, 200);
    assert.equal(data.check, grant === 'ok' ? undefined : 'unchecked');
    assert.match(result.headers.get('x-ai'), grant === 'ok' ? /calls=2 .*check=1\/1/ : /calls=1/);
    const events = ['login', 'reserve', 'model', 'extra'];
    if (grant === 'ok') events.push('model');
    assert.deepEqual(s.events.slice(start), events);
  }
});

test('처리기 예외는 내부 정보가 없는 오류로 바꾸고 HEAD에는 본문을 싣지 않는다', async t => {
  mocks(t);
  const fn = await deploy({ probe: "export default () => { throw new Error('PRIVATE_DETAIL'); }" });
  const result = await send(fn, { method: 'HEAD' });
  assert.equal(result.status, 500);
  assert.equal(result.body, null);
  await check(send(fn), 500);
});
