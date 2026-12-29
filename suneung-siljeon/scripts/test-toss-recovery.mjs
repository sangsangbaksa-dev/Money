// 모의 전송 중 응답 유실·충돌·저장 실패·동시 콜백이 발생해도 권한이 중복되거나 되살아나지 않아야 한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRehearsal } from '../payment/toss/rehearsal.mjs';
import { createMemoryStore, createReplayTransport, example } from '../payment/toss/sandbox.mjs';

const ok = body => ({ status: 200, body });
const { owner, offer, order, callback, paid, canceled } = example();
const { orderId } = order;
const now = () => Date.parse(canceled.cancels[0].canceledAt);
const lookup = { method: 'GET', path: '/v1/payments/' + callback.paymentKey };

function setup(steps, store = createMemoryStore()) {
  const transport = createReplayTransport(steps);
  const create = () => createRehearsal({ store, transport, offer, now: () => time.value, timeoutMs: 8 });
  const time = { value: Date.parse(paid.approvedAt) };
  return { a: create(), b: create(), create, calls: transport.requests, time };
}

test('같은 저장소를 쓰는 두 인스턴스의 동시 주문·승인·취소가 한 번만 기록된다', async () => {
  const { a, b, calls, time } = setup([ok(paid), ok(canceled)]);
  const offers = await Promise.allSettled([a.issue(owner, order), b.issue(owner, order)]);
  assert.deepEqual(offers.map(o => o.status), ['fulfilled', 'rejected']);
  assert.match(offers[1].reason.message, /ORDER_EXISTS/);
  const workers = Array.from({ length: 32 }, (_, i) => i % 2 ? a : b);
  const responses = await Promise.all(workers.map(w => w.confirm(owner, callback)));
  assert.equal(responses[0].status, 'PAID');
  for (const r of responses.slice(1)) assert.equal(r.active, false);
  assert.equal(calls().length, 1);
  assert.equal((await b.status(owner, orderId)).active, true);
  time.value = now();
  const refunds = await Promise.all(workers.map(w => w.cancel(owner, orderId)));
  assert.ok(refunds.every(r => !r.active));
  assert.equal((await a.status(owner, orderId)).status, 'CANCELED');
  assert.equal(calls().length, 2);
});

test('전송 전에 멱등키를 확정하고 응답 원문은 저장하지 않는다', async () => {
  const memory = createMemoryStore(), commits = [];
  const store = {
    transaction(id, update) {
      return memory.transaction(id, (row, save) => update(row, changed => {
        commits.push({ callsBefore: calls().length, row: structuredClone(changed) });
        save(changed);
      }));
    }
  };
  const { a, b, calls, time } = setup([ok({ ...paid, extra: 'OMIT_ME' }), ok(canceled)], store);
  await a.issue(owner, order);
  const state = await b.confirm(owner, callback);
  time.value = now();
  await a.cancel(owner, orderId);
  assert.deepEqual(commits.map(c => [c.row.status, c.callsBefore]), [
    ['READY', 0], ['CONFIRMING', 0], ['PAID', 1], ['CANCELING', 1], ['CANCELED', 2]
  ]);
  assert.equal(commits[1].row.confirmKey, calls()[0].headers['Idempotency-Key']);
  assert.equal(commits[3].row.cancelKey, calls()[1].headers['Idempotency-Key']);
  assert.doesNotMatch(JSON.stringify(commits), /OMIT_ME/);
  assert.doesNotMatch(JSON.stringify(state), /OMIT_ME|SIM_PAY|SIM_BUYER|SIM_ACADEMY|confirmKey/);
});

test('서로 다른 주문에서 같은 결제를 동시에 가져갈 수 없다', async () => {
  const { a, b, calls } = setup([ok(paid)]);
  const second = 'SIM_ORDER_2';
  await a.issue(owner, order);
  await b.issue(owner, { ...order, orderId: second });
  const [first, next] = await Promise.allSettled([
    a.confirm(owner, callback), b.confirm(owner, { ...callback, orderId: second })
  ]);
  assert.equal(first.value.active, true);
  assert.match(next.reason.message, /PAYMENT_ALREADY_BOUND/);
  assert.equal((await b.status(owner, second)).status, 'READY');
  assert.equal(calls().length, 1);
});

