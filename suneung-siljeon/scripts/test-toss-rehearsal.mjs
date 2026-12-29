// 네트워크나 앱 계정 없이 합성 승인과 취소의 입력·응답 경계를 확인한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRehearsal } from '../payment/toss/rehearsal.mjs';
import { createMemoryStore, createReplayTransport, example } from '../payment/toss/sandbox.mjs';

const ok = body => ({ status: 200, body });
const { owner, offer, order, callback, paid, canceled } = example();
const { orderId } = order;
const start = Date.parse(paid.approvedAt), stop = Date.parse(canceled.cancels[0].canceledAt);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function setup(...steps) {
  const transport = createReplayTransport(steps), store = createMemoryStore();
  const time = { value: start };
  const config = { store, transport, offer, now: () => time.value };
  return { trial: createRehearsal(config), transport, time, config };
}

async function opened(...steps) {
  const run = setup(...steps);
  const ready = await run.trial.issue(owner, order);
  assert.deepEqual(ready, { simulation: true, orderId, status: 'READY', active: false, startsAt: null, endsAt: null });
  return run;
}

test('인증키·주소·임의 전송 함수·실행 코드가 들어 있는 설정은 받지 않는다', () => {
  const { config } = setup();
  let sent = 0;
  const send = () => { sent++; };
  for (const extra of [{ secretKey: 'blocked' }, { endpoint: 'blocked' }, { live: true },
    { transport: send }, { transport: { send } }, { transport: { ...config.transport } }]) {
    assert.throws(() => createRehearsal({ ...config, ...extra }), /OFFLINE_ONLY/);
  }
  assert.throws(() => createReplayTransport([send]), /FIXTURES_ONLY/);
  assert.throws(() => createReplayTransport([{ ...ok(paid), headers: {} }]), /FIXTURES_ONLY/);
  assert.throws(() => createReplayTransport([{ status: 200, body: send }]));
  assert.equal(sent, 0);
});

test('원화 양의 정수와 양의 정수 일수로 이뤄진 상품만 허용한다', () => {
  const { config } = setup();
  for (const patch of [{ currency: 'USD' }, { offerId: 'external' }, { amount: '123' },
    { amount: 0 }, { amount: -1 }, { amount: 1.1 }, { amount: Infinity }, { amount: Number.MAX_SAFE_INTEGER + 1 },
    { days: 0 }, { days: -1 }, { days: 0.5 }, { days: Number.MAX_SAFE_INTEGER }, { key: 'blocked' }]) {
    assert.throws(() => createRehearsal({ ...config, offer: { ...offer, ...patch } }), /INVALID_OFFER/);
  }
});

test('서버가 확인한 담당자·학원·상품·금액·기간과 주문이 일치해야 한다', async () => {
  const { trial, transport } = setup();
  for (const patch of [{ buyerId: 'SIM_BUYER_2' }, { academyId: 'SIM_ACADEMY_2' }, { offerId: 'SIM_TERM_2' },
    { amount: 0 }, { days: offer.days + 1 }, { currency: 'USD' }, { orderId: 'external' }, { paid: true }]) {
    await assert.rejects(trial.issue(owner, { ...order, ...patch }), /ORDER/);
  }
  await assert.rejects(trial.issue({ ...owner, role: 'student' }, order), /NOT_OWNER/);
  await trial.issue(owner, order);
  await assert.rejects(trial.issue(owner, order), /ORDER_EXISTS/);
  await assert.rejects(trial.cancel(owner, orderId), /NOT_PAID/);
  assert.equal((await trial.reconcile(owner, orderId)).active, false);
  assert.equal(transport.requests().length, 0);
});

