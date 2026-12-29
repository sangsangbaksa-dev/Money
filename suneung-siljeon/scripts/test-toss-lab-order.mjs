// 결제창 복귀부터 전액 취소까지 실제 주문 모듈과 서버 어댑터를 메모리에서만 연결한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Buffer } from 'node:buffer';

const original = globalThis.fetch;
let unexpected = 0;
globalThis.fetch = async () => { unexpected++; throw new Error('OFFLINE_ONLY'); };
test.after(() => { globalThis.fetch = original; assert.equal(unexpected, 0); });
const { createOrder } = await import('../payment/toss-lab/order.mjs');
const { createTestProvider } = await import('../payment/toss-lab/provider.mjs');

const origin = 'http://127.0.0.1:18000', api = 'https://api.tosspayments.com/v1/payments/';
const clientKey = ['test', 'ck', 'fixture', 'only'].join('_'), secretKey = ['test', 'sk', 'fixture', 'only'].join('_');
const mid = 'SIM_ONLY', paymentKey = 'SIM_PAY_1';
const blocked = result => assert.rejects(result, e => e.message === 'ACTION_UNAVAILABLE');

function setup(t, ...steps) {
  const calls = [], problems = [], keys = { confirm: [], cancel: [] };
  const clock = { value: Date.parse('2024-01-01T00:00:00Z'), reads: 0 };
  let orderId, amount, approvedAt;
  // 어댑터가 전송 예외를 안전한 코드로 바꾸므로 대역 내부 검증은 별도로 남겨 검사한다.
  const fetchImpl = async (url, init) => {
    const { method, headers, body } = init;
    const action = method === 'GET' && url === api + paymentKey ? 'lookup'
      : method === 'POST' && url === api + 'confirm' ? 'confirm'
      : method === 'POST' && url === api + paymentKey + '/cancel' ? 'cancel' : null;
    if (!action || init.redirect !== 'error' || !init.signal ||
        headers.Authorization !== 'Basic ' + Buffer.from(secretKey + ':').toString('base64')) {
      problems.push('request');
      throw new Error('OFFLINE_ONLY');
    }
    const id = headers['Idempotency-Key'];
    if (action === 'lookup') {
      if (body !== undefined || id !== undefined) problems.push('lookup');
    } else {
      if (!id || id.length > 300) problems.push('idempotency');
      keys[action].push(id);
      const data = JSON.parse(body);
      if (action === 'confirm') {
        if (data.orderId !== orderId || data.amount !== amount || data.paymentKey !== paymentKey) problems.push('confirm');
      } else if (!data.cancelReason || Object.keys(data).length !== 1) problems.push('cancel');
    }
    calls.push(action);
    if (action === 'confirm') approvedAt = new Date(clock.value).toISOString();
    if (!steps.length) { problems.push('unexpected'); throw new Error('OFFLINE_ONLY'); }
    const step = await steps.shift();
    if (step === 'lost') throw new Error('NO_RESPONSE');
    const paid = { mId: mid, orderId, paymentKey, type: 'NORMAL', country: 'KR', currency: 'KRW', method: '카드',
      status: 'DONE', totalAmount: amount, balanceAmount: amount, approvedAt,
      lastTransactionKey: 'SIM_TX_1', cancels: null };
    const closed = { ...paid, status: 'CANCELED', balanceAmount: 0, lastTransactionKey: 'SIM_TX_2',
      cancels: [{ cancelStatus: 'DONE', cancelAmount: amount, transactionKey: 'SIM_TX_2', canceledAt: new Date(clock.value).toISOString() }] };
    if (step === 'short') closed.cancels[0].cancelAmount--;
    const reply = step === 'short' || step === 'canceled' ? closed : step === 'done' ? paid : { ...paid, ...step };
    return { status: 200, json: async () => reply };
  };
  assert.ok(typeof fetchImpl === 'function' && fetchImpl !== globalThis.fetch);
  const provider = createTestProvider({ secretKey, mid, fetchImpl });
  const order = createOrder({ provider, clientKey, now: () => { clock.reads++; return clock.value; } });
  const act = (name, token = order.read().version) => order.act(name, token, origin);
  async function open() {
    const window = await act('create');
    assert.equal(window.state, 'window');
    assert.ok(window.checkout.clientKey === clientKey);
    const { details } = window.checkout;
    const ok = new URL(details.successUrl), fail = new URL(details.failUrl);
    assert.equal(ok.origin, origin);
    assert.equal(fail.origin, origin);
    assert.equal(details.method, 'CARD');
    assert.equal(details.amount.currency, 'KRW');
    amount = window.amount;
    assert.ok(Number.isSafeInteger(amount) && amount > 0 && details.amount.value === amount);
    orderId = details.orderId;
    const query = new URLSearchParams({ orderId, paymentKey, amount: String(amount) });
    return { ok: ok.pathname, fail: fail.pathname, query, version: window.version };
  }
  t.after(() => { assert.deepEqual(problems, []); assert.equal(steps.length, 0); });
  return { ...order, act, open, calls, keys, clock, provider };
}

