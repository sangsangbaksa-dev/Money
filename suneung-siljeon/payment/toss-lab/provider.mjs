// 로컬 서버의 국내 일반결제 테스트 전용. 설정과 주문은 신뢰하는 서버에서만 받는다.
import { Buffer } from 'node:buffer';

const API = 'https://api.tosspayments.com/v1/payments/';
const REQUEST_MS = 60_000;
const fail = code => Object.assign(new Error(code), { code });
const visible = (value, max) => typeof value === 'string' && value.length > 0 &&
  value.length <= max && /^[!-~]+$/.test(value);

// 접근자·추가 필드·원본 객체의 이후 변경이 요청에 영향을 주지 않도록 값만 복사한다.
function read(value, allowed, code) {
  try {
    if (!value || Object.getPrototypeOf(value) !== Object.prototype) throw fail(code);
    const copy = Object.create(null);
    for (const key of Reflect.ownKeys(value)) {
      const field = Object.getOwnPropertyDescriptor(value, key);
      if (!allowed.includes(key) || !field?.enumerable || !Object.hasOwn(field, 'value')) throw fail(code);
      copy[key] = field.value;
    }
    return copy;
  } catch {
    throw fail(code);
  }
}

function requestData(input, post) {
  const names = ['orderId', 'paymentKey', 'amount'];
  if (post) names.push('idempotencyKey');
  const row = read(input, names, 'INVALID_INPUT');
  const { orderId, paymentKey, amount, idempotencyKey } = row;
  if (typeof orderId !== 'string' || !/^[A-Za-z0-9_=-]{6,64}$/.test(orderId) ||
      !visible(paymentKey, 200) || paymentKey === '.' || paymentKey === '..' ||
      !Number.isSafeInteger(amount) || amount <= 0 || (post && !visible(idempotencyKey, 300))) {
    throw fail('INVALID_INPUT');
  }
  return row;
}

// 시간대가 빠졌거나 실제로 없는 날짜가 다음 달로 자동 보정되는 경우를 제외한다.
function timestamp(value) {
  if (typeof value !== 'string') return NaN;
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d{1,3})?(Z|[+-]\d\d:\d\d)$/.exec(value);
  if (!m) return NaN;
  const wall = Date.parse(m[1] + 'Z');
  return Number.isFinite(wall) && new Date(wall).toISOString().slice(0, 19) === m[1] ? Date.parse(value) : NaN;
}

function inspect(payment, order, mid, action) {
  if (!payment || typeof payment !== 'object' || Array.isArray(payment)) return 'PROVIDER_RESPONSE';
  if (payment.mId !== mid || payment.orderId !== order.orderId || payment.paymentKey !== order.paymentKey ||
      payment.totalAmount !== order.amount || payment.currency !== 'KRW' || payment.country !== 'KR' ||
      payment.type !== 'NORMAL') return 'PAYMENT_MISMATCH';

  // Payment의 표준 필드로 테스트 여부를 추정하지 않는다. 명시적인 반대 표시도 통과시키지 않는다.
  if ((Object.hasOwn(payment, 'isTest') && payment.isTest !== true) ||
      (Object.hasOwn(payment, 'testMode') && payment.testMode !== true) ||
      (Object.hasOwn(payment, 'livemode') && payment.livemode !== false)) return 'PAYMENT_MISMATCH';

  if (payment.status !== 'DONE' && payment.status !== 'CANCELED') return 'PAYMENT_STATUS';
  if (!['카드', '간편결제'].includes(payment.method) || payment.virtualAccount != null ||
      payment.transfer != null || payment.mobilePhone != null || payment.giftCertificate != null) return 'PAYMENT_MISMATCH';
  const approved = timestamp(payment.approvedAt);
  if (!Number.isFinite(approved) || payment.failure != null ||
      (payment.requestedAt != null && !(timestamp(payment.requestedAt) <= approved))) return 'PAYMENT_STATUS';

  const { balanceAmount, status, cancels, lastTransactionKey } = payment;
  if (status === 'DONE' && action !== 'cancel' && balanceAmount === order.amount &&
      (cancels === null || (Array.isArray(cancels) && !cancels.length))) return 'DONE';
  if (status !== 'CANCELED' || action === 'confirm' || balanceAmount !== 0 ||
      !Array.isArray(cancels) || cancels.length !== 1) return 'PAYMENT_STATUS';

  const entry = cancels[0];
  if (entry?.cancelStatus !== 'DONE' || entry.cancelAmount !== order.amount ||
      (Object.hasOwn(entry, 'refundableAmount') && entry.refundableAmount !== 0) ||
      !visible(entry.transactionKey, 64) || entry.transactionKey !== lastTransactionKey ||
      !(timestamp(entry.canceledAt) >= approved)) return 'PAYMENT_STATUS';
  return 'CANCELED';
}

