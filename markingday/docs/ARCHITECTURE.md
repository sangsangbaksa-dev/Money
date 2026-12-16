# 마킹데이 아키텍처

## 실행 구조
- `public/index.html` → `js/main.js` (type=module) 하나만 불러온다. 나머지는 import로 따라온다.
- `public/sw.js`: 오프라인 캐시. `FILES`의 앱 파일은 한 묶음으로 갱신(섞이면 화면이 멈춤). 버전은 `V`.
- `api/ai.js`: Vercel 서버 함수. Gemini 호출, 사람당·하루 한도. 키는 환경 변수.
- `supabase/`: 선택 기능(계정·동기화·결제 웹훅). `config.js`가 비면 전부 꺼진 로컬 모드.

## 레이어 (아래로만 의존)
```
main ─▶ views ─▶ exam ─▶ widgets / services ─▶ domain ─▶ core ─▶ lib
```
| 층 | 역할 | import 가능 |
|---|---|---|
| lib | 앱을 모르는 엔진 (소음·방송·pdf·계정), config, domain/data | lib |
| core | DOM 도구, 저장소, 공유 상태 S, 라우터 | lib, core |
| domain | 기록 읽기/쓰기 도우미, 데이터 이전 | lib, core, domain |
| services | AI·플러스 잠금, 소음 켜기, 화면 꺼짐 방지 | 위 + services |
| widgets | 상태 없는 그림 조각 | lib |
| exam | 시험 흐름 전체 | views·main 빼고 전부 |
| views | 탭/화면 | main 빼고 전부 |

## 화면 흐름
- 라우팅: `location.hash` = 화면 이름. `go(v, arg)` → `render` → 정리(S.tick 등, `onNavigate` 훅) → `views[v](arg)`.
- 시험: `#setup`(exam/setup) → `startRun`이 `S.run` 생성(exam/session) → `#exam` 교시 진행, 쉬는 시간 `breakView` → `#score`(exam/score) 정답 입력·채점 → 기록 저장 `store 'records'` → 결과(`resultView`) → AI 복기(exam/reflect) · AI 시험 코치(exam/coach, 플러스·무료 주 1회).
- 기기별 시험 화면: 폰(719px 이하)은 종이에 풀 때 큰 손목시계, 디지털은 작은 시계와 OMR, 첨부한 시험지는 탭으로 전환. 720px 이상은 시험지(펜 필기)+OMR 나란히. 전부 exam.css 미디어쿼리.
- 시험 중 공유 상태: `S.run`(교시 큐), `S.tick`(타이머), `S.cur`/`S.curSess`(OMR 커서), `S.paperView`(시험지 뷰어).

## 저장 키 (localStorage `md.<키>`)
- 기록: `records`(선택 필드 `qt` 문항별 초, `coach` AI 코칭 문구), `notes`(오답 상태), `study`(순공), `todos`, `cards`(암기 카드), `goals`, `exams`(시험 일정), `cuts`(등급컷), `cp`(구간 목표)
- 설정: `cfg`, `noiseLv`, `focusCfg`, `lastMode`, `studySub`, `name`(답안지 이름)
- AI·플러스: `aiUse`, `aiCache`, `plusTrial`, `plusTrialUsed`, `plusWait`, `uid`, `coachFree`(무료 코칭 마지막 날짜)
- 동기화 대상: `records` + `lib/account.js`의 `SYNC_KEYS`
- 형식 변경 시 `domain/migrate.js`에 이전 코드 추가, `mig` 숫자 확인.

