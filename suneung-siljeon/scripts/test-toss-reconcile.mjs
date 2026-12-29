// 합성 주문과 메모리 응답만 쓴다. 기록 조회·대조 과정에서 앱이나 외부 결제사를 호출하지 않는다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRehearsal } from '../payment/toss/rehearsal.mjs';
import { createMemoryStore, createReplayTransport, example } from '../payment/toss/sandbox.mjs';
import { reconcileSimulation as reconcile } from '../payment/toss/reconcile.mjs';

const zero = { sales: 0, refunds: 0, fees: 0, net: 0 };
const ok = body => ({ status: 200, body });
const date = '2030-01-01', tomorrow = '2030-01-02';

function batch(day, ...items) {
  const total = { ...zero };
  for (const { amount, fee } of items) {
    if (amount > 0) total.sales += amount;
    else total.refunds -= amount;
    total.fees += fee;
    total.net += amount - fee;
  }
  return { day, status: 'PAID', items, ...total };
}

// 실제 모의 주문 전이를 재생하고 저장된 주문과 같은 시각의 이용권을 따로 읽는다.
async function fixture({ id = 1, mode = 'paid', at, until, asOf, amount = 123, fee = 3 } = {}) {
  const { owner, offer, order, callback, paid, canceled } = example();
  const orderId = 'SIM_ORDER_' + id, paymentKey = 'SIM_PAY_' + id;
  offer.amount = amount;
  Object.assign(order, { orderId, amount });
  Object.assign(callback, { orderId, paymentKey, amount: String(amount) });
  Object.assign(paid, { orderId, paymentKey, totalAmount: amount, balanceAmount: amount,
    approvedAt: at ?? paid.approvedAt, lastTransactionKey: 'SIM_TX_' + (2 * id - 1) });
  const transactionKey = 'SIM_TX_' + (2 * id);
  Object.assign(canceled, { ...paid, status: 'CANCELED', balanceAmount: 0, lastTransactionKey: transactionKey,
    cancels: [{ ...canceled.cancels[0], transactionKey, cancelAmount: amount, canceledAt: until ?? canceled.cancels[0].canceledAt }] });
  const failed = ['EXPIRED', 'ABORTED', 'IN_PROGRESS'].includes(mode);
  const payments = failed ? [{ ...paid, status: mode, approvedAt: null }] : mode === 'ready' ? [] : [paid];
  if (mode === 'refund') payments.push(canceled);
  if (mode === 'review') payments[0] = { ...paid, balanceAmount: 0 };
  const transport = createReplayTransport(payments.map(ok)), store = createMemoryStore();
  let time = Date.parse(paid.approvedAt) - 100;
  const trial = createRehearsal({ store, transport, offer, now: () => time });
  await trial.issue(owner, order);
  time += 100;
  if (mode !== 'ready') await trial.confirm(owner, callback);
  if (mode === 'verify') await trial.reconcile(owner, orderId);
  if (mode === 'refund' || mode === 'canceling') {
    time = Date.parse(canceled.cancels[0].canceledAt);
    await trial.cancel(owner, orderId);
  }
  time = asOf ?? time;
  const orders = [await store.transaction(orderId, row => row)];
  const entitlements = [await trial.status(owner, orderId)];
  const sale = { orderId, transactionKey: paid.lastTransactionKey, amount, fee };
  const refund = { orderId, transactionKey, amount: -amount, fee: -fee };
  const payouts = mode === 'paid' ? [batch(date, sale)] : mode === 'refund' ? [batch(date, sale, refund)] : [];
  return { asOf: time, orders, entitlements, payments, payouts };
}

function combine(a, b) {
  return { asOf: Math.max(a.asOf, b.asOf), orders: [...a.orders, ...b.orders],
    entitlements: [...a.entitlements, ...b.entitlements], payments: [...a.payments, ...b.payments],
    payouts: [batch(date, ...a.payouts[0].items, ...b.payouts[0].items)] };
}

function blocked(data, code) {
  const result = reconcile(data);
  assert.equal(result.complete, false);
  assert.equal(result.matched, 0);
  assert.deepEqual(result.totals, zero);
  assert.ok([...result.orders, ...result.days].some(x => x.issues.includes(code)), code);
}

