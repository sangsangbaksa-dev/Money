# 마킹데이 (노트북 버전 미리보기)

빌드 없는 PWA. 정적 파일은 `public/`, Gemini AI 서버 함수는 `api/ai.js`.

- 환경 변수: `GEMINI_API_KEY` (필수, Vercel에서 직접 입력), `GEMINI_MODEL`, `AI_PER_USER`, `AI_DAILY_CAP` (선택)
- 수능 체제: 2028 수능부터(2022 개정 통합형)와 2027 수능까지(2015 개정) 선택. 2028 교시 시각·문항별 배점 위치는 공식 발표 전 추정.
- 로컬 실행: `cd public && python3 -m http.server 8000`
- 모듈 지도는 `docs/ARCHITECTURE.md`, 작업 규칙은 `CLAUDE.md`.

## 플러스 (수익화)
- 무료: 마킹 연습·시험 진행·채점·기록 전부, 마킹쌤 AI 하루 몇 번, AI 시험 코치 주 1회 맛보기.
- 플러스: 7일 무료 체험. 마킹쌤 더 많이, 종합 성적 리포트, 채점 때마다 AI 시험 코치(문항별 시간·시간 함정 근거로 다음 시험 전략과 복습 순서).
- 결제는 아직 연결 전이에요. 체험이 끝난 사람은 출시 알림만 남길 수 있어요(`plusWait`, 이 기기에만 저장).
- 다음 단계: 결제(Stripe) 연결 → 서버(`api/ai.js`)에서 구독 확인. 지금 서버는 플러스 여부를 보지 않고 사람당·하루 한도로만 막아요.

## 코드 구조
`public/js/` 아래 층별 폴더. 각 모듈은 자기보다 아래 층만 import한다.

```
main.js   진입점 (화면 등록, 옛 기록 이전, 계정, 서비스 워커)
views/    화면: 홈·오답노트·공부·암기카드·소음·분석·리포트·플러스·소개·마킹 연습·도구 모음 등
views/feat/ 기능 모듈 24개(공부·실전·마음·마킹쌤 AI). import 없이 register(api)만 내보내고, main.js가 api를 넘겨요
exam/     시험 흐름: setup → session ↔ guard → omr → score → reflect, scan·paperfiles
widgets/  성적표·히트맵 그림 조각 (상태 없음)
services/ ai(마킹쌤·플러스 잠금) · sound · device(화면 꺼짐 방지)
domain/   data(시험 체계) · model(기록 도우미) · migrate
core/     util · ui · store · state(공유 상태 S) · router
lib/      noise · broadcast · paper · account (앱을 모르는 엔진)
```

- 여러 모듈이 같이 바꾸는 상태는 `core/state.js`의 `S` 하나에 둔다(`S.run`, `S.tick` 등).
- 라우터는 화면 파일을 직접 불러오지 않는다. 화면은 `registerViews`로 등록하고, 화면을 떠날 때 정리할 일은 `onNavigate`에 건다.
- 파일은 250줄 안팎으로 유지한다. 300줄을 넘으면 검사에서 경고가 뜬다.
- 모듈을 추가·이동하면 `public/sw.js`의 캐시 목록(FILES)과 버전(V)도 같이 바꾼다.

## 검사
- `node scripts/check.mjs`: 층 규칙, 빠진 import, sw.js 캐시 목록 검사. `--fix`를 붙이면 캐시 목록을 자동으로 맞춘다.
- `node scripts/smoke.mjs`: 전 화면 열기 + 시험 1회 채점 + AI 시험 코치(가짜 AI 응답). 콘솔 오류와 404를 잡는다.
- `node scripts/map.mjs`: `docs/ARCHITECTURE.md`의 모듈 지도를 다시 만든다.
- 커밋 전 훅(`.claude/settings.json` → `.claude/hooks/markingday-precommit.mjs`): Claude Code가 `git commit`을 실행하기 직전에 markingday 변경이 있으면 `check.mjs`를 돌리고, 앱 파일(`public/js`·`css`·`index.html`)이 바뀌었는데 `sw.js`의 V가 그대로면 커밋을 막는다. smoke는 느려서 훅에 넣지 않았다.

## Claude Code로 작업할 때
서브에이전트(`.claude/agents/`)

| 에이전트 | 모델 | 역할 |
|---|---|---|
| md-scout | haiku | 고칠 위치와 영향 범위 찾기 (읽기만 함) |
| md-builder | sonnet | 맡은 레인 파일만 구현 |
| md-verifier | haiku | 검사·스모크·스크린샷 돌리고 결과 보고 |
| md-reviewer | opus | 여러 레인을 합쳤거나 데이터·결제·AI를 건드렸을 때만 리뷰 |

레인은 A 시험, B 학습, C 분석·수익, D 플랫폼 네 개다. `core`, `domain`, `main.js`, `index.html`, `styles.css`, `sw.js` 같은 공용 파일은 메인 세션이 먼저 고치고, 그다음 레인별로 동시에 작업한다. 레인별 파일 목록은 `CLAUDE.md`에 있다.

스킬(`.claude/skills/`)
- `markingday-dispatch`: 정찰 → 계획 → 레인별 병렬 구현 → 검증 → 리뷰. 남은 한도에 따라 병렬 범위를 정한다.
- `markingday-ship`: 캐시 목록·버전 올리기 → 검사 → 커밋 → 푸시
- `markingday-new-view`: 새 화면 추가 절차

컨텍스트 규칙: 파일 전체를 읽지 않고 필요한 부분만 읽는다. 이미지·음원 폴더는 열지 않는다. 서브에이전트 보고는 15줄 이내.

## 계정 (선택)
- `public/js/config.js`가 비어 있으면 계정 없이 모든 기능이 열린 로컬 모드.
- 켜려면 Supabase에서 `supabase/migrations/001_init.sql`, `002_more_sync_keys.sql`을 차례로 실행하고 config.js에 URL·anon key를 넣는다. 결제(Stripe)는 연결하지 않았다.
- 예전 버전(app.html)의 이 기기 기록은 첫 실행 때 자동으로 새 형식으로 옮겨진다. /app.html은 /로 이동.
