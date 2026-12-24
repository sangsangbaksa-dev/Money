# 자동 진행 기록 (2026-12-23~)

순서: 이름 변경 → 실전감 → 학원용(학원 자체 시험지를 문항 단위 데이터로). 30분마다 다시 깨어나 이어 감(최대 8번). 회차마다 3줄.

## 0회 · 이름 변경
- 마킹데이 → 수능실전, 마킹쌤 → 실전쌤. 로고 글자·공유 이미지 4장 다시 그림, 링크 suneungsiljeon.vercel.app (Vercel 프로젝트 이름도 변경).
- 옛 주소는 살려 두고 새 주소로 넘김(앱은 계정 동기화 뒤, 시험 중이면 끝난 뒤). 저장 키(`md.*`)는 데이터 보존을 위해 유지. 캐시·기기 DB는 12-24에 새 이름으로 바꾸고 옛것도 이어서 읽음(`sw.js` activateCaches, `lib/device-db.js`).
- check·smoke·테스트 16개 통과, 커밋 d4942fb. 실제 운영 반영은 main 병합(승인 필요) 뒤.

## 1회 · 실전감: 수정테이프 시간
- 시험 설정 '연습 도우미'에 '답 고치기' 추가. '수정테이프 시간 넣기'를 고르면 칠한 답을 바꾸거나 지울 때 그 문항이 6초 잠기고 시간은 계속 흐름(기본은 예전처럼 바로 고치기).
- 검증: check·smoke 통과, 새 테스트 scripts/test-exam-tape.mjs(잠금·다른 문항 영향 없음·6초 뒤 반영·지우기·끄면 바로) 통과, 기존 시험 테스트 4개 통과, 화면 확인.
- 프리뷰(suneungsiljeon-aq1lhra03) 새 이름 동작 확인. Blender 영상은 서브에이전트가 아직 만드는 중.

## 승인이 필요한 일 (끝에 한 번에 여쭙기)
- [x] main 반영: PR #115(80151f9, 12-23)로 병합됨. 이후 f155c42에서 v156~v293 작업이 빠져 02a6f5f(12-24)에서 되살림. 이 복원은 main에 아직 병합 전
- [ ] Supabase 대시보드 Auth → URL Configuration: Site URL을 https://suneungsiljeon.vercel.app 으로, Redirect URLs에 새 주소 추가 (가입 확인·비밀번호 재설정 메일 링크용. 직접 바꿀 도구가 없음)
- [x] 폴더 이름 `markingday/` → `suneung-siljeon/`(91ffb4e). Vercel Root Directory는 아직 `markingday/`라 그 폴더는 파일과 API를 연결하는 껍데기로 남겨 둠(지우지 않음). Root Directory를 바꾸는 일은 승인 필요
