// 합성 응답만 주입한다. 실제 자격증명, 환경 설정, 외부 통신이 필요 없다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';
// 모듈 로딩 시점부터 기본 전송을 차단한다. 테스트 대역 누락도 실제 통신으로 이어지지 않는다.
const original = globalThis.fetch;
globalThis.fetch = async () => { throw new Error('OFFLINE_ONLY'); };
test.after(() => { globalThis.fetch = original; });
const { createTestProvider } = await import('../payment/toss-lab/provider.mjs');

const api = 'https://api.tosspayments.com/v1/payments/';
const mid = 'SIM_ONLY', fake = ['test', 'sk', 'fixture', 'only'].join('_');
const lookup = { orderId: 'SIM_01', paymentKey: 'a/B?c#d%2F', amount: 123 };
const confirm = { ...lookup, idempotencyKey: 'sim-confirm' };
const cancel = { ...lookup, idempotencyKey: 'sim-cancel' };
const payment = {
  mId: mid, type: 'NORMAL', method: '카드', country: 'KR', currency: 'KRW',
  orderId: lookup.orderId, paymentKey: lookup.paymentKey, totalAmount: 123, balanceAmount: 123,
  status: 'DONE', approvedAt: '2024-02-29T12:30:00+09:00', cancels: null, lastTransactionKey: 'SIM_TX_A'
};
const reversal = { transactionKey: 'SIM_TX_B', cancelAmount: 123, refundableAmount: 0,
  cancelStatus: 'DONE', canceledAt: '2024-02-29T03:30:01Z' };
const canceled = { ...payment, status: 'CANCELED', balanceAmount: 0, cancels: [reversal], lastTransactionKey: 'SIM_TX_B' };
const done = { status: 'DONE', amount: 123 }, closed = { status: 'CANCELED', amount: 123 };
const ok = body => ({ status: 200, json: async () => body });
const make = fetchImpl => createTestProvider({ secretKey: fake, mid, fetchImpl });
const error = code => e => e instanceof Error && e.message === code && e.code === code &&
  !Object.hasOwn(e, 'cause') && Object.keys(e).join() === 'code';

function replay(...responses) {
  const calls = [];
  const provider = make(async (url, options) => {
    const { method, headers, body, redirect, signal, cache, credentials } = options;
    // 인증값은 비교한 결과만 보관한다. 실패 메시지에도 원문을 넣지 않는다.
    const auth = headers.Authorization === 'Basic ' + Buffer.from(fake + ':').toString('base64');
    calls.push({ url, method, body: body && JSON.parse(body), auth, redirect, cache, credentials,
      id: headers['Idempotency-Key'], type: headers['Content-Type'], signal: signal instanceof AbortSignal });
    return ok(responses.shift());
  });
  return { provider, calls };
}

test('개별 연동 테스트용 설정만 받고 서버 전송 함수 외의 옵션을 거부한다', () => {
  const config = { secretKey: fake, mid, fetchImpl: async () => ok(payment) };
  const provider = createTestProvider(config);
  assert.deepEqual(Object.keys(provider), ['confirm', 'lookup', 'cancel']);
  assert.ok(Object.isFrozen(provider));
  assert.equal(JSON.stringify(provider), '{}');
  for (const secretKey of ['', null, 1, ['live', 'sk', 'fixture'].join('_'), ['test', 'ck', 'fixture'].join('_'),
    ['test', 'gsk', 'fixture'].join('_'), ['test', 'sk', ''].join('_'), fake + ':', fake + '\n', ' ' + fake]) {
    assert.throws(() => createTestProvider({ ...config, secretKey }), error('INVALID_CONFIG'));
  }
  for (const extra of [{ mid: '' }, { mid: 'a b' }, { mid: null }, { fetchImpl: null }, { fetchImpl: undefined },
    { endpoint: 'blocked' }, { headers: {} }, { timeout: 1 }]) {
    assert.throws(() => createTestProvider({ ...config, ...extra }), error('INVALID_CONFIG'));
  }
  for (const bad of [null, {}, [], Object.create(config)]) {
    assert.throws(() => createTestProvider(bad), error('INVALID_CONFIG'));
  }
});

test('전송 함수 생략 경로도 미리 대체한 fetch만 호출한다', async t => {
  let count = 0;
  t.mock.method(globalThis, 'fetch', async () => { count++; return ok(payment); });
  const provider = createTestProvider({ secretKey: fake, mid });
  assert.deepEqual(await provider.lookup(lookup), done);
  assert.equal(count, 1);
});

