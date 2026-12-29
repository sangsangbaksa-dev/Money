// 합성 주문의 저장본, 이용권 조회, 결제 응답, 일별 지급 명세를 읽기만 한다.
import {
  DAY, MOCK_MID, fields, inspectPayment, requireValue, validateOffer, validateOrderId, validateOwner, verifyCallback
} from './protocol.mjs';

const fixture = ok => requireValue(ok, 'FIXTURES_ONLY');
const instant = ms => Number.isSafeInteger(ms) && Number.isFinite(new Date(ms).getTime());
const stamp = s => s === null || (typeof s === 'string' && /^\d{4}-[\dT:.+Z-]{14,25}$/.test(s));
function kstDay(ms) {
  const local = ms + 9 * 3_600_000;
  fixture(instant(local));
  const day = new Date(local).toISOString().slice(0, 10);
  fixture(/^\d{4}-\d{2}-\d{2}$/.test(day));
  return day;
}
const integer = n => requireValue(Number.isSafeInteger(n), 'INVALID_AMOUNT');
const txKey = id => fixture(typeof id === 'string' && /^SIM_TX_\d{1,8}$/.test(id));
const shape = (row, keys) => fields(row, keys.split(' '), 'FIXTURES_ONLY');

function list(rows) {
  fixture(Array.isArray(rows) && Object.getPrototypeOf(rows) === Array.prototype &&
    Reflect.ownKeys(rows).length === rows.length + 1);
  for (let i = 0; i < rows.length; i++) {
    const slot = Object.getOwnPropertyDescriptor(rows, i);
    fixture(slot?.enumerable && Object.hasOwn(slot, 'value'));
  }
}

// 저장소의 내부 요청 식별자는 결과에 넣지 않는다. 허용한 형식 외의 자료는 집계 전에 거부한다.
function checkOrder(row) {
  const optional = ['paymentKey', 'confirmKey', 'cancelKey', 'startsAt', 'endsAt', 'canceledAt'];
  fields(row, ['orderId', 'buyerId', 'academyId', 'offerId', 'amount', 'currency', 'days', 'issuedAt',
    'status', 'revision', ...optional.filter(k => Object.hasOwn(row ?? {}, k))], 'FIXTURES_ONLY');
  const { orderId, buyerId, academyId, offerId, amount, currency, days, status, paymentKey } = row;
  validateOrderId(orderId);
  validateOwner({ role: 'owner', buyerId, academyId });
  validateOffer({ offerId, amount, currency, days });
  fixture(instant(row.issuedAt) && Number.isSafeInteger(row.revision) && row.revision > 0);
  fixture(['READY', 'CONFIRMING', 'CANCELING', 'VERIFYING', 'PAID', 'CANCELED', 'FAILED', 'REVIEW'].includes(status));
  if (paymentKey !== undefined) verifyCallback({ orderId, paymentKey, amount });
  for (const k of ['confirmKey', 'cancelKey']) if (Object.hasOwn(row, k)) {
    fixture(typeof row[k] === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(row[k]));
  }
  for (const k of ['startsAt', 'endsAt', 'canceledAt']) if (Object.hasOwn(row, k)) fixture(instant(row[k]));
}

function checkPayment(p) {
  shape(p, 'mId type method currency orderId paymentKey totalAmount balanceAmount status approvedAt cancels lastTransactionKey');
  const { orderId, paymentKey, totalAmount, cancels } = p;
  verifyCallback({ orderId, paymentKey, amount: totalAmount });
  fixture(p.mId === MOCK_MID && p.type === 'NORMAL' && p.currency === 'KRW');
  fixture(['카드', '간편결제', null].includes(p.method) && stamp(p.approvedAt));
  fixture(['DONE', 'CANCELED', 'PARTIAL_CANCELED', 'READY', 'IN_PROGRESS', 'EXPIRED', 'ABORTED'].includes(p.status));
  integer(totalAmount);
  integer(p.balanceAmount);
  txKey(p.lastTransactionKey);
  if (cancels !== null) {
    list(cancels);
    for (const c of cancels) {
      shape(c, 'transactionKey cancelAmount cancelStatus canceledAt');
      fixture(['DONE', 'PENDING', 'FAILED'].includes(c.cancelStatus) && stamp(c.canceledAt));
      txKey(c.transactionKey);
      integer(c.cancelAmount);
    }
  }
}

function checkDay(p) {
  shape(p, 'day status items sales refunds fees net');
  const { day, status, items } = p;
  fixture(typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    instant(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day);
  fixture(['PAID', 'HELD'].includes(status));
  for (const k of ['sales', 'refunds', 'fees', 'net']) integer(p[k]);
  list(items);
  for (const item of items) {
    shape(item, 'orderId transactionKey amount fee');
    validateOrderId(item.orderId);
    txKey(item.transactionKey);
    integer(item.amount);
    integer(item.fee);
  }
}

function group(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const id = row[key];
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(row);
  }
  return map;
}

