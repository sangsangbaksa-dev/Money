# 마킹데이 (노트북 버전 미리보기)

빌드 없는 PWA. 정적 파일은 `public/`, Gemini AI 서버 함수는 `api/ai.js`.

- 환경 변수: `GEMINI_API_KEY` (필수, Vercel에서 직접 입력), `GEMINI_MODEL`, `AI_PER_USER`, `AI_DAILY_CAP` (선택)
- 수능 체제: 2028 수능부터(2022 개정 통합형)와 2027 수능까지(2015 개정) 선택. 2028 교시 시각·문항별 배점 위치는 공식 발표 전 추정.
- 로컬 실행: `cd public && python3 -m http.server 8000`