test('승인·조회·전액 취소의 주소, Basic 인증, 멱등키, 본문을 대조한다', async () => {
  const { provider, calls } = replay(payment, payment, payment, canceled);
  assert.deepEqual(await provider.confirm(confirm), done);
  assert.deepEqual(await provider.lookup(lookup), done);
  assert.deepEqual(await provider.cancel(cancel), closed);
  const path = api + 'a%2FB%3Fc%23d%252F';
  assert.deepEqual(calls.map(c => [c.method, c.url, c.id]), [
    ['POST', api + 'confirm', confirm.idempotencyKey], ['GET', path, undefined],
    ['GET', path, undefined], ['POST', path + '/cancel', cancel.idempotencyKey]
  ]);
  assert.deepEqual(calls[0].body, lookup);
  assert.deepEqual(calls[3].body, { cancelReason: '테스트 결제 전액 취소' });
  for (const c of calls) {
    assert.ok(c.auth && c.signal);
    assert.equal(c.redirect, 'error');
    assert.equal(c.cache, 'no-store');
    assert.equal(c.credentials, 'omit');
    assert.equal(c.type, c.method === 'GET' ? undefined : 'application/json');
    if (c.method === 'GET') assert.equal(c.body, undefined);
  }
});

test('주문·금액·결제 식별자·멱등키 검증이 실패하면 요청을 보내지 않는다', async () => {
  const { provider, calls } = replay();
  for (const bad of [{ amount: '123' }, { amount: 0 }, { amount: -1 }, { amount: 0.5 }, { amount: Infinity },
    { amount: Number.MAX_SAFE_INTEGER + 1 }, { orderId: 'short' }, { orderId: 'bad id' }, { orderId: 'a'.repeat(65) },
    { paymentKey: ' ' }, { paymentKey: '.' }, { paymentKey: '..' }, { paymentKey: 'a'.repeat(201) },
    { paymentKey: '가' }, { paymentKey: 'a\nb' }, { orderId: 'ABCDEF\n' }, { url: 'blocked' }]) {
    await assert.rejects(provider.lookup({ ...lookup, ...bad }), error('INVALID_INPUT'));
  }
  for (const idempotencyKey of [undefined, '', 'a b', 'a\r\nb', 'a'.repeat(301)]) {
    await assert.rejects(provider.confirm({ ...confirm, idempotencyKey }), error('INVALID_INPUT'));
    await assert.rejects(provider.cancel({ ...cancel, idempotencyKey }), error('INVALID_INPUT'));
  }
  await assert.rejects(provider.lookup(confirm), error('INVALID_INPUT'));
  await assert.rejects(provider.cancel({ ...cancel, cancelAmount: 1 }), error('INVALID_INPUT'));
  await assert.rejects(provider.confirm({ ...confirm, mid }), error('INVALID_INPUT'));
  assert.equal(calls.length, 0);
});

test('범위 끝의 주문번호와 결제 식별자는 모양을 해석하지 않고 그대로 비교한다', async () => {
  const input = { ...confirm, orderId: '_-='.repeat(21) + 'Z', paymentKey: 'x'.repeat(200), idempotencyKey: 'y'.repeat(300) };
  const { provider } = replay({ ...payment, orderId: input.orderId, paymentKey: input.paymentKey,
    method: '간편결제', cancels: [], extra: 'ignored' });
  assert.deepEqual(await provider.confirm(input), done);
});

test('상점·원화 금액·국가·결제 종류가 다르거나 테스트 표시와 모순되면 취소도 차단한다', async () => {
  for (const patch of [{ mId: 'other' }, { orderId: 'SIM_02' }, { paymentKey: 'other' },
    { totalAmount: 124 }, { totalAmount: '123' }, { country: 'US' }, { currency: 'USD' },
    { type: 'BILLING' }, { type: 'BRANDPAY' }, { method: '가상계좌' }, { method: '계좌이체' },
    { virtualAccount: {} }, { transfer: {} }, { isTest: false }, { testMode: false }, { livemode: true }]) {
    const { provider, calls } = replay({ ...payment, ...patch });
    await assert.rejects(provider.cancel(cancel), error('PAYMENT_MISMATCH'));
    assert.deepEqual(calls.map(c => c.method), ['GET']);
  }
});

