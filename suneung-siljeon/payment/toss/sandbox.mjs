// 비공개 리허설 전용. 데이터는 프로세스 메모리에만 두고 요청은 미리 채운 응답과 짝짓는다.
import { fields, MOCK_MID, requireValue } from './protocol.mjs';

export function createMemoryStore() {
  const rows = new Map(), payments = new Map();
  return Object.freeze({
    async transaction(orderId, update) {
      // 이 콜백은 동기 실행한다. 중간에 다른 요청이 끼어들거나 예외가 난 변경이 남지 않는다.
      let staged;
      const current = rows.get(orderId);
      const result = update(structuredClone(current), row => { staged = structuredClone(row); });
      requireValue(!result?.then, 'ASYNC_TRANSACTION');
      if (staged) {
        requireValue(staged.orderId === orderId, 'INVALID_ORDER_ID');
        if (staged.paymentKey) {
          const occupied = payments.get(staged.paymentKey);
          requireValue(!occupied || occupied === orderId, 'PAYMENT_ALREADY_BOUND');
          payments.set(staged.paymentKey, orderId);
        }
        rows.set(orderId, staged);
      }
      return result;
    }
  });
}

const replays = new WeakMap();

export function createReplayTransport(steps) {
  requireValue(Array.isArray(steps), 'FIXTURES_ONLY');
  for (const step of steps) {
    if (step === 'timeout' || step === 'disconnect') continue;
    fields(step, ['status', 'body'], 'FIXTURES_ONLY');
    requireValue(Number.isInteger(step.status), 'FIXTURES_ONLY');
  }
  const queue = structuredClone(steps), history = [];
  const handle = Object.freeze({ requests: () => structuredClone(history) });
  replays.set(handle, async request => {
    history.push(structuredClone(request));
    const next = queue.shift();
    if (next === 'timeout') return new Promise(() => {});
    if (!next || next === 'disconnect') throw new Error('NO_RESPONSE');
    return next;
  });
  return handle;
}

export function replayFor(handle) {
  // 임의의 HTTP 함수, 주소, 환경 변수나 인증 헤더는 받지 않는다.
  requireValue(replays.has(handle), 'OFFLINE_ONLY');
  return replays.get(handle);
}

// 가격·기간·시각은 테스트용 임의 값이다. 매 실행마다 독립된 객체를 만든다.
export function example() {
  const owner = { role: 'owner', buyerId: 'SIM_BUYER_1', academyId: 'SIM_ACADEMY_1' };
  const offer = { offerId: 'SIM_TERM_1', currency: 'KRW', amount: 123, days: 2 };
  const order = { orderId: 'SIM_ORDER_1', buyerId: owner.buyerId, academyId: owner.academyId, ...offer };
  const callback = { orderId: order.orderId, amount: String(order.amount), paymentKey: 'SIM_PAY_1' };
  const approvedAt = '2030-01-01T12:00:00+09:00', canceledAt = '2030-01-01T12:00:30+09:00';
  const paid = {
    mId: MOCK_MID, type: 'NORMAL', method: '카드', currency: 'KRW',
    orderId: order.orderId, paymentKey: callback.paymentKey, totalAmount: offer.amount,
    balanceAmount: offer.amount, status: 'DONE', approvedAt, cancels: null, lastTransactionKey: 'SIM_TX_1'
  };
  const canceled = {
    ...paid, status: 'CANCELED', balanceAmount: 0, lastTransactionKey: 'SIM_TX_2',
    cancels: [{ transactionKey: 'SIM_TX_2', cancelAmount: offer.amount, cancelStatus: 'DONE', canceledAt }]
  };
  return { owner, offer, order, callback, paid, canceled };
}
