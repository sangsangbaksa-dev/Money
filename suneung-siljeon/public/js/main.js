// 진입점: 화면 등록, 예전 기록 옮기기, 계정 연결, 첫 화면, 서비스 워커
import { go, hasView, onNavigate, refresh, registerViews, render, setGate, tabOf } from './core/router.js';
import { rememberAccess, restorePractice, takeAccess } from './core/entry.js';
import { createOriginMover } from './core/origin-move.js';
import { accountGuard } from './lib/account-task.js';
import { S, SUBJ } from './core/state.js';
import { localChangesPending, onPulled, runSync, store, syncSoon } from './core/store.js';
import { applyTheme } from './core/theme.js';
import { ask, head, I, icon, pageTitle, printInProgress, printPageOnly, toast } from './core/ui.js';
import { $, $$, addDays, app, CIRCLED, dayDiff, esc, fmt, hm, pad, rich, richQ, shortDay, longDay, dayText, today, ymd } from './core/util.js';
import { dayTotals, goalsData, isDay, isObj, liveStudyRows, num, otherTimer, recs, revive, setTodayTodos, studyLog, studyActivityRows, studyCoverage, studyEvidence, studyToday, todayTodos, wrongItems } from './domain/model.js';
import { aiBtn, aiCap, aiLeft, askAI, isPlus, MK, uid } from './services/ai.js';
import { gradeOf, useStore, targetMax } from './widgets/stats.js';
import { recordName, latestComparable, orderedRecords, hasVerifiedScore, SCORE_UNCONFIRMED } from './lib/exam-record.js';
import { examComparison } from './views/exam-compare.js';
import { useStoreParts } from './widgets/stats-parts.js';
import { migrateOld } from './domain/migrate.js';
import * as acct from './lib/account.js';
import { workbook } from './views/workbook.js';
import { omrscan } from './exam/scan.js';
import { score } from './exam/score.js';
import { restoreRun } from './exam/resume.js';
import { exam, examAudioWanted } from './exam/session.js';
import { audioPlaybackState } from './lib/noise.js';
import { isCurrent, ownRun, pendingRun, readDraft, saveRun, flagDraftProblem, paintGradeRecoveries } from './exam/draft.js';
import { setup } from './exam/setup.js';
import { account } from './views/account.js';
import { aiHub, aiToolFields } from './views/ai-hub.js';
import { course } from './views/course.js';
import { fc, openCards } from './views/cards.js';
import { pendingCardEdits } from './views/card-library.js';
import { goals } from './views/goals.js';
import * as F_ai from './views/feat/ai.js';
import * as F_ai2 from './views/feat/ai2.js';
import * as F_exam from './views/feat/exam.js';
import * as F_exam2 from './views/feat/exam2.js';
import * as F_life from './views/feat/life.js';
import * as F_life2 from './views/feat/life2.js';
import * as F_study from './views/feat/study.js';
import * as F_learn from './views/feat/learn.js';
import * as F_study2 from './views/feat/study2.js';
import * as F_weekly from './views/feat/weekly.js';
import * as F_study3 from './views/feat/study3.js';
import { exams, home } from './views/home.js';
import { noise } from './views/noise.js';
import { notes } from './views/notes.js';
import { plus } from './views/plus.js';
import { print } from './views/print.js';
import { records } from './views/records.js';
import { report } from './views/report.js';
import { study } from './views/study.js';
import { addTool, tools } from './views/tools.js';
import { welcome } from './views/welcome.js';