test('승인은 완료 상태와 전액 잔액, 올바른 시각을 모두 확인한다', async () => {
  for (const patch of [canceled, { status: 'IN_PROGRESS' }, { status: 'EXPIRED' }, { status: 'ABORTED' },
    { status: 'WAITING_FOR_DEPOSIT' }, { status: 'PARTIAL_CANCELED' }, { status: 'READY', method: null }, { balanceAmount: 1 },
    { cancels: [reversal] }, { cancels: undefined }, { failure: {} }, { approvedAt: null },
    { approvedAt: '2024-02-30T12:30:00+09:00' }, { approvedAt: '2024-02-29T12:30:00' },
    { requestedAt: '2024-02-29T12:30:01+09:00' }]) {
    const { provider } = replay({ ...payment, ...patch });
    await assert.rejects(provider.confirm(confirm), error('PAYMENT_STATUS'));
  }
});

test('이미 취소된 건의 재요청은 조회 한 번으로 끝낸다', async () => {
  const { provider, calls } = replay(canceled, canceled);
  assert.deepEqual(await provider.lookup(lookup), closed);
  assert.deepEqual(await provider.cancel(cancel), closed);
  assert.deepEqual(calls.map(c => c.method), ['GET', 'GET']);
});

test('부분 취소, 서로 다른 취소 거래, 승인 전 취소는 전액 취소가 아니다', async () => {
  const changes = [{ cancelAmount: 122 }, { refundableAmount: 1 }, { transactionKey: '' },
    { transactionKey: 'SIM_TX_C' }, { cancelStatus: 'PENDING' }, { canceledAt: '2024-02-29T03:29:59Z' }];
  for (const patch of [payment, { cancels: [] }, { cancels: null }, { cancels: [reversal, reversal] },
    { balanceAmount: 1 }, { status: 'PARTIAL_CANCELED' }, ...changes.map(c => ({ cancels: [{ ...reversal, ...c }] }))]) {
    const { provider, calls } = replay(payment, { ...canceled, ...patch });
    await assert.rejects(provider.cancel(cancel), error('PAYMENT_STATUS'));
    assert.equal(calls.length, 2);
  }
  const { provider } = replay(payment, { ...canceled, totalAmount: 122 });
  await assert.rejects(provider.cancel(cancel), error('PAYMENT_MISMATCH'));
});

test('취소 직전 조회한 승인과 취소 응답의 원승인 정보가 일치해야 한다', async () => {
  for (const patch of [{ method: '간편결제' }, { approvedAt: '2024-02-29T03:29:59Z' }]) {
    const { provider } = replay(payment, { ...canceled, ...patch });
    await assert.rejects(provider.cancel(cancel), error('PAYMENT_MISMATCH'));
  }
  const sameTime = replay(payment, { ...canceled, approvedAt: '2024-02-29T03:30:00Z' });
  assert.deepEqual(await sameTime.provider.cancel(cancel), closed);
  const repeated = replay({ ...payment, lastTransactionKey: reversal.transactionKey }, canceled);
  await assert.rejects(repeated.provider.cancel(cancel), error('PAYMENT_MISMATCH'));
});

test('취소 응답이 유실되면 자동 재전송 없이 같은 거래 조회로 확인할 수 있다', async () => {
  const methods = [];
  const provider = make(async (_, init) => {
    methods.push(init.method);
    if (methods.length === 1) return ok(payment);
    if (methods.length === 2) throw new Error('fixture-disconnected');
    return ok(canceled);
  });
  await assert.rejects(provider.cancel(cancel), error('PROVIDER_NETWORK'));
  assert.deepEqual(methods, ['GET', 'POST']);
  assert.deepEqual(await provider.lookup(lookup), closed);
  assert.deepEqual(await provider.cancel(cancel), closed);
  assert.deepEqual(methods, ['GET', 'POST', 'GET', 'GET']);
});