test('시간 초과·연결 끊김·409·서버 오류 뒤에는 같은 결제를 GET으로만 확인한다', async () => {
  for (const failure of ['timeout', 'disconnect', { status: 409, body: { code: 'IDEMPOTENT_REQUEST_PROCESSING' } },
    { status: 500, body: paid }, { status: 400, body: { code: 'UNKNOWN' } }]) {
    const { a, b, calls } = setup([failure, ok(paid)]);
    await a.issue(owner, order);
    const first = await a.confirm(owner, callback);
    assert.equal(first.active, true);
    assert.deepEqual(await b.confirm(owner, callback), first);
    assert.equal(calls().length, 2);
    assert.deepEqual(calls()[1], lookup);
  }
});

test('첫 조회도 실패하면 이용권을 보류하고 재시작 뒤 조회로 원래 승인 시각을 복구한다', async () => {
  const { a, b, calls, create, time } = setup(['timeout', 'timeout', ok(paid)]);
  await a.issue(owner, order);
  const waiting = await a.confirm(owner, callback);
  assert.equal(waiting.active, false);
  assert.equal(waiting.status, 'CONFIRMING');
  assert.deepEqual(await b.confirm(owner, callback), waiting);
  await assert.rejects(b.confirm(owner, { ...callback, paymentKey: 'SIM_PAY_2' }), /PAYMENT_MISMATCH/);
  await assert.rejects(b.cancel(owner, orderId), /NOT_PAID/);
  time.value = now();
  const restored = await create().reconcile(owner, orderId);
  assert.equal(restored.active, true);
  assert.equal(restored.startsAt, Date.parse(paid.approvedAt));
  assert.deepEqual(calls().slice(1), [lookup, lookup]);
});

test('불확실한 승인 뒤 미승인·잘못된 조회 응답으로 권한을 주지 않는다', async () => {
  for (const reply of [ok(null), ok({ ...paid, totalAmount: 1 }), ok({ ...paid, orderId: 'SIM_ORDER_9' }),
    ok({ ...paid, status: 'IN_PROGRESS' }), { status: 404, body: paid }, { status: 500, body: paid }]) {
    const { a, calls } = setup(['disconnect', reply]);
    await a.issue(owner, order);
    assert.equal((await a.confirm(owner, callback)).active, false);
    assert.equal((await a.status(owner, orderId)).active, false);
    assert.deepEqual(calls().slice(1), [lookup]);
  }
});

test('취소 요청부터 즉시 보류하며 이전 승인 응답으로 복원하지 않는다', async () => {
  const { a, b, calls, time } = setup([ok(paid), 'timeout', ok(paid), ok(canceled)]);
  await a.issue(owner, order);
  assert.equal((await a.confirm(owner, callback)).active, true);
  time.value = now();
  const request = a.cancel(owner, orderId);
  assert.equal((await b.status(owner, orderId)).active, false);
  assert.equal((await request).status, 'CANCELING');
  assert.equal((await b.confirm(owner, callback)).active, false);
  assert.equal((await a.cancel(owner, orderId)).status, 'CANCELING');
  assert.equal((await b.reconcile(owner, orderId)).status, 'CANCELED');
  assert.equal((await a.confirm(owner, callback)).status, 'CANCELED');
  assert.deepEqual(calls().slice(2), [lookup, lookup]);
});

test('전액 취소 응답이 유실되어도 검증된 조회 한 번으로 취소를 확정한다', async () => {
  const { a, calls, time } = setup([ok(paid), 'disconnect', ok(canceled)]);
  await a.issue(owner, order);
  await a.confirm(owner, callback);
  time.value = now();
  const canceledState = await a.cancel(owner, orderId);
  assert.equal(canceledState.status, 'CANCELED');
  assert.equal(canceledState.active, false);
  assert.deepEqual(calls().slice(2), [lookup]);
});