async function reviewed(t, ...steps) {
  const f = setup(t, ...steps);
  const back = await f.open();
  assert.equal(f.receive(back.ok, back.query), true);
  assert.equal(f.read().state, 'review');
  assert.equal(f.calls.length, 0);
  return { ...f, back };
}

test('창 복귀만으로 승인하지 않고 읽기 상태에 주문·결제 식별자를 노출하지 않는다', async t => {
  const f = await reviewed(t, 'done', 'done', 'canceled');
  assert.deepEqual(Object.keys(f.read()).sort(), ['amount', 'pending', 'state', 'store', 'version']);
  assert.equal(f.receive(f.back.ok, f.back.query), false);
  assert.equal(f.receive(f.back.fail, new URLSearchParams()), false);
  await blocked(f.act('confirm', f.back.version));
  for (const action of ['lookup', 'reset', 'interrupt', 'cancel', 'create']) await blocked(f.act(action));
  assert.equal((await f.act('confirm')).state, 'done');
  await blocked(f.act('confirm'));
  await blocked(f.act('reset'));
  assert.equal((await f.act('cancel')).state, 'canceled');
  await blocked(f.act('cancel'));
  assert.deepEqual(f.calls, ['confirm', 'lookup', 'cancel']);
  assert.ok(f.keys.confirm[0] !== f.keys.cancel[0]);
  assert.equal((await f.act('reset')).state, 'start');
  assert.equal(f.receive(f.back.ok, f.back.query), false);
});

test('복귀 주소의 주문번호·금액·결제 식별자는 빠짐없이 한 번씩 일치해야 한다', async t => {
  const f = setup(t);
  for (const key of ['orderId', 'amount', 'paymentKey']) {
    for (const edit of ['missing', 'duplicate', 'wrong']) {
      const back = await f.open(), q = back.query;
      if (edit === 'missing') q.delete(key);
      if (edit === 'duplicate') q.append(key, q.get(key));
      if (edit === 'wrong') q.set(key, key === 'paymentKey' ? 'bad key' : '0' + q.get(key));
      assert.equal(f.receive(back.ok, q), false);
      assert.equal(f.read().state, 'invalid');
      await blocked(f.act('confirm'));
      await f.act('reset');
    }
  }
  for (const raw of ['.', '..', '', 'x'.repeat(201)]) {
    const back = await f.open();
    back.query.set('paymentKey', raw);
    assert.equal(f.receive(back.ok, back.query), false);
    assert.equal((await f.act('reset')).state, 'start');
  }
  assert.equal(f.calls.length, 0);
});

test('다른 주문의 복귀·실패·중지와 재시작 전 창을 구별한다', async t => {
  const f = setup(t), old = await f.open();
  await blocked(f.act('confirm'));
  await blocked(f.act('create'));
  assert.equal(f.receive(old.fail, new URLSearchParams()), true);
  assert.equal(f.read().state, 'stopped');
  await f.act('reset');
  const fresh = await f.open();
  assert.ok(old.ok !== fresh.ok && old.query.get('orderId') !== fresh.query.get('orderId'));
  assert.equal(f.receive(old.ok, old.query), false);
  assert.equal(f.receive(old.fail, old.query), false);
  await blocked(f.act('stop', old.version));
  assert.equal(f.read().state, 'window');
  await f.act('stop');
  assert.equal(f.receive(fresh.ok, fresh.query), false);
  assert.equal(f.calls.length, 0);
});