test('다른 구매자·학원·학생에게 조회·승인·취소·복구를 허용하지 않는다', async () => {
  const { trial, transport } = await opened(ok(paid));
  for (const patch of [{ buyerId: 'SIM_BUYER_2' }, { academyId: 'SIM_ACADEMY_2' }, { role: 'student' }]) {
    const other = { ...owner, ...patch };
    for (const action of ['status', 'confirm', 'cancel', 'reconcile']) {
      await assert.rejects(trial[action](other, action === 'confirm' ? callback : orderId), /NOT_OWNER/);
    }
  }
  await assert.rejects(trial.confirm(owner, { ...callback, orderId: 'SIM_ORDER_2' }), /NOT_OWNER/);
  assert.equal(transport.requests().length, 0);
});

test('금액을 맞추기 전에는 승인하지 않고 콜백에서 추가 권한 필드를 받지 않는다', async () => {
  const { trial, transport } = await opened(ok(paid));
  for (const amount of [0, -1, 1.5, '0123', '123.00', ' 123', '123 ', '1.23e2', null, true, [123]]) {
    await assert.rejects(trial.confirm(owner, { ...callback, amount }), /AMOUNT_MISMATCH/);
  }
  for (const patch of [{ days: 5 }, { buyerId: owner.buyerId }, { paymentKey: 'outside' },
    { paymentKey: 'SIM_PAY_1/extra' }, { orderId: 'ordinary-order' }, { status: 'DONE' }]) {
    await assert.rejects(trial.confirm(owner, { ...callback, ...patch }), /INVALID_/);
  }
  const hidden = Object.defineProperty({ ...callback }, 'paymentKey', { enumerable: false });
  await assert.rejects(trial.confirm(owner, hidden), /INVALID_CALLBACK/);
  assert.equal(transport.requests().length, 0);
  assert.equal((await trial.status(owner, orderId)).active, false);
  assert.equal((await trial.confirm(owner, { ...callback, amount: offer.amount })).active, true);
});

test('승인과 전액 취소의 경로·본문·멱등키가 정확하고 재호출로 기간이 늘지 않는다', async () => {
  const { trial, transport, time, config } = await opened(ok(paid), ok(canceled));
  const first = await trial.confirm(owner, callback);
  const end = start + offer.days * 86_400_000;
  assert.deepEqual(first, { simulation: true, orderId, status: 'PAID', active: true, startsAt: start, endsAt: end });
  time.value = stop;
  const again = createRehearsal(config);
  assert.deepEqual(await again.confirm(owner, callback), first);
  await assert.rejects(again.confirm(owner, { ...callback, paymentKey: 'SIM_PAY_2' }), /PAYMENT_MISMATCH/);
  await assert.rejects(again.confirm(owner, { ...callback, amount: 1 }), /AMOUNT_MISMATCH/);
  await assert.rejects(again.cancel(owner, { orderId, cancelAmount: 1 }), /INVALID_ORDER_ID/);
  const refund = await again.cancel(owner, orderId);
  assert.deepEqual(refund, { simulation: true, orderId, status: 'CANCELED', active: false, startsAt: null, endsAt: null });
  assert.deepEqual(await trial.cancel(owner, orderId), refund);
  assert.deepEqual(await trial.confirm(owner, callback), refund);
  assert.deepEqual(await trial.reconcile(owner, orderId), refund);
  const calls = transport.requests();
  assert.equal(calls.length, 2);
  const keys = calls.map(r => r.headers['Idempotency-Key']);
  for (const key of keys) assert.match(key, uuid);
  assert.notEqual(keys[0], keys[1]);
  const headers = key => ({ 'Content-Type': 'application/json', 'Idempotency-Key': key });
  assert.deepEqual(calls, [
    { method: 'POST', path: '/v1/payments/confirm', headers: headers(keys[0]),
      body: { paymentKey: callback.paymentKey, orderId, amount: offer.amount } },
    { method: 'POST', path: '/v1/payments/' + callback.paymentKey + '/cancel', headers: headers(keys[1]),
      body: { cancelReason: '모의 학원 이용권 전액 취소' } }
  ]);
});

