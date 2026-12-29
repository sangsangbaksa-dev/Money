// 실제 설정을 불러오지 않고, 합성 요청만 실제 핸들러에 넣는다. 모든 fetch는 메모리에서 끝난다.
// node --permission --allow-fs-read=api --allow-fs-read=scripts scripts/test-ai-shared-budget.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test, { after } from 'node:test';
import { actorHeaders, fakeAuth, FIXTURE_AUTH } from './fixture-academy-api-auth.mjs';
import { ok } from './response-fixture.mjs';

const config = registerHooks({
  resolve: (spec, c, next) => spec === '../public/js/config.js' ?
    { url: 'data:text/javascript,export%20const%20CONFIG%3D%7B%7D', shortCircuit: true } : next(spec, c)
});
after(() => config.deregister());
const original = { env: process.env, fetch: globalThis.fetch, console: globalThis.console, now: Date.now };
const actors = ['budget-1', 'budget-2'].map(actorHeaders);
const url = FIXTURE_AUTH.SUPABASE_URL, provider = 'https://api.openai.com/v1/responses';
const day = '2031-03-20', tomorrow = '2031-03-21', midnight = Date.parse(day + 'T14:59:59.900Z');
const fakeKey = 'SYNTHETIC_PROVIDER_ONLY', uid = 'DEVICE_PRIVATE', ip = '192.0.2.8', question = 'SYNTHETIC_QUESTION';
const image = '/9j/' + Buffer.from('SYNTHETIC_PAGE_ONLY').toString('base64');
const privateValues = [fakeKey, url, uid, ip, question, image, 'DROP_FILE', 'STORE_PRIVATE', FIXTURE_AUTH.SUPABASE_ANON_KEY];
const clean = text => !privateValues.some(value => text.includes(value)) && !/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}/i.test(text);
const wait = () => new Promise(resolve => setImmediate(resolve));
let instance = 0;
async function server() {
  const { default: handler } = await import('../api/ai.js?budget=' + ++instance);
  return async ({ method = 'POST', actor = 0, consent = true, kind = 'ask', payload = { question } } = {}) => {
    const result = { headers: {} };
    const res = {
      setHeader(k, v) { result.headers[k.toLowerCase()] = v; }, end() {},
      status(code) { result.code = code; return res; },
      json(data) { result.body = data; return res; }
    };
    const headers = { 'x-forwarded-for': ip, ...actors[actor], ...(consent ? { 'x-md-ai': 'openai-v1' } : {}) };
    await handler({ method, headers, body: { uid, kind, payload } }, res);
    assert.equal(result.headers['cache-control'], 'no-store');
    assert.ok(clean(JSON.stringify(result)), '응답 또는 공개 상태에 요청 정보가 남았습니다.');
    return result;
  };
}

