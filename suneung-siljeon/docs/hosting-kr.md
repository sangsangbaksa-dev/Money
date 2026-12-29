# 수능실전 국내 판매 전 호스팅 검토

2026년 12월 30일 한국 시간 기준. 저장소의 배포 설정과 공개 문서를 대조했다. 현재 계약, 배포된 파일, 실제 응답, 계정 설정은 조회하지 않았다. 사업자·판매 조건은 [국내 출시 준비](launch-kr.md)에서 별도로 확인한다.

현재 프로젝트는 Vercel Hobby로 확인했다. 영업에는 오프라인 체험 파일을 쓰고 웹에서 판매를 열기 전에 호스팅을 결정한다.

**추가 고정비 없이 시작할 후보는 [Netlify Free](netlify-operations-kr.md)다.** 월 300크레딧을 팀이 함께 쓴다. 다 쓰면 같은 팀의 모든 사이트가 중단될 수 있다. [월 사용량 계산기](hosting-cost.html)에 예상 방문 수, 배포 횟수와 실제 측정값을 넣고 [별도 배포 절차](../hosting/README.md)를 확인한다. 다른 주소를 쓸 때는 학생 기록 이전과 로그인 복귀를 먼저 검증한다.

현재 주소와 기기 기록을 유지하기 위해 Vercel Pro로 전환하는 방법도 있다. 비용이 들기 때문에 소유자가 결정한다. Cloudflare는 함수와 결제 처리 범위의 추가 검토가 필요하다.

## 그 밖의 선택지

