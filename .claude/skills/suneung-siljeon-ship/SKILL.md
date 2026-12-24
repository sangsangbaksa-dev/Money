---
name: suneung-siljeon-ship
description: 수능실전 변경을 마무리하는 절차 — sw.js 캐시 목록·버전 올리기, 구조 검사, 스모크 테스트, 모듈 지도 갱신, 커밋·푸시. suneung-siljeon 파일을 고친 뒤 끝낼 때마다 사용.
---
# 수능실전 마무리

1. 캐시 목록 맞추기: `node suneung-siljeon/scripts/check.mjs --fix`
2. 앱 파일(js/css/html)이 바뀌었으면 `suneung-siljeon/public/sw.js`의 `const V = 'suneung-siljeon-vNN'`을 +1. (한 브랜치 작업에서 한 번만: `git diff main -- suneung-siljeon/public/sw.js`로 이미 올렸는지 확인)
3. 모듈을 추가·이동·이름 변경했으면 `node suneung-siljeon/scripts/map.mjs` (docs/ARCHITECTURE.md 지도 갱신)
4. 검사 — 둘 다 통과해야 다음 단계:
   ```
   node suneung-siljeon/scripts/check.mjs
   node suneung-siljeon/scripts/smoke.mjs
   ```
   실패하면 고치고 처음부터. 끝내 통과 못 하면 커밋하지 말고 사용자에게 오류 원문과 함께 알린다.
5. 커밋: `수능실전: <바꾼 것 한 줄>, sw vNN` + 세션이 정한 Co-Authored-By 줄.
6. 푸시: 세션이 지정한 브랜치로 `git push -u origin <브랜치>`. main 직접 푸시 금지. PR은 요청받았을 때만.