function scenario(name, run, env = {}) {
  test(name, { timeout: 8000 }, async () => {
    const s = {
      now: Date.parse(day + 'T03:00:00Z'), events: [], reservations: [], logs: [], bad: [],
      login: () => Response.json(false), reserve: () => Response.json('ok'), answer: () => ok('합성 답변입니다.')
    };
    process.env = {
      ...FIXTURE_AUTH, OPENAI_API_KEY: fakeKey, AI_SHARED_BUDGET: '1', AI_ALLOW_GUEST: '1',
      AI_PER_USER: '60', AI_DAILY_CAP: '100', AI_MORE_CAP: '60', ...env
    };
    Date.now = () => s.now;
    globalThis.console = { ...original.console, log: (...parts) => s.logs.push(parts),
      warn: () => s.bad.push('예상 밖 경고'), error: () => s.bad.push('예상 밖 오류') };
    globalThis.fetch = async (endpoint, init = {}) => {
      const headers = init.headers || {};
      if (endpoint === provider) {
        if (headers.authorization !== 'Bearer ' + fakeKey || init.method !== 'POST') s.bad.push('합성 공급자 설정');
        if (s.expected && !init.body.includes(s.expected)) s.bad.push('합성 입력 누락');
        s.events.push('model');
        return s.answer();
      }
      const actor = actors.findIndex(a => a.authorization === headers.authorization);
      if (actor < 0 || headers.apikey !== FIXTURE_AUTH.SUPABASE_ANON_KEY) s.bad.push('계정 확인');
      if (String(endpoint).startsWith(url + '/rest/v1/ac_members?')) {
        s.events.push('member');
        return s.member ? fakeAuth(endpoint, init) : Response.json([]);
      }
      if (init.method !== 'POST' || headers['content-type'] !== 'application/json') s.bad.push('요청 방식');
      if (endpoint === url + '/rest/v1/rpc/is_pro') {
        s.events.push('login');
        if (init.body !== '{}') s.bad.push('로그인 확인 본문');
        return s.login();
      }
      if (endpoint === url + '/rest/v1/rpc/md_ai_reserve') {
        // 핸들러가 요청 오류를 처리한 뒤에도 아래 규칙 위반은 테스트에서 잡는다.
        if (init.redirect !== 'error' || !(init.signal instanceof AbortSignal)) s.bad.push('리디렉션 또는 시간 제한');
        if (Object.keys(headers).sort().join() !== 'apikey,authorization,content-type') s.bad.push('추가 헤더');
        const data = JSON.parse(init.body);
        if (!clean(init.body) || init.body !== JSON.stringify(data) || Object.keys(data).sort().join() !== 'is_extra,request_day' ||
            ![day, tomorrow].includes(data.request_day) || typeof data.is_extra !== 'boolean') s.bad.push('예약 형식');
        s.events.push(data.is_extra ? 'extra' : 'main');
        s.reservations.push({ actor, ...data });
        return s.reserve(data);
      }
      s.bad.push('허용하지 않은 경로');
      throw Error('외부 요청 차단');
    };
    try {
      await run(s, await server());
      assert.deepEqual(s.bad, []);
      let count = 0;
      for (const parts of s.logs) {
        assert.ok(parts.length === 1 && clean(String(parts[0])));
        const row = JSON.parse(parts[0]);
        assert.deepEqual(Object.keys(row).sort(), ['calls', 'in', 'kind', 'model', 'out']);
        assert.ok(Number.isSafeInteger(row.calls) && row.calls > 0);
        count += row.calls;
      }
      assert.equal(count, s.events.filter(e => e === 'model').length);
    } finally {
      process.env = original.env;
      Object.assign(globalThis, { fetch: original.fetch, console: original.console });
      Date.now = original.now;
    }
  });
}
function reply(result, code, reason) {
  assert.equal(result.code, code);
  if (reason) assert.equal(result.body.reason, reason);
}
async function status(send, mode, service = 'openai-v1') {
  const r = await send({ method: 'HEAD', actor: null });
  assert.deepEqual(r, { code: 204, headers: { 'cache-control': 'no-store', 'x-md-ai': service, 'x-md-budget': mode } });
}

