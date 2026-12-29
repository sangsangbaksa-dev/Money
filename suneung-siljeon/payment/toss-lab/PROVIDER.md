# 국내 일회 결제 테스트용 서버 어댑터

[provider.mjs](provider.mjs)는 결제창 v2를 사용하는 로컬 테스트 서버에서만 씁니다. 공개 앱·운영 결제·자동결제·가상계좌·부분 취소·이용권 지급은 지원하지 않습니다. [기존 모의 리허설](../toss/README.md)은 계속 메모리 전용입니다.

**모의 검사에는 실제 키가 필요 없습니다.** 이 어댑터에는 결제창을 여는 코드가 없습니다. 모듈을 가져오거나 인스턴스를 만들 때는 통신하지 않습니다. 전송 함수를 생략한 채 메서드를 호출하면 서버의 `fetch`가 토스페이먼츠의 테스트 결제 요청을 외부로 보낼 수 있습니다. 모의 검사에는 반드시 대역을 사용하세요.

## 서버와 맞출 약속

`createTestProvider({ secretKey, mid, fetchImpl })`에 서버가 보관하는 개별 연동용 테스트 시크릿 키, 그 키와 연결된 상점 ID, 선택적 전송 함수를 넘깁니다. `fetchImpl`은 `fetch(url, init)`과 같은 형식으로 `Response`를 돌려주는 서버 전용 함수입니다. 이 함수에는 인증 헤더도 전달되므로 신뢰하는 대역만 넣습니다. 기본 전송을 쓰는 서버에서는 이 속성을 생략합니다. `null`이나 `undefined`를 명시하면 설정 오류로 중단합니다. 브라우저에 키·인증 헤더·원본 응답을 주거나 요청·오류를 그대로 기록하지 않습니다.

