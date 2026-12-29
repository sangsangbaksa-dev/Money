// 서버의 주문 점검과 권한 전이를 로컬에서 재현한다. 앱과 연결하는 진입점은 없다.
import { randomUUID } from 'node:crypto';
import {
  buildRequest, DAY, fields, inspectPayment, requireValue, validateOffer, validateOrderId,
  validateOwner, verifyCallback, verifyOrder
} from './protocol.mjs';
import { replayFor } from './sandbox.mjs';

const pending = ['CONFIRMING', 'CANCELING', 'VERIFYING'];

function view(row, now) {
  const paid = row.status === 'PAID';
  return {
    simulation: true,
    orderId: row.orderId,
    status: row.status,
    active: paid && row.startsAt <= now && now < row.endsAt,
    startsAt: paid ? row.startsAt : null,
    endsAt: paid ? row.endsAt : null
  };
}

export function createRehearsal(options) {
  const optional = ['now', 'timeoutMs'].filter(key => Object.hasOwn(options ?? {}, key));
  fields(options, ['store', 'transport', 'offer', ...optional], 'OFFLINE_ONLY');
  const { store, transport, now = Date.now, timeoutMs = 100 } = options;
  const send = replayFor(transport), offer = validateOffer(options.offer);
  requireValue(typeof store?.transaction === 'function' && typeof now === 'function' &&
    Number.isInteger(timeoutMs) && timeoutMs >= 1 && timeoutMs <= 10_000, 'INVALID_CONFIG');

  function clock() {
    const t = now();
    requireValue(Number.isSafeInteger(t) && Number.isFinite(new Date(t).getTime()), 'INVALID_CLOCK');
    return t;
  }

  function owned(actor, orderId, update) {
    validateOrderId(orderId);
    return store.transaction(orderId, (row, save) => {
      requireValue(row && row.buyerId === actor.buyerId && row.academyId === actor.academyId, 'NOT_OWNER');
      // 주문 발행 당시의 승인된 상품 버전과 대조한다. 현재 가격으로 기존 주문을 덮어쓰지 않는다.
      requireValue(Object.keys(offer).every(k => row[k] === offer[k]), 'ORDER_MISMATCH');
      return update(row, save);
    });
  }

  async function issue(owner, order) {
    const actor = validateOwner(owner);
    verifyOrder(order, actor, offer);
    const orderId = order.orderId;
    return store.transaction(orderId, (existing, save) => {
      requireValue(!existing, 'ORDER_EXISTS');
      const issuedAt = clock();
      requireValue(Number.isFinite(new Date(issuedAt + offer.days * DAY).getTime()), 'INVALID_OFFER');
      const row = { ...actor, ...offer, orderId, issuedAt, status: 'READY', revision: 1 };
      save(row);
      return view(row, issuedAt);
    });
  }

  async function response(action, row) {
    const request = buildRequest(action, row);
    let timer;
    try {
      const elapsed = new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); });
      const reply = await Promise.race([send(request), elapsed]);
      return reply?.status === 200 ? reply : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // 1. 권한·주문을 대조하고 전송 의도와 멱등키를 먼저 확정한다.
  function reserve(actor, orderId, action, callback) {
    return owned(actor, orderId, (row, save) => {
      const unchanged = () => ({ result: view(row, clock()) });
      if (action === 'confirm') {
        requireValue(callback.amount === row.amount || callback.amount === String(row.amount), 'AMOUNT_MISMATCH');
        requireValue(!row.paymentKey || row.paymentKey === callback.paymentKey, 'PAYMENT_MISMATCH');
        if (row.status !== 'READY') return unchanged();
        row.paymentKey = callback.paymentKey;
        row.confirmKey = randomUUID();
        row.status = 'CONFIRMING';
      } else if (action === 'cancel') {
        if (row.status === 'CANCELED' || row.status === 'CANCELING') return unchanged();
        requireValue(row.status === 'PAID', 'NOT_PAID');
        row.cancelKey = randomUUID();
        row.status = 'CANCELING';
      } else if (row.status === 'PAID') {
        row.status = 'VERIFYING';
      } else if (pending.includes(row.status)) {
        return { job: row };
      } else {
        return unchanged();
      }
      row.revision++;
      save(row);
      return { job: row };
    });
  }

  async function run(owner, orderId, action, callback) {
    const actor = validateOwner(owner);
    const { result, job } = await reserve(actor, orderId, action, callback);
    if (!job) return result;

    // 2. 저장소 잠금을 풀고 모의 요청을 보낸다. 불명확한 POST는 한 번 조회만 한다.
    let reply = await response(action, job);
    if (!reply && action !== 'lookup') reply = await response('lookup', job);

    // 3. 뒤늦은 응답이 이미 바뀐 주문을 되살리지 못하게 한다. 상태와 권한은 함께 확정한다.
    return owned(actor, orderId, (row, save) => {
      const time = clock();
      if (reply && row.revision === job.revision && row.status === job.status) {
        const next = inspectPayment(row, reply.body, time);
        if (next) {
          Object.assign(row, next);
          row.revision++;
          save(row);
        }
      }
      return view(row, time);
    });
  }

  return Object.freeze({
    issue,
    async confirm(owner, input) {
      const callback = verifyCallback(input);
      return run(owner, callback.orderId, 'confirm', callback);
    },
    async cancel(owner, orderId) { return run(owner, orderId, 'cancel'); },
    async reconcile(owner, orderId) { return run(owner, orderId, 'lookup'); },
    async status(owner, orderId) {
      return owned(validateOwner(owner), orderId, row => view(row, clock()));
    }
  });
}
