# 모의 주문과 하루 지급액 대조하기

사내 교육용 합성 자료만 씁니다. 실제 토스페이먼츠 정산서나 판매 조건과 호환된다고 가정하지 않습니다. 고객 자료, 실제 거래 내역, 상점 정보, 인증키를 입력하지 마세요. 학생 앱의 이용권과 결제 상태는 바뀌지 않습니다.

## 먼저 확인할 숫자

연습 주문 1건을 123원에 승인하고, 같은 날 전액 취소합니다. 승인 수수료를 3원, 돌아온 수수료를 2원으로 정합니다. 임의로 만든 숫자입니다.

| 모의 거래 | 거래 금액 | 수수료 | 지급액 |
| --- | ---: | ---: | ---: |
| 승인 | +123 | +3 | +120 |
| 전액 취소 | -123 | -2 | -121 |
| 합계 | 0 | +1 | -1 |

결과는 매출 123원, 환불 123원, 순수수료 1원, 순지급액 -1원입니다. 승인과 환불을 각각 기록하고, 순지급액이 음수라도 0으로 바꾸지 않습니다. 취소된 모의 이용권은 닫혀 있어야 합니다.

## 실행

저장소 루트에서 검사를 실행합니다. 패키지 설치, 네트워크, 데이터베이스, 환경 변수 없이 동작합니다.

```sh
node suneung-siljeon/scripts/test-toss-reconcile.mjs
```

Node.js 26에서 파일 읽기 범위를 제한하고 쓰기와 네트워크 권한을 주지 않는 실행 방법입니다.

```sh
node --permission --allow-fs-read=suneung-siljeon/payment/toss --allow-fs-read=suneung-siljeon/scripts/test-toss-reconcile.mjs suneung-siljeon/scripts/test-toss-reconcile.mjs
```

## 판매자 교육용 예시

저장소 루트에서 PowerShell로 아래 블록 전체를 실행합니다. [기존 리허설](README.md)의 `example()`을 사용합니다. `issue`, `confirm`, `cancel`은 모두 메모리에서 진행합니다.

```powershell
@'
const { example, createReplayTransport, createMemoryStore } = await import('./suneung-siljeon/payment/toss/sandbox.mjs');
const { createRehearsal } = await import('./suneung-siljeon/payment/toss/rehearsal.mjs');
const { reconcileSimulation } = await import('./suneung-siljeon/payment/toss/reconcile.mjs');
const { owner, offer, order, callback, paid, canceled } = example();
const { orderId } = order;
const store = createMemoryStore();
const payments = [paid, canceled];
const transport = createReplayTransport(payments.map(body => ({ status: 200, body })));
let asOf = Date.parse(paid.approvedAt);
const trial = createRehearsal({ store, transport, offer, now: () => asOf });
await trial.issue(owner, order);
await trial.confirm(owner, callback);
asOf = Date.parse(canceled.cancels[0].canceledAt);
await trial.cancel(owner, orderId);
const orders = [await store.transaction(orderId, row => row)];
const entitlements = [await trial.status(owner, orderId)];
const payouts = [{
  day: '2030-01-01', status: 'PAID',
  items: [
    { orderId, transactionKey: paid.lastTransactionKey, amount: 123, fee: 3 },
    { orderId, transactionKey: canceled.lastTransactionKey, amount: -123, fee: -2 }
  ],
  sales: 123, refunds: 123, fees: 1, net: -1
}];
const input = { asOf, orders, entitlements, payments, payouts };
console.dir(reconcileSimulation(input), { depth: null });
payouts[0].status = 'HELD';
console.dir(reconcileSimulation(input), { depth: null });
'@ | node --permission --allow-fs-read=suneung-siljeon/payment/toss --input-type=module
```

첫 결과에서 `complete`가 `true`, `matched`가 2, 주문 상태가 `CANCELED`이고 `totals.net`이 -1인지 확인합니다. 두 번째 결과는 같은 거래의 지급만 보류한 경우입니다. `PAYOUT_HELD`가 표시되고 합산한 금액은 0원입니다. 환불을 다시 요청할 필요는 없습니다.

## 어떤 자료를 비교하나요

[reconcileSimulation](reconcile.mjs)은 인수 하나만 받아 같은 입력에 같은 결과를 돌려줍니다. 명세를 저장하거나 재승인·재취소하지 않습니다.

