# 수능실전

빌드 없는 PWA. 정적 파일은 `public/`, OpenAI Responses API 서버 함수는 `api/ai.js`.

- AI 연결에는 서버 환경 변수 `OPENAI_API_KEY`를 쓴다. 일반 요청과 문제지 판독은 `OPENAI_MODEL`(기본 `gpt-6-luna`), 풀이·변형 등은 `OPENAI_SOLVE_MODEL`(기본 `gpt-6.2-sol`)로 처리한다. 키는 빌드 결과와 공개 설정에 넣지 않는다. 키를 재발급할 필요 없이 같은 프로젝트의 서버에서 쓴다.
- `AI_PER_USER` 기본 10회, `AI_PLUS_PER_USER` 기본 40회, `AI_DAILY_CAP` 기본 60회, `AI_MORE_CAP` 기본은 `AI_DAILY_CAP`과 같다. 횟수는 서버 인스턴스 단위이므로 금액 상한을 보장하지 않는다. `AI_STUDENT_OFF=1`이면 학생용 AI를 끄고 학원 요청만 남긴다. 기본값은 로그인 필요이며 게스트 사용을 켜면 `AI_PER_IP` 기본 60회다.
- `/#workbook`에서 문제지 PDF 한 부(60MB까지)를 고른다. 동의받은 범위의 쪽별 이미지로 문항을 찾고, 정답·쪽을 확인한 뒤 저장한다. 오답은 정답을 맞힐 때까지 반복하며 이후 1·3·7·14일 간격으로 복습한다. 원본은 해당 기기의 IndexedDB에 보관한다. `scripts/test-workbook-pdf.mjs`는 합성 PDF와 모의 AI로 이 흐름을 검사한다.
- AI 토큰 기록: 요청마다 서버 로그에 `{"kind","model","calls","in","out"}` 한 줄을 남김. out은 생각 토큰을 더한 값. 문제·답·아이디는 넣지 않음
- 수능 체제: 2028 수능부터(2022 개정 통합형)와 2027 수능까지(2015 개정) 선택. 2028 교시 시각·문항별 배점 위치는 공식 발표 전 추정.
- 로컬 실행: `cd public && python3 -m http.server 8000`
- 모듈 지도는 `docs/ARCHITECTURE.md`, 작업 규칙은 `CLAUDE.md`.

## 플러스 (수익화)