window.addEventListener('error', e => toast('문제가 발생했습니다: ' + (e.message || '알 수 없는 오류')));
window.addEventListener('unhandledrejection', e => { const m = String(e.reason?.message || e.reason || ''); toast(/failed to fetch|load failed|networkerror/i.test(m) ? '인터넷 연결을 확인해 주세요.' : '문제가 발생했습니다: ' + m); });
// 학원 화면은 학생이 쓰지 않으므로 처음부터 받지 않고 열 때 받습니다. 서비스 워커 저장본에 들어 있어 인터넷이 없어도 열립니다.
let acad = null, lazyTurn = 0;
const resetAcademy = () => acad?.resetAcademy(); // 아직 연 적이 없으면 지울 것도 없습니다.
const lazy = (title, load, draw) => () => {
  const my = ++lazyTurn, v = document.body.dataset.view;
  // 받는 동안 다른 화면으로 옮겼거나 다시 그리기 시작했으면 늦게 온 쪽은 그리지 않습니다.
  const here = f => m => { if (my === lazyTurn && document.body.dataset.view === v) f(m); };
  app.innerHTML = head(title) + '<div class="card acload">불러오는 중…</div>';
  load().then(here(draw), here(() => {
    app.innerHTML = head(title) + '<div class="card"><p>화면을 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p><button class="btn" id="lazyre">다시 시도</button></div>';
    $('#lazyre').onclick = () => location.reload(); // 한 번 실패한 모듈은 같은 문서에서 다시 받지 못하는 브라우저가 있습니다.
  }));
};
// 해시(#home 등) → 화면 함수
registerViews({ tools, plus, report, welcome, ai: aiHub, omrscan, workbook, home, setup, exam, score, records, noise, print, notes, study, goals, cards: openCards, exams, account, course,
  academy: lazy('학원용', () => import('./views/academy.js').then(m => (acad = m)), m => m.academy()),
  // 예시 반: 가입 전에도 학원용 소개 페이지에서 바로 볼 수 있어요(가짜 데이터, 저장 없음)
  acdemo: lazy('예시 반 (가짜 데이터)', () => import('./views/academy-demo.js'), m => m.academyDemo(() => { if (acct.signedIn()) go(homeOf()); else location.href = 'academy.html'; }, () => go(acct.signedIn() ? homeOf() : 'academy'))) });