test('모의 승인과 이용권이 일치하고 반복 대조가 입력을 바꾸지 않는다', async () => {
  const input = await fixture(), copy = structuredClone(input);
  const report = reconcile(input);
  assert.equal(report.simulation, true);
  assert.equal(report.complete, true);
  assert.equal(report.matched, 1);
  assert.deepEqual(report.totals, { sales: 123, refunds: 0, fees: 3, net: 120 });
  assert.deepEqual(report.orders, [{ orderId: 'SIM_ORDER_1', state: 'ACTIVE', issues: [] }]);
  assert.deepEqual(reconcile(input), report);
  assert.deepEqual(input, copy);
  assert.doesNotMatch(JSON.stringify(report), /confirmKey|cancelKey|SIM_PAY_|SIM_BUYER_|SIM_ACADEMY_|SIM_TX_/);
});

test('전액 취소한 날 수수료가 일부만 돌아오면 순지급액은 음수다', async () => {
  const f = await fixture({ mode: 'refund' });
  const [sale, refund] = f.payouts[0].items;
  f.payouts = [batch(date, sale, { ...refund, fee: -2 })];
  const r = reconcile(f);
  assert.equal(r.orders[0].state, 'CANCELED');
  assert.equal(r.complete, true);
  assert.equal(r.matched, 2);
  assert.deepEqual(r.totals, { sales: 123, refunds: 123, fees: 1, net: -1 });
  f.payments.reverse();
  f.payouts[0].items.reverse();
  assert.deepEqual(reconcile(f), r);
});

async function midnight() {
  const f = await fixture({ mode: 'refund', at: '2030-01-01T14:59:59.999Z', until: '2030-01-02T00:00:00+09:00' });
  const [sale, refund] = f.payouts[0].items;
  f.payouts = [batch(tomorrow, refund), batch(date, sale)];
  return f;
}

test('한국 자정 1ms 전 승인과 정각 환불을 다른 날로 합산한다', async () => {
  const f = await midnight(), r = reconcile(f);
  assert.equal(r.complete, true);
  assert.deepEqual(r.days.map(d => [d.day, d.net, d.fees]), [[date, 120, 3], [tomorrow, -120, -3]]);
  assert.deepEqual(r.totals, { sales: 123, refunds: 123, fees: 0, net: 0 });
  f.payouts = [batch(date, ...f.payouts.flatMap(d => d.items))];
  blocked(f, 'DAY_MISMATCH');
});

test('다음 날 지급 보류는 취소를 되돌리거나 이전 지급을 없애지 않는다', async () => {
  const f = await midnight();
  f.payouts[0].status = 'HELD';
  const r = reconcile(f);
  assert.equal(r.complete, false);
  assert.equal(r.matched, 1);
  assert.deepEqual(r.totals, { sales: 123, refunds: 0, fees: 3, net: 120 });
  assert.equal(r.orders[0].state, 'CANCELED');
  assert.deepEqual(r.days[1].issues, ['PAYOUT_HELD']);
  assert.equal(r.days[1].matched, 0);
  assert.equal(r.days[1].excluded, 1);
});

test('이용권 만료 시각부터 권한은 닫히고 이미 지급된 매출은 남는다', async () => {
  const end = Date.parse('2030-01-03T12:00:00+09:00');
  for (const [asOf, want] of [[end - 1, 'ACTIVE'], [end, 'TERM_EXPIRED']]) {
    const r = reconcile(await fixture({ asOf }));
    assert.equal(r.orders[0].state, want);
    assert.equal(r.totals.sales, 123);
    assert.equal(r.complete, true);
  }
});

test('대기·확인 중·검토 필요·결제 만료·실패를 구분하고 어느 경우에도 지급을 합산하지 않는다', async () => {
  for (const [mode, state] of [['ready', 'READY'], ['IN_PROGRESS', 'PROCESSING'], ['canceling', 'PROCESSING'],
    ['review', 'UNCERTAIN'], ['verify', 'UNCERTAIN'], ['EXPIRED', 'PAYMENT_EXPIRED'], ['ABORTED', 'FAILED']]) {
    const f = await fixture({ mode }), r = reconcile(f);
    assert.equal(r.orders[0].state, state, mode);
    if (mode === 'review') assert.ok(r.orders[0].issues.includes('BALANCE_MISMATCH'));
    assert.equal(r.complete, ['EXPIRED', 'ABORTED'].includes(mode));
    assert.deepEqual(r.totals, zero);
    f.payouts = (await fixture()).payouts;
    blocked(f, 'UNVERIFIED_ITEM');
  }
});

