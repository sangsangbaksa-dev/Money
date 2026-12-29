// 사내 리허설. 모든 수치와 주문은 메모리에만 있는 예시다.
import assert from 'node:assert/strict';
import { createRehearsal } from './rehearsal.mjs';
import { createMemoryStore, createReplayTransport, example } from './sandbox.mjs';

const { owner, offer, order, callback, paid, canceled } = example();
const transport = createReplayTransport([
  'timeout', { status: 200, body: paid }, { status: 200, body: canceled }
]);
let time = Date.parse(paid.approvedAt) - 10_000;
const trial = createRehearsal({ store: createMemoryStore(), transport, offer, now: () => time });

console.log('합성 주문으로만 진행합니다. 실제 승인·청구·환불은 없습니다.');
function check(label, state, expected, active) {
  assert.equal(state.simulation, true);
  assert.equal(state.status, expected);
  assert.equal(state.active, active);
  console.log(label + ' → ' + state.status + ' · 모의 이용권 ' + (active ? '허용' : '차단'));
}

check('학원 주문 발행', await trial.issue(owner, order), 'READY', false);
time = Date.parse(paid.approvedAt);
check('승인 응답 시간 초과 후 조회', await trial.confirm(owner, callback), 'PAID', true);
check('같은 콜백 다시 도착', await trial.confirm(owner, callback), 'PAID', true);
time = Date.parse(canceled.cancels[0].canceledAt);
check('전액 취소 확인', await trial.cancel(owner, order.orderId), 'CANCELED', false);
check('늦은 승인 콜백', await trial.confirm(owner, callback), 'CANCELED', false);
assert.deepEqual(transport.requests().map(r => r.method), ['POST', 'GET', 'POST']);
console.log('모의 승인 1회, 조회 1회, 취소 1회. 외부 통신 0회.');
