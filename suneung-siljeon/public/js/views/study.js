import {rawStudyLedger,appendStudyLedger} from '../lib/study-ledger.js';
import { hasVerifiedScore } from '../lib/exam-record.js';
import { onNavigate, render } from '../core/router.js';
import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { ask, icon, pageTitle, toast } from '../core/ui.js';
import { $, $$, app, dayDiff, dayText, esc, fmt, hm, rich, shortDay, today } from '../core/util.js';
import { NOISE_PRESETS } from '../domain/data.js';
import { carryTodos, goalsData, isDay, isObj, liveStudyRows, num, otherTimer, recs, runDays, runningSec, setTodayTodos, studyLog, studyActivityRows, studyCoverage, studyToday, studyFocusExpired, setStudyFocusFinalizer, focusSec, timerRowId, newTimerId, todayTodos, week, wrongSummary, STUDY_MAX } from '../domain/model.js';
import { bell, stopNoise } from '../lib/noise.js';
import { IMG, MK, aiBtn, askAI, shrinkImage } from '../services/ai.js';
import { followBox } from '../services/followup.js';
import { nzStart } from '../services/sound.js';
import { quizLog } from '../domain/cardquiz.js';
import { fcData, fcDue } from './cards.js';
import { goalRecs, goalScope } from '../widgets/stats.js';
import { accountGuard } from '../lib/account-task.js';
import { badPhoto, fileKeys } from './photo.js';