| 입력 | 이 연습에서 쓰는 형식 |
| --- | --- |
| `asOf` | 기준 시각을 나타내는 정수 밀리초입니다. 같은 시각에 주문과 이용권을 조회합니다. |
| `orders` | `createMemoryStore()`에서 읽은 현재 모의 주문을 주문당 한 건 넣습니다. 상품 금액과 기간, 발행·승인·만료·취소 시각을 보존합니다. |
| `entitlements` | 주문별 `trial.status` 결과입니다. 이용권은 승인 시각부터 만료 시각 직전까지만 열립니다. |
| `payments` | `example()`의 `paid`와 같은 모의 응답 본문을 사용합니다. 전액 취소는 승인과 취소 응답을 모두 넣습니다. 조회를 반복한 사본, 부분 취소, 분할 환불은 합산하지 않습니다. |
| `payouts` | 한국 시간(UTC+9) 거래일마다 명세 한 건을 넣습니다. `day`는 실제 은행 입금일을 의미하지 않습니다. `status`는 지급한 `PAID` 또는 보류한 `HELD`입니다. |

- `items`에는 주문·거래 식별자, 부호 있는 거래 금액 `amount`와 수수료 `fee`를 넣습니다. 승인 수수료는 0원 이상, 취소 때 돌아오는 수수료는 0원 이하로 표기합니다. 원래 수수료보다 많이 돌려받거나 금액보다 큰 수수료는 인정하지 않습니다.
- 하루 명세의 `sales`와 `refunds`는 각각 양수 또는 0입니다. `fees`는 수수료와 환입의 합입니다. `net = sales - refunds - fees`입니다. 원화 정수만 받고 안전한 정수 범위를 넘는 합계는 `TOTAL_OVERFLOW`로 중단합니다.
- 주문·이용권·결제 이력 또는 거래별 명세가 불일치하면 해당 주문을 합계에서 제외합니다. 명세의 일자 중복, 합계 오류, 지급 보류는 그날 전체를 제외합니다. 전날 승인 지급이 일치하고 다음 날 취소 지급만 보류되면 전날 지급은 합산합니다.
- `days`에는 날짜별 합산한 거래 수 `matched`와 제외한 명세 행 수 `excluded`가 나옵니다. 누락된 행은 주문의 `issues`에서 확인합니다. `complete`가 `false`이면 `totals`는 확인된 지급분만 나타냅니다. 대조할 주문이 없을 때도 완료로 표시하지 않습니다.

## 결과에 따른 확인 순서

| 표시 | 확인할 사항 |
| --- | --- |
| `ACTIVE`, `TERM_EXPIRED` | 정상 승인입니다. 이용 기간이 끝나도 기존 매출은 남습니다. |
| `CANCELED` | 단일 전액 취소, 잔액 0원, 취소 시각과 이용권 차단이 일치합니다. 지급 보류는 별도로 확인합니다. |
| `PAYMENT_EXPIRED`, `FAILED` | 승인 전 만료·실패입니다. 지급을 합산하지 않습니다. |
| `READY`, `PROCESSING`, `UNCERTAIN` | 주문만 발행했거나 승인·취소가 진행 중이거나 조회 결과가 불명확합니다. 원래 리허설의 조회와 저장 결과부터 확인합니다. |
| `UNMATCHED`, `MISSING_*`, `DUPLICATE_*` | 원본 합성 자료와 순서를 대조합니다. 먼저 도착한 행을 임의로 채택하지 않습니다. |
| `AMOUNT_MISMATCH`, `BALANCE_MISMATCH`, `CANCELLATION_MISMATCH`, `ENTITLEMENT_MISMATCH` | 주문 금액·잔액·전액 취소 이력·이용권 기간과 현재 상태를 대조합니다. |
| `DAY_MISMATCH`, `ITEM_AMOUNT_MISMATCH`, `FEE_MISMATCH` | 한국 자정 경계, 거래 부호와 수수료 환입을 확인합니다. |
| `PAYOUT_HELD`, `DAILY_TOTAL_MISMATCH` | 보류 여부와 하루 합계를 확인한 뒤 전체 합성 자료로 다시 대조합니다. |

이 검사는 전달한 자료 사이의 일치 여부만 확인합니다. 모든 자료에서 동시에 빠진 주문, 계약상 수수료율, 실제 입금, 회계·세무 처리, 유료 출시 가능 여부는 판단하지 않습니다.
