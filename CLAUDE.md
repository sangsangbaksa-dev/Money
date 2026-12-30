# CLAUDE.md

작업 전에 루트 `AGENTS.md`의 공동 작업 지침을 읽고 따르세요. 모든 에이전트가 한 폴더를 쓰며, 동시에 작업할 때는 AI Chat에서 먼저 담당 범위와 순서를 합의합니다.

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 저장소 성격

합법적 수익 프로젝트 모음(주식·투자 제외, 이슈 #1).

**새 작업은 입시(수능·내신·학원 시험) 관련만 한다.** `school-notice/`, `bake-coach/`처럼 입시와 관련 없는 폴더는 보류: 고치거나 기능을 더하지 않고, 이슈도 만들지 않는다. 하위 폴더는 서로 독립이고 공용 빌드·패키지 매니저가 없다. 코드가 있는 곳은 `suneung-siljeon/`, `school-notice/`, `bake-coach/`이고 나머지는 대부분 마크다운 초안과 산출물이다.

| 폴더 | 내용 | 형태 |
|---|---|---|
| `suneung-siljeon/` | 수능·내신 실전 연습 PWA (Vercel 배포) | 바닐라 ES 모듈, 빌드 없음 |
| `omr-answer-sheet/` | 인쇄용 OMR 연습 답안지 | 단일 `index.html` + PDF |
| `saas/` | 분야 1: 소형 학원 구독형 SaaS 기획 (코드 없음) | md |
| `agency/` | 분야 2: 소상공인 마케팅 운영대행 판매글·포트폴리오 | md |
| `products/` | 분야 3: 템플릿(xlsx·Notion)·전자책과 판매글 | md, xlsx, csv |
| `youtube/` | 한국어 "왜 그런가" 롱폼 해설 채널 | md, `make_visuals.py`, srt, mp3 |
| `school-notice/` | 가정통신문 코치 MVP: 사진 → 번역·할 일 목록 (**보류**, 배포 안 함) | 바닐라 HTML/JS + `api/notice.js`, 빌드 없음. 테스트 `node --test school-notice/test/*.test.mjs` |
| `bake-coach/` | 제빵 실기 코치 MVP: 완제품 사진 → 감점될 수 있는 부분 (**보류**, 배포 안 함) | 바닐라 HTML/JS + `api/judge.js`, 빌드 없음. 테스트 `node --test bake-coach/test/*.test.mjs` |

## suneung-siljeon 작업

**규칙 전부는 `suneung-siljeon/CLAUDE.md`에 있다. suneung-siljeon 파일을 만지기 전에 반드시 읽는다.** 핵심만:

```bash
node suneung-siljeon/scripts/check.mjs        # 레이어 import 규칙·sw.js FILES·진입점 검사
node suneung-siljeon/scripts/check.mjs --fix  # js/css 추가·이동·삭제 뒤 sw.js FILES 갱신
node suneung-siljeon/scripts/smoke.mjs        # 전 화면 열기 + 시험 1회 채점 (Playwright, 서버 자동 기동)
node suneung-siljeon/scripts/map.mjs          # docs/ARCHITECTURE.md 모듈 지도 재생성
```

- 앱 파일(`public/js`, `public/css`, `index.html`)을 바꾸면 `public/sw.js`의 `V = 'suneung-siljeon-vNN'`을 +1.
- `.claude/hooks/suneung-siljeon-precommit.mjs`(PreToolUse·Bash)가 `git commit` 때 check 실패나 sw V 미증가를 막는다. smoke는 훅에 없으니 직접 돌린다.
- 마무리 절차는 스킬 `suneung-siljeon-ship`, 새 화면은 `suneung-siljeon-new-view`, 여러 레인 작업은 `suneung-siljeon-dispatch`(에이전트 `ss-scout`/`ss-builder`/`ss-verifier`/`ss-reviewer`).
- 커밋 형식: `수능실전: <한 줄>, sw vNN`. main 직접 푸시 금지.

## 나머지 폴더 작업

- `youtube/` 작업은 스킬 `youtube-longform`을 따른다. 기준 문서는 `youtube/channel-plan.md`, `policy-check.md`, `topics.md`. 시각자료는 `make_visuals.py`로 직접 생성(외부 이미지·음악 금지), 사실마다 `factcheck.md`에 출처 또는 `미확인`.
- `agency/`·`products/`·`youtube/`·`school-notice/`·`bake-coach/`의 판매처 가입, 상품 등록, 가격 확정, 업로드·공개, 고객 연락은 **Waldo 승인 전 진행 금지**. 각 README의 "다음 단계"에 승인 필요 항목과 승인 없이 해도 되는 항목이 나뉘어 있다.
- 포트폴리오·샘플 업체는 모두 가상이다. 실존 상호·로고를 쓰지 않고, 파일 맨 위에 가상임을 밝힌다.
- 수치·수수료·플랫폼 조건 중 확인 안 된 것은 `미확인`으로 표시한다(`saas/README.md`, `products/platform-fees.md` 방식).
- 문구는 쉬운 한국어, 사람이 쓴 것처럼 군더더기 없이.