test('주문·이용권·승인·취소·지급 누락이나 중복을 먼저 온 거래까지 제외한다', async () => {
  const base = await fixture({ mode: 'refund' });
  for (const [source, code] of [['orders', 'MISSING_ORDER'], ['entitlements', 'MISSING_ENTITLEMENT'],
    ['payments', 'MISSING_APPROVAL'], ['payouts', 'MISSING_ITEM']]) {
    blocked({ ...base, [source]: [] }, code);
  }
  blocked({ ...base, payments: base.payments.slice(0, 1) }, 'MISSING_CANCELLATION');
  for (const [source, code] of [['orders', 'DUPLICATE_ORDER'], ['entitlements', 'DUPLICATE_ENTITLEMENT'],
    ['payments', 'DUPLICATE_TRANSACTION'], ['payouts', 'DUPLICATE_DAY']]) {
    blocked({ ...base, [source]: [...base[source], base[source][0]] }, code);
  }
  const [sale, refund] = base.payouts[0].items;
  blocked({ ...base, payouts: [batch(date, sale, refund, sale)] }, 'DUPLICATE_ITEM');
  blocked({ ...base, payouts: [batch(date, sale, refund, { ...sale, transactionKey: 'SIM_TX_9' })] }, 'EXTRA_ITEM');
  blocked({ ...base, payments: [...base.payments, { ...base.payments[0], lastTransactionKey: 'SIM_TX_9' }] }, 'DUPLICATE_PAYMENT');
});

test('다른 주문이 같은 결제나 거래 식별자를 써도 양쪽 모두 대조에서 제외한다', async () => {
  const f = combine(await fixture(), await fixture({ id: 2 }));
  const copy = structuredClone(f);
  copy.payments[1].paymentKey = copy.orders[1].paymentKey = copy.orders[0].paymentKey;
  blocked(copy, 'DUPLICATE_PAYMENT_KEY');
  f.payments[1].lastTransactionKey = f.payments[0].lastTransactionKey;
  blocked(f, 'DUPLICATE_TRANSACTION');
});

test('하루 합계가 맞아도 주문·이용권이 다른 거래는 합산하지 않는다', async () => {
  const f = combine(await fixture(), await fixture({ id: 2, amount: 357 }));
  f.entitlements[1].active = false;
  const r = reconcile(f);
  assert.equal(r.complete, false);
  assert.ok(r.orders[1].issues.includes('ENTITLEMENT_MISMATCH'));
  assert.equal(r.matched, 1);
  assert.deepEqual(r.totals, { sales: 123, refunds: 0, fees: 3, net: 120 });
  f.entitlements[1].active = true;
  f.payouts[0].items.reverse();
  f.orders.reverse();
  const clean = reconcile(f);
  assert.equal(clean.complete, true);
  assert.deepEqual(clean.totals, { sales: 480, refunds: 0, fees: 6, net: 474 });
});

test('금액·잔액·취소 시각·수단·이용 기간과 권한을 대조한다', async () => {
  const base = await fixture({ mode: 'refund' });
  for (const [key, i, patch, code] of [
    ['payments', 0, { totalAmount: 124 }, 'AMOUNT_MISMATCH'], ['payments', 0, { balanceAmount: 0 }, 'BALANCE_MISMATCH'],
    ['payments', 1, { balanceAmount: 1 }, 'BALANCE_MISMATCH'], ['payments', 1, { cancels: [] }, 'CANCELLATION_MISMATCH'],
    ['payments', 1, { method: '간편결제' }, 'CANCELLATION_MISMATCH'], ['payments', 1, { paymentKey: 'SIM_PAY_9' }, 'PAYMENT_MISMATCH'],
    ['orders', 0, { canceledAt: base.asOf - 1 }, 'CANCELLATION_MISMATCH'], ['entitlements', 0, { active: true }, 'ENTITLEMENT_MISMATCH']
  ]) {
    const f = structuredClone(base);
    Object.assign(f[key][i], patch);
    blocked(f, code);
  }
  for (const patch of [{ cancelAmount: 1 }, { cancelStatus: 'PENDING' }, { transactionKey: 'SIM_TX_9' },
    { canceledAt: '2030-02-30T10:00:00Z' }, { canceledAt: '2030-01-01T12:00:31+09:00' }]) {
    const f = structuredClone(base);
    Object.assign(f.payments[1].cancels[0], patch);
    blocked(f, 'CANCELLATION_MISMATCH');
  }
  const paid = await fixture();
  paid.orders[0].endsAt++;
  paid.entitlements[0].endsAt++;
  blocked(paid, 'ORDER_MISMATCH');
});

