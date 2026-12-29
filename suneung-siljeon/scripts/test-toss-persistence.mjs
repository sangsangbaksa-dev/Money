// node suneung-siljeon/scripts/test-toss-persistence.mjs
// 프로세스 간에 공유하는 것은 이 검사에서 만든 모의 주문 파일뿐이다.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRehearsal } from '../payment/toss/rehearsal.mjs';
import { createReplayTransport, example } from '../payment/toss/sandbox.mjs';
import { createSimulationStore } from '../payment/toss/simulation-store.mjs';

const { owner, offer, order, callback, paid, canceled } = example();
const { orderId } = order;
const other = { ...order, orderId: 'SIM_ORDER_2' };
const approvedAt = Date.parse(paid.approvedAt);
const canceledAt = Date.parse(canceled.cancels[0].canceledAt);
const read = (store, id = orderId) => store.transaction(id, row => row);
function service(store, body = paid, at = approvedAt) {
  const transport = createReplayTransport([{ status: 200, body }]);
  const api = createRehearsal({ store, transport, offer, now: () => at });
  return { api, requests: transport.requests };
}

function fixture(t) {
  const store = createSimulationStore(), { directory } = store;
  const handles = [store];
  t.after(() => {
    for (const handle of handles) handle.close();
    assert.equal(dirname(directory), resolve(tmpdir()));
    assert.match(basename(directory), /^md-toss-sim-[A-Za-z0-9]{6}$/);
    for (const name of ['orders.sqlite-journal', 'orders.sqlite']) rmSync(join(directory, name), {force:true});
    rmdirSync(directory);
  });
  return {
    store, directory,
    reopen() {
      handles.at(-1).close();
      const next = createSimulationStore(directory);
      handles.push(next);
      return next;
    }
  };
}

// save가 SQL 실행을 끝낸 직후, 아직 커밋하지 않은 시점에 장애를 일으킨다.
function interrupt(store, afterWrite) {
  return {
    transaction(id, update) {
      return store.transaction(id, (row, save) => update(row, next => {
        save(next);
        afterWrite(next.status);
      }));
    }
  };
}

async function worker(mode, directory) {
  const disk = createSimulationStore(directory);
  const cancel = mode === 'crash-cancel';
  const store = interrupt(disk, status => {
    if (mode === 'crash-confirm' && status === 'PAID') process.exit(71);
    if (cancel && status === 'CANCELED') process.exit(72);
  });
  const id = mode === 'other' ? other.orderId : orderId;
  const { api, requests } = service(store, cancel ? canceled : { ...paid, orderId: id }, cancel ? canceledAt : approvedAt);
  const start = once(process, 'message');
  process.send('ready');
  await start;
  try {
    const result = cancel ? await api.cancel(owner, id) : await api.confirm(owner, { ...callback, orderId: id });
    process.send({ status:result.status, calls:requests().map(r => r.method) });
  } catch (error) {
    if (error.message !== 'PAYMENT_ALREADY_BOUND') throw error;
    process.send({ status:error.message, calls:requests().map(r => r.method) });
  } finally { disk.close(); }
}

function parallel(directory, ...modes) {
  let ready = 0;
  const children = [];
  const env = { TEMP:tmpdir(), TMP:tmpdir(), TMPDIR:tmpdir() };
  if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
  return Promise.all(modes.map(mode => new Promise((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), ['worker', mode, directory],
      { env, execArgv:[], timeout:15000, stdio:['ignore','ignore','inherit','ipc'] });
    children.push(child);
    let output;
    child.on('message', msg => {
      if (msg !== 'ready') { output = msg; return; }
      // 모든 프로세스가 별도로 DB를 연 다음에 시작 신호를 보낸다.
      if (++ready === modes.length) for (const proc of children) proc.send('start');
    });
    child.once('error', reject);
    child.once('exit', code => resolve({ code, ...output }));
  })));
}

