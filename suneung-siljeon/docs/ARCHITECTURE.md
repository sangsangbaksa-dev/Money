# 수능실전 아키텍처

## 실행 구조
- `public/index.html` → `js/main.js` (type=module) 하나만 불러온다. 나머지는 import로 따라온다.
- `public/sw.js`: 오프라인 캐시. `FILES`의 앱 파일은 활성 워커의 버전별 캐시로 고정한다. 새 파일 전체가 정상 설치된 뒤 안전할 때만 활성화한다(섞이면 화면이 멈춤). 버전은 `V`.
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
- AI·플러스: `aiUse`, `aiCache`, `uid`, `coachFree`(무료 코칭 마지막 날짜)
- 동기화 대상: `records` + `lib/account.js`의 `isSyncKey`를 통과하는 키(기기 전용 목록 `DEVICE`와 `…Draft`·`…Run`을 뺀 전부). 진행 중인 타이머·시험·상담은 기기에만 둔다. 데이터가 바뀌었는지 내용 지문으로 확인하고 서버에서 읽은 수정 시각과 같은 행만 조건부로 갱신한다.
- 계정 전환 중인 AI 응답과 시험지 파일 읽기 등은 `lib/account-task.js`의 계정 범위 확인을 거쳐 저장한다.
- 형식 변경 시 `domain/migrate.js`에 이전 코드 추가, `mig` 숫자 확인.

## 학원용 (`#academy`)
- 파일: `lib/academy.js`(데이터 API, Supabase `ac_*`), `domain/academy.js`(DOM 없는 계산: 채점 입력 읽기·배점·유형·반 통계·오답 쏠림·정답 점검·끝부분 몰아 칠함·유형 분석·학부모 리포트·상담 순서·문자 일괄 파일 표, 테스트 `scripts/test-academy.mjs`), `lib/omrsheet.js`(답안지 좌표 + 사진 읽기), `views/academy.js`(학원·강사·반), `views/academy-roster.js`(명단), `views/academy-exam.js`(시험·채점·성적표·인쇄), `views/academy-sheet.js`(좌표 고정 답안지·사진 채점), `views/academy-types.js`(문항 유형·재시험), `views/academy-crowd.js`(정답을 다시 확인해 볼 문항·오답이 한 답에 몰린 문항·AI 오해 풀이·끝부분을 몰아 칠한 학생), `views/academy-parent.js`(학부모 리포트·상담 순서·반 전체 인쇄·문자 파일), `core/csv.js`(엑셀용 CSV 만들기·받기, 성적표·문자 파일이 같이 씀), `css/academy.css`.
- DB: `supabase/migrations/004_academy.sql`. `ac_orgs`, `ac_members`, `ac_invites`, `ac_classes`, `ac_roster`, `ac_exams`, `ac_results` 전부 RLS. 권한 함수 `ac_role(org)`, `ac_class_ok(class, org)`(security definer). 학원 만들기·가입은 RPC `ac_create_org`, `ac_join`(초대 코드)으로만.
- 계정(`config.js`)이 켜지고 로그인해야 열린다(`ready()`). 로컬 `md.*` 저장소·동기화와는 별개.
- 규칙
  - 학원끼리 데이터는 절대 섞이지 않는다. 모든 행에 `org_id`, 정책은 `ac_role`로 소속 확인.
  - 원장(owner)은 학원 전체, 강사(teacher)는 자기 반(`teacher_id`)만 본다(`ac_class_ok`).
  - 답안지 사진은 이 기기에서만 읽고 서버로 올리지 않는다. 결과(답·점수)만 `ac_results`에 저장.
  - 인쇄한 답안지는 좌표(mm)로 읽는다. `SHEET`·`layout()`·`codeBits()`를 바꾸면 이미 인쇄된 답안지를 못 읽으니, 바꿀 땐 버전을 나눠 옛 형식도 읽게 한다.
  - 아래 코드 네모 20칸 = 학생 해시 16비트(`hash(rosterId, 16)`) + 시험 해시 4비트(`hash(examId, 4)`).