scenario('공유 모드에서는 게스트 허용값이 있어도 요청 형식·동의·로그인 확인을 먼저 마친다', async (s, send) => {
  await status(send, 'shared');
  reply(await send({ method: 'GET' }), 405);
  reply(await send({ kind: 'unknown' }), 400);
  reply(await send({ kind: 'paperread', payload: { files: [] } }), 400);
  reply(await send({ consent: false }), 428, 'consent');
  reply(await send({ actor: null }), 401, 'auth');
  assert.deepEqual(s.events, []);
  for (const [login, code, reason] of [
    [() => new Response(null, { status: 401 }), 401, 'auth'],
    [() => new Response(null, { status: 503 }), 503, 'lost'],
    [() => Response.json({}), 503, 'lost'],
    [() => { throw Error('STORE_PRIVATE'); }, 503, 'lost']
  ]) {
    s.login = login;
    reply(await send(), code, reason);
  }
  process.env.OPENAI_API_KEY = '';
  await status(send, 'shared', 'off');
  reply(await send(), 503, 'off');
  assert.deepEqual(s.events, Array(4).fill('login'));
});
scenario('로그인 확인이 끝나기 전에는 예약하지 않으며 거절된 요청을 다시 보내지 않는다', async (s, send) => {
  const gate = Promise.withResolvers();
  s.login = () => gate.promise;
  const waiting = send();
  await wait();
  assert.deepEqual(s.events, ['login']);
  gate.resolve(new Response(null, { status: 401 }));
  reply(await waiting, 401, 'auth');
  assert.deepEqual(s.events, ['login']);
});
scenario('계정 확인 뒤 예약하고 같은 답을 재사용할 때는 새 예약을 하지 않는다', async (s, send) => {
  s.expected = question;
  reply(await send(), 200);
  assert.equal((await send()).body.cached, true);
  s.login = () => new Response(null, { status: 401 });
  reply(await send(), 401, 'auth');
  s.login = () => Response.json(true);
  reply(await send({ actor: 1 }), 200);
  assert.deepEqual(s.events, ['login', 'main', 'model', 'login', 'login', 'login', 'main', 'model']);
  assert.deepEqual(s.reservations.map(r => r.actor), [0, 1]);
});
scenario('학원 요청은 호출과 캐시 사용 전에 소속을 확인한다', async (s, send) => {
  const tag = { kind: 'qtag', payload: { qs: [{ n: 1, t: question }] } };
  s.member = true;
  s.answer = () => ok('1|이차방정식');
  reply(await send(tag), 200);
  s.member = false;
  reply(await send(tag), 403, 'academy');
  assert.deepEqual(s.events, ['login', 'member', 'main', 'model', 'login', 'member']);
});
scenario('문제지 판독도 파일과 계정 정보를 예약 본문이나 집계에 넣지 않는다', async (s, send) => {
  const paper = { kind: 'paperread', payload: { subject: '수학', startPage: 1, totalPages: 1,
    files: [{ mime: 'image/jpeg', data: image, name: 'DROP_FILE' }] } };
  s.expected = image;
  s.answer = () => ok({ questions: [{ n: 1, page: 1, prompt: '2 + 3은?', answer: '5', choices: [],
    concept: '덧셈', uncertain: false }], truncated: false });
  reply(await send(paper), 200);
  reply(await send(paper), 200);
  assert.deepEqual(s.events, ['login', 'main', 'model', 'login', 'main', 'model']);
});
scenario('한도·오류·형식이 다른 응답은 예약을 반복하거나 모델에 보내지 않는다', async (s, send) => {
  const cases = [
    [() => Response.json('all'), 429, 'all'], [() => Response.json('fail'), 429, 'fail'],
    [() => { throw Error('STORE_PRIVATE'); }], [() => { throw new DOMException('STORE_PRIVATE', 'TimeoutError'); }],
    [() => Response.json('ok', { status: 503 })], [() => new Response(null, { status: 204 })],
    [() => new Response('STORE_PRIVATE')], ...[null, false, 1, 'OK', '', 'lost', ['ok'], { status: 'ok' }].map(x => [() => Response.json(x)])
  ];
  for (const [reserve, code = 503, reason = 'lost'] of cases) {
    s.reserve = reserve;
    reply(await send(), code, reason);
  }
  assert.deepEqual(s.events, cases.flatMap(() => ['login', 'main']));
});
scenario('남은 시간이 부족할 때 예약 전후 모두 멈춘다', async (s, send) => {
  s.login = () => { s.now += 26900; return Response.json(false); };
  reply(await send(), 503, 'lost');
  assert.deepEqual(s.events, ['login']);
  s.login = () => Response.json(false);
  s.reserve = () => { s.now += 27100; return Response.json('ok'); };
  reply(await send(), 503, 'lost');
  assert.deepEqual(s.events, ['login', 'login', 'main']);
});
scenario('예약을 기다리는 동안 생성하지 않고 한국 자정을 넘긴 이전 예약을 되돌려 쓰지 않는다', async (s, send) => {
  const pending = Promise.withResolvers();
  s.now = midnight;
  s.reserve = row => row.request_day === day ? pending.promise : Response.json('ok');
  const previous = send();
  await wait();
  assert.deepEqual(s.events, ['login', 'main']);
  s.now += 200;
  reply(await send({ payload: { question: '다음 날' } }), 200);
  pending.resolve(Response.json('ok'));
  reply(await previous, 503, 'lost');
  reply(await send(), 429, 'all');
  assert.deepEqual(s.reservations.map(r => r.request_day), [day, tomorrow]);
  assert.deepEqual(s.events, ['login', 'main', 'login', 'main', 'model', 'login']);
}, { AI_DAILY_CAP: '1' });
scenario('모의 서버 8개가 공통 잔여 1회를 신청하면 모의 공급자 호출은 한 번이다', async (s, first) => {
  const pool = [first, ...await Promise.all(Array.from({ length: 7 }, server))];
  const gate = Promise.withResolvers(), grants = ['ok'];
  s.reserve = async () => { await gate.promise; return Response.json(grants.pop() ?? 'all'); };
  const responses = pool.map((send, i) => send({ actor: i % 2 }));
  await wait();
  assert.equal(s.reservations.length, pool.length);
  assert.equal(s.events.includes('model'), false);
  gate.resolve();
  const results = await Promise.all(responses);
  assert.equal(results.filter(r => r.code === 200).length, 1);
  assert.equal(results.filter(r => r.code === 429 && r.body.reason === 'all').length, pool.length - 1);
  assert.equal(s.events.filter(x => x === 'model').length, 1);
  assert.equal(s.reservations.length, pool.length);
}, { AI_DAILY_CAP: '1' });