test('작업 중 원본을 바꿔도 취소 대상을 바꾸지 않는다. 접근자 필드는 읽지 않는다', async () => {
  const { provider, calls } = replay(payment, canceled);
  const mutable = { ...cancel };
  const pending = provider.cancel(mutable);
  Object.assign(mutable, { paymentKey: 'changed', amount: 0, idempotencyKey: 'changed' });
  assert.deepEqual(await pending, closed);
  assert.equal(calls[1].id, cancel.idempotencyKey);
  assert.equal(calls[1].url, calls[0].url + '/cancel');
  let read = false;
  const invalid = { ...confirm, get amount() { read = true; return 123; } };
  await assert.rejects(provider.confirm(invalid), error('INVALID_INPUT'));
  assert.equal(read, false);
  assert.equal(calls.length, 2);
});

test('리다이렉트와 HTTP 오류 응답의 본문을 읽거나 자동 재전송하지 않는다', async () => {
  for (const [response, code] of [[{ status: 302 }, 'PROVIDER_REDIRECT'], [{ status: 200, redirected: true }, 'PROVIDER_REDIRECT'],
    [{ status: 200, url: 'unexpected' }, 'PROVIDER_REDIRECT'], ...[400, 401, 409, 429, 500, 503].map(n => [{ status: n }, 'PROVIDER_HTTP'])]) {
    let count = 0, read = false;
    const provider = make(async () => {
      count++;
      return { ...response, json() { read = true; return payment; } };
    });
    await assert.rejects(provider.confirm(confirm), error(code));
    assert.equal(count, 1);
    assert.equal(read, false);
  }
});

test('전송 예외와 응답 원문을 오류에 복사하지 않는다', async () => {
  const hidden = Object.assign(new Error('fixture-private'), { code: 'fixture-code', cause: 'private' });
  const broken = () => { throw hidden; };
  for (const [send, code] of [[broken, 'PROVIDER_NETWORK'], [async () => { throw hidden; }, 'PROVIDER_NETWORK'],
    [async () => ({ status: 200, json: broken }), 'PROVIDER_RESPONSE'], [async () => ok(null), 'PROVIDER_RESPONSE'],
    [async () => ok({ get mId() { return broken(); } }), 'PROVIDER_RESPONSE']]) {
    await assert.rejects(make(send).lookup(lookup), e => error(code)(e) &&
      !String(e.stack).includes('fixture-private') && !JSON.stringify(e).includes('private'));
  }
});

test('표준 Request와 Response에서도 요청과 성공 결과에는 필요한 필드만 남는다', async () => {
  const checks = [];
  const provider = make(async (url, init) => {
    const request = new Request(url, init);
    checks.push({
      url: request.url, redirect: request.redirect, type: request.headers.get('content-type'),
      body: await request.json(), key: request.headers.get('idempotency-key'),
      auth: request.headers.get('authorization') === 'Basic ' + Buffer.from(fake + ':').toString('base64')
    });
    return Response.json({ ...payment, extra: { ignored: true }, requestedAt: '2024-02-29T03:29:59Z' });
  });
  assert.deepEqual(await provider.confirm(confirm), done);
  assert.deepEqual(checks, [{ url: api + 'confirm', redirect: 'error', type: 'application/json',
    body: lookup, key: confirm.idempotencyKey, auth: true }]);
  const broken = make(async () => new Response('{', { status: 200 }));
  await assert.rejects(broken.lookup(lookup), error('PROVIDER_RESPONSE'));
});

test('시간 제한은 응답 헤더가 도착해도 처음부터 다시 세지 않는다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let reading;
  const started = new Promise(resolve => { reading = resolve; });
  const provider = make(async () => {
    t.mock.timers.tick(45_000);
    return { status: 200, json() { reading(); return new Promise(() => {}); } };
  });
  const testResult = assert.rejects(provider.confirm(confirm), error('PROVIDER_TIMEOUT'));
  await started;
  t.mock.timers.tick(15_000);
  await testResult;
});

test('연결과 본문 읽기에 같은 제한 시간을 적용하고 만료 시 요청을 중단한다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const phase of ['connect', 'body']) {
    let signal, enter;
    const started = new Promise(resolve => { enter = resolve; });
    const wait = () => { enter(); return new Promise(() => {}); };
    const provider = make(async (_, init) => {
      signal = init.signal;
      return phase === 'connect' ? wait() : { status: 200, json: wait };
    });
    const check = assert.rejects(provider.lookup(lookup), error('PROVIDER_TIMEOUT'));
    await started;
    t.mock.timers.tick(59_999);
    assert.equal(signal.aborted, false);
    t.mock.timers.tick(1);
    await check;
    assert.equal(signal.aborted, true);
  }
});