## 모듈 지도
<!-- map:start (node suneung-siljeon/scripts/map.mjs 로 다시 만듦. 손으로 고치지 말 것) -->
| 파일 | 줄 | export | import |
|---|---|---|---|
| `config.js` | 12 | CONFIG | - |
| `core/csv.js` | 23 | csvCell, csvText, safeName, saveCsv | - |
| `core/entry.js` | 58 | practiceLabel, restorePractice, takePractice, rememberAccess, accessView, takeAccess | domain/data |
| `core/motion.js` | 30 | calm, roll, playScreen | - |
| `core/origin-move.js` | 35 | NEW, isOldOrigin, originDestination, createOriginMover | - |
| `core/pool.js` | 14 | mapLimit | - |
| `core/router.js` | 118 | registerViews, onNavigate, tabOf, hasView, viewNames, setGate, TABS, go, render, refresh | core/state, core/store, core/motion, core/ui, core/util, lib/noise, lib/exam-audio |
| `core/state.js` | 31 | S, setSys, SUBJ, DAY | domain/data |
| `core/store.js` | 235 | store, syncT, onPulled, syncSoon, runSync, syncProblem, mem, localChangesPending | lib/account, lib/merge-kv, lib/sync-kv |
| `core/theme.js` | 34 | THEMES, themeOf, applyTheme, setTheme | core/store |
| `core/ui.js` | 166 | I, icon, ask, askDiscard, closeDlg, examFocusCover, toast, head, pageTitle, printInProgress, printElementsOnly, printElementOnly, printPageOnly | core/util |
| `core/util.js` | 22 | $, $$, app, esc, pad, fmt, hm, ymd, today, shortDay, longDay, dayText, addDays, dayDiff, CIRCLED, circ, richQ, rich | - |
| `domain/academy-book.js` | 131 | evenPoints, mendExam, mendResult, liveResult, beforeKey, byExam, DROP, gradeBook, ungraded, sortBook, bookCsvRows, classSummary, summaryText | lib/academy |
| `domain/academy-check.js` | 101 | isRight, CROWD, wrongCrowd, KEY_MIN, keyCheck, RUSH_MIN, rushTail, blankNote | - |
| `domain/academy-demo.js` | 52 | demoClass | lib/academy |
| `domain/academy-key.js` | 81 | digitOf, keyText, keyCheck, keyGroups, keyWarnings, looksShortAnswer | - |
| `domain/academy-lesson.js` | 45 | LESSON_MINS, EASY, lessonPlan, textOf, memoItems, lessonPayload, withMemo, qList, lessonText | core/util, domain/academy-check |
| `domain/academy-move.js` | 19 | moveList | - |
| `domain/academy-paste.js` | 239 | cellsToAns, parsePasted, planFill, pasteSummary, parseRoster, oddNames | domain/academy |
| `domain/academy-sms.js` | 27 | examSmsText, examSmsRows | domain/academy |
| `domain/academy.js` | 312 | r1, parseAns, fullAns, ansStr, nameLabels, parsePoints, TAG_MAX, parseTags, span, tagsText, wrongOf, missOf, noKeyOf, num, rankOf, classStats, WEAK, typeAnalysis, FLOOR, AVG_MIN, parentReport, classReports, planWeeks, parentText, consultOrder, consultWhy, classConsult, classConsultText, consultPoints, smsBytes, smsKind, tidyTel, parentSmsRows, PENDING_KEY, classNotice | lib/academy, domain/academy-check, domain/academy-key, domain/academy-book |
| `domain/answer-key.js` | 386 | parseKey, layoutCheck, keyNote | - |
| `domain/cardquiz.js` | 142 | QUIZ_N, plusDays, cardParts, cardSearchKey, spaceCard, NEW_LIMITS, todayCards, studyOrder, newRows, quizCard, makeQuiz, quizStillValid, quizLog, addRound, quizStreak | lib/calendar-day |
| `domain/course.js` | 199 | PREREQ, DEEP_MATH, parseOffered, matchMajor, recoFor, recoSubjects, suneungSet, catalogNames, kindOf, scoreSummary, semestersFor, makePlans | lib/exam-record |
| `domain/data.js` | 147 | TAMGU, SUBJECTS, SUNEUNG_DAY, currentPts, naesinSpec, NOISE_PRESETS, NOISE_MASTER, stepGain, stepRate, NOISE_LABELS, LANG2_28, SUBJECTS28, SUNEUNG_DAY28, SYSTEMS, subjectSpec, endedEarly, breakLabel, validClock, clockMinutes, shiftedClock, examDevice, defaultAnswerMode | - |
| `domain/migrate.js` | 50 | migrateOld | core/store, domain/data, domain/model |
| `domain/model.js` | 253 | num, isObj, recs, statSkip, isSkipped, statRecs, setSkip, goalsData, STUDY_MAX, studyLog, wrongItems, currentWrongItem, wrongSummary, readNote, writeNote, setNote, FOCUS_SEC, focusSec, runDays, studyFocusExpired, setStudyFocusFinalizer, otherTimer, newTimerId, timerRowId, unrecordedRunDays, focusDays, liveStudyRows, runningSec, studyEvidence, studyCoverage, studyActivityRows, dayTotals, studyToday, week, todos, todayTodos, setTodayTodos, carryTodos, lastPace, setMemo, revive, setGrade, photoNotes, addPhotoNote, setPhotoNote, delPhotoNote, naesinOpen | lib/study-ledger, lib/calendar-day, core/store, core/util, domain/photo, lib/exam-record, lib/note-record, lib/pomo-clock |
| `domain/photo.js` | 88 | PHOTO_SUBJECT, PHOTO_MAX, NOT_READ, isChoiceAns, normPhotoAns, parsePhoto, cleanPhotoNotes | lib/calendar-day |
| `domain/workbook.js` | 80 | repeatMisses, setRepeat, workbookData, saveQuestions, updateQuestion | core/store, core/util, lib/account-task, lib/merge-kv, lib/workbook |
| `exam/candidate.js` | 128 | eightDigits, writtenDigits, ID_DIGITS, practicedIdentity, candidateIssues, inspectCandidate, identityGaps, fillCandidate, hasForm, bindWrittenId | - |
| `exam/coach.js` | 56 | coachCard, coachPayload, bindCoach | core/store, core/ui, core/util, core/state, domain/model, services/ai |
| `exam/draft.js` | 296 | newRecordId, gradeRecoveries, rememberGradeRecovery, clearGradeRecovery, paintGradeRecoveries, pendingRun, ownRun, readDraft, flagDraftProblem, hasDraftProblem, canExportDraftProblem, exportDraftProblem, canStart, startOwner, isCurrent, draftAtRisk, draftWarningMarkup, paintDraftWarning, bindDraftWarning, saveRun | lib/exam-record, exam/grade-commit, core/state, core/store, core/ui, lib/account, lib/sync-kv, lib/account-task |
| `exam/grade-commit.js` | 76 | gradeCommitReceipt, gradeCommitState | lib/exam-record, lib/calendar-day |
| `exam/guard.js` | 279 | anaClock, setHands, answered, examSess, awayBack, examSound, runClock, EXAM_KEYS, showKeys, EVENTS, suddenEvent, finishSession, skipPast | widgets/watch, lib/calendar-day, core/router, core/state, core/ui, core/util, lib/exam-audio, lib/noise, widgets/proctor, services/sound, lib/exam-recordings, exam/session, exam/timing, exam/draft, exam/omr, exam/candidate |
| `exam/ink.js` | 48 | clearInk, bindInk | core/util |
| `exam/namegrid.js` | 65 | JAMO, nameGrid, splitName, gridName, initName | - |
| `exam/next-date.js` | 23 | nextDateBtn, nextDateForm, bindNextDate | core/util, widgets/stats, lib/account-task |
| `exam/omr-form.js` | 114 | FORM, realForm | core/state, core/util, exam/omr, exam/candidate |
| `exam/omr-view.js` | 168 | releaseView, isLoupe, followNext, penButtons, wirePen, mountView | core/state, core/router, core/util, exam/draft, exam/ink |
| `exam/omr.js` | 398 | settleTapes, HANDWRITE, bubbles, digitCol, chipMark, markCur, OMR_T, OMR_LAY, omrSub, renderOMR, shortVal, checkSheet, jumpTo | core/state, core/ui, core/util, domain/data, widgets/proctor, exam/namegrid, exam/session, exam/candidate, lib/account, exam/draft, exam/omr-form, exam/omr-view |
| `exam/paperfiles.js` | 97 | attachPaper, NOPAPER, printSheets | core/state, core/store, core/ui, core/util, lib/paper, exam/omr, exam/scan, lib/account-task |
| `exam/reflect.js` | 60 | reflectPayload, saveReflect, bindReflect | core/ui, core/util, domain/model, lib/account-task, services/ai |
| `exam/result-card.js` | 94 | resultCard | core/util, core/router, lib/account-task, lib/exam-record, lib/sharecard |
| `exam/resume.js` | 199 | hasNext, ungraded, restoreRun, resumeState, resumeCard, bindResume | lib/calendar-day, exam/candidate, lib/paper, core/router, lib/exam-record, exam/grade-commit, core/state, core/ui, core/store, core/util, domain/data, exam/draft, exam/scan, exam/timing, lib/account-task |
| `exam/scan.js` | 238 | storedCustomExams, customExams, SCAN_MAX, shrinkScan, fileB64, packScan, scanDraft, omrscan, drawReview | core/store, core/ui, core/util, domain/model, lib/paper, services/ai, exam/paperfiles, exam/score, exam/session, exam/draft, exam/resume, lib/account-task, lib/custom-exam, lib/exam-record |
| `exam/score-file.js` | 82 | keySourceMarkup, keyTable, bindKeySource | core/util, core/ui, services/ai, exam/scan, lib/exam-record, exam/candidate |
| `exam/score-input.js` | 129 | bindBulk, padMarkup, bindPad, wrongPickMarkup, bindWrongPick | domain/answer-key, lib/exam-record |
| `exam/score.js` | 704 | myAnswer, score, pace, qtimes, slowest, qtView, examExtras, fold, resultView | exam/timing, lib/note-memo-recovery, exam/grade-commit, core/router, core/motion, core/state, core/store, core/ui, core/util, exam/score-input, exam/score-file, domain/answer-key, domain/data, lib/exam-record, domain/model, services/ai, lib/account, lib/note-record, widgets/stats, exam/omr, exam/session, exam/resume, exam/draft, exam/coach, exam/reflect, exam/next-date, lib/account-task |
| `exam/session.js` | 592 | makeSession, startRun, startNow, REAL, LISTEN, examAudioWanted, clockAt, hhmm, parseCP, checkedGoals, reached, stripHTML, bindStrip, exam, breakView, BREAK_TIPS | core/router, lib/calendar-day, core/state, core/store, core/ui, core/util, domain/data, lib/broadcast, lib/exam-audio, lib/exam-record, lib/exam-recordings, lib/noise, lib/paper, services/device, services/sound, exam/guard, exam/timing, exam/omr, exam/paperfiles, exam/resume, exam/scan, exam/draft |
| `exam/setup.js` | 555 | quickConfig, quickPicks, quickStart, setup | core/state, core/entry, core/router, core/store, core/ui, core/util, domain/data, domain/model, widgets/stats, lib/exam-record, lib/broadcast, lib/exam-recordings, services/broadcast-panel, services/sound, lib/noise, exam/resume, services/noise-mixer, exam/session, exam/draft |
| `exam/timing.js` | 148 | cueClock, eventDue, breakTimes, relativeScheduleEnd, lapLabels | lib/broadcast, exam/candidate |
| `lib/academy-roster-copy.js` | 18 | reviewRosterCopy, rosterCopyProof, stableCopy | - |
| `lib/academy.js` | 136 | ready, offline, why, myOrgs, createOrg, cleanCode, joinOrg, members, removeMember, makeInvite, invites, classes, addClass, setTeacher, delClass, roster, addStudents, rosterCopyActorGuard, copyRosterRows, editStudent, delStudent, exams, exam, saveExam, delExam, results, saveResult, delResult, grade | lib/account, lib/account-task, lib/academy-roster-copy |
| `lib/account-task.js` | 10 | accountOwnerTag, accountGuard | - |
| `lib/account.js` | 397 | isSyncKey, SYNC_KEYS, configured, required, onAuth, db, init, userId, signedIn, isRecovering, endRecovery, onLocalWipe, wipeLocal, leftover, legacyCount, currentUser, accessToken, isPro, proUntil, kind, setKind, signUp, resendSignup, setPassword, SOCIAL, socialOn, signInSocial, userName, signIn, resetPassword, signOut, refreshProfile, checkoutPending, holdCheckout, clearCheckout, portalUrl, priceLabel, hasCheckout, checkoutUrl, sync | config, lib/exam-record, lib/merge-record, lib/paper, lib/sync-kv |
| `lib/analysis-record-import.js` | 50 | planAnalysisRecords, linkedAnalysisNote | lib/clean-record, lib/exam-record, lib/calendar-day |
| `lib/backup-data.js` | 36 | safeBackupTree, validBackupEntry | lib/workbook, lib/calendar-day, lib/exam-record |
| `lib/broadcast.js` | 269 | SCRIPT, DEFAULT_SCRIPT, scriptFor, prepSeconds, offsetOf, CLIPS, clipUrl, canSpeak, setSpeechVolume, speak, hush | - |
| `lib/calendar-day.js` | 9 | validDay | - |
| `lib/clean-record.js` | 38 | RECORD_ID_MAX, isKey, cleanRecord | lib/record-diagnostics, lib/exam-record |
| `lib/consult-data.js` | 47 | consultData, sampleConsult | lib/exam-record |
| `lib/custom-exam.js` | 19 | customPoints, customSpec | lib/exam-record |
| `lib/device-db.js` | 80 | deviceDatabase, deviceStore | - |
| `lib/exam-audio.js` | 316 | silence, setBroadcastLevel, dropAudioCache, warmAnnouncement, announcementTime, announce | lib/noise, lib/noise-synth, lib/broadcast, lib/exam-recordings, lib/practice-voice |
| `lib/exam-record.js` | 168 | foldNumeric, shortAnswerToken, foldAnswer, normAns, sameAns, validMark, validPoints, pointCents, pointsTotal, gradeDraftIssue, markingByQuestion, replayFor, shortRecord, rawRecordLedger, recordScoreEvidence, hasVerifiedScore, invalidRecordScoreCount, SCORE_UNCONFIRMED, recordCountEvidence, COUNT_UNCONFIRMED, sameExam, validExamAt, recordExamAt, recordName, orderedRecords, previousExam, latestComparable, cleanMarking | domain/data |
| `lib/exam-recordings.js` | 358 | ARCHIVES, recordingFor, recordingDecodeRevision, onRecordingsChange, hasIntegratedClips, playbackTrack, broadcastLevel, preferOriginals, installed, archiveComplete, hasRecording, prepareRecordings, adjustLevel, saveLevel, selectOriginals, forgetRecordings, originalAvailability, broadcastSource, recordingBytes, importRecordingFiles, importVerifiedRecordingFiles, importRecordings | lib/device-db, lib/recording-fingerprints |
| `lib/merge-kv.js` | 88 | SPEC, hash, shape, shapeForBase, merge3 | - |
| `lib/merge-record.js` | 17 | mergeRecord | lib/exam-record, lib/calendar-day |
| `lib/noise-effects.js` | 147 | soundGroup, fadeOut, soundStage, openBooklets | - |
| `lib/noise-synth.js` | 61 | FILES, roomIR, loopPoints, tone | - |
| `lib/noise.js` | 467 | stopPreview, DEFAULT_MASTER, ac, audioPlaybackState, prefetchPages, warmPages, openingPages, playVisit, duckNoise, setFreq, startNoise, setLevel, setMaster, startPersonalRoom, stopNoise, previewSound, meterLevel, stopBell, bell | lib/noise-synth, lib/noise-effects |
| `lib/note-memo-recovery.js` | 76 | memoDrafts, memoDraftScope, hasVolatileMemoDrafts, rememberMemoDraft, forgetMemoDraft, draftField, noteEditValue, noteEditIdentity, bindUnitDraft | lib/account-task |
| `lib/note-record.js` | 68 | eachWrongNumber, recordWrongNumbers, legacyNoteIndex, noteState, canonicalNoteEntries, noteStateById | - |
| `lib/omrsheet.js` | 282 | SHEET, layout, sameSpots, hash, codeBits, homography, readSheet | - |
| `lib/paper.js` | 395 | PAPER_MAX, pdfLib, savePaper, paperInfo, paperInfoState, paperInfoMismatch, temporaryPaperInfo, saveLinkedPaper, loadPaper, delPaper, paperCount, prunePapers, wipePapers, readPaperFiles, pager, validInkStroke, mountPaper, paperImages | lib/device-db, lib/account-task |
| `lib/pomo-clock.js` | 41 | pomoId, pomoLeft, pomoDays, pausePomo, resumePomo, pomoRows | lib/calendar-day |
| `lib/practice-items.js` | 144 | practiceItems, practiceChanges | - |
| `lib/practice-voice.js` | 71 | practiceName, practiceURL, followURL, signal | - |
| `lib/qr.js` | 106 | drawCode | - |
| `lib/record-diagnostics.js` | 36 | cleanDiagnostics | - |
| `lib/recording-fingerprints.js` | 55 | RECORDING_FINGERPRINTS | - |
| `lib/room.js` | 88 | ready, cleanNick, cleanCode, inviteText, why, myRooms, createRoom, joinRoom, newCode, leave, kick, setNick, setBadges, pushDays, board | lib/account |
| `lib/sharecard.js` | 110 | makeResultCard | lib/qr, lib/exam-record, lib/calendar-day |
| `lib/study-ledger.js` | 50 | rawStudyLedger, studyLedgerIdentity, studyLedgerShape, appendStudyLedger, validStudyLedgerRow, studyLedgerEvidence | - |
| `lib/sync-kv.js` | 164 | CACHE_KEY, putLocal, decide, mergeStamp, SyncConflict, writeKvRows, writeRecordRows, syncKv | lib/merge-kv |
| `lib/workbook-key.js` | 207 | suggestKey | - |
| `lib/workbook-paper.js` | 83 | openWorkbookPdf, pageFiles, imageOfQuestion, answerKey | lib/paper, lib/workbook |
| `lib/workbook-sample.js` | 35 | samplePDF, printedItems, printedVariant, printedAnswer, savedVariant | lib/practice-items |
| `lib/workbook.js` | 126 | MAX_QUESTIONS, SPACING, plain, answerMatches, questionFields, keptExplanation, newQuestion, validPaperLink, correctAnswer, validQuestion, validBook, recordTry, needsRetry, dueToday, orderDue, rotateQueue | lib/calendar-day |
| `main.js` | 316 | - | core/router, core/entry, core/origin-move, lib/account-task, core/state, core/store, core/theme, core/ui, core/util, domain/model, services/ai, widgets/stats, lib/exam-record, views/exam-compare, widgets/stats-parts, domain/migrate, lib/account, views/workbook, exam/scan, exam/score, exam/resume, exam/session, lib/noise, exam/draft, exam/setup, views/account, views/ai-hub, views/course, views/cards, views/card-library, views/goals, views/feat/ai, views/feat/ai2, views/feat/exam, views/feat/exam2, views/feat/life, views/feat/life2, views/feat/study, views/feat/learn, views/feat/study2, views/feat/weekly, views/feat/study3, views/home, views/noise, views/notes, views/plus, views/print, views/records, views/report, views/study, views/tools, views/welcome |
| `services/ai-notice.js` | 71 | aiNotice | core/ui |
| `services/ai.js` | 291 | AI_LIMIT, plusState, isPlus, aiCap, capHits, paywall, aiReset, aiUsed, capMsg, uid, aiLeft, followHint, refreshLeft, hash, aiKey, THINK_MS, MK, thinkStart, PAGES_PER_READ, readExamRange, askAI, shrinkImage, IMG, aiBtn | core/router, core/store, core/ui, core/util, domain/model, lib/account, lib/account-task, services/ai-notice |
| `services/broadcast-panel.js` | 323 | mountBroadcast | core/router, core/ui, lib/broadcast, lib/exam-audio, lib/exam-recordings, lib/noise, domain/data, services/sound |
| `services/device.js` | 36 | keepAwake, wakeLockState | - |
| `services/followup.js` | 44 | FOLLOW_MAX, followPayload, followBox | core/ui, core/util, lib/account-task, services/ai |
| `services/noise-mixer.js` | 178 | glyph, selectButton, savedMix, mountMixer, openExamMixer | core/router, core/store, core/ui, core/util, domain/data, lib/exam-audio, lib/noise, services/sound |
| `services/sound.js` | 20 | examLevels, nzStart, nzFreq | core/store, domain/data, lib/noise |
| `views/academy-book.js` | 93 | bookHtml, wireBook, orgSummaryHtml | core/ui, core/util, core/csv, views/academy-parent, lib/academy, core/pool, domain/academy, domain/academy-book |
| `views/academy-copy.js` | 74 | copyOf, copyPage | core/ui, core/util, lib/academy, views/academy-types |
| `views/academy-crowd.js` | 70 | keyHtml, rushHtml, wireKey, crowdHtml, wireCrowd | core/ui, core/util, services/ai, domain/academy, domain/academy-lesson, views/academy-types, views/academy-lesson |
| `views/academy-demo.js` | 103 | academyDemo | core/ui, core/util, lib/account, domain/academy-demo, views/academy-book, views/academy-parent, views/academy-demoscan |
| `views/academy-demoscan.js` | 126 | demoScan | lib/omrsheet, domain/academy, core/ui, views/academy-sheet |
| `views/academy-exam.js` | 289 | regrade, examEdit, examPage | core/ui, core/util, lib/academy, core/csv, views/academy-sheet, lib/omrsheet, views/academy-types, domain/academy, views/academy-grade, views/academy-crowd, views/academy-copy, views/academy-paste, domain/academy-sms, domain/academy-key |
| `views/academy-grade.js` | 122 | pendingSaves, gradeHtml, wireGrade | core/ui, core/util, lib/academy, domain/academy, views/academy-paste |
| `views/academy-lesson.js` | 64 | lessonHtml, wireLesson | core/ui, core/util, services/ai, views/academy-types, domain/academy-lesson |
| `views/academy-move.js` | 45 | moveHtml, wireMove | core/ui, core/util, lib/academy, domain/academy |
| `views/academy-parent.js` | 197 | loadClassResults, parentListHtml, wireParent, parentOne | core/ui, core/util, lib/academy, domain/academy, core/csv |
| `views/academy-paste.js` | 79 | draftOf, keepDraft, draftCount, pickDraft, restoreRows, pasteHtml, wirePaste | core/store, core/util, core/ui, domain/academy-paste |
| `views/academy-review.js` | 66 | snapshot, openSheet | core/util, lib/omrsheet, domain/academy |
| `views/academy-roster.js` | 110 | rosterTable, dupNames, dupText, rosterPlan, fillTel, confirmDups, wireRoster | core/ui, core/util, lib/academy, core/pool, domain/academy |
| `views/academy-sheet.js` | 302 | fitSheets, sheetHtml, sheetsFor, printHtml, wirePrint, onesHtml, scanHtml, tookText, wireScan | core/ui, core/util, lib/academy, lib/omrsheet, domain/academy, views/academy-paste, views/academy-review, views/photo |
| `views/academy-types.js` | 188 | qtexts, tagField, readTagLines, wireTagField, keepTexts, typeHtml, stems, wireType | core/store, core/ui, core/util, lib/paper, services/ai, domain/academy |
| `views/academy.js` | 328 | resetAcademy, SAMPLE, academy, nextExamHtml | core/store, core/ui, core/util, lib/academy, lib/account, views/academy-exam, views/academy-roster, views/academy-paste, views/academy-move, views/academy-parent, views/academy-book, domain/academy, views/academy-demo |
| `views/account-settings.js` | 125 | settings, bindSettings | exam/draft, lib/note-memo-recovery, core/store, core/state, core/router, core/ui, core/util, lib/account, lib/account-task, services/ai, lib/paper, core/theme, exam/resume |
| `views/account.js` | 371 | account, authMsg | core/router, core/ui, core/util, lib/account, core/entry, widgets/mascot3d, views/account-settings |
| `views/ai-hub.js` | 52 | aiToolFields, aiHub | core/store, core/ui, core/util, domain/model, services/ai, services/followup, views/records, views/photo, views/study |
| `views/card-library.js` | 285 | oldWords, planBulk, cardBottom, showBulkResult, deckBar, bindCardChoices, rememberDrafts, editingChanged, pendingCardEdits, resumeCardDraft, cardLibrary, unchanged, editedFields, focusCardFace | core/util, domain/cardquiz, domain/model |
| `views/card-quiz.js` | 246 | cardFace, endQuiz, quizTab, bindQuiz | core/router, core/store, core/ui, core/util, domain/cardquiz, lib/account-task, lib/merge-kv, views/card-library |
| `views/cards.js` | 305 | FC_MAX, fcData, fcSave, fcN, fcId, fcDue, fcGrade, fcAdd, fcIvl, fc, cardEntry, openCards, cards | core/router, core/store, core/ui, core/util, lib/account-task, lib/account, lib/merge-kv, domain/cardquiz, domain/model, services/ai, views/card-library, views/card-quiz, views/study |
| `views/challenge.js` | 98 | PRESETS, badges, active, status, checkChallenge, challenge | core/store, core/ui, core/util, domain/model |
| `views/consult-paper.js` | 75 | standardSubject, sheet, sampleSheet | core/util, domain/data, lib/consult-data |
| `views/consult-sheet.js` | 103 | consultPreview, consultPanel, bindConsult | core/store, core/util, core/ui, views/consult-paper, domain/model, lib/account-task, lib/consult-data, lib/exam-record, services/ai |
| `views/course.js` | 104 | course | core/store, core/ui, core/util, domain/course, domain/model, services/ai |
| `views/exam-compare.js` | 163 | examComparison | lib/exam-record, lib/note-record, views/lap-compare |
| `views/feat/ai.js` | 328 | register | - |
| `views/feat/ai2.js` | 196 | register | - |
| `views/feat/exam.js` | 358 | register | - |
| `views/feat/exam2.js` | 279 | register | - |
| `views/feat/learn.js` | 155 | register | lib/account-task |
| `views/feat/life.js` | 311 | register | - |
| `views/feat/life2.js` | 471 | register | lib/exam-record, lib/backup-data, lib/account-task, lib/note-record, core/csv |
| `views/feat/study.js` | 403 | register | lib/study-ledger, lib/pomo-clock, lib/account-task |
| `views/feat/study2.js` | 270 | register | lib/account-task |
| `views/feat/study3.js` | 214 | register | lib/exam-record |
| `views/feat/weekly.js` | 122 | register | lib/exam-record |
| `views/goals.js` | 89 | goals | core/router, core/store, core/ui, lib/account-task, core/util, domain/model, widgets/stats, lib/exam-record |
| `views/home.js` | 259 | home, nextStep, exams | views/workbook-entry, lib/exam-record, core/router, core/store, core/ui, core/state, core/util, domain/model, exam/resume, lib/account, widgets/stats, domain/data, exam/draft, exam/setup, widgets/mascot3d |
| `views/lap-compare.js` | 134 | lapReview | lib/exam-record, lib/note-record |
| `views/noise.js` | 203 | focusRun, rampStep, endFocus, focusCheck, noise | core/router, core/state, core/store, core/ui, core/util, domain/model, lib/noise, services/broadcast-panel, services/device, services/noise-mixer, services/sound, views/study, lib/account-task |
| `views/notes.js` | 267 | notes, noteCard | views/workbook-entry, lib/note-memo-recovery, lib/account-task, core/store, core/ui, core/util, domain/model, services/ai, services/followup, widgets/stats, exam/score, views/photo |
| `views/photo.js` | 258 | logReview, reviewStep, offerUndo, okText, shotHTML, bindShot, fileKeys, badPhoto, foldHTML, sumText, paintSum, holdTyped, photoCardHTML, photoPayload, markPhotoBad, addFollow, bindPhoto, photoNoteCard, inkAnswer, afterSolved, bindPhotoNotes | core/ui, core/util, core/store, domain/model, domain/photo, services/ai, services/followup, exam/score, lib/account-task |
| `views/plus.js` | 229 | plus | views/consult-sheet, core/router, core/store, core/ui, core/util, domain/model, lib/account, lib/account-task, services/ai |
| `views/print.js` | 30 | print | core/ui, core/util, domain/data, exam/omr |
| `views/records.js` | 438 | records, pct, bySubject, mistakesPayload, weakplanPayload, backupCard, bindBackup, chart | lib/study-ledger, core/router, core/store, core/ui, core/util, domain/model, services/ai, widgets/stats, domain/data, exam/reflect, lib/exam-record, views/photo, lib/clean-record, lib/analysis-record-import, domain/photo, lib/backup-data, lib/account-task, lib/note-record, lib/merge-kv |
| `views/report.js` | 147 | report | views/consult-sheet, lib/account-task, core/router, core/store, core/ui, core/util, domain/model, services/ai, widgets/stats, lib/exam-record |
| `views/room.js` | 154 | pushMine, room | core/origin-move, core/store, core/ui, core/util, domain/model, lib/account, lib/room, views/challenge |
| `views/study.js` | 321 | tabTitle, STUDY_SUBS, askCardHTML, planRecentScores, runPlan, bindAsk, study, noiseOn, addStudy, finishStudyTimer, saveStudy, studyFocusCheck | views/workbook-entry, lib/study-ledger, lib/exam-record, core/router, core/state, core/store, core/ui, core/util, domain/data, domain/model, lib/noise, services/ai, services/followup, services/sound, views/cards, widgets/stats, lib/account-task, views/photo |
| `views/tools.js` | 116 | addTool, findTools, tools | core/store, core/ui, core/util |
| `views/welcome.js` | 65 | welcome | core/store, core/util, core/ui, domain/data, lib/account, services/ai |
| `views/workbook-add.js` | 153 | addToWorkbook | core/util, core/ui, lib/account-task, lib/workbook, domain/workbook, exam/scan, services/ai |
| `views/workbook-entry.js` | 16 | workbookEntry | domain/workbook, core/ui, core/util |
| `views/workbook-focus.js` | 49 | keepWorkbookFocus | - |
| `views/workbook-key.js` | 128 | attachKeyReader | lib/paper, lib/workbook-key, lib/workbook-paper |
| `views/workbook-original.js` | 136 | closeOriginal, originalViewer, questionSource | core/router, core/ui, lib/paper, lib/workbook-paper, services/ai |
| `views/workbook-paper.js` | 241 | addExamPDF | core/ui, lib/account-task, lib/paper, lib/workbook-sample, lib/workbook-paper, domain/workbook, services/ai, views/workbook-original, views/workbook-verify |
| `views/workbook-solve.js` | 220 | solveWorkbook | core/util, core/ui, lib/account-task, lib/workbook, domain/workbook, views/workbook-original, lib/workbook-sample, services/ai |
| `views/workbook-verify.js` | 206 | verifyPages | core/util, lib/workbook, views/workbook-key, lib/workbook-paper |
| `views/workbook.js` | 159 | workbook | core/util, core/ui, lib/account-task, lib/workbook, domain/workbook, views/workbook-focus, views/workbook-add, views/workbook-paper, views/workbook-original, lib/paper, views/workbook-solve |
| `widgets/mascot3d.js` | 84 | can3d, mascot3d | - |
| `widgets/penguin.js` | 93 | buildPenguin | - |
| `widgets/proctor.js` | 73 | visitSeconds, signStart, signature, signingHand, signAt, restoreVisit, showVisit | - |
| `widgets/stats-parts.js` | 138 | useStoreParts, TAGS, cleanTags, getTags, toggleTag, renderTagPicker, tagCounts, renderTagStats, heatData, renderHeatmap | lib/note-record |
| `widgets/stats.js` | 416 | useStore, maxOf, sameMax, targetMax, goalScope, goalRecs, getCuts, cutsValid, cutsFitRecord, gradeFromCuts, absoluteGrade28, gradeDetail, gradeOf, gradeText, renderCutEditor, renderReportCard, EXAM_PRESETS, examList, nextExam, nextMock, renderNextExam, addExam, renderExamCalendar, exportStats, importStats | lib/calendar-day, lib/account-task, lib/clean-record, domain/data, lib/exam-record |
| `widgets/watch.js` | 31 | watchParts | - |
<!-- map:end -->