test('먼저 도착한 취소 결과를 뒤늦은 승인 결과가 덮어쓰지 않는다', async () => {
  const { a, b, calls, time } = setup(['timeout', ok(canceled), ok(paid)]);
  await a.issue(owner, order);
  const late = a.confirm(owner, callback);
  assert.equal((await b.status(owner, orderId)).status, 'CONFIRMING');
  time.value = now();
  assert.equal((await b.reconcile(owner, orderId)).status, 'CANCELED');
  assert.equal((await late).status, 'CANCELED');
  assert.equal((await b.status(owner, orderId)).active, false);
  assert.deepEqual(calls().slice(1), [lookup, lookup]);
});

test('승인 이후 별도 취소가 확인되면 복구 조회가 권한을 닫는다', async () => {
  const { a, b, calls, time } = setup([ok(paid), 'disconnect', ok(canceled)]);
  await a.issue(owner, order);
  await a.confirm(owner, callback);
  time.value = now();
  const unknown = await b.reconcile(owner, orderId);
  assert.equal(unknown.status, 'VERIFYING');
  assert.equal(unknown.active, false);
  assert.equal((await a.reconcile(owner, orderId)).status, 'CANCELED');
  assert.deepEqual(calls().slice(1), [lookup, lookup]);
});

// 트랜잭션이 실패하면 메모리 저장소가 이전 스냅샷을 유지하는지 시험한다.
function interrupted(status) {
  const memory = createMemoryStore();
  let pending = true;
  return {
    transaction(id, update) {
      return memory.transaction(id, (row, save) => update(row, changed => {
        save(changed);
        if (pending && changed.status === status) {
          pending = false;
          throw new Error('SIMULATED_STORE_FAILURE');
        }
      }));
    }
  };
}

test('전송 의도를 저장하지 못하면 요청도 보내지 않는다', async () => {
  const { a, b, calls } = setup([ok(paid)], interrupted('CONFIRMING'));
  await a.issue(owner, order);
  await assert.rejects(a.confirm(owner, callback), /SIMULATED_STORE_FAILURE/);
  assert.equal(calls().length, 0);
  assert.equal((await b.status(owner, orderId)).status, 'READY');
  assert.equal((await b.confirm(owner, callback)).active, true);
  assert.equal(calls().length, 1);
});

test('승인 결과 저장에 실패하면 권한을 보류하고 조회로만 복구한다', async () => {
  const { a, b, calls } = setup([ok(paid), ok(paid)], interrupted('PAID'));
  await a.issue(owner, order);
  await assert.rejects(a.confirm(owner, callback), /SIMULATED_STORE_FAILURE/);
  assert.equal((await b.status(owner, orderId)).active, false);
  assert.equal((await b.confirm(owner, callback)).status, 'CONFIRMING');
  assert.equal((await b.reconcile(owner, orderId)).active, true);
  assert.deepEqual(calls().slice(1), [lookup]);
});

test('취소 결과 저장 실패 뒤 재시작해도 미확정 권한을 열지 않는다', async () => {
  const { a, create, calls, time } = setup([ok(paid), ok(canceled), ok(canceled)], interrupted('CANCELED'));
  await a.issue(owner, order);
  await a.confirm(owner, callback);
  time.value = now();
  await assert.rejects(a.cancel(owner, orderId), /SIMULATED_STORE_FAILURE/);
  const b = create();
  assert.equal((await b.status(owner, orderId)).active, false);
  assert.equal((await b.cancel(owner, orderId)).status, 'CANCELING');
  assert.equal((await b.reconcile(owner, orderId)).status, 'CANCELED');
  assert.deepEqual(calls().slice(2), [lookup]);
});
