---
name: suneung-siljeon-dispatch
description: 수능실전(suneung-siljeon) 작업을 레인별로 나눠 서브에이전트(ss-scout, ss-builder, ss-verifier, ss-reviewer)에게 맡기고 통합하는 절차. 여러 화면·기능에 걸친 작업, 이슈 여러 개를 한 번에 처리할 때 사용.
---
# 수능실전 작업 분배

지휘자(메인 세션)는 계획·통합·판단만. 코드를 직접 많이 읽지 않는다.

## 0. 작게 끝낼 일인가?
파일 1~2개, 한 레인 안이면 분배하지 말고 직접 한다 → 끝나면 `suneung-siljeon-ship`.

## 1. 정찰 (ss-scout, haiku)
작업마다 하나씩, 병렬로. 프롬프트 예:
> 목표: <한 줄>. 고칠 곳·호출하는 곳·관련 저장 키·레인·위험을 15줄 이내로.

## 2. 계획 (지휘자)
정찰 결과로 표를 만든다.

| 작업 | 레인 | 소유 파일 | 완료 조건 |
|---|---|---|---|

- 레인: A `exam/*`·exam.css / B `views/{notes,study,cards,noise,goals}` / C `views/{home,records,report,plus,welcome,ai-hub,print,account}`·widgets·stats.css / D `lib/*`·`services/*`·`api/`·`supabase/` / 공용 `core/*`·`domain/*`·main.js·index.html·styles.css·sw.js
- 같은 파일을 두 작업이 가지면 한 builder로 합치거나 순서를 정한다.
- **공용 파일 변경은 지휘자가 먼저 직접** 하고 커밋한다 (새 export, S 칸, 저장 키 기본값, 화면 등록).

## 3. 구현 (ss-builder, sonnet) — 레인별 병렬
한 메시지에서 여러 Agent 호출로 동시에 띄운다. 프롬프트에 반드시:
```
목표: …
소유 파일: …            (이 밖은 고치지 말고 필요하면 보고)
건드리지 말 것: core/, domain/, main.js, sw.js
참고: <scout가 찾은 파일:줄>
완료 조건: … + check.mjs, smoke.mjs 통과
보고: 15줄 이내
```
같은 파일을 동시에 고칠 가능성이 있으면 `isolation: "worktree"`로 띄우고 지휘자가 합친다.

## 4. 검증 (ss-verifier, haiku)
모든 builder가 끝나면 한 번. UI 변경이면 "스크린샷 포함"이라고 적는다.

## 5. 리뷰 (ss-reviewer, opus) — 이때만
- 레인 2개 이상을 합쳤을 때, 저장 형식·결제·계정·AI 서버를 건드렸을 때.
- 그 밖에는 건너뛴다 (토큰 절약).

## 6. 마무리 (지휘자)
리뷰 지적 반영 → `suneung-siljeon-ship` 스킬로 sw 버전·검사·커밋·푸시.

## 모델·비용 원칙
- 찾기·검사 = haiku, 구현 = sonnet, 설계 판단·리뷰 = opus(메인 또는 reviewer).
- 사용 한도가 넉넉하면 레인 병렬을 넓게, 빠듯하면 scout 생략하고 builder 1개씩 순서대로.
- 서브에이전트 보고는 요약만 받는다. 전체 파일 내용을 돌려받지 않는다.