test('인증·승인 시각을 한 번씩 읽고 9분 경계·역행·잘못된 시각·중지 시에는 전송하지 않는다', async t => {
  const start = Date.parse('2024-01-01T00:00:00Z'), end = start + 9 * 60_000;
  const bad = [NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, start + 0.5, null, String(start)];
  for (const [received, at, valid = false] of [[start, end - 1, true], [start, end], [start, end + 1],
    [start, start - 1], ...bad.flatMap(v => [[v, start], [start, v]])]) {
    const f = setup(t, ...(valid ? ['done'] : [])), back = await f.open();
    f.clock.value = received;
    assert.equal(f.receive(back.ok, back.query), true);
    assert.equal(f.clock.reads, 1);
    f.clock.value = at;
    assert.equal((await f.act('confirm')).state, valid ? 'done' : 'stopped');
    assert.equal(f.clock.reads, 2);
    assert.equal(f.calls.length, valid ? 1 : 0);
  }
  const stopped = await reviewed(t);
  assert.equal((await stopped.act('stop')).state, 'stopped');
  await blocked(stopped.act('confirm'));
});

async function checkPending(t, action) {
  const gate = Promise.withResolvers(), cancel = action === 'cancel';
  const f = cancel ? await reviewed(t, 'done', gate.promise, 'canceled') : await reviewed(t, gate.promise);
  if (cancel) await f.act('confirm');
  const version = f.read().version;
  const first = f.act(action, version);
  try {
    assert.equal(f.read().pending, true);
    assert.equal(f.receive(f.back.ok, f.back.query), false);
    await blocked(f.act(action, version));
    for (const next of ['confirm', 'cancel', 'lookup', 'reset', 'stop']) await blocked(f.act(next));
    assert.deepEqual(f.calls, cancel ? ['confirm', 'lookup'] : ['confirm']);
  } finally { gate.resolve('done'); }
  assert.equal((await first).state, cancel ? 'canceled' : 'done');
  assert.equal(f.read().pending, false);
  await blocked(f.act(action, version));
  assert.deepEqual(f.calls, cancel ? ['confirm', 'lookup', 'cancel'] : ['confirm']);
}

test('승인 중 재클릭과 중복 복귀가 추가 전송을 만들지 않는다', t => checkPending(t, 'confirm'));
test('취소 전 조회가 진행 중일 때 두 번째 취소와 조회를 막는다', t => checkPending(t, 'cancel'));

test('승인 응답 유실이나 잔액 불일치는 같은 주문 조회로만 복구한다', async t => {
  for (const step of ['lost', { balanceAmount: 0 }, { totalAmount: 1 }, { mId: 'OTHER' }]) {
    const f = await reviewed(t, step, { status: 'IN_PROGRESS' }, 'done');
    assert.equal((await f.act('confirm')).state, 'checkConfirm');
    for (const action of ['confirm', 'cancel', 'create', 'reset', 'stop']) await blocked(f.act(action));
    const version = f.read().version;
    assert.equal((await f.act('lookup')).state, 'checkConfirm');
    await blocked(f.act('lookup', version));
    assert.equal((await f.act('lookup')).state, 'done');
    assert.deepEqual(f.calls, ['confirm', 'lookup', 'lookup']);
  }
});

test('승인 직후 응답을 잃고 취소 완료가 조회되면 다시 승인하거나 취소하지 않는다', async t => {
  const f = await reviewed(t, 'lost', 'canceled');
  assert.equal((await f.act('confirm')).state, 'checkConfirm');
  assert.equal((await f.act('lookup')).state, 'canceled');
  await blocked(f.act('confirm'));
  await blocked(f.act('cancel'));
  assert.deepEqual(f.calls, ['confirm', 'lookup']);
});

