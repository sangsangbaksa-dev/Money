# 마킹데이 (노트북 버전 미리보기)

빌드 없는 PWA. 정적 파일은 `public/`, Gemini AI 서버 함수는 `api/ai.js`.

- 환경 변수: `GEMINI_API_KEY` (필수, Vercel에서 직접 입력), `GEMINI_MODEL`, `AI_PER_USER`, `AI_DAILY_CAP` (선택)
- 수능 체제: 2028 수능부터(2022 개정 통합형)와 2027 수능까지(2015 개정) 선택. 2028 교시 시각·문항별 배점 위치는 공식 발표 전 추정.
- 로컬 실행: `cd public && python3 -m http.server 8000`
- 코드 구조: 진입점 `public/js/main.js`, 층별 폴더(core·domain·lib·services·widgets·exam·views). 지도는 `docs/ARCHITECTURE.md`, 작업 규칙은 `CLAUDE.md`.
- 검사: `node scripts/check.mjs`(구조·sw 목록), `node scripts/smoke.mjs`(전 화면 + 시험 1회)

## 계정 (선택)
- `public/js/config.js`가 비어 있으면 계정 없이 모든 기능이 열린 로컬 모드.
- 켜려면 Supabase에서 `supabase/migrations/001_init.sql`, `002_more_sync_keys.sql`을 차례로 실행하고 config.js에 URL·anon key를 넣는다. 결제(Stripe)는 연결하지 않았다.
- 예전 버전(app.html)의 이 기기 기록은 첫 실행 때 자동으로 새 형식으로 옮겨진다. /app.html은 /로 이동.
