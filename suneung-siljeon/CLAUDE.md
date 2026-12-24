# 수능실전 (suneung-siljeon) · 작업 규칙

수능·내신 실전 연습 PWA. 빌드 없음, 프레임워크 없음, 바닐라 ES 모듈. 배포는 Vercel(`public/` 정적 + `api/ai.js` 서버 함수).
주소는 `suneungsiljeon.vercel.app`(2026-12 이름 변경 전: 마킹데이, `markingday.vercel.app`). 옛 주소는 그대로 살아 있고, 열면 새 주소로 넘어간다(앱은 계정 동기화가 끝난 뒤, 시험 중이면 끝난 뒤. `main.js`의 `moveHome`).
사용자 데이터가 걸린 이름은 옛것도 계속 읽는다: 저장 키는 `md.*` 그대로, IndexedDB는 `lib/device-db.js`가 자료(녹음·시험지)가 든 쪽을 고른다(옛 `markingday*`가 없거나, 비어 있고 `suneung-siljeon*`에만 자료가 있으면 새것, 그 밖에는 옛것. 어느 쪽도 지우거나 옮기지 않는다), sw 캐시는 옛 소리·글꼴을 새 이름으로 옮긴다, 백업 파일의 `app`은 `suneungsiljeon`·`suneung-siljeon`·`markingday`를 모두 읽는다.
Vercel Root Directory는 아직 `markingday/`다. 그 폴더는 `suneung-siljeon/`의 파일과 API를 연결하는 껍데기이므로 지우지 않고, `vercel.json`을 고치면 두 곳을 같이 고친다.
자세한 모듈 지도는 `docs/ARCHITECTURE.md`. 필요할 때만 연다.

## 1. 구조 한눈에 (public/js, 아래 층만 import 가능)

```
main.js          진입점: 화면 등록(registerViews), 예전 기록 이전, 계정, 서비스 워커
views/  화면      home goals notes study cards noise records report plus welcome ai-hub print account drill tools
views/feat/ 기능 모듈 study exam life ai: import 없이 register(api) 하나만 내보냄. api는 main.js가 만듦. 키 접두사 st. ex. lf. ai2.
exam/   시험 기능  setup → session(진행) ↔ guard(시계·이탈·돌발) · omr(답안지) → score(채점) → reflect(AI 복기) · resume(보던 시험·채점 전 답안 되살리기)
                  scan(시험지로 OMR 만들기) · paperfiles(시험지 파일·인쇄) · coach(AI 시험 코치) · namegrid(이름 격자 마킹)
widgets/ 그림 조각 stats.js (성적표·히트맵·태그 등, 상태 없음)
services/ 앱 서비스 ai(실전쌤·플러스 잠금) · sound(소음 켜기) · device(화면 꺼짐 방지)
domain/ 데이터    data(시험 체계 상수) · model(기록·오답·공부 읽기 도우미) · migrate(옛 기록 이전)
core/   공통      util($·esc·날짜) · ui(icon·ask·toast·head) · store(localStorage+동기화) · state(공유 상태 S) · router(go·render·onNavigate)
lib/    엔진      noise(시험장 소음) · broadcast(안내방송) · paper(pdf.js) · account(Supabase) · config.js
```

- 레이어 규칙은 `scripts/check.mjs`가 검사한다. 위반하면 실패.
- 라우터는 화면을 import하지 않는다. 화면 추가는 `main.js`의 `registerViews`, 화면 떠날 때 정리는 `onNavigate(fn)`.
- 여러 모듈이 다시 대입하는 상태는 `core/state.js`의 `S`(S.run, S.tick, S.cur …)만 쓴다. 새 최상위 `let`을 export해서 밖에서 대입하지 말 것 (ES 모듈에선 안 됨).
- 저장은 `store.get/set` (키 앞에 `md.` 자동). 동기화 대상은 `lib/account.js`의 `isSyncKey`(기기 전용 키 목록 DEVICE 밖의 모든 키). 기기에만 둘 새 키는 DEVICE에 넣는다.