// 모든 중간 합계도 정수로 계산하고, 반환할 수 없는 합계는 반올림하지 않는다.
function sum(items) {
  let sales = 0n, refunds = 0n, fees = 0n;
  for (const { amount, fee } of items) {
    if (amount > 0) sales += BigInt(amount);
    else refunds -= BigInt(amount);
    fees += BigInt(fee);
  }
  const result = { sales: Number(sales), refunds: Number(refunds), fees: Number(fees), net: Number(sales - refunds - fees) };
  requireValue(Object.values(result).every(Number.isSafeInteger), 'TOTAL_OVERFLOW');
  return result;
}

function inspectOrder(order, view, history, asOf, issues) {
  const { status, paymentKey, amount, startsAt, endsAt, canceledAt, days } = order;
  const paid = status === 'PAID', canceled = status === 'CANCELED';
  const active = paid && startsAt <= asOf && asOf < endsAt;
  if (!view) issues.add('MISSING_ENTITLEMENT');
  else if (status !== view.status || view.active !== active ||
           view.startsAt !== (paid ? startsAt : null) || view.endsAt !== (paid ? endsAt : null)) {
    issues.add('ENTITLEMENT_MISMATCH');
  }
  const timed = startsAt !== undefined || endsAt !== undefined;
  if (order.issuedAt > asOf || (status === 'READY' ? !!paymentKey : !paymentKey) ||
      (canceled !== (canceledAt !== undefined)) ||
      (['PAID', 'VERIFYING', 'CANCELING'].includes(status) && !timed) ||
      (timed && (['READY', 'CONFIRMING', 'FAILED'].includes(status) ||
        startsAt < Math.floor(order.issuedAt / 1000) * 1000 || startsAt > asOf ||
        endsAt !== startsAt + days * DAY))) issues.add('ORDER_MISMATCH');
  for (const p of history) {
    if (p.paymentKey !== paymentKey) issues.add('PAYMENT_MISMATCH');
    if (p.totalAmount !== amount) issues.add('AMOUNT_MISMATCH');
    if ((p.status === 'DONE' && p.balanceAmount !== amount) ||
        (p.status === 'CANCELED' && p.balanceAmount !== 0)) issues.add('BALANCE_MISMATCH');
    if (p.status === 'PARTIAL_CANCELED' || (p.status === 'DONE' && p.cancels?.length) ||
        (p.status === 'CANCELED' && inspectPayment(order, p, asOf)?.status !== 'CANCELED')) {
      issues.add('CANCELLATION_MISMATCH');
    }
  }
  if (status === 'REVIEW' || status === 'VERIFYING') return 'UNCERTAIN';
  if (status === 'READY') {
    if (history.length) issues.add('UNEXPECTED_PAYMENT');
    return 'READY';
  }
  if (status === 'CONFIRMING' || status === 'CANCELING') return 'PROCESSING';
  if (status === 'FAILED') {
    if (history.length !== 1 || !['ABORTED', 'EXPIRED'].includes(history[0].status) ||
        history[0].approvedAt !== null || history[0].cancels?.length) {
      issues.add(history.length ? 'STATUS_MISMATCH' : 'MISSING_PAYMENT');
      return 'UNCERTAIN';
    }
    return history[0].status === 'EXPIRED' ? 'PAYMENT_EXPIRED' : 'FAILED';
  }

  const approvals = history.filter(p => p.status === 'DONE');
  const refunds = history.filter(p => p.status === 'CANCELED');
  if (!approvals.length) issues.add('MISSING_APPROVAL');
  if (canceled && !refunds.length) issues.add('MISSING_CANCELLATION');
  if (approvals.length > 1 || refunds.length > 1) issues.add('DUPLICATE_PAYMENT');
  if ((!canceled && refunds.length) || history.length !== approvals.length + refunds.length) issues.add('STATUS_MISMATCH');

  const sale = approvals[0], refund = refunds[0];
  if (sale) {
    const proof = inspectPayment(order, sale, asOf);
    if (proof?.status !== 'PAID' || (paid && (proof.startsAt !== startsAt || proof.endsAt !== endsAt))) {
      issues.add('APPROVAL_MISMATCH');
    }
  }
  if (refund) {
    if (Date.parse(refund.cancels?.[0]?.canceledAt) !== canceledAt ||
        sale?.method !== refund.method || Date.parse(sale?.approvedAt) !== Date.parse(refund.approvedAt)) {
      issues.add('CANCELLATION_MISMATCH');
    }
  }
  return canceled ? 'CANCELED' : active ? 'ACTIVE' : 'TERM_EXPIRED';
}

