# 제빵 실기 코치 (출시 전, 배포 안 함)

제빵기능사 실기 연습 때 구운 빵을 사진으로 찍으면 개수·모양·굽기 색·크기·터짐을 보고 감점될 수 있는 부분을 알려 주는 MVP예요. 근거는 `saas/practical-coach-research.md`, 판정 규칙은 `saas/practical-coach-prompt.md`에 있어요.

- 랜딩: `index.html` / 앱: `app.html` / 서버 함수: `api/judge.js` (Vercel 형식, Gemini)
- 점수와 합격 여부는 말하지 않아요. 개수 초과·미달은 AI가 아니라 서버가 계산해요.
- 사진은 저장하지 않아요. 브라우저에는 마지막에 적은 품목 요구사항만 남겨요.
- 하루 한도: 사람당 `BAKE_PER_IP`(기본 10), 전체 `BAKE_DAILY_CAP`(기본 300). 서버 메모리에만 세는 1차 방어선이에요.
- 결과 예시(`samples/example.json`)는 가상이에요.

```bash
node --test bake-coach/test/*.test.mjs
node bake-coach/scripts/dev.mjs --mock   # 키 없이 화면 확인 (http://127.0.0.1:5181)
```

## 다음 단계

승인 없이 해도 되는 것
- 직접 구운 빵 사진 10장으로 정확도 재기 (개수 90% 이상이 기준)
- 큐넷 공개문제를 보고 품목별 요구사항 요약 만들기 (원문은 옮겨 싣지 않고 링크만)

Waldo 승인이 필요한 것
- 배포·공개, 서비스 이름, 가격, 판매처 가입
- 학원·강사 연락
- 출시 알림 신청 받기(연락처 수집)