- [API 키 안내](https://docs.tosspayments.com/reference/using-api/api-keys)와 [통합결제창 연동 안내](https://docs.tosspayments.com/guides/v2/payment-window/integration)에 맞춰 같은 상점의 클라이언트 키와 시크릿 키를 짝지어야 합니다. 이 모듈은 `test_sk_` 형식만 받습니다. 위젯·라이브 키와 임의 API 주소는 거부합니다. 형식 검사만으로 발급 사실이나 상점 소유권을 확인할 수는 없습니다.
- 2026년 12월 30일 확인한 [코어 API의 Payment 객체](https://docs.tosspayments.com/reference)에는 테스트 여부를 보증하는 표준 필드가 없습니다. 테스트 키를 강제하고 응답의 `mId`가 서버 설정과 같은지 확인합니다. 추가로 `isTest`·`testMode`·`livemode`가 있으면 테스트와 모순되는 값을 거부합니다. 이 추가 검사는 로컬 정책입니다.
- 브라우저가 돌려준 주문번호와 금액은 서버가 미리 저장한 주문과 먼저 대조합니다. 주문 소유권, 상품 가격, 요청 권한과 중복 처리 여부는 호출자가 확인합니다. 한 결제 식별자가 여러 주문에 걸리지 않도록 보관합니다.

| 메서드 | 서버 입력 | 성공 결과 |
| --- | --- | --- |
| `confirm` | `{ orderId, paymentKey, amount, idempotencyKey }` | `{ status: 'DONE', amount }` |
| `lookup` | `{ orderId, paymentKey, amount }` | `{ status: 'DONE', amount }` 또는 `{ status: 'CANCELED', amount }` |
| `cancel` | `{ orderId, paymentKey, amount, idempotencyKey }` | `{ status: 'CANCELED', amount }` |

`amount`는 양의 안전한 원화 정수로, 취소 후에도 원래 주문 금액입니다. `orderId`는 영문 대소문자·숫자·`-`·`_`·`=`로 된 6~64자입니다. [식별자 처리 원칙](https://docs.tosspayments.com/reference/using-api/req-res)에 따라 `paymentKey`는 최대 200자의 공백 없는 ASCII 문자열로 비교하고, 경로에는 인코딩해서 넣습니다. 경로로 해석되는 `.`과 `..`은 받지 않습니다.

## 승인과 취소

[결제창 v2 승인 절차](https://docs.tosspayments.com/guides/v2/payment-window/integration)와 [코어 API](https://docs.tosspayments.com/reference)의 표준 호스트 `api.tosspayments.com`만 HTTPS로 호출합니다.

1. 인증 뒤 유효한 10분 안에 `POST /v1/payments/confirm`으로 주문번호·결제 식별자·금액을 보냅니다. 국내 `KR`, 원화 `KRW`, 일반결제 `NORMAL`의 카드·간편결제만 받습니다. 상점과 주문 정보, 승인 시각, 전액 잔액, 취소 이력 부재를 확인합니다.
2. `GET /v1/payments/{paymentKey}`로 현재 상태를 조회합니다. 승인 결과가 불확실하면 새 주문을 만들기 전에 같은 주문을 조회합니다. 미확정 상태에서는 이용권을 열지 않습니다.
3. `cancel`도 먼저 조회합니다. 이미 전액 취소가 확인되면 여기서 끝냅니다. 그 외에는 승인 정보가 맞아야 `POST /v1/payments/{paymentKey}/cancel`에 고정 취소 사유만 보냅니다. 취소 금액을 생략해 전액 취소를 요청합니다. 잔액 0원, 취소 완료 1건, 원금 전액, 마지막 거래 식별자와 취소 시각을 대조합니다. 직전 조회와 결제수단·원승인 시각이 같고 취소 거래 식별자가 승인 거래와 다른지도 확인합니다.

[인증 및 멱등 규칙](https://docs.tosspayments.com/reference/using-api/authorization)에 따라 시크릿 키 뒤에 콜론을 붙여 UTF-8·Base64로 인코딩한 Basic 헤더를 씁니다. 두 POST 동작에는 각기 다른 고유한 `Idempotency-Key`를 사용합니다. 주문별로 무작위 UUID 등을 요청 전에 저장하고 같은 작업에서는 같은 키를 유지합니다. 모듈은 공백 없는 ASCII 1~300자를 허용합니다. 공식 유효 기간은 첫 요청부터 15일입니다. 오류나 유효 기간 만료 뒤에 새 키로 자동 재시도하지 않습니다. 이 모듈에는 별도 저장소가 없습니다.

## 오류 처리

호출자는 `error.code`만 구분합니다. 전송 한 번마다 연결과 응답 읽기에 합계 60초를 둡니다. 이 시간과 키 512자·상점 ID 64자 상한은 로컬 정책입니다. 취소는 조회와 취소 요청에 각각 적용합니다. 리다이렉트는 따라가지 않습니다.

| 고정 코드 | 조치 |
| --- | --- |
| `INVALID_CONFIG`, `INVALID_INPUT` | 전송하지 않습니다. 서버 설정과 저장된 주문을 대조합니다. |
| `PROVIDER_NETWORK`, `PROVIDER_TIMEOUT`, `PROVIDER_REDIRECT` | 결과를 보류합니다. 기본 전송 함수가 리다이렉트를 거부하면 네트워크 오류로도 표시될 수 있습니다. |
| `PROVIDER_HTTP`, `PROVIDER_RESPONSE` | HTTP 200 외의 상태 또는 응답 해석 실패입니다. 원문을 노출하지 않고 기존 거래를 확인합니다. |
| `PAYMENT_MISMATCH`, `PAYMENT_STATUS` | 거래 정보·수단이 다르거나 승인·전액 취소가 확정되지 않았습니다. 권한 지급과 자동 처리를 중단합니다. 취소 요청을 보낸 후 응답이 불명확한 경우 같은 결제를 먼저 조회합니다. |

## 오프라인 검사

저장소 루트에서 Node.js 26으로 실행합니다. 전송 함수를 주입하고, 기본 전송 경로도 미리 대역으로 바꿉니다. 저장 파일과 환경 설정을 읽어 키를 찾거나 결제창을 열지 않습니다.

```sh
node --permission --allow-fs-read=suneung-siljeon/payment/toss-lab --allow-fs-read=suneung-siljeon/scripts/test-toss-lab-provider.mjs suneung-siljeon/scripts/test-toss-lab-provider.mjs
```

검사 범위는 합성 요청과 응답입니다. 실제 테스트 상점의 승인 가능 여부, 외부 서버의 응답 버전, 결제사 계약과 운영 결제는 확인하지 않습니다.