// 결제 기록이 온전해야 지급 명세를 대조한다. 지급 보류는 이미 맞는 다른 날의 지급액을 지우지 않는다.
function checkEntries(history, lines, issues) {
  const expected = group(history, 'lastTransactionKey');
  const actual = group(lines, 'transactionKey');
  for (const key of actual.keys()) if (!expected.has(key)) issues.add('EXTRA_ITEM');
  let charged = 0, returned = 0;
  for (const p of history) {
    const line = actual.get(p.lastTransactionKey)?.[0];
    if (!line) { issues.add('MISSING_ITEM'); continue; }
    const sale = p.status === 'DONE';
    const when = sale ? p.approvedAt : p.cancels[0].canceledAt;
    if (line.day !== kstDay(Date.parse(when))) issues.add('DAY_MISMATCH');
    if (line.amount !== (sale ? p.totalAmount : -p.totalAmount)) issues.add('ITEM_AMOUNT_MISMATCH');
    if (sale) charged = line.fee;
    else returned = -line.fee;
  }
  if (charged < 0 || returned < 0 || returned > charged ||
      lines.some(l => Math.abs(l.fee) > Math.abs(l.amount))) issues.add('FEE_MISMATCH');
}

export function reconcileSimulation(input) {
  shape(input, 'asOf orders entitlements payments payouts');
  const { asOf, orders, entitlements, payments, payouts } = input;
  fixture(instant(asOf));
  const today = kstDay(asOf);
  for (const rows of [orders, entitlements, payments, payouts]) list(rows);
  orders.forEach(checkOrder);
  for (const v of entitlements) {
    shape(v, 'simulation orderId status active startsAt endsAt');
    validateOrderId(v.orderId);
    fixture(v.simulation === true && typeof v.active === 'boolean' && typeof v.status === 'string');
    fixture((v.startsAt === null || instant(v.startsAt)) && (v.endsAt === null || instant(v.endsAt)));
  }
  payments.forEach(checkPayment);
  payouts.forEach(checkDay);

  const daily = new Map(), items = [];
  for (const [day, batches] of group(payouts, 'day')) {
    const issues = new Set();
    if (batches.length > 1) issues.add('DUPLICATE_DAY');
    if (day > today) issues.add('FUTURE_DAY');
    for (const batch of batches) {
      if (batch.status === 'HELD') issues.add('PAYOUT_HELD');
      const totals = sum(batch.items);
      if (Object.keys(totals).some(k => totals[k] !== batch[k])) issues.add('DAILY_TOTAL_MISMATCH');
      for (const item of batch.items) items.push({ ...item, day });
    }
    daily.set(day, { issues, count: batches.reduce((n, b) => n + b.items.length, 0), accepted: [] });
  }

  // 먼저 전부 묶어야 앞에 나온 중복 거래도 합계에서 제외할 수 있다.
  const groups = [orders, entitlements, payments, items].map(rows => group(rows, 'orderId'));
  const ids = new Set(groups.flatMap(g => [...g.keys()]));
  const owners = group([...orders, ...payments].filter(row => row.paymentKey), 'paymentKey');
  const conflicts = new Set();
  for (const [key, rows] of owners) {
    if (rows.some(r => r.orderId !== rows[0].orderId)) conflicts.add(key);
  }
  const events = group(payments, 'lastTransactionKey'), entries = group(items, 'transactionKey');
  const results = [], accepted = [];
  for (const orderId of [...ids].sort()) {
    const [rows, views, history, lines] = groups.map(g => g.get(orderId) ?? []);
    const issues = new Set();
    if (rows.length !== 1) issues.add(rows.length ? 'DUPLICATE_ORDER' : 'MISSING_ORDER');
    if (views.length > 1) issues.add('DUPLICATE_ENTITLEMENT');
    if ([...rows, ...history].some(r => conflicts.has(r.paymentKey))) issues.add('DUPLICATE_PAYMENT_KEY');
    if (history.some(p => events.get(p.lastTransactionKey).length > 1)) issues.add('DUPLICATE_TRANSACTION');
    let state = rows.length === 1 ? inspectOrder(rows[0], views[0], history, asOf, issues) : 'UNMATCHED';
    if (issues.size && state !== 'UNCERTAIN') state = 'UNMATCHED';
    if (lines.some(l => entries.get(l.transactionKey).length > 1)) issues.add('DUPLICATE_ITEM');
    if (['ACTIVE', 'TERM_EXPIRED', 'CANCELED'].includes(state)) {
      checkEntries(history, lines, issues);
      if (!issues.size) {
        for (const line of lines) {
          const bucket = daily.get(line.day);
          if (bucket.issues.size) {
            for (const code of bucket.issues) issues.add(code);
          } else {
            bucket.accepted.push(line);
            accepted.push(line);
          }
        }
      }
    } else if (lines.length) issues.add('UNVERIFIED_ITEM');
    results.push({ orderId, state, issues: [...issues].sort() });
  }
  const days = [...daily.keys()].sort().map(day => {
    const { issues, count, accepted } = daily.get(day);
    return { day, issues: [...issues].sort(), matched: accepted.length, excluded: count - accepted.length, ...sum(accepted) };
  });
  const complete = results.length > 0 && days.every(d => !d.issues.length) &&
    results.every(r => !r.issues.length && !['READY', 'PROCESSING', 'UNCERTAIN'].includes(r.state));
  return { simulation: true, complete, orders: results, days, matched: accepted.length, totals: sum(accepted) };
}
