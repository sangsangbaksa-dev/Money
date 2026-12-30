import { go } from '../core/router.js';
import {validDay} from '../lib/calendar-day.js';
import { DAY, S, setSys } from '../core/state.js';
import { store } from '../core/store.js';
import { ask, closeDlg, icon, toast } from '../core/ui.js';
import { $, $$, CIRCLED, app, esc, fmt, pad, ymd } from '../core/util.js';
import { naesinSpec, subjectSpec, validClock, clockMinutes, breakLabel, LANG2_28, examDevice } from '../domain/data.js';
import { prepSeconds, scriptFor } from '../lib/broadcast.js';
import { silence } from '../lib/exam-audio.js';
import { foldNumeric, shortAnswerToken } from '../lib/exam-record.js';
import { broadcastLevel, broadcastSource } from '../lib/exam-recordings.js';
import { ac, audioPlaybackState, stopNoise, warmPages } from '../lib/noise.js';
import { loadPaper, mountPaper, paperInfo, paperInfoState } from '../lib/paper.js';
import { keepAwake, wakeLockState } from '../services/device.js';
import { examLevels } from '../services/sound.js';
import { anaClock, answered, examSound, finishSession, runClock, saveRun, setHands, showKeys, skipPast, suddenEvent } from './guard.js';
import { breakTimes, cueClock, eventDue } from './timing.js';
import { checkSheet, markCur, renderOMR, settleTapes } from './omr.js';
import { NOPAPER } from './paperfiles.js';
import { attachTimedPdf } from '../lib/timed-paper.js';
import { showTimedPaper } from './timed-paper.js';
import { bindPaperMarks } from './paper-marks.js';
import { ungraded } from './resume.js';
import { customSpec } from './scan.js';
import { bindDraftWarning, draftWarningMarkup, isCurrent, newRecordId, startOwner } from './draft.js';

export function makeSession(key, c) {
  const spec = subjectSpec(S.SYSK, key, c.mathLayout);
  let choice = key === 'lang2' && c.sys === 'y28' && LANG2_28.includes(c.lang2Choice) ? c.lang2Choice : key === 'kor' ? spec.choices?.[c.korC] : key === 'math' ? spec.choices?.[c.mathC] : spec.tamgu ? c.tam[key === 'tam1' ? 0 : 1] : null;
  if (choice === undefined) choice = null;
  return { key, sys: S.SYSK, spec, choice, title: spec.tamgu ? choice : spec.name, marks: {}, edits: 0 };
}
export function startRun(mode, c, repeatGoals, roomFile, pdf) {
  c = { ...c, sys: setSys(c?.sys) }; let queue;
  if (mode === 'naesin' && c.ce) { const spec = customSpec(c.ce); queue = [{ key: 'custom', cid: c.ce.id, ce: c.ce, spec, choice: null, title: spec.name, marks: {}, edits: 0 }]; }
  else if (mode === 'naesin') { const spec = naesinSpec({ q: c.nq, min: c.nmin, subject: c.nsub }); queue = [{ key: 'naesin', spec, choice: null, title: spec.name, marks: {}, edits: 0 }]; }
  else if (c.scope === 'one') queue = [makeSession(c.subject, c)];
  else queue = DAY(c.scope).map(s => (s.brk ? { brk: s.brk, min: s.min } : makeSession(s.key, c)));
  if (pdf && (mode !== 'suneung' || c.scope !== 'one' || c.omr !== 'digital' || !attachTimedPdf(queue[0], pdf))) {
    toast('문제지를 다시 선택해 주세요.');
    return;
  }
  if (pdf?.inTab) queue[0].pdfInTab = true;
  // 백업과 동기화는 날짜+ID로 정렬합니다. 같은 밀리초에 만든 하루 시험의
  // 교시 ID도 원래 순서를 유지하되 난수 접미사로 다른 시험과 구분합니다.
  const stamp = Date.now(); let serial = 0;
  const presets = store.get('cp', {});
  for (const sess of queue) if (!sess.brk) {
    sess.recordId = newRecordId(stamp + serial++);
    // 다른 탭이 다음 시험의 목표를 바꿔도 이미 시작한 시험의 전 교시 목표는 그대로 둡니다.
    const rows = queue.length === 1 && Array.isArray(repeatGoals) ? repeatGoals : goalPairs(presets?.[sess.key]);
    sess.cps = checkedGoals(rows, sess.spec);
  }
  S.run = { mode, cfg: c, queue, i: 0, done: [], owner: startOwner() };
  // 파일은 저장·복구용 데이터에 포함하지 않습니다.
  if (roomFile) Object.defineProperty(S.run, 'roomFile', { value: roomFile });
  if (mode === 'suneung' && c.scope !== 'one' && (c.real === '1' || c.real === 'custom' && validClock(c.customStart))) {
    const day = DAY(c.scope), first = queue.find(x => !x.brk), anchor = c.real === 'custom' ? clockAt(c.customStart) : null;
    const at = k => {
      const clock = day.find(s => s.key === k)?.start || REAL[k];
      return anchor == null ? clockAt(clock) : anchor + (clockMinutes(clock) - clockMinutes(day[0].start)) * 60000;
    };
    if (Date.now() - at(first.key) >= 5000) toast(`오늘 ${first.spec.period}교시 시작 시각(${hhmm(at(first.key))})이 지났습니다. 설정한 대기 시간으로 연습합니다.`, 'exam-preflight');
    else { queue.forEach(x => { if (!x.brk) {x.at=at(x.key);x.examDay=ymd(new Date(x.at));} }); S.run.real = true; }
  }
  S.run.noise = examLevels(c);
  if (S.run.noise || c.voice !== 'off') ac(); // 클릭 중 오디오를 열되 준비종을 겹쳐 울리지 않습니다.
  go('exam');
}
// ───────── 시험 진행 ─────────
export let startNow = () => {};
// 실제 수능 시간표 (data.js에 시각이 없는 과목만 여기 값을 써요)
export const REAL = { kor: '08:40', math: '10:30', eng: '13:10', hist: '14:50', tam1: '15:35', tam2: '16:30', lang2: '17:35' };
export const LISTEN = 25 * 60; // 영어 듣기 평가 (1~17번) 어림 시간
// 복귀 안내와 시계의 소리 상태 안내가 같은 조건을 사용하도록 합니다.
export function examAudioWanted(run, sess, now = Date.now()) {
  if (!run || !sess || sess.brk || run.muted || (sess.key === 'eng' && now >= sess.t0 && now < sess.t0 + LISTEN * 1000)) return false;
  const voice = run.cfg.voice || 'on';
  const voiceWanted = voice !== 'off' && broadcastLevel() > 0 && (voice !== 'original' ||
    scriptFor(sess.key, run.cfg.sys).some(entry => !(sess.key === 'eng' && entry.id === 'start') && broadcastSource(sess.key, entry, voice) === 'recording'));
  return voiceWanted || Object.entries(run.noise || {}).some(([k, v]) => k !== 'step' && Number(v) > 0);
}
export const clockAt = hm2 => { const [h, m] = String(hm2).split(':').map(Number), d = new Date(Date.now()); d.setHours(h, m, 0, 0); return d.getTime(); };
export const hhmm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// "15번 30분, 30번까지 60분" 또는 "15:30,30:60" → [{ q: 15, min: 30 }, …]
function goalPairs(t) {
  const pairs = String(t || '').matchAll(/(\d+)\s*(?:번(?:까지)?|:)\s*(\d+)/g);
  return Array.from(pairs, m => ({ q: +m[1], min: +m[2] }));
}
function validGoals(rows, spec) {
  return (Array.isArray(rows) ? rows : []).filter(c => Number.isInteger(c?.q) && c.q >= 1 && c.q <= spec.q
    && Number.isInteger(c.min) && c.min >= 1 && c.min < spec.min).sort((a, b) => a.min - b.min);
}
// 설정 화면은 원문과 개수를 대조하므로 반복 입력도 그대로 확인합니다.
export function parseCP(t, spec) {
  return validGoals(goalPairs(t), spec);
}
// 한 시험에서 같은 목표는 한 번만 셉니다. 서로 다른 판정은 근거가 없어 제외합니다.
export function checkedGoals(rows, spec, restore = false) {
  const goals = new Map();
  for (const { q, min, done, ok } of validGoals(rows, spec)) {
    const key = q + ':' + min, goal = goals.get(key) || { q, min };
    if (restore && (done === 1 || done === true)) {
      if (!goal.done && typeof ok === 'boolean') goal.ok = ok;
      else if (goal.ok !== ok) delete goal.ok;
      goal.done = 1;
    }
    goals.set(key, goal);
  }
  return [...goals.values()];
}
// 지금까지 답을 고른 가장 뒤 문항 번호 (OMR과 시험지 띠 모두)
export const reached = sess => Math.max(0, ...Object.entries(sess.marks).filter(([k, v]) => /^\d/.test(k) && v.length).map(([k]) => parseInt(k)),
  ...Object.entries(sess.strip || {}).filter(([, v]) => v !== '' && v != null).map(([k]) => +k));