tabOf.workbook = 'notes';
addTool({ id: 'workbook', view:'workbook', group:'study', title:'내 문제집', sub:'문제지 PDF로 연습하고 오답 다시 풀기', icon:'notes' });
addTool({ id: 'course', view: 'course', group: 'study', title: '고교학점제 과목 선택', sub: '학기별 과목 조합 · 수능 겹침 · 대학 권장 과목', icon: 'grid' });
useStore(store); useStoreParts(store);
migrateOld();
applyTheme();
addEventListener('load', () => applyTheme(), { once: true });
// 기능 모듈(views/feat/*.js)은 아무것도 import하지 않고 register(api) 하나만 내보내요. 필요한 건 전부 이 api로 받아요.
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
// 아이디가 없거나 겹치는 항목에 새 아이디를 줘요(예전 버전이 기기 아이디를 모든 기록에 똑같이 넣던 것 고침).
// 하나라도 바꿨으면 true: 부른 쪽이 바로 저장해야 다음에 읽어도 같은 아이디예요.
const fixIds = list => {
  const seen = new Set(); let changed = false;
  for (const x of list) { let id = x.id == null ? '' : String(x.id); if (!id || seen.has(id)) { id = newId(); changed = true; } x.id = id; seen.add(id); }
  return changed;
};
const API = {
  store, app, $, $$, esc, icon, head, pageTitle, printInProgress, printPageOnly, go, render, toast, ask, askAI, aiBtn, rich, richQ,
  recs, revive, wrongItems, studyLog, dayTotals, studyCoverage, studyActivityRows, studyEvidence, liveStudyRows, otherTimer, studyToday, goalsData, todayTodos, setTodayTodos, today, ymd, shortDay, longDay, dayText, addDays, dayDiff, hm, fmt, pad, num, isObj, isDay, CIRCLED,
  subjects: () => SUBJ(), isPlus, aiCap, aiLeft, gradeOf, MK,
  recordName, latestComparable, orderedRecords, hasVerifiedScore, SCORE_UNCONFIRMED, targetMax, examComparison,
  // uid = 이 기기의 고정 아이디(서버용). 기록마다 새 아이디가 필요하면 newId를 써요.
  uid, newId, fixIds,
  md: shortDay,
  addView(name, fn, tab = 'home') { if (hasView(name)) throw new Error('view exists: ' + name); registerViews({ [name]: fn }); tabOf[name] = tab; },
  addTool,
  addIcon(name, paths) { if (!I[name]) I[name] = paths; },
};
API.aiTools = aiToolFields(API);
[F_study, F_study3, F_learn, F_study2, F_exam, F_exam2, F_life, F_life2, F_ai, F_ai2, F_weekly].forEach(m => { try { m.register?.(API); } catch (e) { console.warn('feature', e); } });
// 계정 방식: 로그인 전에는 소개와 로그인·가입 화면만 열려요
const OPEN = new Set(['welcome', 'account', 'acdemo']);
// 학원 계정은 학원 관리와 계정 화면만, 학생 계정은 학생 화면만 써요 (예전 계정은 둘 다)
const ACAD = new Set(['academy', 'account', 'acdemo']);
const homeOf = () => (acct.signedIn() && acct.kind() === 'academy' ? 'academy' : 'home');
// 시험 중에 로그인만 풀린 경우입니다(다른 기기에서 비밀번호 변경 등). 이 탭에서 보던 시험은 끝까지 보고 채점한 뒤 다시 로그인합니다.
// 직접 로그아웃했거나 다른 계정이 들어오면 md.owner가 바뀌어 해당하지 않습니다.
const keptRun = () => !!S.run && acct.required && acct.leftover() && ownRun();
setGate(v => {
  const out = acct.required && !acct.signedIn();
  if (out && (v === 'exam' || v === 'score') && keptRun()) return null;
  const k = acct.signedIn() ? acct.kind() : '';
  document.body.classList.toggle('guest', out);
  document.body.classList.toggle('acct-academy', k === 'academy');
  if (acct.isRecovering()) return 'account';
  if (out) {
    rememberAccess(v);
    if (!OPEN.has(v)) return 'account';
  }
  if (k === 'academy' && !ACAD.has(v)) return 'academy';
  // 로그인이 풀린 시험이 남은 탭에 다른 계정이 들어오면, 계정 확인이 끝나기 전에도 앞 사람 시험을 열지 않습니다.
  if ((v === 'exam' || v === 'score') && S.run && !ownRun()) return homeOf();
  return null;
});
const view = () => document.body.dataset.view;
// 로그인·로그아웃하면 바로 받아 오고, 로그인 화면에 있었다면 홈으로 가요
let lastUid = acct.userId(), checkedSession = false;
function handleAuth(u) {
  const first = !checkedSession;
  if (first && lastUid && !u && view() === 'setup') restorePractice();
  checkedSession = true;
  if (!u && ['exam', 'score'].includes(view()) && keptRun()) {
    toast('로그인이 풀렸습니다. 시험은 그대로 이어지고 답안은 이 기기에 저장됩니다. 채점을 마친 뒤 다시 로그인해 주세요.');
    return;
  }
  const changed = (u?.id || '') !== lastUid;
  if (!u || changed) { resetAcademy(); dispatchEvent(new Event('md-user')); }
  lastUid = u?.id || '';
  if (S.run && (!ownRun() || (acct.required && S.run.owner !== u?.id))) {
    S.run = null; readDraft();
    if (view() === 'exam' || view() === 'score') return go(u ? homeOf() : 'account');
  }
  if (!S.run) resumeRun(changed && !!u); // 로그인이 풀렸다가 같은 계정으로 돌아오면 보던 시험·채점 전 답안을 되살려요
  if (u) syncSoon(0);
  // 처음부터 로그인한 사람의 설정 화면은 유지하고, 방금 로그인한 사람만 고른 화면으로 보냅니다.
  if (u && view() === 'account' && document.body.classList.contains('guest') && !acct.isRecovering()) {
    return go(takeAccess(acct.kind()));
  }
  // 같은 학생의 초기 세션 확인으로 방금 선택한 과목과 입력이 초기화되면 안 됩니다.
  if (u && !changed && !acct.isRecovering() && acct.kind() !== 'academy' && view() === 'setup') return;
  // 계정 확인이 늦게 끝나도 같은 사람이면 적던 글과 골라 둔 파일을 지우지 않습니다.
  if (u && !changed && !acct.isRecovering() && (typing() || inUse())) return;
  // 로그아웃도 게이트를 통과시켜 주소와 화면을 함께 바꿉니다.
  if (['exam', 'score'].includes(view()) && u && !acct.isRecovering()) return;
  if (u && !changed && !acct.isRecovering()) refresh(); else render(view());
}
acct.onAuth(handleAuth);
// 다른 기기에서 바뀐 것을 받아 오면 지금 화면을 다시 그려요 (시험 중·입력 중에는 건드리지 않아요)
// 커서가 밖에 있어도 적다 만 칸이나 골라 둔 파일이 있으면 그대로 둬요
const unsent = () => $$('#app textarea, #app input:not([type=checkbox]):not([type=radio]):not([type=range])').some(el => (el.type === 'file' ? el.files.length > 0 : el.value !== el.defaultValue));
// 같은 계정의 조용한 동기화와 캐시 교체가 판독 대기·객관식 선택·오답 순서를 지우지 않도록 합니다.
const editingBook = () => view()==='workbook' && !!document.querySelector('.wb-problem, .wb-end, .wb-add, .wb-views[data-pinned], .wb-history[open], .wp-add .wp-grid:not([hidden]), .wp-add [name=paper]:disabled');
const typing = () => editingBook() || document.activeElement?.matches?.('input, textarea, [contenteditable]') || unsent();
// 다시 그리면 사라지는 것: 답을 기다리는 창, 실전쌤 요청과 방금 받은 답, 푸는 중인 카드 퀴즈, 재생 중인 소리, 저장하기 전의 사진 판독 결과
const LIVE = '.dlg, #app .spin, #dclock, #fq .fqask, #fqretry, .bc-panel.is-playing, .bc-panel[aria-busy=true], .ss-sheet[open], #tog[aria-pressed=true], #dxout:not([hidden]), #misout:not([hidden]), #wpout:not([hidden]), #plannote:not([hidden]), .ai2-q[data-w] .ai2-ch:disabled';
const READ = '.scanrev, .acscan[data-k], #acscanl .acload';
const inUse = () => !!$(LIVE + ', ' + READ);
let pulledT = 0;
const redrawPulled = () => {
  clearTimeout(pulledT);
  const v = view(); if (!v || ['exam', 'score', 'setup', 'account', 'academy', 'acdemo'].includes(v) || typing()) return;
  if (inUse()) { pulledT = setTimeout(redrawPulled, 2000); return; } // 창을 닫거나 답이 오면 그때 새 자료로 그립니다.
  refresh();
};
onNavigate(() => clearTimeout(pulledT));
onPulled(redrawPulled);
// 앱을 켜 둔 채 날이 바뀌면 D-day·오늘 할 일·오늘 복습이 어제 것으로 남아서 새로 그려요 (다시 볼 때는 study.js도 해요)
let homeDay = today();
onNavigate(() => { homeDay = today(); });
const newDay = () => { if (document.visibilityState === 'visible' && /^(home|study|notes|goals|exams)$/.test(view()) && homeDay !== today() && !typing() && !inUse()) refresh(); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncSoon(300); newDay(); });
// 날짜가 변하면 화면의 날짜를 갱신합니다.
setInterval(() => { newDay(); }, 60000);
if (acct.configured) acct.init().then(u => {
  // 초기 세션 이벤트가 늦거나 생략돼도 만료와 계정 종류를 확인합니다.
  if (!checkedSession && (u || lastUid)) handleAuth(u);
  moveHome();
}).catch(() => {});
// 새 주소는 별도 브라우저 저장소입니다. 동기화되지 않은 자료·사진·음원을 두고 자동으로 떠나지 않습니다.
const moveHome = createOriginMover({
  location,
  busy: () => document.visibilityState !== 'visible' || acct.isRecovering() || !!S.run || pendingRun() || localChangesPending()
    || ['exam','score','setup','drill','omrscan','workbook'].includes(view()) || typing() || !!document.querySelector('.dlg')
    || ['studyRun','st.pomoRun','focus'].some(k => !!store.get(k, null)),
  actor: () => acct.currentUser()?.id ?? null,
  stable: accountGuard,
  confirm: signedIn => ask(`수능실전의 주소가 바뀌었습니다. ${signedIn ? '계정 기록을 동기화한 뒤 이동하고, 새 주소에서 다시 로그인할 수 있습니다.' : '로그인하지 않은 기기 기록은 새 주소로 자동 이동되지 않습니다.'} 시험지 PDF·가져온 방송·기기 전용 자료는 기존 주소에 남습니다. 필요한 자료를 먼저 백업해 주세요. 지금 새 주소로 이동하시겠습니까?`, '새 주소로 이동', '이 주소 유지'),
  sync: runSync,
  notify: toast,
  migrate: url => location.replace(url),
  retry: (fn, ms) => setTimeout(fn, ms),
});
// 새로고침하거나 앱이 꺼져서 끊긴 시험(진행 6시간, 채점할 답안은 직접 저장하거나 버릴 때까지)을 되살려 둬요. 창을 띄우지 않고
// 시험 탭 맨 위 "보던 시험으로 돌아가기"로 이어 봐요 (로그인 확인 중 다시 그리기에 창이 닫히지 않게)
function resumeRun(notify) {
  const x = readDraft();
  let r = null; try { if (x) r = restoreRun(x, flagDraftProblem); } catch { if (x) flagDraftProblem(); }
  S.run = r;
  if (!r || !notify) return;
  const live = r.i < r.queue.length;
  setTimeout(() => {
    if (S.run !== r) return;
    // 시험 중에 새로고침됐으면 바로 시험 화면이 열려 있습니다. 브라우저는 화면을 한 번 눌러야 소리를 다시 켭니다.
    if (view() === 'exam') {
      // 휴대폰 복귀 안내가 늦게 도착해 더 최근의 방송·저장 안내를 덮지 않도록 합니다.
      const notice = $('#exam-notice');
      if ((notice && !notice.hidden) || $('.examtop.watch-only') || !examAudioWanted(r, r.queue[r.i])) return;
      const state = audioPlaybackState();
      if (state === 'running') return;
      if (state === 'unsupported' || state === 'closed') return toast('보던 시험으로 돌아왔습니다. 시험장 소리를 재생할 수 없어 화면으로 안내합니다.');
      return toast('보던 시험으로 돌아왔습니다. 화면을 한 번 누르면 소리가 다시 켜집니다.');
    }
    if (view() === 'score' && live) return toast('시험 시간이 끝나 채점 화면으로 이동했습니다.');
    if (!['home', 'setup'].includes(view())) return;
    toast(r.i < r.queue.length ? '시험 탭에서 보던 시험을 이어서 볼 수 있습니다.' : '시험 탭에서 채점을 이어서 할 수 있습니다.');
  }, 1500);
}
resumeRun(true);
render();
paintGradeRecoveries();
const inExam = () => view() === 'exam' || view() === 'score';
// 채점 입력은 입력할 때마다 저장합니다. 이미 채점한 결과 탭은 새 시험의 저장본을 건드리지 않습니다.
addEventListener('pagehide', () => { if (S.run && view() === 'exam') saveRun(true); });
onNavigate(next => {
  if (next !== 'exam' && next !== 'score' && !isCurrent()) resumeRun(false);
});
addEventListener('storage', e => {
  if (e.key === 'md.owner' && S.run && acct.required && e.newValue !== JSON.stringify(S.run.owner)) {
    S.run = null;
    if (inExam() || view() === 'setup') go('account');
  }
  if (e.key !== 'md.examRun' || isCurrent() || (view() === 'score' && !pendingRun())) return;
  // 다른 탭에서 이어받은 시험과 동시에 방송하거나 같은 답안을 다시 저장하지 않습니다.
  if (inExam() && pendingRun()) {
    S.run = null; go('home');
    toast('다른 탭에서 시험이 변경되어 이 탭의 시험을 중지했습니다.');
  }
  const before = S.run?.queue[S.run.i]?.key || !!S.run;
  resumeRun(false);
  if (view() === 'setup' && before !== (S.run?.queue[S.run.i]?.key || !!S.run)) render('setup');
});
if ('serviceWorker' in navigator) {
  let controlled = !!navigator.serviceWorker.controller;
  // 시험과 채점을 마친 다음에 업데이트합니다. 30초 안에 두 번 새로고침하지 않습니다.
  let pending = false, registration, reloading = false;
  const reloadNow = () => {
    if (reloading) return;
    let last = 0; try { last = +sessionStorage.getItem('md.reloadAt') || 0; } catch {}
    if (Date.now() - last < 30000) return;
    reloading = true;
    try { sessionStorage.setItem('md.reloadAt', String(Date.now())); sessionStorage.setItem('md.updated', '1'); } catch {}
    location.reload();
  };
  let configuring = false;
  const edited = () => { if (view() === 'setup') configuring = true; };
  document.addEventListener('input', edited, true);
  document.addEventListener('change', edited, true);
  onNavigate(next => { if (next !== 'setup') configuring = false; });
  // 인증 도중 업데이트가 도착해도 입력 중인 정보는 이 화면을 떠날 때까지 유지합니다.
  const editingAccount = () => view() === 'account' && [...document.querySelectorAll('#auth input, #newpw input')].some(el =>
    el.type === 'checkbox' ? el.checked : el.type !== 'radio' && !!el.value);
  // 시험지·답안지 사진을 읽은 결과는 저장하기 전까지 이 화면에만 있고, 고치지 않은 칸은 typing()에 잡히지 않습니다(READ).
  const inProgress = () => localChangesPending() || editingAccount() || (view() !== 'account' && typing()) || inExam() || pendingRun() || (view() === 'setup' && configuring)
    || pendingCardEdits(fc)
    || !!document.querySelector(LIVE + ', ' + READ);
  const apply = (activated = false) => {
    if (!inProgress()) {
      // 캐시 갱신과 새 워커가 겹치면 새로고침부터 하지 않습니다.
      // 지금 문서가 교체 요청에 응답한 뒤 controllerchange에서 한 번만 다시 엽니다.
      if (!activated && registration?.waiting) {
        registration.waiting.postMessage({ type: 'md-check-update' });
        return;
      }
      return reloadNow();
    }
    if (!pending) toast(inExam() || pendingRun() ? '새 버전은 시험과 채점을 마치면 적용됩니다.' : localChangesPending() ? '새 버전은 기기 저장이 완료되면 적용됩니다.'
      : pendingCardEdits(fc) ? '카드 작성을 마치면 새 버전이 적용됩니다.' : '새 버전은 다른 화면으로 이동하면 적용됩니다.');
    pending = true;
  };
  window.addEventListener('hashchange', () => { if (pending && !registration?.waiting && !inProgress()) reloadNow(); });
  try { if (sessionStorage.getItem('md.updated')) { sessionStorage.removeItem('md.updated'); setTimeout(() => toast('새 버전으로 업데이트되었습니다.'), 300); } } catch {}
  navigator.serviceWorker.register('sw.js').then(r => {
    registration = r;
    const activate = () => { if (!inProgress()) r.waiting?.postMessage({ type: 'md-check-update' }); };
    const check = () => { activate(); r.update?.().catch(() => {}); };
    check();
    window.addEventListener('hashchange', activate);
    window.addEventListener('md-local-saved', () => {
      if (inProgress()) return;
      if (registration?.waiting) activate();
      else if (pending) reloadNow();
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener?.('controllerchange', () => {
    if (controlled) apply(true);
    controlled = true;
  });
  navigator.serviceWorker.addEventListener?.('message', e => {
    if (e.data?.type === 'md-update-ready') e.ports?.[0]?.postMessage(!inProgress());
    if (e.data?.type === 'md-updated') apply();
  });
}
const net = () => document.body.classList.toggle('offline', navigator.onLine === false);
window.addEventListener('online', net); window.addEventListener('offline', () => { net(); toast('인터넷 연결이 끊어졌습니다. 시험·공부·오답노트는 그대로 사용할 수 있습니다.'); }); net();