function requestOptions(action, row, authorization, signal) {
  const headers = { Authorization: authorization, Accept: 'application/json' };
  const init = { method: 'GET', headers, signal, redirect: 'error', credentials: 'omit', cache: 'no-store' };
  const { orderId, paymentKey, amount } = row;
  const path = API + encodeURIComponent(paymentKey);
  if (action === 'lookup') return { url: path, init };

  init.method = 'POST';
  headers['Content-Type'] = 'application/json';
  headers['Idempotency-Key'] = row.idempotencyKey;
  if (action === 'confirm') {
    init.body = JSON.stringify({ paymentKey, orderId, amount });
    return { url: API + 'confirm', init };
  }
  // 취소 금액을 생략하면 전액 취소가 된다. 외부 문구나 환불 계좌를 전달하지 않는다.
  init.body = JSON.stringify({ cancelReason: '테스트 결제 전액 취소' });
  return { url: path + '/cancel', init };
}

export function createTestProvider(options) {
  const config = read(options, ['secretKey', 'mid', 'fetchImpl'], 'INVALID_CONFIG');
  const { secretKey, mid } = config;
  const send = Object.hasOwn(config, 'fetchImpl') ? config.fetchImpl : globalThis.fetch;
  if (!visible(secretKey, 512) || !/^test_sk_[A-Za-z0-9_-]+$/.test(secretKey) ||
      !visible(mid, 64) || typeof send !== 'function') throw fail('INVALID_CONFIG');
  const authorization = 'Basic ' + Buffer.from(secretKey + ':', 'utf8').toString('base64');

  async function request(action, order) {
    const controller = new AbortController();
    const { url, init } = requestOptions(action, order, authorization, controller.signal);
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(); }, REQUEST_MS);
    });
    let code = 'PROVIDER_NETWORK';
    try {
      const response = await Promise.race([send(url, init), deadline]);
      code = 'PROVIDER_RESPONSE';
      if (response.redirected || (response.url && response.url !== url) ||
          (response.status >= 300 && response.status < 400)) {
        code = 'PROVIDER_REDIRECT';
      } else if (response.status !== 200) {
        code = 'PROVIDER_HTTP';
      } else {
        const body = await Promise.race([response.json(), deadline]);
        const result = inspect(body, order, mid, action);
        if (result === 'DONE' || result === 'CANCELED') {
          return { status: result, method: body.method, approved: timestamp(body.approvedAt), last: body.lastTransactionKey };
        }
        code = result;
      }
    } catch {
      // 원래 오류·요청 주소·응답 본문을 오류 객체나 로그에 싣지 않는다.
      if (controller.signal.aborted) code = 'PROVIDER_TIMEOUT';
    } finally {
      clearTimeout(timer);
    }
    // 오류 본문을 읽지 않은 경우에도 연결을 정리한다.
    if (!controller.signal.aborted) controller.abort();
    throw fail(code);
  }

  async function run(action, input) {
    const order = requestData(input, action !== 'lookup');
    // 취소 경로에는 결제 식별자만 있으므로 주문과 원금을 변경 전에 먼저 대조한다.
    const prior = action === 'cancel' ? await request('lookup', order) : null;
    const result = prior?.status === 'CANCELED' ? prior : await request(action, order);
    if (prior?.status === 'DONE' &&
        (prior.method !== result.method || prior.approved !== result.approved || prior.last === result.last)) {
      throw fail('PAYMENT_MISMATCH');
    }
    return { status: result.status, amount: order.amount };
  }

  return Object.freeze({
    confirm: input => run('confirm', input),
    lookup: input => run('lookup', input),
    cancel: input => run('cancel', input)
  });
}