// 옮겨 적기 모드의 시험지 답 띠 (채점에는 안 써요)
export function stripHTML(sess) {
  const short = sess.spec.short || [], s = sess.strip || {};
  return `<div class="strip card" id="strip"><p class="sth"><b>시험지</b> 푼 답을 여기에 표시합니다 · 채점은 OMR에 옮겨 적은 답으로만 진행됩니다</p><div class="srows">${[...Array(sess.spec.q)].map((_, k) => { const q = k + 1;
    return `<div class="sr" data-r="${q}"><span class="n">${q}</span>${short.includes(q) ? `<input class="si" data-q="${q}" value="${esc(s[q] ?? '')}" inputmode="numeric" aria-label="${q}번 시험지 답">`
      : (sess.spec.nch?.[q] === 4 ? [1, 2, 3, 4] : [1, 2, 3, 4, 5]).map(v => `<button type="button" class="sb ${+s[q] === v ? 'on' : ''}" data-q="${q}" data-v="${v}" aria-pressed="${+s[q] === v}" aria-label="${q}번 문항 ${CIRCLED[v]}번">${CIRCLED[v]}</button>`).join('')}</div>`; }).join('')}</div></div>`;
}
export function bindStrip(el, sess) {
  const ended = () => sess.t0 != null && Date.now() >= sess.t0 + sess.spec.min * 60000;
  const current=()=>el.isConnected&&S.run?.queue[S.run.i]===sess&&isCurrent();
  const set = (q, v) => {
    sess.strip ||= {}; if (v === '' || v == null) delete sess.strip[q]; else sess.strip[q] = v;
    if (v !== '' && v != null && document.body.classList.contains('locked')) {
      startNow(); toast('문항에 답을 표시해 시험을 시작했습니다.');
    }
    if (sess.t0) { const t = Math.max(0, Math.round((Date.now() - sess.t0) / 1000)); (sess.tm || (sess.tm = {}))[q] = t; if (v !== '' && v != null) (sess.tf || (sess.tf = {}))[q] ??= Math.max(0, t - (sess.away?.sec || 0)); }
    const h = $(`#h${q}`); if (h) h.textContent = sess.spec.short?.includes(+q) ? String(v ?? '') : (v ? CIRCLED[v] : '');
    saveRun(true);
  };
  el.onclick = e => {
    const b = e.target.closest('.sb'); if (!b || ended() || !current()) return;
    const q = b.dataset.q, v = +b.dataset.v, on = +sess.strip?.[q] === v;
    if (!sess.tx) { S.cur = +q; markCur(false); }
    $$(`.sb[data-q="${q}"]`, el).forEach(x => { const v = !on && x === b; x.classList.toggle('on', v); x.setAttribute('aria-pressed', v); });
    set(q, on ? '' : v);
  };
  const composing=new WeakSet();
  const commitShort=t=>{
    const q=t.dataset.q,previous=String(sess.strip?.[q]??'');
    if(ended()||!current()){t.value=previous;return;}
    const v=shortAnswerToken(t.value);
    if(v===null){t.value=previous;toast('단답형은 0~999의 숫자만 입력해 주세요. 이전 답을 유지했습니다.','strip-short-token');return;}
    t.value=v;
    if(v===previous)return; // compositionend + input must not move timestamps twice
    if(!sess.tx){S.cur=+q;markCur(false);}set(q,v);
  };
  el.addEventListener('compositionstart',e=>{if(e.target.matches('.si'))composing.add(e.target);});
  el.addEventListener('compositionend',e=>{if(e.target.matches('.si')){composing.delete(e.target);commitShort(e.target);}});
  el.oninput = e => {
    const t=e.target;if(!t.matches('.si')||e.isComposing||composing.has(t))return;
    commitShort(t);
  };
}
// 시계를 읽을 때마다 글자 노드를 새로 만들면 전체 OMR까지 다시 배치될 수 있습니다.
function clockText(el, text) {
  if (el.textContent === text) return;
  const node = el.firstChild;
  if (node?.nodeType === 3 && !node.nextSibling) node.data = text;
  else el.textContent = text;
}