test('승인 시각부터 기간 종료 직전까지 유효하며 조회 시각이나 재시작으로 연장하지 않는다', async () => {
  const { trial, config, time } = await opened(ok({ ...paid, method: '간편결제', cancels: [] }));
  time.value = start + 1_000;
  const { endsAt } = await trial.confirm(owner, callback);
  assert.equal(endsAt, start + offer.days * 86_400_000);
  const resumed = createRehearsal(config);
  for (const [at, active] of [[start - 1, false], [start, true], [endsAt - 1, true], [endsAt, false]]) {
    time.value = at;
    assert.equal((await resumed.status(owner, orderId)).active, active);
  }
  assert.equal((await resumed.confirm(owner, callback)).active, false);
  const other = createRehearsal({ ...config, offer: { ...offer, days: offer.days + 1 } });
  await assert.rejects(other.status(owner, orderId), /ORDER_MISMATCH/);
});

test('승인된 결제와 주문의 필수 항목이 하나라도 다르면 열리지 않는다', async () => {
  for (const patch of [{ paymentKey: 'SIM_PAY_2' }, { orderId: 'SIM_ORDER_2' }, { mId: 'another' },
    { type: 'BILLING' }, { currency: 'USD' }, { totalAmount: '123' }, { totalAmount: 122 },
    { balanceAmount: 0 }, { method: '가상계좌' }, { cancels: [{}] }, { cancels: undefined },
    { approvedAt: null }, { approvedAt: '2030-01-01T12:00:00' }, { approvedAt: '2030-02-30T12:00:00+09:00' },
    { approvedAt: '2030-01-01T11:59:59+09:00' }, { approvedAt: '2030-01-01T12:00:01+09:00' },
    { status: 'PARTIAL_CANCELED' }, { status: 'WAITING_FOR_DEPOSIT' }, { status: 'unknown' }]) {
    const { trial } = await opened(ok({ ...paid, ...patch }));
    const result = await trial.confirm(owner, callback);
    assert.equal(result.status, 'REVIEW', JSON.stringify(patch));
    assert.equal(result.active, false);
    assert.equal((await trial.confirm(owner, callback)).active, false);
  }
});

test('대기·만료·실패 응답은 결제 완료가 아니다', async () => {
  for (const [status, expected] of [['READY', 'CONFIRMING'], ['IN_PROGRESS', 'CONFIRMING'],
    ['EXPIRED', 'FAILED'], ['ABORTED', 'FAILED']]) {
    const { trial } = await opened(ok({ ...paid, approvedAt: null, status }));
    const result = await trial.confirm(owner, callback);
    assert.equal(result.status, expected);
    assert.equal(result.active, false);
  }
});

test('일부 취소·거래 불일치·취소일 이상은 자동 환불 완료로 확정하지 않는다', async () => {
  const changed = patch => ({ cancels: [{ ...canceled.cancels[0], ...patch }] });
  for (const patch of [{ status: 'PARTIAL_CANCELED' }, { totalAmount: 0 }, { balanceAmount: 1 },
    { lastTransactionKey: 'SIM_TX_3' }, { cancels: null }, { cancels: [] }, { cancels: [null] },
    { cancels: [...canceled.cancels, ...canceled.cancels] }, changed({ cancelAmount: 1 }),
    changed({ transactionKey: '' }), changed({ cancelStatus: 'PENDING' }), changed({ canceledAt: null }),
    changed({ canceledAt: '2030-01-01T11:59:59+09:00' }), changed({ canceledAt: '2030-01-01T12:00:31+09:00' }),
    { approvedAt: '2030-01-01T12:00:01+09:00' }]) {
    const { trial, time } = await opened(ok(paid), ok({ ...canceled, ...patch }));
    assert.equal((await trial.confirm(owner, callback)).active, true);
    time.value = stop;
    const result = await trial.cancel(owner, orderId);
    assert.equal(result.status, 'REVIEW', JSON.stringify(patch));
    assert.equal(result.active, false);
    assert.equal((await trial.confirm(owner, callback)).active, false);
  }
});