국내 판매 준비는 [출시 점검표](docs/launch-kr.md), 현재 무료 운영 상태와 학원 도입 검토 순서는 [수익 모델](MONETIZATION.md)에서 확인해요. 저장소 루트에서 `node suneung-siljeon/scripts/offer-status.mjs`를 실행하면 공개 설정의 유무만 표시해요.
- 무료: 마킹 연습·시험 진행·채점·기록 전부, 실전쌤 AI 하루 몇 번, AI 시험 코치 주 1회 맛보기.
- 플러스(결제를 켠 뒤): 실전쌤 더 많이, 종합 성적 리포트, 채점 때마다 AI 시험 코치(문항별 시간·시간 함정 근거로 다음 시험 전략과 복습 순서).
- 기존 Stripe 연동 코드는 비활성 상태입니다. 국내 결제사 연동은 [결제 리허설](payment/toss/README.md) 단계입니다. Stripe 경로는 플러스 화면 "플러스 시작" → Stripe 결제 링크(유저 ID를 `client_reference_id`로) → `supabase/functions/stripe-webhook`(서명 확인) → `profiles.plan='pro'` → 앱이 플러스로 바뀜. 해지는 고객 포털 링크.
- 기존 Stripe 경로는 Supabase 마이그레이션과 웹훅 함수 배포(`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`은 함수 환경에만 설정), Stripe 구독 링크와 고객 포털 준비가 필요해요. `public/js/config.js`에는 `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `CHECKOUT_URL`, `PORTAL_URL`과 실제 금액·주기가 적힌 `PRICE_LABEL`을 넣어요. Vercel 환경 변수의 `SUPABASE_URL`, `SUPABASE_ANON_KEY`도 확인해요.
- 안 켜면(지금) 파는 상품이 없으니 모든 기능을 열어요(`plusState()`가 `open`). 실전쌤만 서버 한도대로 하루 10번이에요. 정하지 않은 가격이나 출시 알림을 화면에 약속하지 않아요.
- 켜기 전에 `terms.html`의 요금 항목과 `privacy.html`의 결제·맡기는 곳을 실제 조건으로 먼저 고쳐요.
- 서버도 구독을 직접 확인해요: 로그인한 앱은 토큰을 보내고, `api/ai.js`가 Supabase `is_pro()`로 물어봐서 플러스면 하루 40번, 아니면 10번까지 열어 줘요. Vercel 환경 변수 `SUPABASE_URL`, `SUPABASE_ANON_KEY`가 없으면 `public/js/config.js`의 공개 값을 써요.
- 남은 일: AI 시험 코치의 '무료 주 1회'는 아직 기기에만 기록돼요(서버는 하루 횟수로만 막음).

## 코드 구조
`public/js/` 아래 층별 폴더. 각 모듈은 자기보다 아래 층만 import한다.

```
main.js   진입점 (화면 등록, 옛 기록 이전, 계정, 서비스 워커)
views/    화면: 홈·오답노트·공부·암기카드·소음·분석·리포트·플러스·소개·마킹 연습·도구 모음 등
views/feat/ 기능 모듈 24개(공부·실전·마음·실전쌤 AI). import 없이 register(api)만 내보내고, main.js가 api를 넘겨요
exam/     시험 흐름: setup → session ↔ guard → omr → score → reflect, scan·paperfiles
widgets/  성적표·히트맵 그림 조각 (상태 없음)
services/ ai(실전쌤·플러스 잠금) · sound · device(화면 꺼짐 방지)
domain/   data(시험 체계) · model(기록 도우미) · migrate
core/     util · ui · store · state(공유 상태 S) · router
lib/      noise · broadcast · paper · account (앱을 모르는 엔진)
```

- 여러 모듈이 같이 바꾸는 상태는 `core/state.js`의 `S` 하나에 둔다(`S.run`, `S.tick` 등).
- 라우터는 화면 파일을 직접 불러오지 않는다. 화면은 `registerViews`로 등록하고, 화면을 떠날 때 정리할 일은 `onNavigate`에 건다.
- 파일은 250줄 안팎으로 유지한다. 300줄을 넘으면 검사에서 경고가 뜬다.
- 모듈을 추가·이동하면 `public/sw.js`의 캐시 목록(FILES)과 버전(V)도 같이 바꾼다.

## 3D 펭귄
- `widgets/penguin.js`가 모형, `widgets/mascot3d.js`가 움직임과 켜고 끄는 조건입니다. 홈·로그인·소개 페이지에만 쓰고 시험 화면에는 쓰지 않습니다.
- 그림(webp)이 먼저 보이고, 움직임 줄이기·데이터 절약·WebGL 없음·내려받기 실패일 때는 그림이 그대로 남습니다.
- `public/vendor/three/three.min.js`는 three.js 0.188.0에서 `entry.js`에 적은 것만 모은 파일입니다. 다시 만들 때: `npm i three@0.188.0 esbuild@0.28.2` 뒤 `npx esbuild entry.js --bundle --minify --format=esm --legal-comments=inline --outfile=three.min.js`

## 검사
- `node scripts/check.mjs`: 층 규칙, 빠진 import, sw.js 캐시 목록 검사. `--fix`를 붙이면 캐시 목록을 자동으로 맞춘다.
- `node scripts/smoke.mjs`: 전 화면 열기 + 시험 1회 채점 + AI 시험 코치(가짜 AI 응답). 콘솔 오류와 404를 잡는다.
- `node scripts/map.mjs`: `docs/ARCHITECTURE.md`의 모듈 지도를 다시 만든다.
- 커밋 전 훅(`.claude/settings.json` → `.claude/hooks/suneung-siljeon-precommit.mjs`): Claude Code가 `git commit`을 실행하기 직전에 suneung-siljeon 변경이 있으면 `check.mjs`를 돌리고, 앱 파일(`public/js`·`css`·`index.html`)이 바뀌었는데 `sw.js`의 V가 그대로면 커밋을 막는다. smoke는 느려서 훅에 넣지 않았다.

## Claude Code로 작업할 때
서브에이전트(`.claude/agents/`)

| 에이전트 | 모델 | 역할 |
|---|---|---|
| ss-scout | haiku | 고칠 위치와 영향 범위 찾기 (읽기만 함) |
| ss-builder | sonnet | 맡은 레인 파일만 구현 |
| ss-verifier | haiku | 검사·스모크·스크린샷 돌리고 결과 보고 |
| ss-reviewer | opus | 여러 레인을 합쳤거나 데이터·결제·AI를 건드렸을 때만 리뷰 |

레인은 A 시험, B 학습, C 분석·수익, D 플랫폼 네 개다. `core`, `domain`, `main.js`, `index.html`, `styles.css`, `sw.js` 같은 공용 파일은 메인 세션이 먼저 고치고, 그다음 레인별로 동시에 작업한다. 레인별 파일 목록은 `CLAUDE.md`에 있다.

스킬(`.claude/skills/`)
- `suneung-siljeon-dispatch`: 정찰 → 계획 → 레인별 병렬 구현 → 검증 → 리뷰. 남은 한도에 따라 병렬 범위를 정한다.
- `suneung-siljeon-ship`: 캐시 목록·버전 올리기 → 검사 → 커밋 → 푸시
- `suneung-siljeon-new-view`: 새 화면 추가 절차

컨텍스트 규칙: 파일 전체를 읽지 않고 필요한 부분만 읽는다. 이미지·음원 폴더는 열지 않는다. 서브에이전트 보고는 15줄 이내.

## 학원용
- 원장이 학원을 만들고 초대 코드로 강사를 받는다. 반·학생 명단 → 시험·정답 → 답 입력 또는 답안지 사진으로 채점 → 반 성적표·학생 성적표 인쇄.
- 파일: `lib/academy.js`(데이터 API), `lib/omrsheet.js`(답안지 좌표·사진 읽기), `views/academy.js`(학원·반·명단), `views/academy-exam.js`(시험·채점·성적표·인쇄), `views/academy-sheet.js`(좌표 고정 답안지·사진 채점), `css/academy.css`.
- 켜는 법: 계정을 켠 뒤 Supabase에서 `supabase/migrations/004_academy.sql` 실행. `ac_*` 테이블은 전부 RLS, 권한은 `ac_role`·`ac_class_ok`, 학원 만들기·가입은 RPC `ac_create_org`·`ac_join`.
- 지킬 것: 학원끼리 데이터 공유 없음. 강사는 맡은 반만 본다. 사진은 기기에서만 읽고 올리지 않는다. 인쇄된 답안지는 좌표로 읽으니 답안지 모양(`omrsheet.js`의 `SHEET`·`layout`·`codeBits`)은 버전 없이 바꾸지 않는다. 아래 코드 네모는 학생 해시 16비트 + 시험 해시 4비트.

## 계정 (선택)
- `public/js/config.js`가 비어 있으면 계정 없이 모든 기능이 열린 로컬 모드.
- 켜려면 Supabase에서 `supabase/migrations/001_init.sql`, `002_more_sync_keys.sql`을 차례로 실행하고 config.js에 URL·anon key를 넣는다. 결제는 위 "플러스" 절의 켜는 법대로.
- 예전 버전(app.html)의 이 기기 기록은 첫 실행 때 자동으로 새 형식으로 옮겨진다. /app.html은 /로 이동.
