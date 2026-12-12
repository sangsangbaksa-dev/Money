# 마킹데이

수능·내신 실전 연습 웹앱. 디지털 OMR에 마킹하고, 실제 수능 시간표 타이머와 합성 시험장 소음 속에서 시험을 친 뒤 채점하고 성적 추이를 본다. 빌드 없는 정적 사이트.

```
cd markingday && python3 -m http.server 8000   # http://localhost:8000
```

## 페이지
- `index.html` 랜딩 (기능, 요금, FAQ) · `landing.css`
- `app.html` 앱 · `styles.css`
- `privacy.html`, `terms.html` — 운영자 이름·연락처 자리 채워야 함

## 코드
- `js/app.js` 화면·채점·기록·오답노트·계정 화면
- `js/account.js` Supabase 로그인, 구독 상태, 클라우드 동기화
- `js/config.js` 배포 설정 (비우면 로컬 모드: 계정 없이 모든 기능 열림)
- `js/data.js` 시험 구조·시간표, `js/noise.js` 소음 합성
- `sw.js` 오프라인 캐시 (파일 바꾸면 `VER` 올리기)

## 요금제
| 무료 | Pro (월 $5) |
|---|---|
| 수능 한 교시, 내신, 소음 프리셋·세기 조절, 아날로그 시험장 시계, 랩타임, 진도 코치, 돌발 상황 모드, 화면 이탈 감지, 화면 꺼짐 방지, 실제 수능 시각 시작, 영어 듣기 음원 자동 재생, 지난 랩과 비교, CSV 내보내기, 채점, 그래프, 스트릭, 히트맵, 인쇄 OMR, 다크 모드 | + 수능 하루 전체 모드, 오답노트, 자주 틀린 번호·목표 점수, 클라우드 동기화, 소음 믹스 저장 |

앱 쪽 잠금은 화면용이고, 실제로 서버에서 막히는 건 클라우드 동기화(RLS `is_pro()`)다.

## 배포 순서
1. Supabase 프로젝트 만들고 `supabase/migrations/001_init.sql` 실행. Auth → URL 설정에 사이트 주소 추가.
2. Stripe에서 월 $5 구독 상품 + 결제 링크 생성. 결제 후 이동 주소를 `https://<사이트>/app.html?paid=1#account`로.
3. Stripe 고객 포털 켜고 로그인 링크 복사.
4. 웹훅 함수 배포:
   ```
   supabase secrets set STRIPE_SECRET_KEY=... STRIPE_WEBHOOK_SECRET=...
   supabase functions deploy stripe-webhook --no-verify-jwt
   ```
   Stripe 웹훅 대상: `https://<프로젝트>.supabase.co/functions/v1/stripe-webhook`, 이벤트 `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`.
5. `js/config.js`에 URL, anon key, 결제 링크, 포털 링크 넣고 정적 호스팅(Vercel 등)에 `markingday/` 올리기.