// ───────── 공부: 순공 시간 + 오늘 할 일 ─────────
const FOCUS_MINS = [25, 50, 80];
const focusMin = () => { const m = store.get('studyMin', 25); return FOCUS_MINS.includes(m) ? m : 25; };
// 탭 제목에 남은·지난 시간을 보여 줘요. 원래 제목은 처음 한 번만 담아 두고, 화면을 떠나면 되돌려요
const baseTitle = document.title;
export const tabTitle = t => { document.title = t ? `${t} · 수능실전` : baseTitle; };
onNavigate(() => tabTitle(''));
// 스페이스바로 일시정지·이어서 (한 번만 등록)
let spaceBound = false;
if (!spaceBound) {
  spaceBound = true;
  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.body.dataset.view !== 'study' || !store.get('studyRun', null)) return;
    if (e.target?.closest?.('input,textarea,select,button,[role=button],[contenteditable]')) return;
    const b = $('#pause'); if (!b) return;
    e.preventDefault(); b.click();
  });
}
// 앱을 켜 둔 채 날이 바뀌면 '오늘 복습'·'오늘 할 일'이 어제 것으로 남아요. 다시 볼 때 새로 그려요 (적다 만 칸이나 확인 창이 있으면 그냥 둬요)
const DAILY = new Set(['home', 'study', 'notes', 'cards', 'challenge', 'syllabus', 'st-streak', 'st-pomo', 'st-plan', 'st-report', 'st-blank', 'st-sets', 'st-reflect']);
let drawnDay = today();
onNavigate(() => { drawnDay = today(); });
document.addEventListener('visibilitychange', () => {
  const v = document.body.dataset.view;
  if (document.visibilityState !== 'visible' || drawnDay === today() || !DAILY.has(v) || $('.dlg')) return;
  if ($$('#app textarea, #app input:not([type=checkbox],[type=radio],[type=range])').some(el => (el.type === 'file' ? el.files.length : el.value !== el.defaultValue))) return;
  render(v);
});
export const STUDY_SUBS = ['국어', '수학', '영어', '한국사', '탐구', '기타'];
export function askCardHTML() {
  return `<section class="card askcard">
    <div class="ch"><h3 class="mkh"><img src="${MK('base', 128)}" alt="" width="34" height="34">실전쌤에게 물어보기</h3><select id="asksub" aria-label="과목">${STUDY_SUBS.map(s => `<option ${s === store.get('askSub', '수학') ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    <textarea id="askq" rows="2" aria-label="실전쌤에게 물어볼 내용" maxlength="600" placeholder="예: 조건부확률과 독립사건의 차이를 알려 주세요. 사진을 붙이면 그 문제를 풀어 드립니다."></textarea>
    <div class="airow"><label class="btn file" tabindex="0" role="button">${icon('camera')}사진<input type="file" id="askimg" accept="image/*" hidden></label><span class="muted" id="askname"></span><button class="btn ai" id="aiask">물어보기</button></div>
    <p class="muted small">물어보기를 누르면 질문과 사진을 Google의 AI로 보냅니다. 이름이 보이지 않게 올려 주세요.</p>
    <div class="aiout" id="askout" ${store.get('lastAsk', '') ? '' : 'hidden'}>${rich(store.get('lastAsk', ''))}</div>
  </section>`;
}
// A plan can still use wrong-answer evidence from legacy records, but only
// confirmed score/maximum pairs may be described as recent scores.
export function planRecentScores(R,g,cfg={}) {
    const by=Object.create(null),latest=Object.create(null);
    R.filter(hasVerifiedScore).forEach(x=>(by[x.subject]||=[]).push(x));
    const scope=goalScope(g.dday,cfg);
    for(const s in by){const r=g.targets[s]>0?goalRecs(s,by[s],g.targets[s],scope).at(-1):by[s].at(-1);if(r)latest[s]=`${r.score}/${r.max}`;}
    return latest;
}
export async function runPlan(btn) {
    const g=goalsData(),R=recs(),latest=planRecentScores(R,g,store.get('cfg',{}));
    const weak = wrongSummary(R, true).units;
    const wkBy = Object.create(null);
    studyActivityRows().filter(x => dayDiff(x.date) > -7).forEach(x => { const k = x.subject || '기타'; wkBy[k] = (wkBy[k] || 0) + x.sec / 60; }); for (const k in wkBy) wkBy[k] = Math.round(wkBy[k]);
    const j = await askAI('plan', { dday: g.dday.date ? `${g.dday.label} D-${dayDiff(g.dday.date)}` : '', targets: g.targets, latest, weak: Object.entries(weak).sort((a, b) => b[1] - a[1]).slice(0, 8), week: wkBy, done: todayTodos().map(x => x.t) }, btn);
    if (!j?.items?.length) return 0;
    const items = (Array.isArray(j.items) ? j.items : []).filter(x => x && typeof x === 'object').slice(0, 8).map(x => ({ t: String(x.t || x.task || '').slice(0, 60), min: +x.min || 0, done: false })).filter(x => x.t);
    setTodayTodos([...todayTodos(), ...items]);
    const p = $('#plannote'); if (p && j.note) { p.hidden = false; p.innerHTML = rich(j.note); }
    return items.length;
}
export function bindAsk() {
  fileKeys($('#askimg'));
  followBox($('#askout'), { subject: $('#asksub').value, topic: '', prev: store.get('lastAsk', '') }); // 전에 받은 답이 보이면 거기에도 이어 물을 수 있어요
  $('#askimg').onchange = e => { $('#askname').textContent = e.target.files[0] ? '사진 선택 완료' : ''; };
  $('#aiask').onclick = async e => {
    // e.currentTarget은 await 뒤에 비어요. 버튼을 먼저 잡아 두고, 사진 줄이는 동안 두 번 눌러 두 번 묻지 않게 막아요
    const btn = e.currentTarget, current = accountGuard(); if (btn.disabled) return;
    const question = $('#askq').value.trim(), f = $('#askimg').files[0], subject = $('#asksub').value; store.set('askSub', subject);
    if (!question && !f) return toast('질문을 입력하거나 문제 사진을 선택해 주세요.');
    let image = null; if (f) { btn.disabled = true; try { image = await shrinkImage(f); } catch { return toast(badPhoto(f)); } finally { btn.disabled = false; } }
    if (!current() || !btn.isConnected) return;
    const j = await askAI('ask', { subject, question, ...IMG(image) }, btn);
    if (current() && j?.text) { store.set('lastAsk', j.text); const o = $('#askout'); if (!o) return; o.hidden = false; o.innerHTML = rich(j.text); followBox(o, { subject, topic: question || '사진 속 문제', prev: j.text }); }
  };
}
// 집중이 끝나거나 할 일을 체크해 화면을 다시 그려도, 실전쌤에게 적던 질문·고른 사진과 할 일 칸의 글은 남겨요
function holdDraft() {
  const card = $('#todo') && $('.askcard'), q = card && $('#askq', card), t = $('#addtodo input')?.value || '', a = document.activeElement, on = a?.id || a?.name;
  const keep = card && (q.value || $('#askimg', card).files?.length || $('#aiask', card).disabled) ? card : null;
  return () => {
    if (keep) $('.askcard')?.replaceWith(keep);
    if (t) $('#addtodo input').value = t;
    if (on === 'askq' && keep) q.focus({ preventScroll: true }); else if (on === 't' && t) $('#addtodo input').focus({ preventScroll: true });
  };
}
for (const event of ['md-user', 'md-wipe']) addEventListener(event, () => { if ($('#todo')) $$('.askcard textarea, .askcard input, #addtodo input').forEach(el => { el.value = ''; }); });
let tdDel = -Infinity; // 할 일을 지운 때
// '되돌리기' 알림은 지운 화면에서만 눌러요. 다른 화면(시험 등)으로 가거나 계정이 바뀌면 거둬요. 같은 화면을 다시 그릴 때는 남겨요
const dropUndo = () => $$('.toast[data-toast-undo]').forEach(t => t.remove());
onNavigate(v => { if (v !== document.body.dataset.view) dropUndo(); });
for (const event of ['md-user', 'md-wipe']) addEventListener(event, dropUndo);
// 지운 할 일을 있던 날·있던 자리에 다시 넣어요. 그사이 바뀐 목록(체크·추가·다른 기기)은 그대로 두고, 이미 돌아와 있으면 또 넣지 않아요
function restoreTodo(item, at, had, day) {
  const list = todayTodos(day); if (list.filter(x => x.t === item.t).length >= had) return;
  list.splice(at, 0, item); setTodayTodos(list, day);
}
const lnDue = () => { const d = store.get('syllabus', {}), t = today(); let n = 0; (d && Array.isArray(d.books) ? d.books : []).forEach(b => (Array.isArray(b?.units) ? b.units : []).forEach(u => { if (u && u.done && typeof u.next === 'string' && u.next <= t) n++; })); return n; };
// Refresh only the read-only statistics, not the surrounding draft inputs,
// todos, AI output or actionable saved-record list.
function liveTotals() {
  const t=today(),todayBy=Object.create(null),coverage=studyCoverage('',t);
  for(const x of studyActivityRows({from:t,to:t}))todayBy[x.subject]=(todayBy[x.subject]||0)+x.sec;
  const wk=week(),wmax=Math.max(1,...wk.map(x=>x.sec)),entries=Object.entries(todayBy).sort((a,b)=>b[1]-a[1]);
  return {
    title:'오늘 순공 '+(coverage.unknown(t)?(studyToday()?'확인 '+hm(studyToday()):'시간 미확인'):hm(studyToday())),
    subs:entries.length?entries.map(([s,v])=>`<div class="goalrow"><span>${esc(s)}</span><div class="meter"><i style="width:${v/entries[0][1]*100}%"></i></div><b>${hm(v)}</b></div>`).join(''):coverage.unknown(t)?'<p class="muted">공부 기록 확인 필요</p>':'<p class="muted">오늘 기록이 아직 없습니다.</p>',
    bars:wk.map(x=>`<div class="barc" title="${coverage.unknown(x.k)?(x.sec?'확인 '+hm(x.sec):'시간 미확인'):hm(x.sec)}"><i style="height:${Math.round(x.sec/wmax*100)}%"></i><span>${'일월화수목금토'[x.d.getDay()]}</span></div>`).join('')
  };
}
export function study() {
  const r = store.get('studyRun', null), log = studyLog(), t = today(), current = accountGuard(),snapshot=JSON.stringify(r);
  const stillShown=()=>current()&&document.body.dataset.view==='study'&&JSON.stringify(store.get('studyRun',null))===snapshot;
  const refreshTimer=()=>{if(current()&&document.body.dataset.view==='study'){study();toast('다른 화면에서 공부 타이머가 바뀌었습니다. 현재 타이머를 다시 확인해 주세요.');}};
  const subj = r?.subject || store.get('studySub', '수학');
  const stats = liveTotals(), td = todayTodos();
  const putBack = holdDraft();
  app.innerHTML = pageTitle('공부') + `
  <section class="sgrid">
    <div class="card timerc">
      <div class="chips center subs">${STUDY_SUBS.map(s => `<button class="chipb ${s === subj ? 'on' : ''}" data-sub="${s}" ${r ? 'disabled' : ''} aria-pressed="${s === subj}">${s}</button>`).join('')}</div>
      <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="rt"/><circle cx="60" cy="60" r="52" class="rp" id="rp" pathLength="100"/><circle cx="60" cy="60" r="44" class="rm" pathLength="360"/></svg>
        <div><strong id="sw">00:00</strong><small>${r?.focus ? `${focusSec(r) / 60}분 집중` : '스톱워치'}${r?.pendingSave ? ' · 저장 대기' : r?.paused ? ' · 멈춤' : ''}</small></div></div>
      ${r ? '' : `<div class="seg" id="fmins" role="group" aria-label="집중 시간">${FOCUS_MINS.map(m => `<button type="button" data-min="${m}" class="${m === focusMin() ? 'on' : ''}" aria-pressed="${m === focusMin()}">${m}분</button>`).join('')}</div>`}
      <div class="row center">
        ${!r ? `<button class="btn pri" id="focus">${focusMin()}분 집중</button><button class="btn" id="go">스톱워치 시작</button>`
        : `<button class="btn" id="pause" ${r.pendingSave ? 'disabled' : ''}>${r.paused ? '이어서' : '일시정지'}</button><button class="btn pri" id="save">${r.pendingSave ? '다시 저장' : '끝내고 저장'}</button>`}
      </div>
      <label class="switch"><input type="checkbox" id="snz" ${store.get('studyNoise', false) ? 'checked' : ''}> 공부하는 동안 시험장 소리 켜기</label>
      <button type="button" class="link pomolink" data-go="st-pomo">쉬는 시간까지 넣어 반복하기 (뽀모도로)</button>
    </div>
    <div class="sside">
    <div class="card">
      <div class="ch"><h3>오늘 할 일</h3>${aiBtn('aiplan', '실전쌤 계획')}</div>
      ${td.length ? '' : '<p class="muted tdnone">아직 할 일이 없습니다.</p>'}<ul class="todo" id="todo">${td.map((x, i) => `<li class="${x.done ? 'done' : ''}"><button class="ck" data-i="${i}" aria-label="${esc(x.t)} 완료" aria-pressed="${!!x.done}"></button><span>${esc(x.t)}${x.min ? ` <small>${esc(x.min)}분</small>` : ''}</span><button class="x" data-del="${i}" aria-label="${esc(x.t)} 지우기">×</button></li>`).join('')}</ul>
      ${td.length ? `<p class="muted" id="tdprog">${td.filter(x => x.done).length}/${td.length} 완료${(m => m ? ` · 남은 ${m}분` : '')(td.filter(x => !x.done).reduce((a, x) => a + (+x.min || 0), 0))}</p>` : ''}
      ${(c => c.items.length ? `<button type="button" class="btn carry" id="carry">${shortDay(c.day)}에 못 한 ${c.items.length}개 가져오기</button>` : '')(carryTodos())}<form class="addrow" id="addtodo"><input name="t" maxlength="60" placeholder="예: 수학 기출 20문항" aria-label="할 일"><button class="btn">추가</button></form>
      <p class="aiout" id="plannote" hidden></p>
    </div>
    <div class="card slog">
      <div class="ch"><h3 id="study-today-title">${stats.title}</h3><button class="link" id="add">직접 추가</button></div>
      <div id="study-sub-totals">${stats.subs}</div>
      <h3 class="mt">최근 7일</h3>
      <div class="bars" id="study-week-bars">${stats.bars}</div>
      ${log.length ? `<h3 class="mt">최근 기록</h3><div class="loglist">${log.map((x, i) => [x, i]).slice(-5).reverse().map(([x, i]) => `<div><span>${dayText(x.date)} · ${esc(x.subject)}</span><b>${hm(x.sec)}</b><button class="link danger" data-dl="${esc(x.id ?? '')}" data-di="${i}">지우기</button></div>`).join('')}</div>` : ''}
    </div>
    <section class="quick fcentry"><button class="qa" data-go="syllabus">${icon('ln-path')}<b>진도·복습 · 오늘 ${lnDue()}단원</b><span>${lnDue() ? '복습할 단원 있음' : '끝낸 단원의 복습 날짜 안내'}</span></button><button class="qa" data-go="cards">${icon('cards')}<b>암기 카드 · 오늘 ${fcDue().length}장</b><span>${fcData().cards.length ? `전체 ${fcData().cards.length}장 · 오늘 복습 ${quizLog(store.get('cardQuiz', null)).days[today()] || 0}회` : '단어와 개념을 카드로 만들기'}</span></button><button class="qa" data-go="st-blank">${icon('s2-blank')}<b>백지 복습</b><span>교재를 덮고 써 본 뒤 빠뜨린 것 채우기</span></button><button class="qa" data-go="st-sets">${icon('s2-sets')}<b>문제집 풀이 기록</b><span>푼 문항과 맞은 문항으로 진도·정답률 보기</span></button></section>
    </div>
  </section>
  ${askCardHTML()}`;
  putBack();
  $$('[data-sub]').forEach(b => b.onclick = () => { store.set('studySub', b.dataset.sub); study(); });
  const busy = () => { const m = otherTimer('study'); if (m) toast(m); return m; };
  const begin = focus => { const min = focusMin(); if(!stillShown()||store.get('studyRun',null))return refreshTimer();if(busy())return;if(!stillShown()||store.get('studyRun',null))return refreshTimer();const at=Date.now();store.set('studyRun', { sid:newTimerId(),subject: subj, start:at,t0:at, acc: 0, paused: false, focus, ...(focus ? { min } : {}) }); bell('ready'); if (store.get('studyNoise', false)) noiseOn(); study(); };
  if (!r) {
    $('#go').onclick = () => begin(false); $('#focus').onclick = () => begin(true);
    $$('[data-min]').forEach(b => b.onclick = () => {
      store.set('studyMin', +b.dataset.min); $('#focus').textContent = `${b.dataset.min}분 집중`;
      $$('[data-min]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    });
  }
  else {
    $('#pause').onclick = () => { if(!stillShown())return refreshTimer();const x = store.get('studyRun', null); if (!x||x.pendingSave) return refreshTimer(); if (x.paused && busy()) return;if(!stillShown())return refreshTimer(); if (x.paused) { x.days = runDays(x); x.paused = false; x.start = Date.now(); if (store.get('studyNoise', false)) noiseOn(); } else { x.days = runDays(x); x.acc = runningSec(); x.paused = true; stopNoise(); } store.set('studyRun', x); study(); }; // 멈춘 동안에는 시험장 소리도 쉬어요
    $('#save').onclick = () => stillShown()?saveStudy():refreshTimer();
  }
  $('#snz').onchange = e => { store.set('studyNoise', e.target.checked); e.target.checked && r && !r.paused ? noiseOn() : stopNoise(); };
  $('#todo').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const list = todayTodos(t); // 화면을 켜 둔 채 자정이 지났으면 화면에 보이는 날의 목록을 고쳐요
    if (b.dataset.del && e.detail && performance.now() - tdDel < 400) return; // 두 번 누르면 그 자리에 올라온 다음 할 일까지 지워져요
    // 그사이 다른 기기에서 목록이 바뀌었으면 순서 말고 화면에 보이던 그 할 일을 찾아요
    const at = +(b.dataset.i ?? b.dataset.del), was = td[at]?.t, k = list[at]?.t === was ? at : list.findIndex(x => x.t === was);
    if (!list[k]) return study();
    if (b.dataset.i) {
      const keepFocus = e.detail === 0 && document.activeElement === b;
      list[k].done = !td[at].done; setTodayTodos(list, t); study();
      // A full redraw removes the focused checkbox. Keep keyboard/assistive focus
      // on the same day's updated task, not the first control at the top of the page.
      if (keepFocus && today() === t && todayTodos(t)[k]?.t === was) $(`#todo [data-i="${k}"]`)?.focus({ preventScroll: true });
      return;
    }
    const same = accountGuard(), had = list.filter(x => x.t === was).length, [item] = list.splice(k, 1);
    setTodayTodos(list, t); study(); tdDel = performance.now();
    toast('할 일을 지웠습니다.', 'undo', () => { if (!same()) return; restoreTodo(item, k, had, t); if (document.body.dataset.view === 'study') study(); });
  };
  $('#carry')?.addEventListener('click', () => { setTodayTodos([...todayTodos(), ...carryTodos().items]); study(); });
  $('#addtodo').onsubmit = e => { e.preventDefault(); const v = e.target.elements.t.value.trim(); if (!v) return; setTodayTodos([...todayTodos(), { t: v, done: false }]); e.target.reset(); study(); };
  $('#aiplan').onclick = async e => { if (await runPlan(e.currentTarget) && document.body.dataset.view === 'study') { const p0 = $('#plannote'), note = p0.innerHTML, hid = p0.hidden; study(); const p = $('#plannote'); p.hidden = hid; p.innerHTML = note; } };
  bindAsk();
  $('#add').onclick = () => {
    const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<form class="dlgbox form" role="dialog" aria-modal="true" aria-labelledby="addh" novalidate><h3 id="addh">순공 시간 직접 추가</h3><div class="row"><label>과목 <select name="s">${STUDY_SUBS.map(s => `<option>${s}</option>`).join('')}</select></label><label>분 <input name="m" type="number" min="1" max="1440" value="30" inputmode="numeric"></label></div><div class="dlgact"><button type="button" class="btn" data-x>취소</button><button class="btn pri">추가</button></div></form>`;
    document.body.append(d);
    $('select', d).focus(); d.cancel = () => $('#add')?.focus();
    $('[data-x]', d).onclick = () => { d.remove(); d.cancel(); };
    $('form', d).onsubmit = e => {
      e.preventDefault(); const fd = new FormData(e.target), min = +fd.get('m') || 0;
      if (min < 1) return toast('1분 이상 입력해 주세요');
      if (min > 1440) return toast('하루는 24시간(1440분)까지만 넣을 수 있습니다.');
      if (!current())return;
      if (!addStudy(fd.get('s'), min * 60, true)) return toast('공부 기록 원본과 기록 한도·저장 공간을 확인한 뒤 다시 추가해 주세요.'); d.remove(); toast('기록되었습니다.'); study();
    };
  };
  $$('[data-dl]').forEach(b => b.onclick = async () => {
    if (!current() || !await ask('이 공부 기록을 삭제하시겠습니까?', '지우기') || !current() || !b.isConnected) return;
    const id = b.dataset.dl, di = +b.dataset.di, latest = studyLog();
    // 구형 기록은 ID가 없으므로 목록이 변경된 뒤에는 인덱스로 다른 기록을 지우면 안 됩니다.
    const matches = id ? latest.map((x, i) => String(x.id ?? '') === id ? i : -1).filter(i => i >= 0)
      : JSON.stringify(log) === JSON.stringify(latest) ? [di] : [];
    if (matches.length !== 1 || !latest[matches[0]] || JSON.stringify(latest[matches[0]]) !== JSON.stringify(log[di])) {
      study(); return toast('공부 기록이 변경되었습니다. 삭제할 기록을 다시 확인해 주세요.');
    }
    const raw=rawStudyLedger(store,'study');
    const shown=latest[matches[0]], rawMatches=raw?.map((x,i)=>isObj(x)&&JSON.stringify({...x,sec:+x.sec})===JSON.stringify(shown)?i:-1).filter(i=>i>=0);
    if(rawMatches?.length!==1)return toast('공부 기록 원본이 상충하거나 확인할 수 없습니다. 데이터를 확인해 주세요.');
    if (!store.set('study', raw.filter((_, i) => i !== rawMatches[0]), { durable: true })) return toast('기록을 지우지 못했습니다. 저장 공간을 확인해 주세요.');
    study();
  });
  let checkedAt=Date.now(),priorStats=stats;
  const updateTotals=()=>{
    const at=Date.now();
    if(at>=checkedAt&&at-checkedAt<2000)return;
    checkedAt=at;
    if(!current()||document.body.dataset.view!=='study'||!$('#study-today-title'))return;
    const next=liveTotals();
    if(next.title!==priorStats.title)$('#study-today-title').textContent=next.title;
    if(next.subs!==priorStats.subs)$('#study-sub-totals').innerHTML=next.subs;
    if(next.bars!==priorStats.bars)$('#study-week-bars').innerHTML=next.bars;
    priorStats=next;
  };
  const upd = () => {
    const x = store.get('studyRun', null); if (!$('#sw')) return;
    const s = runningSec();
    if (x?.focus) { const goal = focusSec(x), left = goal - s; $('#sw').textContent = fmt(left); $('#rp').style.strokeDashoffset = 100 - Math.min(100, (s / goal) * 100); if (left <= 0 && !x.pendingSave) { if ((Date.now() - x.start) / 1000 + num(x.acc) < goal + 3) bell('end'); saveStudy(true); } }
    else { $('#sw').textContent = s >= 3600 ? `${Math.floor(s / 3600)}:${fmt(s % 3600)}` : fmt(s); $('#rp').style.strokeDashoffset = 100 - ((s % 3600) / 3600) * 100; }
    tabTitle(x && !x.paused && $('#sw') ? $('#sw').textContent : '');
    updateTotals();
  };
  if (S.sTick) clearInterval(S.sTick);
  S.sTick = setInterval(upd, 500); upd();
}
export function noiseOn() { const lv = { ...(store.get('noiseLv', null) || NOISE_PRESETS.quiet) }; delete lv.name; nzStart(lv); }
const studyRow = (subject, sec, manual, date) => ({ id: Date.now() + Math.random().toString(36).slice(2, 5), date, subject, sec: Math.round(sec), ...(manual ? { manual: 1 } : {}) });
function studySaved() {
}
export function addStudy(subject, sec, manual = false, date = today()) {
  if (sec < 30) return false;
  const raw=rawStudyLedger(store,'study'),next=appendStudyLedger(raw,[studyRow(subject,sec,manual,date)],STUDY_MAX);
  if (!next||!store.set('study',next,{durable:true}))return false;
  studySaved(); return true;
}
// 기록과 타이머 종료는 함께 저장합니다. 저장에 실패하면 타이머 원본을 유지하고 완료 시각을 고정합니다.
export function finishStudyTimer(timerKey, subject, days) {
  const run = store.get(timerKey, null);
  const parts = Object.entries(days).filter(([d, sec]) => isDay(d) && Number.isFinite(sec) && sec > 0).sort(([a], [b]) => a.localeCompare(b));
  const totalMs = parts.reduce((sum, [, sec]) => sum + Math.round(sec * 1000), 0), rows = [];
  // 30초 기준은 하루 조각이 아닌 한 번의 타이머에 적용합니다.
  // 누적 반올림으로 자정을 넘긴 날짜별 합도 전체 정수 초와 일치시킵니다.
  if (totalMs >= 30000) {
    let elapsed = 0, recorded = 0;
    for (const [d, sec] of parts) {
      elapsed += Math.round(sec * 1000); const rounded = Math.round(elapsed / 1000), part = rounded - recorded; recorded = rounded;
      if (part > 0) rows.push({ ...studyRow(subject, part, false, d), id: timerRowId(timerKey, run, d) });
    }
  }
  const entries = [['md.' + timerKey, 'null']];
  if(rows.length){
    const raw=rawStudyLedger(store,'study'),next=appendStudyLedger(raw,rows,STUDY_MAX);
    if(!next)return false;
    if(next.length!==raw.length)entries.unshift(['md.study',JSON.stringify(next)]);
  }
  const result = store.restore(entries, { flushMemory: false });
  if (!result.ok) return false;
  if (rows.length) studySaved();
  return true;
}
export function saveStudy(done, { quiet = false, refresh = true } = {}) {
  const r = store.get('studyRun', null); if (!r) return false;
  const days = runDays(r), s = Object.values(days).reduce((a, x) => a + x, 0);
  if (!['exam','score','noise'].includes(document.body.dataset.view)) stopNoise();
  if (!finishStudyTimer('studyRun', r.subject, days)) {
    store.set('studyRun', { ...r, days, acc: s, paused: true, pendingSave: true });
    if (!quiet) toast('공부 시간을 아직 저장하지 못했습니다. 공부 기록 원본과 기록 한도·저장 공간을 확인한 뒤 다시 저장해 주세요.');
    if (refresh && document.body.dataset.view === 'study') study();
    return false;
  }
  if (!quiet) toast(Math.round(s * 1000) < 30000 ? '30초보다 짧아 저장하지 않았습니다.' : done ? `${focusSec(r) / 60}분 집중이 끝났습니다.` : `${r.subject} ${hm(s)} 저장했습니다.`);
  if (refresh && document.body.dataset.view === 'study') study();
  return true;
}

// 다른 화면에서도 집중 타이머를 실제 종료 시각에 한 번만 확정합니다.
export function studyFocusCheck(next = document.body.dataset.view) {
  if (!studyFocusExpired(store.get('studyRun', null))) return false;
  const quiet = ['exam','score'].includes(next) || ['exam','score'].includes(document.body.dataset.view);
  return saveStudy(true, { quiet, refresh: false });
}
setStudyFocusFinalizer(() => studyFocusCheck());
onNavigate(next => { if (next !== 'study') studyFocusCheck(next); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.body.dataset.view !== 'study') studyFocusCheck();
});
setInterval(() => { if (document.body.dataset.view !== 'study') studyFocusCheck(); }, 3000);