test('전액 취소 전 조회에서 부분 취소를 보면 추가 취소 요청을 보내지 않는다', async t => {
  const f = await reviewed(t, 'done', { status: 'PARTIAL_CANCELED', balanceAmount: 1 }, 'canceled');
  await f.act('confirm');
  assert.equal((await f.act('cancel')).state, 'checkCancel');
  await blocked(f.act('cancel'));
  assert.equal((await f.act('lookup')).state, 'canceled');
  assert.deepEqual(f.calls, ['confirm', 'lookup', 'lookup']);
});

test('이미 취소됐거나 취소 직후 응답이 끊겨도 같은 취소를 두 번 보내지 않는다', async t => {
  const prior = await reviewed(t, 'done', 'canceled');
  await prior.act('confirm');
  assert.equal((await prior.act('cancel')).state, 'canceled');
  assert.deepEqual(prior.calls, ['confirm', 'lookup']);

  const f = await reviewed(t, 'done', 'done', 'lost', 'canceled');
  await f.act('confirm');
  assert.equal((await f.act('cancel')).state, 'checkCancel');
  await blocked(f.act('cancel'));
  assert.equal((await f.act('lookup')).state, 'canceled');
  assert.deepEqual(f.calls, ['confirm', 'lookup', 'cancel', 'lookup']);
});

test('취소 후 아직 전액 남았다는 조회가 있어야 같은 멱등키로 재취소한다', async t => {
  const f = await reviewed(t, 'done', 'done', { status: 'PARTIAL_CANCELED' }, 'lost', 'done', 'done', 'canceled');
  await f.act('confirm');
  assert.equal((await f.act('cancel')).state, 'checkCancel');
  assert.equal((await f.act('lookup')).state, 'checkCancel');
  await blocked(f.act('cancel'));
  assert.equal((await f.act('lookup')).state, 'retryCancel');
  const version = f.read().version;
  assert.equal((await f.act('cancel')).state, 'canceled');
  await blocked(f.act('cancel', version));
  assert.equal(f.keys.cancel.length, 2);
  assert.ok(f.keys.cancel[0] === f.keys.cancel[1] && f.keys.cancel[0] !== f.keys.confirm[0]);
  assert.deepEqual(f.calls, ['confirm', 'lookup', 'cancel', 'lookup', 'lookup', 'lookup', 'cancel']);
});

test('취소 완료 표시와 0원 잔액이 있어도 전액 취소 증빙이 부족하면 확인을 유지한다', async t => {
  const f = await reviewed(t, 'done', 'done', 'short', 'short', 'canceled');
  await f.act('confirm');
  assert.equal((await f.act('cancel')).state, 'checkCancel');
  assert.equal((await f.act('lookup')).state, 'checkCancel');
  await blocked(f.act('cancel'));
  assert.equal((await f.act('lookup')).state, 'canceled');
  assert.equal(f.keys.cancel.length, 1);
});

test('서버 재시작을 모의한 새 인스턴스는 이전 주문을 조회·복구할 수 없다', async t => {
  const first = await reviewed(t, 'lost');
  const waiting = await first.act('confirm');
  const second = createOrder({ provider: first.provider, clientKey });
  assert.equal(second.read().state, 'start');
  assert.equal(second.receive(first.back.ok, first.back.query), false);
  await blocked(second.act('lookup', waiting.version, origin));
  await blocked(second.act('lookup', second.read().version, origin));
  await blocked(second.act('confirm', second.read().version, origin));
  assert.deepEqual(first.calls, ['confirm']);
});

test('결제창과 제공자 설정이 한쪽만 있으면 주문을 시작하지 않는다', t => {
  const { provider } = setup(t);
  for (const options of [{ provider }, { clientKey }, { provider, clientKey: 'invalid' }]) {
    assert.throws(() => createOrder(options), /ACTION_UNAVAILABLE/);
  }
});

test('상점 미설정 모의 경로에서는 인증창과 제공자 없이 중단 후 조회를 연습한다', async () => {
  const local = createOrder();
  const act = name => local.act(name, local.read().version, origin);
  assert.equal(local.read().store, false);
  const result = await act('create');
  assert.equal(result.state, 'review');
  assert.ok(!Object.hasOwn(result, 'checkout'));
  assert.equal((await act('interrupt')).state, 'checkConfirm');
  assert.equal((await act('lookup')).state, 'done');
  assert.equal((await act('cancel')).state, 'canceled');
});