if (process.argv[2] === 'worker') {
  await worker(process.argv[3], process.argv[4]);
} else {
  const { test } = await import('node:test');

  await test('두 프로세스에서 같은 주문을 동시에 승인해도 모의 POST는 한 번', async t => {
    const f = fixture(t);
    await service(f.store).api.issue(owner, order);
    const results = await parallel(f.directory, 'confirm', 'confirm');
    assert.deepEqual(results.map(r => r.code), [0, 0]);
    assert.deepEqual(results.flatMap(r => r.calls), ['POST']);
    assert.ok(results.every(r => ['PAID', 'CONFIRMING'].includes(r.status)));
    const next = f.reopen();
    assert.equal((await read(next)).revision, 3);
    const { api, requests } = service(next);
    assert.equal((await api.confirm(owner, callback)).active, true);
    assert.equal(requests().length, 0);
    await assert.rejects(api.issue(owner, order), /ORDER_EXISTS/);
  });

  await test('서로 다른 주문이 결제 식별자 하나를 두고 경합하면 한쪽만 연결', async t => {
    const f = fixture(t), { api } = service(f.store);
    await api.issue(owner, order);
    await api.issue(owner, other);
    const results = await parallel(f.directory, 'confirm', 'other');
    assert.deepEqual(results.map(r => r.code), [0, 0]);
    assert.deepEqual(results.map(r => r.status).sort(), ['PAID', 'PAYMENT_ALREADY_BOUND']);
    assert.deepEqual(results.flatMap(r => r.calls), ['POST']);
    const next = f.reopen();
    const rows = [await read(next), await read(next, other.orderId)];
    assert.equal(rows.filter(row => row.paymentKey === callback.paymentKey).length, 1);
    assert.equal(rows.find(row => row.status === 'READY').revision, 1);
  });

  await test('승인·취소 확정 중 프로세스 종료 후에는 기존 의도로 조회만 재개', async t => {
    const f = fixture(t);
    await service(f.store).api.issue(owner, order);
    f.store.close();
    assert.equal((await parallel(f.directory, 'crash-confirm'))[0].code, 71);
    const reopened = f.reopen(), pending = await read(reopened);
    assert.equal(pending.status, 'CONFIRMING');
    assert.equal(pending.revision, 2);
    assert.equal(pending.startsAt, undefined);
    const paidAgain = service(reopened);
    assert.equal((await paidAgain.api.confirm(owner, callback)).active, false);
    assert.equal((await paidAgain.api.reconcile(owner, orderId)).active, true);
    assert.deepEqual(paidAgain.requests().map(r => r.method), ['GET']);
    assert.equal((await read(reopened)).confirmKey, pending.confirmKey);

    reopened.close();
    assert.equal((await parallel(f.directory, 'crash-cancel'))[0].code, 72);
    const final = f.reopen(), reserved = await read(final);
    assert.equal(reserved.status, 'CANCELING');
    assert.equal(reserved.canceledAt, undefined);
    const after = service(final, canceled, canceledAt);
    assert.equal((await after.api.cancel(owner, orderId)).active, false);
    assert.equal((await after.api.reconcile(owner, orderId)).status, 'CANCELED');
    assert.equal((await after.api.confirm(owner, callback)).active, false);
    assert.deepEqual(after.requests().map(r => r.method), ['GET']);
    assert.equal((await read(final)).cancelKey, reserved.cancelKey);
    assert.notEqual(reserved.cancelKey, pending.confirmKey);
  });

  await test('다른 연결이 먼저 취소를 마치면 늦은 승인 응답이 이용권을 되살리지 않는다', async t => {
    const f = fixture(t);
    await service(f.store).api.issue(owner, order);
    const second = createSimulationStore(f.directory);
    let transactions = 0;
    const delayed = {
      async transaction(id, update) {
        // 첫 연결의 승인 응답과 최종 저장 사이에 두 번째 연결의 조회와 취소를 끼운다.
        if (++transactions === 2) {
          const lookup = service(second);
          assert.equal((await lookup.api.reconcile(owner, orderId)).active, true);
          const refund = service(second, canceled, canceledAt);
          assert.equal((await refund.api.cancel(owner, orderId)).status, 'CANCELED');
        }
        return f.store.transaction(id, update);
      }
    };
    try {
      const result = await service(delayed).api.confirm(owner, callback);
      assert.equal(result.status, 'CANCELED');
      assert.equal(result.active, false);
    } finally { second.close(); }
    const next = f.reopen(), { api, requests } = service(next);
    assert.equal((await read(next)).status, 'CANCELED');
    await api.issue(owner, other);
    await assert.rejects(api.confirm(owner, { ...callback, orderId:other.orderId }), /PAYMENT_ALREADY_BOUND/);
    assert.deepEqual(requests(), []);
  });

  await test('SQL 쓰기 뒤 예외가 나면 주문과 결제 식별자 연결을 모두 되돌린다', async t => {
    const f = fixture(t);
    await service(f.store).api.issue(owner, order);
    const broken = service(interrupt(f.store, () => { throw new Error('SIMULATED_FAILURE'); }));
    await assert.rejects(broken.api.confirm(owner, callback), /SIMULATED_FAILURE/);
    assert.equal(broken.requests().length, 0);
    const next = f.reopen(), row = await read(next);
    assert.equal(row.status, 'READY');
    assert.equal(row.revision, 1);
    assert.ok(!('paymentKey' in row));
    const { api } = service(next, { ...paid, orderId:other.orderId });
    await api.issue(owner, other);
    assert.equal((await api.confirm(owner, { ...callback, orderId:other.orderId })).status, 'PAID');
  });

  await test('동기 콜백만 허용하고 거래가 끝난 뒤 빼낸 저장 함수로는 쓸 수 없다', async t => {
    const f = fixture(t);
    await service(f.store).api.issue(owner, order);
    const asyncStore = {
      transaction(id, update) { return f.store.transaction(id, async (row, save) => update(row, save)); }
    };
    const trial = service(asyncStore);
    await assert.rejects(trial.api.confirm(owner, callback), /ASYNC_TRANSACTION/);
    assert.equal(trial.requests().length, 0);
    let stale;
    const next = f.reopen();
    const row = await next.transaction(orderId, (row, save) => { stale = save; return row; });
    assert.equal(row.status, 'READY');
    assert.throws(() => stale(row), /TRANSACTION_ENDED/);
    row.amount++;
    assert.equal((await read(next)).amount, offer.amount);
  });

  await test('재시작해도 승인 시각과 기간을 유지하고 다른 주문 조건이나 결제 식별자를 거부한다', async t => {
    const f = fixture(t), first = service(f.store);
    await first.api.issue(owner, order);
    const initial = await first.api.confirm(owner, callback);
    const next = f.reopen(), { api, requests } = service(next);
    await assert.rejects(api.confirm(owner, { ...callback, amount:offer.amount + 1 }), /AMOUNT_MISMATCH/);
    await assert.rejects(api.confirm(owner, { ...callback, paymentKey:'SIM_PAY_2' }), /PAYMENT_MISMATCH/);
    await assert.rejects(api.status({ ...owner, buyerId:'SIM_BUYER_2' }, orderId), /NOT_OWNER/);
    const changed = createRehearsal({ store:next, transport:createReplayTransport([]),
      offer:{ ...offer, days:offer.days + 1 } });
    await assert.rejects(changed.status(owner, orderId), /ORDER_MISMATCH/);
    assert.deepEqual(await api.status(owner, orderId), initial);
    assert.equal(requests().length, 0);
    await assert.rejects(next.transaction(orderId, (row, save) => save({
      ...row, status:'VERIFYING'
    })), /INVALID_REVISION/);
    await assert.rejects(next.transaction(orderId, (row, save) => save({
      ...row, paymentKey:'SIM_PAY_2', status:'VERIFYING', revision:row.revision + 1
    })), /PAYMENT_MISMATCH/);
    const expired = service(next, paid, initial.endsAt);
    assert.equal((await expired.api.status(owner, orderId)).active, false);
    assert.equal((await expired.api.reconcile(owner, orderId)).active, false);
    assert.equal((await read(next)).endsAt, initial.endsAt);
  });

  await test('응답의 다른 결제 식별자는 REVIEW로 남고 저장 후에도 권한을 열지 않는다', async t => {
    const f = fixture(t), { api } = service(f.store, { ...paid, paymentKey:'SIM_PAY_2' });
    await api.issue(owner, order);
    assert.equal((await api.confirm(owner, callback)).status, 'REVIEW');
    const next = f.reopen(), again = service(next);
    assert.equal((await again.api.confirm(owner, callback)).active, false);
    assert.deepEqual(again.requests(), []);
    assert.equal((await read(next)).paymentKey, callback.paymentKey);
    await assert.rejects(next.transaction(orderId, (row, save) => save({
      ...row, status:'CONFIRMING', revision:row.revision + 1
    })), /INVALID_TRANSITION/);
    assert.equal((await read(next)).status, 'REVIEW');
  });

  await test('모의 전송과 지정된 임시 DB만 허용하며 합성 주문 외의 필드는 보관하지 않는다', async t => {
    assert.throws(() => createSimulationStore('https://example.invalid'), /OFFLINE_ONLY/);
    assert.throws(() => createSimulationStore(tmpdir()), /OFFLINE_ONLY/);
    const { store } = fixture(t);
    assert.throws(() => createRehearsal({ store, offer, transport:{} }), /OFFLINE_ONLY/);
    await assert.rejects(store.transaction('OTHER_ORDER', () => {}), /INVALID_ORDER_ID/);
    await service(store).api.issue(owner, order);
    const row = await read(store);
    for (const [patch, error] of [
      [{ orderId:other.orderId }, /INVALID_ORDER_ID/],
      [{ amount:offer.amount + 1 }, /ORDER_MISMATCH/],
      [{ buyerId:'OTHER' }, /NOT_OWNER/],
      [{ extra:'UNEXPECTED' }, /INVALID_RECORD/]
    ]) {
      await assert.rejects(store.transaction(orderId, (_, save) => save({ ...row, ...patch })), error);
    }
    assert.deepEqual(await read(store), row);
  });
}