## 모듈 지도
<!-- map:start (node markingday/scripts/map.mjs 로 다시 만듦. 손으로 고치지 말 것) -->
| 파일 | 줄 | export | import |
|---|---|---|---|
| `config.js` | 12 | CONFIG | - |
| `core/router.js` | 38 | registerViews, onNavigate, tabOf, hasView, TABS, go, render | core/state, core/store, core/ui, core/util, lib/noise |
| `core/state.js` | 19 | S, setSys, SUBJ, DAY | domain/data |
| `core/store.js` | 18 | store, syncT, syncSoon, runSync, mem | lib/account |
| `core/theme.js` | 34 | THEMES, themeOf, applyTheme, setTheme | core/store |
| `core/ui.js` | 36 | I, icon, ask, closeDlg, toast, head, pageTitle | core/util |
| `core/util.js` | 18 | $, $, app, esc, pad, fmt, hm, ymd, today, addDays, dayDiff, CIRCLED, circ, richQ, rich | - |
| `domain/data.js` | 87 | TAMGU, SUBJECTS, SUNEUNG_DAY, naesinSpec, NOISE_PRESETS, NOISE_MASTER, stepGain, NOISE_LABELS, SUBJECTS28, SUNEUNG_DAY28, SYSTEMS | - |
| `domain/migrate.js` | 35 | migrateOld | core/store, domain/data, domain/model |
| `domain/model.js` | 38 | isDay, num, isObj, recs, goalsData, studyLog, wrongItems, setNote, runningSec, studyToday, week, todos, todayTodos, setTodayTodos, setMemo, setGrade | core/store, core/util |
| `exam/coach.js` | 47 | coachCard, coachPayload, bindCoach | core/store, core/ui, core/util, core/state, domain/model, services/ai |
| `exam/guard.js` | 74 | anaClock, setHands, answered, examSess, awayBack, EXAM_KEYS, showKeys, EVENTS, suddenEvent, finishSession | core/router, core/state, core/ui, core/util, lib/noise, exam/session |
| `exam/namegrid.js` | 50 | JAMO, nameGrid, initName | core/store |
| `exam/omr.js` | 177 | HANDWRITE, bubbles, digitCol, chipMark, markCur, OMR_T, OMR_LAY, omrSub, renderOMR, shortVal, checkSheet, jumpTo | core/state, core/store, core/ui, core/util, domain/data, exam/namegrid, exam/session |
| `exam/paperfiles.js` | 46 | attachPaper, NOPAPER, printSheets | core/state, core/store, core/ui, core/util, lib/paper, exam/omr, exam/scan |
| `exam/reflect.js` | 40 | reflectPayload, saveReflect, bindReflect | core/store, core/ui, core/util, domain/model, services/ai |
| `exam/scan.js` | 143 | customExams, customSpec, SCAN_MAX, shrinkScan, fileB64, packScan, scanDraft, omrscan, drawReview | core/store, core/ui, core/util, domain/model, lib/paper, services/ai, exam/paperfiles, exam/score, exam/session |
| `exam/score.js` | 186 | normAns, sameAns, myAnswer, score, pace, qtimes, slowest, qtView, examExtras, fold, resultView | core/router, core/state, core/store, core/ui, core/util, domain/model, services/ai, widgets/stats, exam/omr, exam/coach, exam/reflect |
| `exam/session.js` | 247 | makeSession, startRun, startNow, REAL, LISTEN, clockAt, hhmm, parseCP, reached, flagBtn, toggleFlag, stripHTML, bindStrip, exam, breakView, BREAK_TIPS | core/router, core/state, core/store, core/ui, core/util, domain/data, lib/broadcast, lib/noise, lib/paper, services/device, services/sound, exam/guard, exam/omr, exam/paperfiles, exam/scan |
| `exam/setup.js` | 71 | setup | core/state, core/store, core/ui, core/util, domain/data, exam/session |
| `lib/account.js` | 118 | SYNC_KEYS, configured, onAuth, init, currentUser, isPro, proUntil, signUp, signIn, resetPassword, signOut, refreshProfile, checkoutUrl, portalUrl, sync | config |
| `lib/broadcast.js` | 203 | SCRIPT, DEFAULT_SCRIPT, scriptFor, offsetOf, CHIME_MS, CLIPS, clipUrl, canSpeak, speak, hush | - |
| `lib/noise.js` | 304 | DEFAULT_MASTER, startNoise, setLevel, setMaster, stopNoise, previewSound, meterLevel, bell | - |
| `lib/paper.js` | 222 | PAPER_MAX, pdfLib, savePaper, loadPaper, delPaper, prunePapers, readPaperFiles, pager, mountPaper, paperImages | - |
| `main.js` | 81 | - | core/router, core/state, core/store, core/theme, core/ui, core/util, domain/model, services/ai, widgets/stats, domain/migrate, lib/account, exam/scan, exam/score, exam/session, exam/setup, views/account, views/ai-hub, views/cards, views/goals, views/drill, views/feat/ai, views/feat/exam, views/feat/life, views/feat/study, views/home, views/noise, views/notes, views/plus, views/print, views/records, views/report, views/study, views/tools, views/welcome |
| `services/ai.js` | 68 | AI_LIMIT, plusState, isPlus, aiCap, trialDays, paywall, uid, aiLeft, hash, aiKey, THINK_MS, MK, thinkStart, askAI, shrinkImage, IMG, aiBtn | core/router, core/store, core/ui, core/util, domain/model, lib/account |
| `services/device.js` | 14 | keepAwake | - |
| `services/sound.js` | 6 | nzStart | domain/data, lib/noise |
| `views/account.js` | 57 | account, authMsg | core/store, core/ui, core/util, lib/account, core/theme |
| `views/ai-hub.js` | 32 | aiHub | core/ui, core/util, domain/model, services/ai, views/records, views/study |
| `views/cards.js` | 174 | FC_MAX, fcData, fcSave, fcN, fcId, fcDue, fcGrade, fcAdd, fcIvl, fc, openCards, cards | core/store, core/ui, core/util, services/ai, views/study |
| `views/drill.js` | 75 | drill | core/router, core/store, core/ui, core/util, domain/model |
| `views/feat/ai.js` | 442 | register | - |
| `views/feat/exam.js` | 502 | register | - |
| `views/feat/life.js` | 554 | register | - |
| `views/feat/study.js` | 526 | register | - |
| `views/goals.js` | 28 | goals | core/router, core/store, core/ui, core/util, domain/model |
| `views/home.js` | 70 | home, exams | core/router, core/store, core/ui, core/util, domain/model, lib/account, services/ai, widgets/stats |
| `views/noise.js` | 86 | focusRun, rampStep, endFocus, focusCheck, noise | core/router, core/state, core/store, core/ui, core/util, domain/data, domain/model, lib/noise, services/device, services/sound, views/study |
| `views/notes.js` | 81 | notes, noteCard | core/store, core/ui, core/util, domain/model, services/ai, widgets/stats, exam/score |
| `views/plus.js` | 37 | plus | core/store, core/ui, core/util, services/ai |
| `views/print.js` | 21 | print | core/state, core/ui, core/util, domain/data, exam/omr |
| `views/records.js` | 159 | records, pct, bySubject, mistakesPayload, weakplanPayload, backupCard, bindBackup, chart | core/store, core/ui, core/util, domain/model, services/ai, widgets/stats, exam/reflect |
| `views/report.js` | 48 | report | core/ui, core/util, domain/model, services/ai |
| `views/study.js` | 121 | STUDY_SUBS, askCardHTML, runPlan, bindAsk, study, noiseOn, addStudy, saveStudy | core/state, core/store, core/ui, core/util, domain/data, domain/model, lib/noise, services/ai, services/sound, views/cards, views/noise |
| `views/tools.js` | 38 | addTool, tools | core/store, core/ui, core/util |
| `views/welcome.js` | 38 | welcome | core/store, core/util, services/ai |
| `widgets/stats.js` | 304 | getCuts, cutsValid, gradeFromCuts, gradeOf, renderCutEditor, renderReportCard, TAGS, cleanTags, getTags, toggleTag, renderTagPicker, tagCounts, renderTagStats, heatData, renderHeatmap, EXAM_PRESETS, examList, nextExam, renderNextExam, renderExamCalendar, exportStats, importStats | domain/data |
<!-- map:end -->