// 휴대폰을 실제 손목시계처럼 쓰는 동안 브라우저가 자동 잠금을 막지 못하면 알립니다.
function paintWakeWarning() {
  const el = $('#wake-warning'); if (!el) return;
  const state = wakeLockState(), watch = $('.examtop.watch-only') || $('.breakv');
  const text = !watch ? '' : state === 'unsupported'
    ? '이 브라우저는 화면 꺼짐 방지를 지원하지 않습니다. 기기의 자동 잠금 설정을 확인하세요.'
    : state === 'unavailable' ? '화면 꺼짐 방지를 켜지 못했습니다. 기기의 자동 잠금 설정을 확인하세요.' : '';
  if (el.textContent !== text) el.textContent = text;
  el.hidden = !text;
}
export function exam(scheduledStart) {
  delete app.dataset.omrHidden;
  const sess = S.run.queue[S.run.i];
  if (!sess) {
    stopNoise();
    // 채점 화면에서 뒤로 가면 이 주소로 돌아옵니다. 방문 기록을 또 쌓으면 채점 화면에서 뒤로 나갈 수 없어 주소만 바꿉니다.
    // 채점이 다 끝났으면 score()가 분석으로 보내므로 주소도 분석으로 맞춥니다. #score로 두면 뒤로 갈 때마다 분석으로 되돌아옵니다.
    try { if (location.hash === '#exam') history.replaceState(history.state, '', ungraded(S.run).length ? '#score' : '#records'); } catch {}
    return go('score');
  }
  if (sess.brk) return breakView(sess);
  // 한 번도 열지 않았는데 이미 끝날 시각이 지난 교시는 채점 목록에 넣지 않아요.
  // 종이 답안지는 휴대폰이 잠든 사이에도 풀었을 수 있어서 그대로 채점하게 둬요
  const begin = sess.at ?? scheduledStart;
  if (S.run.cfg.omr !== 'paper' && sess.t0 == null && begin != null && begin + sess.spec.min * 60000 <= Date.now()) return skipPast(begin);
  const key = S.run.mode === 'suneung' ? sess.key : 'naesin';
  const spec = sess.spec, prep = prepSeconds(key, S.run.cfg), total = spec.min * 60, digital = S.run.cfg.omr !== 'paper';
  const fresh = sess.t0 == null; // 나갔다 돌아와도 시계를 다시 시작하지 않아요
  sess.tr ??= S.run.cfg.omr === 'transfer';
  const goals = sess.cps === undefined ? goalPairs(store.get('cp', {})?.[sess.key]) : sess.cps;
  sess.cps = checkedGoals(goals, spec, true);
  const tr = sess.tr, sun = S.run.mode === 'suneung', eng = sun && sess.key === 'eng';
  const timed = sun && digital && !tr && S.run.cfg.scope === 'one' && !!sess.timedPdf;
  const paperOn = timed || !!sess.ce?.paper;
  sess.laps ??= []; sess.away ??= { n: 0, sec: 0 }; sess.events ??= 0;
  // 돌발 상황: 시험 10~85% 구간에 2~4번 무작위로 (경과 초)
  sess.evAt ??= S.run.cfg.events === 'on' ? [...Array(2 + Math.floor(Math.random() * 3))].map(() => Math.round(total * (.1 + Math.random() * .75))).sort((a, b) => a - b) : [];
  // 남길 검토 시간이 시험 시간 이상이면(10분 시험에 검토 15분) 지킬 수 없는 목표라 쓰지 않아요
  const wanted = S.run.cfg.coach && S.run.cfg.coach !== 'off' && digital ? +S.run.cfg.coach || 0 : 0, reserve = wanted * 60 < total ? wanted : 0;
  sess.reserve = reserve || null;
  // 시험장 시계: 실제 시간표면 지금 시각, 아니면 그 교시의 수능 시작 시각 + 경과 시간 (내신은 지금 시각)
  const analog = true; // 손목시계 아래에는 남은 시간만 작게 표시합니다.
  const paperMode = !digital && !paperOn;
  const tabletToggle = digital && !tr && !paperOn && examDevice() === 'tablet';
  const watchOnly = paperMode || (tabletToggle && sess.omrHidden === true);
  // When the student hides the OMR, marks no longer describe their current
  // progress on the physical paper. The digital grading mode itself is unchanged.
  const observedProgress=()=>digital&&!(tabletToggle&&sess.omrHidden===true);
  const dw = { q: 0, at: 0 }; // currently observed OMR dwell interval
  const initialAt=Date.now(),initialWait=Math.max(0,Math.ceil(((sess.t0??begin??(initialAt+prep*1000))-initialAt)/1000));
  const txAt = total > 900 ? 600 : total / 4;
  const txTime = Math.floor(txAt / 60) + '분' + (txAt % 60 ? ' ' + txAt % 60 + '초' : '');
  const st = S.run.mode === 'suneung' && !sess.at ? (DAY(S.run.cfg.scope).find(x => x.key === sess.key)?.start || spec.start || REAL[sess.key]) : null;
  const daySec = el => { if (st) { const [h, m] = st.split(':').map(Number); return h * 3600 + m * 60 + el; } const d = new Date(Date.now()); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000; };
  const hm3 = x => `${pad(Math.floor(x / 3600) % 24)}:${pad(Math.floor(x / 60) % 60)}`;
  // 이전 공부 화면의 알림은 시험으로 옮기지 않습니다. 시작 전 시험 설정 안내만 이어서 보여 줍니다.
  const recentNotice = $$('.toast[data-toast-key="exam-preflight"]').at(-1)?.textContent;
  $$('.toast').forEach(t => t.remove());
  app.innerHTML = `
  <div class="examtop${watchOnly ? ' watch-only' : ''}">
    <div class="et-sub"><small>${S.run.mode === 'suneung' ? `${spec.period}교시` : '내신'}${sess.choice && !spec.tamgu ? ` · ${esc(sess.choice)}` : ''}</small><b>${esc(sess.title)}</b>${eng ? `<span class="lchip" id="lchip" hidden>듣기 평가 중 · 1~17번</span>` : ''}</div>
    <div class="clock${analog ? ' analog' : ''}">${paperMode ? anaClock() : `<div class="watch-shell" id="watch-face">${anaClock()}<button type="button" id="watch-size" aria-controls="watch-face" aria-expanded="false" aria-label="손목시계 확대" title="손목시계 확대"></button></div>`}<div class="countdown"><div class="prog" aria-hidden="true"><i id="pbar"></i></div><span id="phase">${initialWait?'본령까지':'남은 시간'}</span><strong id="remain" role="timer" aria-label="${initialWait?'본령까지 남은 시간':'남은 시험 시간'}">${fmt(initialWait||total)}</strong></div><small id="now"></small><small id="pace" class="pace" hidden></small></div>
    <div class="examctl">${tabletToggle ? '<button type="button" class="btn darkbtn" id="omr-display" aria-controls="omr" aria-expanded="true">시계만 보기</button>' : ''}<button class="btn darkbtn" id="lap" title="문제 묶음을 끝낼 때마다 눌러 푼 번호와 시간을 남깁니다 (L 키)">여기까지</button><button class="btn darkbtn keysbtn" id="keys" aria-label="단축키 보기 (? 키)" title="단축키 (? 키)">단축키</button><button class="iconbtn dark" id="mute" aria-label="소리 켜고 끄기">${icon('sound')}</button><button class="btn darkbtn" id="stop">종료</button></div>
    <div id="exam-notice" class="exam-notice" role="status" hidden></div>
    <p id="wake-warning" class="wake-warning" role="status" hidden></p>
    ${draftWarningMarkup()}
    <div id="audio-warning" class="wake-warning audio-warning" hidden><span id="audio-warning-text" role="status"></span><button type="button" class="btn" id="audio-resume">소리 다시 켜기</button></div>
  </div>
  <div id="banner" class="banner" role="status" hidden></div>
  <div id="lockmsg" class="lockmsg" hidden><span>${sess.at ? `${S.run.cfg.real === "custom" ? "연습 시간표" : S.run.cfg.sys === "y28" ? "2028 공개 시간표(안)" : "실제 시간표"}에 따라 ${hhmm(sess.at)}에 시작합니다. 지금 시작하면 이번 과목만 앞당깁니다.` : digital ? '본령 전입니다. 문항에 답을 표시하거나 지금 시작을 누르면 바로 시작합니다.' : '본령 전입니다. 지금 시작을 누르면 바로 시작합니다.'}</span><button class="btn" id="nowstart">지금 시작</button></div>
  ${spec.note ? `<p class="note">${spec.note}${eng && !spec.note.includes('음원') ? ' · 듣기 음원은 따로 재생하세요' : ''}</p>` : ''}
  ${paperOn ? `<div class="pvtoggle" role="group" aria-label="보기"><button type="button" data-pane="paper">시험지</button><button type="button" data-pane="ans">답안지</button></div>
  <section class="expaper" aria-label="시험지"><p id="paper-identity" class="paper-identity" role="status" hidden></p><p class="pvlock">본령이 울리면 시험지가 열립니다</p><div class="paperv" id="pv"><p class="muted pvload">시험지를 여는 중…</p></div></section>` : ''}
  ${tr ? stripHTML(sess) + `<div id="omrlock" class="omrlock card"${sess.tx ? ' hidden' : ''}><p>${sun ? "인적사항은 먼저 작성하고, 문항 답은 마지막에 OMR로 옮겨 적습니다." : "OMR 답안지는 마지막에 옮겨 적습니다."} 시험지에 답을 고르고, 다 풀면 옮겨 적기를 시작하세요. 종료 ${txTime} 전에 자동으로 열립니다.</p><button class="btn pri" id="tstart">OMR 옮겨 적기 시작</button></div>` : ''}
  ${digital ? `<button type="button" class="skipsub" id="skipsub">제출 버튼으로 건너뛰기</button>` : ''}
  ${digital ? `<div id="omr"${tr && !sess.tx && !sun ? ' hidden' : ''}></div>` : `<div class="paper card"><p>종이 시험지에 풀면서 손목시계와 방송을 이용하세요.<br>시험이 끝나면 답을 입력해 채점합니다.</p></div>`}
  <div class="submitrow"><button class="btn pri big" id="submit">${digital ? '답안지 제출' : '시험 끝내기'}</button></div>`;
  // 사진을 열 수 없어도 기본 문자판과 시곗바늘은 그대로 읽을 수 있습니다.
  const watchPhoto = $('.examtop .ana image');
  if (watchPhoto) watchPhoto.onerror = () => watchPhoto.remove();
  const setWatchExpanded = (expanded) => {
    const header = $('.examtop'), size = $('#watch-size'); if (!header || !size) return;
    header.classList.toggle('watch-expanded', expanded);
    size.setAttribute('aria-expanded', String(expanded));
    size.title = expanded ? '손목시계 축소' : '손목시계 확대';
    size.setAttribute('aria-label', size.title);
  };
  const applyOmrDisplay = (hidden, persist = true) => {
    if (!tabletToggle) return;
    const omr = $('#omr'), toggle = $('#omr-display'), header = $('.examtop');
    sess.omrHidden = !!hidden;
    omr.hidden = omr.inert = !!hidden;
    $('#skipsub').hidden = !!hidden; $('#keys').hidden = !!hidden;
    const size = $('#watch-size'); if (size) size.hidden = !!hidden;
    header.classList.toggle('watch-only', !!hidden);
    if (hidden) { app.dataset.omrHidden = 'true'; setWatchExpanded(false); $('#pace').hidden=true; dw.q=0; dw.at=0; }
    else delete app.dataset.omrHidden;
    toggle.setAttribute('aria-expanded', String(!hidden));
    toggle.textContent = hidden ? 'OMR 다시 보기' : '시계만 보기';
    if (persist) {
      saveRun(true);
      // OMR의 스크롤 위치가 시계 화면까지 이어지면 교시 제목이 잘릴 수 있습니다.
      if (hidden) window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };
  if (tabletToggle) {
    $('#omr-display').onclick = () => applyOmrDisplay(!sess.omrHidden);
    applyOmrDisplay(watchOnly, false);
  }
  if (recentNotice) toast(recentNotice);
  S.curSess = null; // 종이 답안지·쉬는 시간에 지난 교시 답안지가 단축키(1~5·↑↓)를 받지 않게
  if ($('#skipsub')) $('#skipsub').onclick = () => $('#submit')?.focus();
  if (digital && (!tr || sess.tx || sun)) renderOMR($('#omr'), sess, S.run.mode);
  if (digital && tr && !sess.tx && sun) $('#strip')?.before($('#omr'));
  S.paperView?.destroy(); S.paperView = null; document.body.classList.toggle('haspaper', paperOn);
  let paintPaperMarks;
  if (paperOn) {
    const setPane = (v, persist = false) => {
      sess.pane = v; app.dataset.pane = v;
      $$('.pvtoggle [data-pane]').forEach(b => { b.classList.toggle('on', b.dataset.pane === v); b.setAttribute('aria-pressed', b.dataset.pane === v); });
      paintPaperMarks?.();
      if (v==='paper') S.paperView?.fitWidth?.();
      if (persist) saveRun(true);
    };
    setPane(sess.pane || 'paper');
    $('.pvtoggle').onclick = e => { const b = e.target.closest('[data-pane]'); if (b) setPane(b.dataset.pane, true); };
    const pv = $('#pv');
    const paperFailed = (msg, note) => {
      if (!pv.isConnected) return;
      pv.innerHTML = `<p class="muted pvload">${esc(msg)}</p>`;
      // 다른 기기에서 만든 시험지는 이 기기에 파일이 없을 수 있어요. 휴대폰에서
      // 빈 시험지 탭에 갇히지 않게 답안지는 바로 열고, 원래 안내는 시험지 탭에 유지합니다.
      if (globalThis.matchMedia?.('(max-width:719px)')?.matches) {
        if (app.dataset.pane === 'paper') setPane('ans', true);
        toast(note);
      }
    };
    const currentPaper = () => pv.isConnected && S.run?.queue[S.run.i] === sess && isCurrent();
    const mount = rec => mountPaper(pv, rec, sess.ink ||= {}, {
      onInk: () => { if (currentPaper()) saveRun(true); }
    }).then(v => {
      if (!currentPaper()) return v.destroy();
      S.paperView = v;
      if (timed) paintPaperMarks = bindPaperMarks(pv, sess, () => setPane('ans', true));
      v.fitWidth();
    });
    if (timed) {
      pv.parentElement.classList.add('pm-sheet');
      void showTimedPaper(pv, sess, { current:currentPaper, mount, fallback:paperFailed, save:()=>saveRun(true), fresh });
    }
    else loadPaper(sess.ce.id).then(rec => {
      if (!pv.isConnected) return;
      if (!rec) { paperFailed(NOPAPER, '이 기기에 시험지 파일이 없습니다. 답안지는 계속 사용할 수 있습니다.'); return; }
      const identity=paperInfoState(sess.ce.paper,rec),info=paperInfo(rec);
      const showIdentity=message=>{const el=$('#paper-identity');if(el){el.textContent=message;el.hidden=false;}};
      if(identity==='different'){
        const message=`이 기기의 시험지(${info.name||'연결 파일'}) 연결 정보가 다른 기기와 다릅니다. 시험지와 정답을 확인해 주세요.`;
        showIdentity(message);
        const hasInk=sess.ink!=null&&Object.values(sess.ink).some(strokes=>!Array.isArray(strokes)||strokes.length);
        if(hasInk){
          // Never paint saved handwriting over an independently linked file.
          // Keep the original strokes/metadata in the draft untouched.
          paperFailed('기존 필기가 있는 시험지와 연결 파일이 다릅니다. 원래 시험지를 다시 연결하면 필기를 볼 수 있습니다. 답안지는 계속 사용할 수 있습니다.',message);
          return;
        }
        // 동기화된 다른 기기의 설명을 덮어쓰지 않고 이번 시험의 실제 로컬 파일만 표시합니다.
        sess.ce={...sess.ce,paper:info};sess.paperIdentityWarning=message;saveRun(true);toast(message);
      }else if(identity==='unverified'){
        showIdentity('이전 시험지 연결이라 파일 내용의 일치를 확인할 수 없습니다. 표시된 시험지와 정답을 확인해 주세요.');
      }else if(typeof sess.paperIdentityWarning==='string'&&sess.paperIdentityWarning)showIdentity(sess.paperIdentityWarning);
      return mount(rec);
    }).catch(() => { paperFailed('시험지를 열 수 없습니다. 인터넷에 연결한 뒤 다시 여세요. 답안지는 그대로 사용할 수 있습니다.', '시험지를 열 수 없습니다. 답안지는 계속 사용할 수 있습니다.'); });
  } else delete app.dataset.pane;
  if (tr) { bindStrip($('#strip'), sess); if (!sess.tx) { S.curSess = sess; S.cur = 1; setTimeout(() => markCur(!sun)); } }
  const startTransfer = () => {
    const o = $('#omr'); if (sess.tx || !o || Date.now() < sess.t0 || Date.now() >= sess.t0 + total * 1000) return false;
    const active = document.activeElement, keep = o.contains(active) && /^(nm|hw|school|wid[0-7])$/.test(active?.id || '') ? active.id : null;
    sess.tx = Date.now(); $('#omrlock').hidden = true; $('#skipsub').after(o); o.hidden = false; renderOMR(o, sess, S.run.mode); saveRun(true);
    try { if (keep) document.getElementById(keep)?.focus(); else o.scrollIntoView?.({ block: 'start' }); } catch {}
    return true;
  };
  if (tr) $('#tstart').onclick = () => { if (startTransfer()) toast('시험지 답을 보면서 OMR에 직접 마킹하세요.'); else if (Date.now() < sess.t0) toast('본령이 울린 뒤에 옮겨 적을 수 있습니다.'); };
  // 첫 화면을 그리는 시간은 직접 시작한 시험에서 빼고, 정시·이어보기는 원래 시각을 유지합니다.
  sess.t0 ??= sess.at ?? scheduledStart ?? Date.now() + prep * 1000;
  if(!validDay(sess.examDay))sess.examDay=ymd(new Date(sess.t0));
  const { live, listening, syncNoise, banner, say, warm } = examSound(sess, key, LISTEN);
  const audioWarning = $('#audio-warning'), audioMessage = $('#audio-warning-text'), audioResume = $('#audio-resume');
  let audioBlockedAt = null;
  const paintAudioWarning = () => {
    const wanted = live() && examAudioWanted(S.run, sess);
    const state = wanted ? audioPlaybackState() : 'running';
    if (state === 'running') {
      audioBlockedAt = null;
      const focused = document.activeElement === audioResume;
      audioWarning.hidden = true;
      if (focused) $('#mute')?.focus({ preventScroll: true });
      return;
    }
    audioBlockedAt ??= Date.now();
    if (Date.now() - audioBlockedAt < 750) return; // 잠깐 준비되는 정상 소리에는 안내를 띄우지 않아요.
    const retry = !['unsupported', 'closed'].includes(state);
    const message = state === 'unsupported' ? '이 브라우저에서 시험장 소리를 재생할 수 없습니다. 화면 안내를 확인하세요.'
      : state === 'closed' ? '오디오 연결이 종료되었습니다. 화면 안내를 확인하세요.'
      : state === 'waiting' ? '시험장 소리를 재생할 준비가 필요합니다. 소리를 켜 주세요.'
      : '브라우저에서 시험장 소리가 일시 중단되었습니다. 다시 켜 주세요.';
    if (audioMessage.textContent !== message) audioMessage.textContent = message;
    audioResume.hidden = !retry; audioWarning.hidden = false;
  };
  audioResume.onclick = () => { ac(); paintAudioWarning(); };

  if (sess.tapeRecoveryWarning) {
    delete sess.tapeRecoveryWarning;
    toast('일부 수정테이프 상태를 되살리지 못했습니다. 기존 마킹을 유지했습니다.'); saveRun(true);
  }
  if (sess.candidateRecoveryWarning) {
    delete sess.candidateRecoveryWarning;
    toast('일부 손상된 인적사항은 표시하지 못했습니다. 정상 필기·마킹과 답안은 유지했습니다. 인적사항을 확인해 주세요.'); saveRun(true);
  }
  if (sess.inkRecoveryWarning) {
    delete sess.inkRecoveryWarning; sess.inkRecoveryNotified = true;
    toast('일부 손상된 필기는 표시하지 못했습니다. 정상 필기와 답안은 유지했습니다.'); saveRun(true);
  }
  if (fresh && !eng && S.run.noise?.paper && !S.run.muted && Date.now() < sess.t0 + total * 1000) warmPages();
  $('#keys').onclick = showKeys;
  const watch = $('#watch-size');
  if (watch) {
    watch.onkeydown = e => e.stopPropagation(); // 시계를 확대할 때 답안지 키보드 마킹을 건드리지 않아요.
    watch.onclick = () => setWatchExpanded(!$('.examtop').classList.contains('watch-expanded'));
  }
  $('#stop').onclick = async () => {
    const prev = ungraded(S.run).length; // 하루 전체에서 앞 교시를 이미 봤으면 그 답안은 채점하러 가요
    if (!(await ask(prev ? `이 교시를 그만두시겠습니까? 이 교시는 저장되지 않고, 앞에서 본 ${prev}과목은 채점할 수 있습니다.` : '시험을 그만두고 홈으로 이동하시겠습니까? 이번 기록은 저장되지 않습니다.', '그만두기')) || sess !== S.run?.queue[S.run.i]) return;
    stopExam(!!prev);
  };
  let busy = false;
  const canSubmit = () => live() && isCurrent() && Number.isFinite(sess.t0) && Date.now() >= sess.t0;
  const submit = $('#submit');
  // A mobile compatibility click can be retargeted if an exam notice changes
  // the layout after the finger has already left the submit button. Accept
  // only the original, short, stationary touch and its matching native click.
  // Never submit on pointerup itself: that could let its later click hit the
  // confirmation dialog. Normal mouse/keyboard/screen-reader clicks stay intact.
  const touchCanSubmit = () => canSubmit() && Date.now() < sess.t0 + total * 1000;
  let press = null, pendingTouch;
  const distance = (e, point) => Math.hypot(e.clientX - point.x, e.clientY - point.y);
  const clearPress = () => { press = null; };
  submit.addEventListener('pointerdown', e => {
    pendingTouch?.abort(); clearPress();
    if (e.isTrusted && e.isPrimary && e.pointerType === 'touch' && e.button === 0 && !submit.disabled && touchCanSubmit())
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() };
  });
  submit.addEventListener('pointermove', e => {
    if (press?.id === e.pointerId && distance(e, press) > 12) clearPress();
  });
  submit.addEventListener('pointercancel', clearPress);
  submit.addEventListener('lostpointercapture', clearPress);
  submit.addEventListener('pointerup', e => {
    const start = press; clearPress();
    if (!start || !e.isTrusted || e.pointerType !== 'touch' || e.pointerId !== start.id ||
        distance(e, start) > 12 || performance.now() - start.at > 500 || !touchCanSubmit() ||
        !submit.contains(document.elementFromPoint(e.clientX, e.clientY))) return;
    const point = { x: e.clientX, y: e.clientY }, before = submit.getBoundingClientRect(), at = performance.now();
    const controller = pendingTouch = new AbortController();
    const timer = setTimeout(() => controller.abort(), 500);
    controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    // A new pointer starts a different gesture, even if its click is nearby.
    document.addEventListener('pointerdown', () => controller.abort(), { capture: true, once: true, signal: controller.signal });
    document.addEventListener('click', e => {
      controller.abort();
      if (submit.contains(e.target) || !e.isTrusted || e.detail < 1 ||
          !(e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents) ||
          (e.pointerType === 'touch' && e.pointerId > 0 && e.pointerId !== start.id) ||
          performance.now() - at > 500 || distance(e, point) > 12 ||
          !submit.isConnected || submit.disabled || !touchCanSubmit() || document.querySelector('.dlg') ||
          !app.contains(e.target) || e.target.closest?.('button,a,input,select,textarea,label,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=option],[role=slider],[role=spinbutton],[data-go],[aria-haspopup],[contenteditable],[tabindex]')) return;
      const after = submit.getBoundingClientRect();
      if (Math.abs(after.top - before.top) <= 2 && Math.abs(after.left - before.left) <= 2 &&
          Math.abs(after.width - before.width) <= 2 && Math.abs(after.height - before.height) <= 2) return;
      e.preventDefault(); e.stopImmediatePropagation();
      submit.click(); // The existing handler still requires confirmation and rechecks ownership/time.
    }, { capture: true, once: true, signal: controller.signal });
  });
  submit.onclick = async () => {
    if (busy || !canSubmit()) return; busy = true;
    try {
      if (tr && !sess.tx) { if (await ask('아직 OMR 답안지에 옮겨 적지 않았습니다. 실제 시험에서는 OMR에 적은 답만 채점됩니다. 지금 옮겨 적기를 시작하시겠습니까?', '옮겨 적기 시작') && canSubmit()) startTransfer(); return; }
      if (tabletToggle && sess.omrHidden) applyOmrDisplay(false);
      // 종이 답안지도 확인을 받아요. 묻는 동안 시간이 끝났으면 아래에서 걸러요
      if (digital ? !(await checkSheet(sess)) : !(await ask('시험을 끝내시겠습니까? 끝낸 뒤에는 되돌릴 수 없습니다.', '시험 끝내기'))) return; if (!canSubmit()) return; silence(); finishSession();
    } finally { busy = false; }
  };
  startNow = () => {
    if (!live() || !document.body.classList.contains('locked')) return;
    const earlier=Math.min(sess.t0,Date.now());
    if(earlier!==sess.t0){sess.t0=earlier;sess.examDay=ymd(new Date(earlier));}
    step(); saveRun(true);
  };
  $('#nowstart').onclick = () => startNow();
  $('#lap').onclick = () => {
    const el = (Date.now() - sess.t0) / 1000; if (el < 0) return toast('본령 뒤에 눌러 주세요.');
    if (!canSubmit() || el>=total || document.querySelector('.dlg')) return;
    // Capture the time at the tap, but don't infer a paper question from an
    // old hidden OMR mark. The student can enter a number or leave it unknown.
    const observed=observedProgress(),previous=sess.laps.at(-1)?.t||0;
    const lap = { t: Math.round(el), q: observed ? reached(sess)||null : null };
    sess.laps.push(lap); saveRun(true);
    const note = () => toast(`${lap.q ? `${lap.q}번까지 · ` : ''}${fmt(lap.t - previous)}`);
    try { navigator.vibrate?.(15); } catch {}
    if (observed) return note();
    closeDlg();
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<form class="dlgbox lapbox" role="dialog" aria-modal="true" aria-labelledby="laph"><h3 id="laph">푼 마지막 번호</h3><input id="lapq" inputmode="numeric" autocomplete="off" aria-label="푼 문항 번호" aria-describedby="lapq-help" required><small id="lapq-help" role="status">1~${spec.q}번 또는 번호 없이 기록할 수 있습니다.</small><div class="dlgact"><button type="button" class="btn" data-x>번호 없이</button><button type="submit" class="btn pri">저장</button></div></form>`;
    const close = () => { d.remove(); note(); $('#lap')?.focus({ preventScroll: true }); };
    d.cancel = close;
    d.onclick = e => { if (e.target.closest('[data-x]')) close(); };
    d.firstElementChild.onsubmit = e => {
      e.preventDefault();
      if (!canSubmit() || Date.now()>=sess.t0+total*1000 || !sess.laps.includes(lap)) return close();
      const raw=foldNumeric($('#lapq',d).value),q=Number(raw);
      if (!/^\d+$/.test(raw)||!Number.isSafeInteger(q)||q<1||q>spec.q) { $('#lapq-help',d).textContent=`1~${spec.q} 사이의 문항 번호를 입력해 주세요.`; $('#lapq',d).focus(); return; }
      lap.q=q; saveRun(true); close();
    };
    document.body.append(d); $('#lapq', d).focus();
  };
  bindDraftWarning(); keepAwake(true);
  // 이미 한 안내(종료 10분·5분 전, 듣기 끝)는 교시에 남겨 둬요. 나갔다 돌아와도 다시 울리지 않게
  const said = (sess.said ??= {});
  // 바로 시작도 새 시험이면 본령을 울립니다. 지난 본령은 화면 복귀·새로고침 때 반복하지 않습니다.
  if (!fresh && Date.now() >= sess.t0) said.start = 1;
  const cue = cueClock(sess, scriptFor(key, S.run.cfg.sys), total, warm);
  const step = () => {
    if (!$('#remain')) return;
    paintWakeWarning();
    if (paperOn) app.style.setProperty('--extop', $('.examtop').offsetHeight + 'px'); // 휴대폰: 시험지/답안지 전환·도구막대가 시계 바로 아래 붙게
    const el = (Date.now() - sess.t0) / 1000;
    const clockLabel=el<0?'본령까지 남은 시간':'남은 시험 시간';
    if($('#remain').getAttribute('aria-label')!==clockLabel)$('#remain').setAttribute('aria-label',clockLabel);
    const current = cue(el), left = total - el;
    $('#submit').disabled = el < 0;
    // 타종·안내가 울리는 경계에는 2초 저장 제한을 적용하지 않습니다.
    // 재생 직후 새로고침해도 같은 안내가 다시 울리지 않도록 먼저 남겨요.
    if (current) saveRun(true);
    settleTapes(sess, Math.min(Date.now(), sess.t0 + total * 1000));
    paintPaperMarks?.();
    if (left <= 0) {
      if (current?.id === 'end') say(current); else silence();
      finishSession(); return;
    }
    const nzOn = syncNoise(); paintAudioWarning();
    setHands(daySec(el));
    clockText($('#now'), analog ? `종료 ${hm3(st ? daySec(total) : daySec(el) + total - el)}`
      : new Date().toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' }));
    clockText($('#phase'), el < 0 ? '본령까지' : '남은 시간');
    clockText($('#remain'), fmt(el < 0 ? -el : left));
    // 준비 시간과 시험 시간은 각각 본령과 종료령을 기준으로 줄어듭니다.
    const fraction = el < 0 ? -el / Math.max(1, prep, initialWait) : left / total;
    $('#pbar').style.width = (Math.min(1, fraction) * 100).toFixed(3) + '%';
    if (el < 0) {
      if (tr && !sess.tx) $('#tstart').disabled = true;
      if (current) say(current);
      document.body.classList.add('locked'); $('#lockmsg').hidden = false; return;
    }
    if (!current && document.body.classList.contains('locked')) silence();
    document.body.classList.remove('locked'); $('#lockmsg').hidden = true;
    if (tr && !sess.tx) $('#tstart').disabled = false;
    if (current?.id === 'start') say(current);
    $('#remain').classList.toggle('hot', left <= 600);
    if (eng) {
      const lis = listening(); $('#lchip').hidden = !lis;
      if (lis && !said.lis) { said.lis = 1; saveRun(true); }
      else if (!lis && said.lis && !said.lisEnd) {
        // 듣기 종료도 실제 시험의 안내 전환이므로 즉시 저장해 복귀 시 중복되지 않게 합니다.
        said.lisEnd = 1; saveRun(true);
        if (el - LISTEN < 5) banner('듣기 평가가 끝났습니다. 18번부터 이어서 푸세요.');
      }
    }
    for (const c of sess.cps) if (!c.done && el >= c.min * 60) {
      c.done = 1;
      if (observedProgress()) c.ok = reached(sess) >= c.q;
      else delete c.ok; // no result evidence while marks are hidden or absent
      if (current || listening() || el - c.min * 60 >= 5) continue;
      if (!observedProgress()) toast(`${c.min}분 · 목표는 ${c.q}번까지입니다.`);
      else if (c.ok) toast(`구간 목표 통과 · ${c.q}번까지 ${c.min}분`);
      else banner(`목표보다 늦습니다. ${c.q}번까지 ${c.min}분`, 'warn');
    }
    const transfer = tr && !sess.tx && left <= txAt;
    if (transfer) startTransfer();
    if (transfer && txAt - left < 5) {
      const text = `종료 ${txTime} 전입니다. 지금 OMR에 옮겨 적으세요.`;
      say(current ?? { id: 'transfer', text, bell: 'warn' }, text);
    } else if (current?.id === 'w10' || current?.id === 'w5') {
      say(current);
    }
    if (reserve && observedProgress()) { // OMR progress is observable only while the OMR is in use
      const q = spec.q, done = answered(sess), goal = Math.min(q, Math.ceil(q * el / Math.max(60, total - reserve * 60))), p = $('#pace');
      p.hidden = false; clockText(p, goal >= q && done >= q ? `검토 시간 확보 · ${q}/${q}` : `진도 ${done}/${q} · 목표 ${goal}`);
      p.className = 'pace ' + (done >= goal ? 'ahead' : done >= goal - 2 ? 'near' : 'behind');
    } else $('#pace').hidden=true;
    if (S.run.cfg.skipHint === 'on' && observedProgress() && !listening() && S.curSess === sess && S.cur) { // 한 문항에 오래 머물면 한 번만 알려요
      if (dw.q !== S.cur) { dw.q = S.cur; dw.at = Date.now(); }
      const lim = Math.max(total / spec.q * 2.5, 180), sec = (Date.now() - dw.at) / 1000;
      if (sec > lim && !(sess.hinted ||= {})[dw.q]) { sess.hinted[dw.q] = 1; toast(`${dw.q}번에 ${Math.floor(sec / 60)}분째입니다 · 다른 문항으로 넘어가도 됩니다`); }
    }
    if (eventDue(sess, el) && left > 60 && !listening() && $('#banner').hidden) suddenEvent(sess, nzOn);
  };
  runClock(step);
}
// 중단 선택도 저장 성공 뒤에만 화면을 이동합니다. 이전 저장본을 지우지
// 못한 상태에서 홈으로 이동하면 새로고침 때 끝낸 시험이 다시 열립니다.
function stopExam(keep) {
  const run = S.run, i = run.i;
  if (keep) run.i = run.queue.length; else S.run = null;
  if (saveRun(true)) { silence(); stopNoise(); go(keep ? 'score' : 'home'); return true; }
  S.run = run; run.i = i;
  saveRun(true); // 실패가 지속되면 진행 중 답안의 저장 위험도 다시 기록합니다.
  toast('시험 종료 상태를 저장할 수 없습니다. 시험은 유지됩니다. 저장 공간을 확인한 후 다시 시도하세요.');
  return false;
}
export function breakView(item) {
  stopNoise(); S.curSess = null; document.body.classList.remove('locked');
  keepAwake(true); // 새로고침하거나 다른 화면에 다녀와도 쉬는 시간에 화면이 꺼져 다음 본령을 놓치지 않게
  const next = S.run.queue.slice(S.run.i + 1).find(x => !x.brk);
  const { end, nextStart } = breakTimes(S.run, item, next);
  const wait = (nextStart - end) / 60000;
  app.innerHTML = `<div class="breakv card"><p class="lab">${esc(breakLabel(item.brk))}</p>
    <div><div class="muted">다음 본령까지</div><strong id="br" role="timer" aria-label="다음 본령까지">${fmt((nextStart - Date.now()) / 1000)}</strong></div>
    <p>다음 · ${next ? `${next.spec.period}교시 ${esc(next.title)}${next.at ? ` · ${hhmm(next.at)} 시작` : ''}` : '끝'}
      ${wait > 0 ? `<br><span class="muted">본령 ${wait}분 전에 시험 화면이 열립니다.</span>` : ''}</p>
    <p id="end-audio-notice" class="wake-warning" role="status" hidden></p>
    <p id="wake-warning" class="wake-warning" role="status" hidden></p>
    ${draftWarningMarkup()}
    ${next ? `<div class="coach"><b>${/쉬는|점심/.test(item.brk) ? '쉬는 시간 루틴' : '다음 과목 준비'}</b><ul>${(BREAK_TIPS[next.key] || BREAK_TIPS.tam1).map(t => `<li>${t}</li>`).join('')}</ul></div>` : ''}
    <div class="row"><button class="btn" id="stop">그만하고 채점</button><button class="btn pri" id="skip">${wait > 0 ? '다음 과목 준비' : '바로 다음 과목'}</button></div></div>`;
  bindDraftWarning();
  const advance = manual => {
    if (S.run?.queue[S.run.i] !== item) return;
    if (manual) silence();
    closeDlg(); S.run.i++; exam(manual ? undefined : nextStart);
  };
  $('#skip').onclick = () => advance(true);
  $('#stop').onclick = async () => { if (await ask('남은 교시는 보지 않고 지금까지 본 교시만 채점하시겠습니까?', '채점하기') && S.run?.queue[S.run.i] === item) stopExam(true); };
  runClock(() => {
    paintWakeWarning();
    const now = Date.now();
    if (now >= end) advance(false);
    else clockText($('#br'), fmt((nextStart - now) / 1000));
  }, 500);
}
// 쉬는 시간에 다음 교시를 준비하는 짧은 루틴
export const BREAK_TIPS = {
  math: ['지난 교시 답은 맞춰 보지 않기. 끝난 시험은 잊기', '물 마시고 화장실 다녀오기', '자주 쓰는 공식 3개만 눈으로 훑기', '막히면 표시하고 넘어가기로 다짐하기'],
  eng: ['점심은 평소 먹던 양의 70%만', '10분쯤 눈 감고 쉬기', '듣기 시작 전에 1~17번 선지를 훑을 준비', '시험 전에 화장실 꼭 다녀오기'],
  hist: ['한국사는 30분이므로 빠르게 풀고 검토까지', '시대 순서 흐름만 한 번 떠올리기'],
  tam1: ['시작하자마자 바로 풀기. 쉬운 문항부터', '마킹은 미리미리. 마지막에 몰아서 하지 않기'],
  tam2: ['앞 과목 결과는 잊고 새로 시작', '마지막 5분은 마킹 확인에만 쓰기'],
  lang2: ['오늘의 마지막 교시, 끝까지 집중', '물 한 모금 마시고 어깨 풀기'],
};