test('지급액·수수료·일별 총계는 각각 대조한다', async () => {
  const f = await fixture({ mode: 'refund' });
  const [sale, refund] = f.payouts[0].items;
  for (const key of ['sales', 'refunds', 'fees', 'net']) {
    const bad = structuredClone(f);
    bad.payouts[0][key]++;
    blocked(bad, 'DAILY_TOTAL_MISMATCH');
  }
  blocked({ ...f, payouts: [batch(date, { ...sale, amount: 124 }, refund)] }, 'ITEM_AMOUNT_MISMATCH');
  blocked({ ...f, payouts: [batch(date, sale, { ...refund, amount: -122 })] }, 'ITEM_AMOUNT_MISMATCH');
  for (const [a, b] of [[-1, 0], [124, -3], [3, -4], [3, 1]]) {
    blocked({ ...f, payouts: [batch(date, { ...sale, fee: a }, { ...refund, fee: b })] }, 'FEE_MISMATCH');
  }
  f.payouts[0].day = tomorrow;
  blocked(f, 'FUTURE_DAY');
});

test('정수 경계까지 정확히 계산하고 전체 합계가 넘치면 결과를 내지 않는다', async () => {
  const max = Number.MAX_SAFE_INTEGER, f = await fixture({ amount: max });
  assert.deepEqual(reconcile(f).totals, { sales: max, refunds: 0, fees: 3, net: max - 3 });
  const b = await fixture({ id: 2, at: '2030-01-02T00:00:00+09:00' });
  b.payouts[0].day = tomorrow;
  const together = combine(f, b);
  together.payouts = [...f.payouts, ...b.payouts];
  assert.throws(() => reconcile(together), /TOTAL_OVERFLOW/);
  for (const n of [0.1, '123', Infinity, NaN, max + 1]) {
    const bad = structuredClone(f);
    bad.payouts[0].items[0].fee = n;
    assert.throws(() => reconcile(bad), /INVALID_AMOUNT/);
  }
});

test('명시하지 않은 필드, 외부 형식, 잘못된 날짜나 실행형 입력을 받지 않는다', async () => {
  const f = await fixture();
  for (const invalid of [x => { x.extra = true; }, x => { x.orders[0].orderId = 'bad'; },
    x => { x.entitlements[0].simulation = false; }, x => { x.payments[0].mId = 'bad'; },
    x => { x.payouts[0].items[0].transactionKey = 'bad'; }, x => { x.payouts[0].day = '2030-02-29'; },
    x => { x.asOf = '2030-01-01'; }, x => { x.payouts[0].items.length++; }]) {
    const bad = structuredClone(f);
    invalid(bad);
    assert.throws(() => reconcile(bad), /FIXTURES_ONLY|INVALID_ORDER_ID/);
  }
  let reads = 0;
  Object.defineProperty(f.payments[0], 'totalAmount', { enumerable: true, get() { reads++; return 123; } });
  assert.throws(() => reconcile(f), /FIXTURES_ONLY/);
  assert.equal(reads, 0);
  const empty = reconcile({ asOf: f.asOf, orders: [], payments: [], entitlements: [], payouts: [] });
  assert.equal(empty.complete, false);
  assert.deepEqual(empty.totals, zero);
});

test('다수 주문의 순서가 바뀌어도 매출·환불·수수료는 한 번만 더한다', async () => {
  const cases = [];
  for (let id = 1; id <= 48; id++) {
    cases.push(await fixture({ id, amount: 100 + id, mode: id % 4 ? 'paid' : 'refund' }));
  }
  const input = cases.reduce(combine), report = reconcile(input);
  assert.equal(report.complete, true);
  assert.equal(report.matched, 60);
  assert.deepEqual(report.totals, { sales: 5976, refunds: 1512, fees: 108, net: 4356 });
  for (const rows of [input.payments, input.orders, input.entitlements, input.payouts[0].items]) rows.reverse();
  assert.deepEqual(reconcile(input), report);
});

test('처리 일자가 연도를 넘어가도 결제사 시각의 표기 방식과 무관하다', async () => {
  const f = await fixture({ mode: 'refund', at: '2030-12-31T23:59:59+09:00', until: '2030-12-31T15:00:00Z' });
  const [sale, refund] = f.payouts[0].items;
  f.payments[1].approvedAt = '2030-12-31T14:59:59Z';
  f.payouts = [batch('2031-01-01', refund), batch('2030-12-31', sale)];
  assert.equal(reconcile(f).complete, true);
  f.payments[1].status = 'PARTIAL_CANCELED';
  blocked(f, 'CANCELLATION_MISMATCH');
});
