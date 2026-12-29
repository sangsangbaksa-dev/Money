// 토스페이먼츠 일반결제의 일부 필드만 대조한다. 실제 인증이나 전송은 구현하지 않는다.
export const DAY = 86_400_000;
export const MOCK_MID = 'sim_store';

export function requireValue(ok, code) {
  if (!ok) throw new Error(code);
}

// 콜백에서 주문의 소유자·기간 등을 다시 지정할 수 없도록 허용한 필드만 읽는다.
export function fields(value, names, code) {
  requireValue(value && Object.getPrototypeOf(value) === Object.prototype, code);
  const keys = Reflect.ownKeys(value);
  requireValue(keys.length === names.length && keys.every(k => {
    const field = Object.getOwnPropertyDescriptor(value, k);
    return names.includes(k) && field?.enumerable && Object.hasOwn(field, 'value');
  }), code);
}

export function validateOffer(offer) {
  fields(offer, ['offerId', 'currency', 'amount', 'days'], 'INVALID_OFFER');
  const { offerId, amount, currency, days } = offer;
  requireValue(typeof offerId === 'string' && /^SIM_TERM_\d{1,8}$/.test(offerId) &&
    currency === 'KRW' && Number.isSafeInteger(amount) && amount > 0 &&
    Number.isSafeInteger(days) && days > 0 && Number.isSafeInteger(days * DAY), 'INVALID_OFFER');
  return Object.freeze({ offerId, amount, currency, days });
}

export function validateOwner(owner) {
  fields(owner, ['role', 'buyerId', 'academyId'], 'NOT_OWNER');
  const { role, buyerId, academyId } = owner;
  requireValue(role === 'owner' && typeof buyerId === 'string' && /^SIM_BUYER_\d{1,8}$/.test(buyerId) &&
    typeof academyId === 'string' && /^SIM_ACADEMY_\d{1,8}$/.test(academyId), 'NOT_OWNER');
  return { buyerId, academyId };
}

export function validateOrderId(id) {
  requireValue(typeof id === 'string' && /^SIM_ORDER_\d{1,8}$/.test(id), 'INVALID_ORDER_ID');
}

export function verifyOrder(order, owner, offer) {
  fields(order, ['orderId', 'buyerId', 'academyId', 'offerId', 'amount', 'currency', 'days'], 'INVALID_ORDER');
  validateOrderId(order.orderId);
  for (const [key, value] of Object.entries({ ...owner, ...offer })) {
    requireValue(order[key] === value, 'ORDER_MISMATCH');
  }
}

export function verifyCallback(input) {
  fields(input, ['orderId', 'amount', 'paymentKey'], 'INVALID_CALLBACK');
  validateOrderId(input.orderId);
  const { paymentKey } = input;
  // 합성 값만 허용한다. 외부 식별자의 내부 형식을 해석하지 않는다.
  requireValue(typeof paymentKey === 'string' && /^SIM_PAY_\d{1,8}$/.test(paymentKey), 'INVALID_CALLBACK');
  return { ...input };
}

export function buildRequest(action, order) {
  requireValue(['confirm', 'lookup', 'cancel'].includes(action), 'INVALID_ACTION');
  const { paymentKey, orderId, amount, confirmKey, cancelKey } = order;
  const path = '/v1/payments/' + encodeURIComponent(paymentKey);
  if (action === 'lookup') return { method: 'GET', path };
  const confirm = action === 'confirm';
  return {
    method: 'POST',
    path: confirm ? '/v1/payments/confirm' : path + '/cancel',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': confirm ? confirmKey : cancelKey },
    body: confirm ? { paymentKey, orderId, amount } : { cancelReason: '모의 학원 이용권 전액 취소' }
  };
}

// 잘못된 날짜의 자동 보정과 환경별 로컬 시간 해석을 거른다.
function timestamp(value) {
  if (typeof value !== 'string') return NaN;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return NaN;
  const local = Date.parse(match[1] + 'Z');
  if (!Number.isFinite(local) || new Date(local).toISOString().slice(0, 19) !== match[1]) return NaN;
  return Date.parse(value);
}

const review = Object.freeze({ status: 'REVIEW' });

// null은 조회 후에도 결과를 확정할 수 없다는 뜻. 승인/취소 중이라면 계속 권한을 보류한다.
export function inspectPayment(row, data, now) {
  if (!data || data.mId !== MOCK_MID || data.type !== 'NORMAL' || data.currency !== row.currency ||
      data.orderId !== row.orderId || data.paymentKey !== row.paymentKey ||
      data.totalAmount !== row.amount) return review;
  if (data.status === 'ABORTED' || data.status === 'EXPIRED') {
    return row.status === 'CONFIRMING' ? { status: 'FAILED' } : review;
  }
  if (['READY', 'IN_PROGRESS'].includes(data.status)) {
    return row.status === 'CONFIRMING' ? null : review;
  }

  const start = timestamp(data.approvedAt);
  const end = start + row.days * DAY;
  if (!['카드', '간편결제'].includes(data.method) || !Number.isFinite(start) ||
      start < Math.floor(row.issuedAt / 1000) * 1000 || start > now ||
      !Number.isFinite(new Date(end).getTime()) ||
      (row.startsAt !== undefined && row.startsAt !== start)) return review;

  if (data.status === 'DONE') {
    const clear = data.cancels === null || (Array.isArray(data.cancels) && !data.cancels.length);
    if (data.balanceAmount !== row.amount || !clear) return review;
    if (row.status === 'CANCELING') return null;
    return { status: 'PAID', startsAt: start, endsAt: end };
  }
  // 한 번에 전액 취소된 건만 자동 처리한다. 부분 취소 합산은 지원하지 않는다.
  if (data.status !== 'CANCELED' || data.balanceAmount !== 0 ||
      !Array.isArray(data.cancels) || data.cancels.length !== 1) return review;
  const cancel = data.cancels[0], canceledAt = timestamp(cancel?.canceledAt);
  if (cancel?.cancelStatus !== 'DONE' || cancel.cancelAmount !== row.amount ||
      typeof cancel.transactionKey !== 'string' || !cancel.transactionKey.trim() ||
      cancel.transactionKey.length > 64 || cancel.transactionKey !== data.lastTransactionKey ||
      !Number.isFinite(canceledAt) || canceledAt < start || canceledAt > now) return review;
  return { status: 'CANCELED', canceledAt };
}