const practice = { kind: 'similar', payload: { subject: '수학', q: 8, unit: '제곱', answer: '4', short: true } };
const sample = () => ok('x^2=144를 만족하는 자연수 x는?\n---\n12의 제곱은 144입니다.\n검산: 12\n정답: 12');
const checked = (value = '12') => ok({ items: [{ n: 1, work: '제곱을 확인했습니다.', right: [], value, fit: true, leak: false }], typos: [] });
scenario('추가 검산은 별도로 예약하고 승인 뒤에만 호출한다', async (s, send) => {
  const gate = Promise.withResolvers();
  s.reserve = x => x.is_extra ? gate.promise : Response.json('ok');
  s.answer = () => s.reservations.length === 1 ? sample() : checked();
  const pending = send(practice);
  await wait();
  assert.deepEqual(s.events, ['login', 'main', 'model', 'extra']);
  gate.resolve(Response.json('ok'));
  const result = await pending;
  reply(result, 200);
  assert.equal(result.body.check, undefined);
  assert.match(result.headers['x-ai'], /calls=2 .*check=1\/1/);
  assert.deepEqual(s.events, ['login', 'main', 'model', 'extra', 'model']);
  assert.deepEqual(s.reservations.map(r => r.is_extra), [false, true]);
});
scenario('재검산과 다시 만든 문제도 공급자 호출마다 별도 몫을 쓴다', async (s, send) => {
  const left = [sample, () => checked('13'), sample, checked];
  s.answer = () => left.shift()();
  const result = await send(practice);
  reply(result, 200);
  assert.equal(result.body.check, undefined);
  assert.equal(left.length, 0);
  assert.deepEqual(s.events, ['login', 'main', 'model', 'extra', 'model', 'extra', 'model', 'extra', 'model']);
});
scenario('추가 예약이 지연되거나 실패하면 기존 응답에 미검산 표시만 붙인다', async (s, send) => {
  s.answer = sample;
  for (const deny of [() => Response.json('all'), () => Response.json('fail'), () => Response.json(null),
    () => { throw Error('STORE_PRIVATE'); },
    () => { s.now += 200; return Response.json('ok'); }]) {
    s.now = midnight;
    s.reserve = x => x.is_extra ? deny() : Response.json('ok');
    const start = s.events.length, result = await send(practice);
    reply(result, 200);
    assert.equal(result.body.check, 'unchecked');
    assert.deepEqual(s.events.slice(start), ['login', 'main', 'model', 'extra']);
  }
});
scenario('공급자 장애나 시간 초과 뒤에 자동으로 다시 예약하지 않는다', async (s, send) => {
  for (const [status, expected] of [[429, 429], [503, 502], [0, 502]]) {
    s.answer = () => {
      if (!status) throw new DOMException('STORE_PRIVATE', 'TimeoutError');
      return Response.json({ error: { message: 'STORE_PRIVATE' } }, { status });
    };
    const start = s.events.length;
    reply(await send(), expected);
    assert.deepEqual(s.events.slice(start), ['login', 'main', 'model']);
  }
});
scenario('계정 설정이 없으면 공유 모드를 임의로 단독 모드로 바꾸지 않는다', async (s, send) => {
  await status(send, 'shared', 'off');
  reply(await send(), 401, 'auth');
  assert.deepEqual(s.events, []);
}, { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' });
scenario('공유 설정이 꺼진 로그인 버전은 한도 DB를 호출하지 않는다', async (s, send) => {
  await status(send, 'instance');
  reply(await send({ actor: null }), 401, 'auth');
  reply(await send(), 200);
  assert.deepEqual(s.events, ['login', 'model']);
}, { AI_SHARED_BUDGET: '0', AI_ALLOW_GUEST: undefined });
scenario('공유 설정이 없는 로컬 모드는 기존 게스트·캐시·인스턴스 한도를 유지한다', async (s, send) => {
  await status(send, 'instance');
  reply(await send({ actor: null }), 200);
  assert.equal((await send({ actor: null })).body.cached, true);
  reply(await send({ actor: null, payload: { question: '다른 질문' } }), 429, 'all');
  assert.deepEqual(s.events, ['model']);
}, { AI_SHARED_BUDGET: undefined, AI_DAILY_CAP: '1', SUPABASE_URL: '', SUPABASE_ANON_KEY: '' });