| 판단할 항목 | Vercel Pro | Cloudflare Workers Free + Static Assets |
| --- | --- | --- |
| 이용 조건 | [약관 제4절](https://vercel.com/legal/terms)은 Hobby 이용을 개인 또는 비상업 용도로 제한한다. [Pro](https://vercel.com/docs/plans/pro-plan)는 기업 사용을 포함한다. 판매·영업에 앞서 적용 요금제와 서비스 범위를 확정한다. | [일반 약관](https://www.cloudflare.com/terms/) 제2.1절은 법인도 이용할 수 있게 한다. 제2.2.1(a)·(h)와 [개발자 플랫폼 약관](https://www.cloudflare.com/service-specific-terms-developer-platform/)이 적용된다. 자체 교육 앱을 검토할 근거가 있지만 무료 상업 이용을 포괄적으로 보장하는 문구는 확인하지 못했다. |
| 월 비용 | [기본료 20달러](https://vercel.com/docs/plans/pro-plan)에 유료 1석과 사용량 크레딧 20달러가 포함된다. 추가 유료 좌석, 부가 기능과 초과 사용량은 별도다. | [정적 파일 직접 응답](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)은 요청 수 제한 없이 무료다. 함수는 하루 10만 요청이다. [Workers Paid](https://developers.cloudflare.com/workers/platform/pricing/)는 계정당 월 5달러부터 시작하며 초과 요금이 있다. |
| 함수 처리 한도 | [기본 2GB·1 vCPU](https://vercel.com/docs/functions/limitations), 기본 요청 본문 4.5MB. 20MiB 요청은 별도 설정과 조건이 있는 공개 베타다. | [무료 한도](https://developers.cloudflare.com/workers/platform/limits/)는 HTTP 요청당 CPU 10ms, 동시 요청이 공유하는 실행 환경당 메모리 128MB다. 유료는 기본 CPU 30초, 최대 5분까지 설정 가능하다. |
| 주요 위험 | 같은 주소와 프로젝트 연결을 유지할 수 있는지, 예상 좌석 수와 사용량, 기본 요청 한도를 확인한다. | 함수 이식과 주소 변경이 필요하다. 무료 서비스에는 중단 가능성이 있고 무료 요청 한도를 넘으면 함수 우선 경로에 429가 발생할 수 있다. |

비용은 미국 달러 기준이다. 도메인·데이터베이스·AI·결제대행(PG)·세금은 따로 계산한다. 예산 경보가 실제 사용 중단을 보장하는지 확인한다.

### 카드 결제 관련 제한

[Vercel 약관 제10.2절](https://vercel.com/legal/terms)은 결제대행을 제공 범위에서 제외하고 PCI DSS가 적용되는 경우 이용자의 준수 책임을 명시한다. 운영자는 카드번호를 앱에서 직접 받지 않고 PG 결제창과 필요한 결과 필드만 쓰도록 설계한다.

Cloudflare 무료 서비스를 받는 웹사이트에서는 개인·법인의 신용카드 정보를 처리하거나 수집할 수 없다. Cloudflare 서비스 접근권 자체의 재판매도 제한된다. [무료 서비스 이용 조건](https://www.cloudflare.com/terms/) 제2.2.1절과 제2.6절을 확인한다. [2027년 1월 15일 시행 예정 약관](https://www.cloudflare.com/terms-update/)에도 카드 제한이 있다. 외부 PG로 이동하더라도 결제창, 반환 주소, 서버 알림, 로그에 어떤 필드가 오가는지 확인한다. 유료 Worker를 추가해도 같은 사이트에 무료 서비스가 남을 수 있다. 적용 약관과 PG 계약상 허용 범위를 확인하기 전에는 결제를 연결하지 않는다.

## 배포할 파일과 API

저장소 루트에서 `markingday/`가 배포 진입점이다. 아래 파일 경로 중 `markingday/` 외에는 `suneung-siljeon/` 기준이다.

- [배포 설정](../../markingday/vercel.json)은 `check-model.mjs`를 실행하고 상위 폴더의 `suneung-siljeon/public`을 `markingday/public`으로 복사한다. 빌드가 상위 폴더를 읽을 수 있어야 한다. [모델 점검](../../markingday/check-model.mjs)은 운영 빌드에서 모델 정보를 조회할 수 있다. 점검 결과만으로 실제 AI 호출 성공을 보장할 수 없다.
- [함수 진입점](../../markingday/api/ai.js)은 [api/ai.js](../api/ai.js)를 다시 내보낸다. 공개 대상은 `public/` 내용과 별도 함수 `/api/ai`다. 저장소 전체나 `api/` 소스, `payment/`, `docs/`, `scripts/`, `supabase/`를 정적 파일로 내보내지 않는다.
- 00시 36분 로컬 사본은 공개 파일 **588개, 총 15,707,451바이트**, 최대 `vendor/pdfjs/pdf.worker.min.mjs` 1,327,617바이트다. [Workers Free의 정적 파일 2만 개, 개당 25MiB](https://developers.cloudflare.com/workers/platform/limits/) 안에 든다. API 소스는 별도 15개, 195,207바이트다. 실제 전환 직전에 빌드한 정적 파일과 함수 번들을 각각 다시 센다. [Workers의 함수 크기 한도](https://developers.cloudflare.com/workers/platform/limits/)는 64MiB다.
- `/`, `/intro.html`, `/practice.html`, `/academy.html`, `/classroom.html`, `/invite.html`, `/handout.html`, `/omr.html`, `/2028.html`, `/sound.html`, `/privacy.html`, `/terms.html`을 직접 열어 본다. `/app.html`의 임시 이동, `/sw.js`의 갱신과 `/api/` 캐시 우회, `/manifest.webmanifest`, `/handouts/`, `/pdf/`, `/vendor/pdfjs/`, 그림·아이콘·소리도 확인한다.
- 두 설정 모두 `nosniff`, 프레임 차단 `DENY`, `strict-origin-when-cross-origin`, SW 재검사, JS·CSS 즉시 재검증, 아이콘 30일·PDF 7일 캐시를 둔다. [앱 설정](../vercel.json)의 `/pdf/` 및 `markingday/vercel.json`의 같은 경로에 `X-Robots-Tag: noindex`를 적용했다. 새 배포에서도 두 설정과 실제 응답을 대조한다. 검색 제외를 파일 접근 제한으로 쓰지 않는다.

### Cloudflare로 옮기는 경우

1. [정적 파일 우선](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)을 유지한다. `assets.run_worker_first`를 `["/api/*"]`로 한정하고 다른 API 경로나 없는 파일에는 404를 돌려준다. 없는 파일을 요청해도 함수가 실행될 수 있어 요청 수를 함께 센다. 모든 요청을 함수로 보내면 정적 파일까지 무료 함수 한도를 소비한다. [HTML 경로 처리](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/) 기본값이 `.html` 주소를 바꿀 수 있어 기존 링크와 SW 설치 목록의 응답을 대조한다. [정적 헤더](https://developers.cloudflare.com/workers/static-assets/headers/)와 [리다이렉트](https://developers.cloudflare.com/workers/static-assets/redirects/) 규칙을 옮기고 함수 응답 헤더는 코드에서 따로 설정한다.
2. Node의 `req.body`, `req.headers`, `res.status().json()`, `setHeader`, `end`를 Worker의 `fetch(request, env, ctx)`와 `Response`에 맞춘다. [Node 호환 설정](https://developers.cloudflare.com/workers/runtime-apis/nodejs/)은 호환 날짜 2026-08-04부터 기본 활성화된다. `node:crypto`, `node:net`, `Buffer` 동작과 본문 변환을 직접 검증한다. 원래 쓰던 `x-forwarded-for` 첫 값 대신 해당 배포 구성에서 공급자가 보증하는 접속 주소를 확인한다.
3. `HEAD /api/ai`의 204와 `X-MD-AI` 상태(`off`, `academy`, `openai-v1`), `POST`의 전송 확인 헤더 `x-md-ai`, `Cache-Control: no-store`를 유지한다. 유효한 요청에서 동의 표시 누락 428, 로그인 필요 401, 학원 권한 부족 403, 서비스 중단 503, 한도 429, 허용하지 않는 메서드 405를 각각 재현한다. Supabase의 유료 권한·학원 소속 확인 실패 시에는 AI 작업을 시작하지 않는다.
4. [스캔 검사](../api/_scan.js)는 `Content-Length`와 문자열 본문 길이에 각각 6,000,000 한도를 둔다. 한글까지 직렬화한 UTF-8 바이트 수를 재고 호스트가 앱보다 먼저 거부하면 413 오류 안내가 뜨고 기존 답안이 유지되는지 확인한다. Cloudflare의 업로드 제한은 도메인 요금제를 따르며 [Free 도메인의 기본 한도는 100MB](https://developers.cloudflare.com/workers/platform/limits/)다.
5. 외부 응답 대기 시간은 [Workers CPU 시간](https://developers.cloudflare.com/workers/platform/limits/)에서 제외된다. JSON 해석·해시·Base64·응답 가공은 CPU를 쓴다. 일반 질문, 최대 크기 스캔, 교재 묶음, 병렬 요청별 CPU·메모리·전체 지연·오류율을 배포 후보에서 측정한다. 10ms 충족은 미확인이다. `box`와 `memo`는 실행 환경별 메모리이므로 인스턴스 교체와 동시 요청을 견디는 공유 사용량 기록, 비용 제한을 준비한 뒤 유료 한도를 약속한다.

### 원본 파일과 전송 크기 구분하기

로컬 메모리에서 PDF 머리글과 빈 공간으로 만든 합성 파일 하나를 `omrscan`의 `payload.files`에 담았다. `kind`, `payload`와 파일의 `mime`, `data`만 포함한 JSON을 기준으로 측정했다. [파일 검사](../api/_scan.js)는 2,999,999바이트 원본은 허용하고 3,000,000바이트부터 거부했다. 두 요청 모두 Base64 4,000,000자, 전송 본문 4,000,077바이트였다. 실제 PDF 판독과 배포 환경의 요청 허용 여부는 별도 검증이 필요하다.

[기기에 보관할 시험지](../public/js/lib/paper.js)는 60MiB까지다. [교재 읽기](../public/js/services/ai.js)는 한 번에 최대 4쪽을 [JPEG로 변환](../public/js/lib/workbook-paper.js)하며 한 묶음의 이미지 데이터 URL에 총 3,380,000자 한도를 둔다. PDF 원본을 보내는 스캔 기능과 따로 검증한다.

### 설정 이름만 대조하기

| 위치 | 점검할 이름 |
| --- | --- |
| 빌드 | `VERCEL_ENV`. 다른 호스트에서 검사가 건너뛰어지는지 확인한다. |
| 서버 AI | `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_SOLVE_MODEL` |
| 서버 인증 | `SUPABASE_URL`, `SUPABASE_ANON_KEY` |
| AI 이용 조건 | `AI_ALLOW_GUEST`, `AI_STUDENT_OFF`, `AI_DAILY_CAP`, `AI_MORE_CAP`, `AI_PER_IP`, `AI_PER_USER`, `AI_PLUS_PER_USER` |
| 브라우저 공개 구성 | `CONFIG.SUPABASE_URL`, `CONFIG.SUPABASE_ANON_KEY`, `CONFIG.CHECKOUT_URL`, `CONFIG.PORTAL_URL`, `CONFIG.PRICE_LABEL` |

운영과 검증용 설정을 분리한다. [Worker 비밀 설정](https://developers.cloudflare.com/workers/configuration/secrets/) 등 서버 전용 저장소를 쓰고 비밀 API 키와 관리자 권한 키를 브라우저, 빌드 출력, 저장소에 넣지 않는다. 결제 관련 공개 설정은 운영 승인 전까지 비활성 상태를 유지한다.

## 주소를 바꾸면 학생 자료는 어떻게 되는가

[브라우저 출처](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy)는 프로토콜·호스트·포트로 정한다. 직접 소유한 같은 HTTPS 호스트와 포트를 유지하면서 DNS만 변경하면 출처는 유지된다. `*.vercel.app`에서 자체 도메인으로 처음 옮길 때는 출처가 달라진다. 새 주소에서 예전 [localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)와 [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)에 바로 접근할 수 없다. 예전 기록은 이전 주소의 브라우저에 남아 있을 수 있다.

[workers.dev 안내](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)는 업무상 중요하지 않은 개인·취미 용도를 설명하고 운영에는 경로나 직접 소유한 도메인을 권장한다. [사이트 요금제](https://www.cloudflare.com/plans/)와 Workers 요금제를 각각 확인한다. [Worker 자체 도메인](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)은 소유한 활성 영역이 필요하고 기존 CNAME이 있는 호스트에 바로 만들 수 없다. 이전과 복귀 때 DNS·인증서 공백이 없도록 사전 검증한다.

| 구분 | 이동 전에 할 일 | 이동 뒤 확인할 일 |
| --- | --- | --- |
| 진행 중인 시험·타이머 | 기존 주소에서 계속 쓸 수 있게 둔다. 시험·채점·저장·계정 복구 도중에는 이동을 제안하지 않는다. | 기존 주소에서 답안 저장, 재개, 채점까지 된다. 이동을 거부해도 자료가 보인다. |
| 기기 학습 기록 | [데이터 관리](../public/js/views/feat/life2.js)에서 시험 기록·오답·공부 시간·목표 등 JSON을 보관한다. 마지막 AI 답변이 포함될 수 있다. 진행 중 시험, 타이머, 상담 글, 임시 답변 사본, 스캔 이미지가 제외된다. | 빈 프로필에서 합성 백업을 복원하고 건수와 내용을 대조한다. 새 주소에 이미 기록이 있으면 먼저 보존한다. |
| 시험지·교재 PDF, 가져온 방송·녹음 | 기기 전용 자료의 원본과 다시 가져올 방법을 확인한다. 원본을 확보하지 못하면 옛 주소 접근을 유지한다. | [교재 원본 재연결](../public/js/views/workbook-original.js), 페이지·채점 상태와 소리 재생을 확인한다. JSON과 계정 동기화만으로 원본 복구를 기대하지 않는다. |
| Supabase 계정·학원 | 같은 프로젝트를 유지하고 계정이 바뀌지 않은 상태에서 동기화를 마친다. [인증 허용 주소](https://supabase.com/docs/guides/auth/redirect-urls)에 운영 경로를 정확히 등록하고 [이메일·OAuth 복귀 경로](../public/js/lib/account.js)와 기본 사이트 주소를 점검한다. | 새 주소에서 재로그인, 비밀번호 복구, 초대, 회원별 기록과 학원 권한을 확인한다. [DB 백업](https://supabase.com/docs/guides/platform/backups)은 Storage 객체 원본을 포함하지 않는다. 사용 시 별도 복원 계획을 둔다. |

[기존 이동 코드](../public/js/core/origin-move.js)는 `markingday.vercel.app`에서 `suneungsiljeon.vercel.app`으로 가는 한 경로만 지원한다. [이동 전 확인](../public/js/main.js)과 동기화 실패 시 중지, 인증 코드·토큰 전달 방지를 새 주소에도 적용한다. 기존 주소를 일괄 리다이렉트하지 않는다. HTML의 대표 주소, `robots.txt`, `sitemap.xml`, QR·공유 카드·인쇄물·초대 링크와 설치형 앱도 점검한다.

## 한국 학생 자료를 처리하기 전 확인

- [개인정보 안내](../public/privacy.html)는 만 14세 이상 가입, 학원이 등록하는 이름·학년·반·보호자 연락처(선택)·답안·점수 등을 다룬다. 가입 제한과 학원의 학생 등록을 구분한다. 만 14세 미만 아동의 정보를 동의에 근거해 처리할 때에는 법정대리인 동의와 확인 절차가 필요하다. [개인정보 보호법 제22조의2](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1033215047)
- 정적 요청과 접속 로그, 계정·학원 데이터, 선택적 AI 전송, 결제 흐름을 나눠 수집 항목·처리자·보관 기간·삭제 절차를 적는다. 학원 답안지의 기기 판독과 [AI 전송 안내](../public/js/services/ai-notice.js)가 있는 문제 사진·텍스트·교재 페이지 처리를 구별한다. 처리 업체가 바뀌면 개인정보 안내, 동의 화면, 위탁 내역과 문의처를 함께 갱신한다. 요청 본문, 토큰, 학생 식별 정보를 운영 로그에 남기지 않는다.
- 위탁에 해당하면 문서화, 수탁자·업무 공개, 감독과 재위탁 동의 요건을 검토한다. [개인정보 보호법 제26조](https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029335181)와 [Vercel](https://vercel.com/legal/dpa), [Cloudflare](https://www.cloudflare.com/cloudflare-customer-dpa/), [Supabase](https://supabase.com/legal/customer-resources/data-processing-addendum), [OpenAI](https://openai.com/policies/data-processing-addendum/)의 처리 계약과 재수탁자 목록을 실제 계약에 맞춰 확인한다.
- 국외 조회·위탁·보관도 [개인정보 보호법 제28조의8](https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029334869)을 검토한다. 별도 동의, 계약 체결·이행에 필요한 처리위탁·보관과 법정 공개 또는 통지 등 해당 근거를 확인한다. 이전 항목·국가·시기·방법, 수령자와 연락처, 목적·기간, 거부 방법과 영향, 보호조치를 확인하고 안내와 실제 처리를 맞춘다.
- [Vercel 서울 함수 리전](https://vercel.com/docs/regions), [Supabase 서울 리전](https://supabase.com/docs/guides/platform/regions)은 선택 가능하다. [Workers 기본 실행 위치](https://developers.cloudflare.com/workers/configuration/placement/)는 요청을 받은 곳에 가깝다. 이 정보만으로 CDN, 로그, 백업, AI 처리까지 국내에 한정된다고 볼 수 없다. [OpenAI 기본 정책](https://developers.openai.com/api/docs/guides/your-data)에 따르면 오남용 감시 로그에는 콘텐츠가 포함될 수 있으며 통상 최대 30일 보관하고 예외가 있다. 실제 적용 조건과 국외 이전 근거가 미확정이면 해당 데이터 전송을 열지 않는다.

## 전환 승인과 복귀 기준

[결제 리허설](../payment/toss/LOCAL.md)은 합성 주문을 한 장비의 Node.js SQLite에서 저장·복구한다. 앱에서 결제하거나 이용권을 지급하지 않는다. 실제 판매에는 PG 계약과 판매자·가격·취소·환불 안내, 공유 영속 저장소, 결제 승인·취소 확인, 중복 요청에도 주문과 이용권이 한 번만 바뀌는 검증이 필요하다. 함수의 임시 디스크나 브라우저 성공 화면만으로 결제를 확정하지 않는다.

아래는 **전환 전 실행할 검증**이다. 이 문서 작성 중에는 운영 접속, 계정 조회, 환경변수 값 확인, 결제, 배포, 전환 성능 시험을 하지 않았다.

1. **로컬** — 앱 변경 시 `public/sw.js` 캐시 버전을 올린다. JS·CSS 목록이 바뀌면 저장소 루트에서 `node suneung-siljeon/scripts/check.mjs --fix` 후 차이를 검토한다. `node suneung-siljeon/scripts/check.mjs`와 `node suneung-siljeon/scripts/smoke.mjs`를 실행한다. 추가로 `scripts/` 아래 `test-origin-move.mjs`, `test-entry-auth.mjs`, `test-account-isolation.mjs`, `test-backup-guard.mjs`, `test-workbook-recovery.mjs`, `test-scan-pdf-limits.mjs`, `test-api-academy-role-gate.mjs`, `test-sw-lifecycle.mjs`, `test-toss-recovery.mjs`를 실행한다.
2. **격리한 전환 후보** — 실제 학생·결제 정보 없이 합성 자료와 모의 응답을 쓴다. 모바일과 데스크톱에서 기존·신규 프로필 각각 최초 접속, 구버전 SW 업데이트, 오프라인 재시작, PDF와 소리 로드, 로그인 중단, 시험 저장·재개·채점, 백업 복원, AI 지연·실패를 확인한다. 공급자의 실제 함수 제한과 DNS·인증서, 메일 복귀 경로는 로컬 성공만으로 확인할 수 없다.
3. **중지** — 상업 이용·계약·국외 처리 근거가 불확실하거나 권한 오류, 답안 손실, 복원 실패, 구버전 캐시 혼용, 허용 크기에서 반복되는 413·429·CPU 초과가 있으면 관련 전환을 보류한다. 결제 검증이 빠졌으면 무료 기능과 분리해 결제를 계속 닫아 둔다.
4. **복귀** — 전환 전에 정상 배포본, 양쪽 주소와 DNS 설정, 인증 허용 경로, 데이터 복원 절차를 확보한다. 이상 시 신규 쓰기·승인을 멈추고 기존 배포와 주소를 복귀시킨다. 새 주소에서 발생한 기록과 주문을 별도로 대조한 뒤 재개한다. 브라우저 저장소를 지우거나 백업으로 일괄 덮어쓰지 않는다.