## 2. 꼭 지킬 것
- **sw.js**: js/css 파일을 추가·이동·삭제하면 `node suneung-siljeon/scripts/check.mjs --fix`로 FILES 갱신, 그리고 `V = 'suneung-siljeon-vNN'` 숫자 +1. 앱 파일을 고쳤을 때도 V +1.
- 시험 화면(exam)에는 광고·결제 안내를 절대 넣지 않는다. 몰입이 제품 가치.
- 계정 방식(2026-12-16~): `config.js`에 Supabase가 있으면 로그인해야 쓰고, 기기 전용 키(`lib/account.js` DEVICE)를 뺀 모든 `md.*` 데이터가 계정에 동기화된다. 기기에는 빠르게 쓰려는 사본만 두고, 로그아웃하면 지운다. `config.js`가 비어 있으면 예전 로컬 모드로 모든 기능이 돌아가야 한다.
- AI 키는 서버(`api/ai.js`, Vercel 환경 변수)에만. 페이지 코드에 키 금지.
- 화면 문구는 교육 사이트처럼 정돈된 말투(설명은 합니다체, 제목·버튼은 명사형). 규칙은 `docs/COPY.md`. 주석은 쉬운 한국어. 사람이 쓴 것처럼, 군더더기 없이.
- 옛 데이터가 깨지지 않게: 읽을 때 기본값 채우기(`recs()` 방식). 형식 바꾸면 `domain/migrate.js`에 이전 코드.

## 3. 검증 (완료라고 말하기 전에 둘 다 통과)
커밋 직전 훅(`.claude/hooks/suneung-siljeon-precommit.mjs`)이 check 실패와 sw V 미증가를 자동으로 막는다. smoke는 훅에 없으니 직접 돌린다.
```
node suneung-siljeon/scripts/check.mjs     # 레이어·sw 목록·진입점
node suneung-siljeon/scripts/smoke.mjs     # 전 화면 열기 + 시험 1회 채점, 콘솔 오류·404 잡음
node suneung-siljeon/scripts/test.mjs      # 위 둘 + test-*.mjs 전부 동시에 (커밋 전에는 이것 하나면 됨)
```
UI를 바꿨으면 `review/7/scripts/shots.js`로 360/768/1280 × 라이트/다크 스크린샷 비교.

## 4. 서브에이전트 운영 (스킬: `suneung-siljeon-dispatch`)
메인 세션 = 지휘자. 계획·통합·최종 판단만 하고, 탐색·구현·검증은 맡긴다.

| 에이전트 | 모델 | 하는 일 |
|---|---|---|
| `ss-scout` | haiku | 읽기 전용. 파일·함수 위치, 영향 범위를 짧게 보고 |
| `ss-builder` | sonnet | 맡은 레인 파일만 수정. 끝나면 check+smoke |
| `ss-verifier` | haiku | check·smoke·스크린샷 돌리고 결과만 보고 |
| `ss-reviewer` | opus | 레이어·데이터 호환·sw·문구 규칙으로 diff 리뷰 |

레인(파일 소유권). 한 파일은 한 builder만 만진다.
- **A 시험**: `exam/*`, `css/exam.css`
- **B 학습**: `views/{notes,study,cards,noise,goals,drill}.js`, `views/feat/{study,life}.js`, `css/feat-{study,life}.css`
- **C 분석·수익**: `views/{home,records,report,plus,welcome,ai-hub,print,account,tools}.js`, `views/feat/{exam,ai,ai2}.js`, `css/feat-{exam,ai}.css`, `widgets/stats.js`, `css/stats.css`
- **D 플랫폼**: `lib/*`, `services/*`, `api/ai.js`, `supabase/*`
- **공용(직렬, 메인만)**: `core/*`, `domain/*`, `main.js`, `index.html`, `styles.css`, `sw.js`

순서: 공용 변경 먼저 끝내고 커밋 → 레인별 builder 병렬 → verifier → reviewer → 메인이 통합·sw V 올리기·커밋.

## 5. 컨텍스트 관리
- 파일 하나 300줄 이하 유지(check가 경고). 넘으면 쪼갠다.
- 전체 파일 읽기 금지. `grep -n "^export"`로 목차 보고 필요한 함수만 `sed -n` 범위로.
- `review/`의 png, `public/vendor`, `public/sounds`, `public/pdf`는 열지 않는다.
- 서브에이전트에게 줄 것: 목표 1줄, 소유 파일 목록, 건드리면 안 되는 파일, 완료 조건, 보고 형식(15줄 이내).
- 긴 작업은 단계마다 커밋. 세션이 길어지면 `/compact` 전에 진행 상황을 커밋 메시지나 이슈에 남긴다.

## 6. 커밋
- 형식: `수능실전: <무엇을 바꿨는지 한 줄>, sw vNN`
- 브랜치는 세션이 지정한 것. main 직접 푸시 금지.
