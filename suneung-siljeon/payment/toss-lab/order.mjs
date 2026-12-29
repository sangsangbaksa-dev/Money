// 한 번의 실행에서 한 주문만 다룬다. 사용자 계정·영수증·실제 이용권을 만들지 않는다.
import { randomUUID } from 'node:crypto';

const amount = 1000;
const orderName = '수능실전 학원용 30일 이용권 (연동 시험)';
const reject = () => { throw new Error('ACTION_UNAVAILABLE'); };

export function createOrder({ provider, clientKey = '', now = Date.now } = {}) {
  const store = !!clientKey;
  if (store && (!/^test_ck_[a-zA-Z0-9_-]{1,480}$/.test(clientKey) || !provider)) reject();
  if (!store && provider) reject();
  let state = 'start', version = randomUUID(), row = null, pending = false;
  let localResult;
  const move = next => { state = next; version = randomUUID(); };
  const read = () => ({ version, state, amount, store, pending });
  const authorize = key => {
    row.paymentKey = key;
    row.authorized = now();
    move('review');
  };

  // 결제창의 복귀 주소는 승인 권한을 열지 않는다. 주문 번호와 금액을 검사하고
  // 원래 창으로 돌아온 운영자가 직접 승인 버튼을 눌러야 서버가 전송한다.
  function receive(pathname, query) {
    if (!store || pending || state !== 'window') return false;
    if (pathname === '/back/fail/' + row.ticket) {
      move('stopped');
      return true;
    }
    if (pathname !== '/back/ok/' + row.ticket) return false;
    const single = name => query.getAll(name).length === 1 ? query.get(name) : '';
    const key = single('paymentKey');
    if (single('orderId') !== row.orderId || single('amount') !== String(amount) ||
        !/^[!-~]{1,200}$/.test(key) || key === '.' || key === '..') {
      move('invalid');
      return false;
    }
    authorize(key);
    return true;
  }

  async function settle(method, interrupt = false) {
    const canceling = state === 'checkCancel' || method === 'cancel';
    const target = canceling ? 'checkCancel' : 'checkConfirm';
    const params = { orderId:row.orderId, paymentKey:row.paymentKey, amount };
    if (method !== 'lookup') params.idempotencyKey = method === 'cancel' ? row.cancelKey : row.confirmKey;
    pending = true;
    move(target);
    try {
      if (!store && method !== 'lookup') localResult = method === 'cancel' ? 'CANCELED' : 'DONE';
      const result = store ? await provider[method](params) : { status:localResult, amount };
      if (interrupt || result.amount !== amount) return;
      if (result.status === 'DONE' && method !== 'cancel') move(canceling ? 'retryCancel' : 'done');
      if (result.status === 'CANCELED' && method !== 'confirm') move('canceled');
    } catch {
      // 통신 오류나 불일치 시에는 승인·취소 요청을 다시 보내지 않고 조회만 허용한다.
    } finally {
      pending = false;
    }
  }

  async function act(action, token, origin) {
    if (pending || token !== version) reject();
    if (action === 'create' && state === 'start') {
      row = { orderId:randomUUID(), ticket:randomUUID(), confirmKey:randomUUID(), cancelKey:randomUUID() };
      if (!store) {
        authorize(randomUUID());
        return read();
      }
      move('window');
      return { ...read(), checkout:{
        clientKey, customerKey:randomUUID(),
        details:{ method:'CARD', orderId:row.orderId, orderName, amount:{ currency:'KRW', value:amount },
          windowTarget:'self', successUrl:origin+'/back/ok/'+row.ticket, failUrl:origin+'/back/fail/'+row.ticket }
      }};
    }
    if (action === 'stop' && ['window','review'].includes(state)) move('stopped');
    else if (action === 'reset' && ['stopped','canceled','invalid'].includes(state)) {
      row = null;
      localResult = undefined;
      move('start');
    } else if ((action === 'confirm' || (!store && action === 'interrupt')) && state === 'review') {
      const at = now();
      if (!Number.isSafeInteger(row.authorized) || !Number.isSafeInteger(at) ||
          at - row.authorized >= 9 * 60_000 || at < row.authorized) move('stopped');
      else await settle('confirm', action === 'interrupt');
    } else if (action === 'cancel' && ['done','retryCancel'].includes(state)) await settle('cancel');
    else if (action === 'lookup' && ['checkCancel','checkConfirm'].includes(state)) await settle('lookup');
    else reject();
    return read();
  }
  return { read, receive, act };
}
