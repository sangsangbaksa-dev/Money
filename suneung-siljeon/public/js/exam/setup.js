import { DAY, SUBJ, setSys } from '../core/state.js';
import { clockGrade, mountClockReturn } from './clock-grade.js';
import { clockPractice, takePractice } from '../core/entry.js';
import { onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { ask, icon, pageTitle, toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import { NOISE_PRESETS, SYSTEMS, subjectSpec, TAMGU, LANG2_28, examDevice, defaultAnswerMode, validClock, clockMinutes, shiftedClock } from '../domain/data.js';
import { goalsData, lastPace, naesinOpen, recs } from '../domain/model.js';
import { maxOf, targetMax } from '../widgets/stats.js';
import {hasVerifiedScore,SCORE_UNCONFIRMED,sameExam} from '../lib/exam-record.js';
import { scriptFor } from '../lib/broadcast.js';
import { broadcastLevel, originalAvailability } from '../lib/exam-recordings.js';
import { mountBroadcast } from '../services/broadcast-panel.js';
import { examLevels } from '../services/sound.js';
import { prefetchPages } from '../lib/noise.js';
import { bindResume, resumeCard } from './resume.js';
import { openExamMixer, savedMix } from '../services/noise-mixer.js';
import { parseCP, startRun } from './session.js';
import { canStart, ownRun, isCurrent } from './draft.js';
import { setupTimedPaper, timedPaperHtml } from './timed-paper.js';

// ───────── 시험 설정 ─────────
let disposeStageLayout;
function clearStageLayout() { disposeStageLayout?.(); disposeStageLayout = null; }
onNavigate(clearStageLayout);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const validMode = mode => mode === 'digital' || mode === 'paper';
// 저장된 설정을 읽어 빠지거나 깨진 칸을 채웁니다. 설정 화면과 홈의 바로 시작이 같은 값을 씁니다.
function savedConfig() {
  // 처음 온 학생(저장된 설정도 기록도 없음)은 하루 전체 대신 국어 한 교시부터예요
  const fresh = !store.get('cfg', null) && !recs().length;
  const CFG0 = { sys: 'y28', nstep: '', scope: fresh ? 'one' : 'day', subject: 'kor', korC: 0, mathC: 1, mathLayout: 'sample28', lang2Choice: '', customStart: '08:40', tam: ['생활과 윤리', '사회·문화'], omr: 'digital', noise: 'normal', prep: 0, clock: 'analog', coach: 'off', events: 'off', fix: 'free', skipHint: 'off', voice: 'on', nq: 25, nmin: 50, nsub: '수학' };
  const cfg = { ...CFG0, ...obj(store.get('cfg', CFG0)) };
  if (!Object.hasOwn(SYSTEMS, cfg.sys)) cfg.sys = 'y28';
  if (cfg.mathLayout !== 'practice' || !cfg.mathLayoutChosen) cfg.mathLayout = 'sample28';
  if (!validClock(cfg.customStart)) cfg.customStart = '08:40';
  cfg.clock = 'analog';
  const device = examDevice(), modeKey = 'suneung-siljeon-omr-choice-' + device; // 이 기기에서 직접 바꾼 선택만 유지합니다
  let chosenMode;
  try {
    chosenMode = localStorage.getItem(modeKey);
    // v368 이전에 이 기기에서 직접 고른 답안지 모드도 보존합니다. 동기화된 cfg.omr는 무시합니다.
    if (!validMode(chosenMode)) chosenMode = localStorage.getItem('suneung-siljeon-answer-mode-' + device);
  } catch {}
  cfg.omr = defaultAnswerMode(chosenMode, device);

  // 옛 설정에 빠진 칸은 기본값으로 채워요
  if (!Array.isArray(cfg.tam) || cfg.tam.length < 2) cfg.tam = ['생활과 윤리', '사회·문화'];
  // 탐구 두 과목이 같게 저장돼 있으면 제2선택을 다른 과목으로 바꿔요(기록이 섞여요)
  if (cfg.tam[0] === cfg.tam[1]) cfg.tam = [cfg.tam[0], Object.values(TAMGU).flat().find(x => x !== cfg.tam[0])];
  if (!(+cfg.nq > 0)) cfg.nq = 25;
  if (!(+cfg.nmin > 0)) cfg.nmin = 50;
  cfg.nsub ??= '수학';
  cfg.skipHint ??= 'off';
  // 예전 ‘드물게·자주’도 음량은 같고 빈도만 달랐습니다. 직접 고른 단계가 우선입니다.
  if (cfg.noise === 'quiet' || cfg.noise === 'loud') {
    if (![1, 2, 3, 4, 5].includes(+cfg.nstep)) cfg.nstep = String(NOISE_PRESETS[cfg.noise].step);
    cfg.noise = 'normal';
  }
  const rememberMode = mode => {
    if (validMode(mode)) try { localStorage.setItem(modeKey, mode); } catch {}
  };
  return { cfg, rememberMode, device };
}
// 홈에서 과목과 시험 화면을 고릅니다. 나머지는 저장된 설정 그대로이고, 시계만 지금부터 셉니다.
export function quickConfig(pick) {
  const { cfg } = savedConfig(), subjects = SUBJ(cfg.sys), one = Object.hasOwn(subjects, pick);
  return { ...cfg, scope: one ? 'one' : 'day', ...(one ? { subject: pick, cpk: pick } : {}) };
}
export function quickPicks() {
  const { cfg, rememberMode: saveMode } = savedConfig();
  const subjects = Object.entries(SUBJ(cfg.sys)).map(([key, s]) => ({ key, name: s.tamgu && cfg.sys === 'y27' ? cfg.tam[key === 'tam1' ? 0 : 1] : s.name.replace('/한문', ''), period: s.period, min: s.min, q: s.q }));
  const pick = cfg.scope === 'one' && Object.hasOwn(SUBJ(cfg.sys), cfg.subject) ? cfg.subject : 'day';
  const matches = (key, next) => {
    if (cfg.sys !== next.sys || cfg.voice !== next.voice || cfg.omr !== next.omr) return false;
    const uses = k => key === k || key === 'day' && k !== 'lang2';
    if (cfg.sys === 'y28') return (!uses('math') || cfg.mathLayout === next.mathLayout)
      && (!uses('lang2') || (cfg.lang2Choice || '') === (next.lang2Choice || ''));
    return (!uses('kor') || String(cfg.korC) === String(next.korC))
      && (!uses('math') || String(cfg.mathC) === String(next.mathC))
      && (!uses('tam1') || cfg.tam[0] === next.tam[0]) && (!uses('tam2') || cfg.tam[1] === next.tam[1]);
  };
  return { sys: cfg.sys, subjects, pick, omr: cfg.omr, voice: cfg.voice, matches,
    rememberMode(mode) { saveMode(mode); cfg.omr = savedConfig().cfg.omr; } };
}
let quick = false;
export async function quickStart(pick, trigger, omr, matches) {
  if (quick) return;
  quick = true;
  try {
    if (!await canStart(trigger)) return;
    const cfg = quickConfig(pick);
    if (!matches(pick, cfg)) return 'changed';
    // 기기 설정을 저장하지 못해도 이번 시험은 화면에 표시한 방식으로 시작합니다.
    if (validMode(omr)) cfg.omr = omr;
    store.set('lastMode', 'suneung'); store.set('cfg', cfg);
    startRun('suneung', { ...cfg, real: '0' });
  } finally { quick = false; }
}
export function setup(previousPdf = null) {
  clearStageLayout();
  const school = naesinOpen();
  let mode = school && store.get('lastMode') === 'naesin' ? 'naesin' : 'suneung';
  const { cfg: saved, rememberMode, device } = savedConfig(); let cfg = saved;
  const cpAll = () => obj(store.get('cp', {})) || {};
  // 소개에서 고른 교시를 한 번만 적용해요. 시작하기 전에는 이전 설정을 유지해요.
  const link = clockPractice() || takePractice(), relativeStart = link?.start === 'now';
  if (link) {
    mode = 'suneung';
    const { pick, sys, many, paper, start } = link;
    const subject = many ? (pick === 'fourth' ? 'hist' : 'kor') : pick;
    const shifted = start && !relativeStart;
    cfg = { ...cfg, sys, scope: many ? pick : 'one', subject, cpk: subject, real: shifted ? 'custom' : '0' };
    if (link.pdf) cfg.omr = 'digital';
    if (shifted) cfg.customStart = start;
    if (paper) {
      cfg.omr = 'paper';
      if (sys === 'y28' && subject === 'math') cfg.mathLayout = 'sample28';
    }
  }
  if (link?.clock) return clockGrade(cfg, () => setup());
  setSys(cfg.sys);
  // 다른 탭에서 진행 중인 시험을 복원해도 이 설정 창의 고른 체제는 바뀌지 않습니다.
  const subjectsForSetup = () => SUBJ(cfg.sys);
  const dayForSetup = scope => DAY(scope, cfg.sys);
  const ranges = { day: '1~4교시' };
  if (cfg.sys === 'y28') Object.assign(ranges, { day5: '1~5교시', fourth: '4교시 연속' });
  ranges.one = '한 교시만';
  if (!Object.hasOwn(ranges, cfg.scope)) cfg.scope = 'day';
  const tamOpts = Object.entries(TAMGU).map(([g, l]) => `<optgroup label="${g}">${l.map(x => `<option>${x}</option>`).join('')}</optgroup>`).join('');
  const scan = `<button type="button" class="btn scanentry" data-go="omrscan" title="실전쌤이 시험지와 정답을 읽어 OMR을 만듭니다.">${icon('exam')}시험지로 OMR 만들기</button>`;
  // 교시 줄에 적을 실제 시작 시각 (과목 정보에는 없어서 시간표에서 가져와요)
  const times = Object.fromEntries(dayForSetup(cfg.sys === 'y28' ? 'day5' : 'day').filter(x => x.key).map(x => [x.key, x.start]));
  app.innerHTML = `<form class="form stage-form" id="f">
  <div class="stage-scroll">
  ${pageTitle('시험 보기', '', scan)}${resumeCard()}
  ${school ? `<div class="seg stage-mode" role="group" aria-label="시험 종류">${[['suneung', '수능 실전'], ['naesin', '내신']].map(([key, label]) =>
    `<button type="button" data-m="${key}" class="${mode === key ? 'on' : ''}" aria-pressed="${mode === key}">${label}</button>`).join('')}</div>` : ''}
  ${mode === 'suneung' ? `<div class="period-board" role="group" aria-label="교시 고르기">${Object.entries(subjectsForSetup()).map(([k, s]) =>
    `<button type="button" data-period="${k}" aria-pressed="false"><small>${s.period}교시</small><b>${s.name.replace('/한문', '')}</b><span>${times[k] || s.start || ''}</span></button>`).join('')}</div>` : ''}
    <div class="stage-layout">
    <section class="card stage-options" aria-labelledby="scope-title">
    <div class="stage-tools stage-jump"><h2 id="scope-title">${icon('exam')}시험 설정</h2>
      <button type="button" id="to-sound" aria-controls="setup-audio">${icon('sound')}시험장 소리${icon('arrow')}</button></div>
    ${mode === 'suneung' ? timedPaperHtml : ''}
    <label>시험 화면 <select name="omr" aria-describedby="omr-hint"><option value="digital">OMR 있는 시험</option><option value="paper">시계·방송만 (OMR 없음)</option></select></label>
    <p class="stage-hint" id="omr-hint"></p>
    <input type="hidden" name="clock" value="analog">
    ${mode === 'suneung' ? `
    <label>수능 체제 <select name="sys">${Object.entries(SYSTEMS).map(([k, s]) => `<option value="${k}">${k === 'y27' ? '2027까지 · 2015 개정 선택형' : s.label}</option>`).join('')}</select></label>
    <div class="row"><label>시험 범위 <select name="scope">${Object.entries(ranges).map(([k, label]) => `<option value="${k}">${label}</option>`).join('')}</select></label>
    <label class="one">과목 <select name="subject">${Object.entries(subjectsForSetup()).map(([k, s]) => `<option value="${k}">${s.period}교시 ${s.name}</option>`).join('')}</select></label>
    <label class="day">시작 시각 <select name="real"><option value="0">직접 시작</option><option value="1">${cfg.sys === "y28" ? "2028 공개 시간표(안)대로" : "실제 시간표대로"}</option><option value="custom">연습 시각 지정</option></select></label></div>
    <label id="custom-start" hidden>첫 교시 시작 시각 <input name="customStart" type="time" required disabled aria-describedby="custom-start-note"><small class="muted" id="custom-start-note">오늘 이 시각에 맞춰 시작합니다. 이미 지났으면 직접 시작합니다.</small></label>
    ${subjectsForSetup().kor.choices ? `<div class="row"><label>국어 선택 <select name="korC">${subjectsForSetup().kor.choices.map((c, i) => `<option value="${i}">${c}</option>`).join('')}</select></label>
    <label>수학 선택 <select name="mathC">${subjectsForSetup().math.choices.map((c, i) => `<option value="${i}">${c}</option>`).join('')}</select></label></div>
    <div class="row"><label>탐구 제1선택 <select name="tam0">${tamOpts}</select></label><label>탐구 제2선택 <select name="tam1">${tamOpts}</select></label></div>` : ''}
    ${cfg.sys === 'y28' ? `<label id="math-layout" hidden>수학 문제지 종류 <select name="mathLayout" disabled aria-describedby="math-layout-note"><option value="practice">기출·사설 문제지 (단답 16~22, 29~30번)</option><option value="sample28">2028 예시 문항 (단답 22~30번)</option></select><small id="math-layout-note" class="muted">풀 문제지에 맞춰 고릅니다. 실제 2028 수능의 배열은 확정 전입니다.</small></label>` : ''}
    ${cfg.sys === 'y28' ? `<label id="lang2-option" hidden>5교시 선택과목 <select name="lang2Choice" disabled aria-describedby="lang2-note"><option value="">미선택 · 일반 연습</option>${LANG2_28.map(n=>`<option value="${n}">${n}</option>`).join('')}</select><small id="lang2-note" class="muted">선택하면 다른 외국어 시험과 정답·성적을 나누어 관리합니다.</small></label>` : ''}
    <div class="stage-schedule" id="exam-schedule"></div>
    ` : `
    <label>과목 이름 <input name="nsub" maxlength="20"></label>
    <div class="row"><label>객관식 문항 수 <input name="nq" type="number" min="5" max="40" inputmode="numeric"></label>
    <label>시험 시간(분) <input name="nmin" type="number" min="10" max="150" inputmode="numeric"></label></div>`}

    <p class="lastline" id="lastline" hidden></p>
    </section>
    <section class="card stage-options" id="setup-audio" aria-labelledby="audio-title">
    <div class="stage-tools"><h2 id="audio-title">${icon('sound')}시험장 소리</h2>
      <button type="button" id="setup-mix" aria-haspopup="dialog">주변음 조절</button></div>
    <div id="setup-broadcast"></div>
    <div class="row"><label>안내방송 <select name="voice" aria-describedby="voice-hint"><option value="on">${mode === 'naesin' ? '연습 방송' : '원본 우선'}</option><option value="original">실제 녹음만</option><option value="bell">타종만</option><option value="off">화면 안내만</option></select></label>
    <label>본령 전 대기 <select name="prep"><option value="0">바로 시작</option><option value="60">1분</option><option value="300">5분</option>${mode === 'suneung' ? '<option value="pre">예비령부터</option><option value="in">입실 안내부터</option>' : ''}</select></label></div>
    <p class="stage-hint" id="voice-hint"></p>
    <p class="stage-hint" id="original-count"></p>
    <div class="row"><label>주변 소리 <select name="noise" aria-describedby="mix-note"><option value="off">끄기</option><option value="normal">기본 음량</option><option value="custom">내 소리</option></select></label>
    <label>소음 빈도 <select name="nstep"><option value="">설정대로</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n}단계</option>`).join('')}</select></label></div>
    <p class="stage-hint" role="status" id="mix-note" hidden></p>
    ${mode === 'suneung' ? `<details id="kor-room">
      <summary>국어 시간에 내 녹음 듣기</summary>
      <p class="stage-hint">국어 본령부터 기본 주변 소리 대신 재생합니다. 사용 권한이 있는 파일을 선택하세요. 서버에 보내지 않으며 새로고침하면 선택이 해제됩니다.</p>
      <input type="file" accept="audio/*,.m4a" aria-label="국어 시험장 녹음" style="max-width:100%">
      <button type="button" class="btn">선택 해제</button>
    </details>` : ''}
    ${mode === 'suneung' ? `<p class="stage-hint enote">영어 듣기 25분 동안에는 주변 소리가 멈춥니다. 듣기 음원은 따로 재생하세요.</p>` : ''}
    </section>
    <details class="card stage-aid">
    <summary>${icon('target')}연습 도우미<small id="aid-summary">검토 시간 · 돌발 상황 · 구간 목표</small>${icon('arrow')}</summary>
    <div class="stage-options">
    <div class="row"><label data-omr-setting>검토 시간 코치 <select name="coach"><option value="off">끄기 · 실전처럼</option>${[5, 10, 15].map(n => `<option value="${n}">검토 ${n}분 남기기</option>`).join('')}</select></label>
    <label>돌발 상황 <select name="events"><option value="off">끄기</option><option value="on">감독관 확인, 옆자리 소음</option></select></label></div>
    <label data-omr-setting>답 고치기 <select name="fix"><option value="free">바로 고치기</option><option value="tape">수정테이프 시간 넣기 · 6초</option></select></label>
    <label data-omr-setting>오래 붙잡은 문항 알림 <select name="skipHint"><option value="off">끄기 · 실전처럼</option><option value="on">켜기 · 다음 문항 권유</option></select></label>
    <div class="cpbox"><div class="row">${mode === 'suneung' ? `<label>구간 목표 과목 <select name="cpk"></select></label>` : ''}
    <label>구간 목표 (선택) <input name="cpt" maxlength="80" aria-describedby="cp-note cp-error" placeholder="15번 30분, 30번 60분"></label></div>
    <small class="ex-bad" id="cp-error" role="alert" hidden></small>
    <div id="cp-plans" hidden><label>저장한 시간 배분표<select id="cp-plan"></select></label><button type="button" class="btn cpfill" id="cp-preview">배분표 목표 확인</button></div>
    <button type="button" class="btn cpfill" id="cpfill" hidden>지난번 페이스로 채우기</button><small class="muted" id="cp-note"></small></div>
    </div></details>
    </div>
  </div>
    <div class="fstart"><div class="stage-start-info"><div id="exam-summary" aria-live="polite"></div><p id="exam-audio-readiness" class="stage-audio-readiness" role="status" hidden></p></div><button class="btn pri big" type="submit">시험 시작</button></div>
  </form>`;
  bindResume(setup);
  mountClockReturn($('#f .ptitle'));
  const f = $('#f'), list = $('.stage-scroll', f);
  // PC에서는 스크롤 막대가 자리를 차지합니다. 그 폭만큼 시작 바도 들여 카드와 오른쪽 끝을 맞춥니다.
  const room = $('#kor-room', f);
  if (room) room.querySelector('button').onclick = () => { room.querySelector('input').value = ''; };
  const refreshStageBar = () => { if (list.isConnected) f.style.setProperty('--stage-bar', `${list.offsetWidth - list.clientWidth}px`); };
  refreshStageBar();
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(refreshStageBar);
    observer.observe(list); disposeStageLayout = () => observer.disconnect();
  } else {
    window.addEventListener('resize', refreshStageBar); disposeStageLayout = () => window.removeEventListener('resize', refreshStageBar);
  }
  $('#to-sound').onclick = () => {
    $('#setup-audio').scrollIntoView({ block: 'start' });
    ($('#setup-broadcast .bc-play:enabled') || $('#setup-mix')).focus({ preventScroll: true });
  };
  $('#setup-mix').onclick = () => openExamMixer(f);
  const rebuild = selector => {
    const d = Object.fromEntries(new FormData(f));
    if (d.sys === 'y27' && d.scope !== 'one') d.scope = 'day';
    store.set('cfg', { ...cfg, ...d, tam: d.tam0 ? [d.tam0, d.tam1] : cfg.tam });
    setup(timedPaper?.carry() || previousPdf); $(selector)?.focus();
  };
  $$('.stage-mode [data-m]').forEach(b => b.onclick = () => {
    if (mode === b.dataset.m || !saveCp()) return;
    store.set('lastMode', b.dataset.m);
    rebuild('.stage-mode .on');
  });
  f.elements.sys?.addEventListener('change', () => rebuild('select[name=sys]'));
  for (const [k, v] of Object.entries(cfg)) {
    const field = f.elements.namedItem(k);
    if (field && typeof v !== 'object' && (!field.options || [...field.options].some(o => o.value === String(v)))) field.value = v;
  }
  if (f.elements.tam0) { f.elements.tam0.value = cfg.tam[0]; f.elements.tam1.value = cfg.tam[1]; }
  // 시작 버튼 옆에는 미리듣기 과목이 아니라 실제 응시 범위의 핵심 방송 파일 존재 여부를 알립니다.
  const paintAudioReadiness = () => {
    const el = $('#exam-audio-readiness'); if (!el || !f.isConnected) return;
    const fields = f.elements, voice = fields.voice.value, count = $('#original-count');
    if (count) count.textContent = '';
    let text = '', caution = false;
    if (voice !== 'off' && !broadcastLevel()) { text = '방송 음량 0% · 화면 안내'; caution = true; }
    else if (voice === 'bell') text = '방송 · 타종만';
    else if (voice !== 'off' && mode === 'naesin') text = voice === 'original' ? '내신 원본 없음 · 화면 안내' : '내신 연습 방송';
    else if (voice !== 'off') {
      const ids = fields.scope.value === 'one' ? [fields.subject.value] : dayForSetup(fields.scope.value).filter(x => x.key).map(x => x.key);
      // 영어 본령은 별도 듣기 음원이라 원본 방송 파일 개수에 넣지 않습니다.
      const entries = ids.flatMap(key => scriptFor(key, fields.sys.value).filter(e => e.id === 'end' || e.id === 'start' && key !== 'eng').map(e => [key,e]));
      const states = entries.map(([key,e])=>originalAvailability(key,e));
      const stored = entries.map(([key,e])=>originalAvailability(key,e,{storedOnly:true}));
      const ready = states.filter(v => v === 'ready').length, total = states.length;
      if (count && !stored.some(v => v === 'checking' || v === 'storage')) count.textContent = `본령·종료령 원본 파일 ${stored.filter(v=>v==='ready').length}/${total}`;
      if (states.includes('checking')) text = '핵심 원본 파일 확인 중';
      else if (states.includes('storage')) { text = '원본 저장소 확인 실패 · '+(voice === 'original' ? '화면 안내' : '대체 안내'); caution = true; }
      else if (states.includes('disabled')) { text = '원본 사용 꺼짐 · '+(voice === 'original' ? '화면 안내' : '연습 방송'); caution = voice === 'original'; }
      else if (ready === total) text = '원본 방송으로 진행합니다 (2021 녹음)';
      else if (voice === 'original') { text = ready ? '원본 없는 안내는 화면 안내' : '원본 파일 없음 · 화면 안내'; caution = true; }
      else if (states.includes('incomplete')) {
        // 설치한 교시는 다른 목소리를 섞지 않습니다. 빠진 안내는 타종 또는 화면 안내이며,
        // 전혀 설치하지 않은 교시의 연습 방송과 구분합니다.
        text = '원본 일부 없음 · 연습 타종/화면 안내' + (states.includes('archive') ? ' · 미설치 교시는 연습 방송' : '');
        caution = true;
      } else text = ready ? '미설치 교시는 연습 방송' : '연습용 방송으로 진행합니다';
      el.title = '본령·종료령 원본 파일 보관 상태(영어 본령 듣기 음원 제외). 실제 2021학년도 녹음으로 재생을 보장하지 않습니다.';
    }
    if (el.textContent !== text) el.textContent = text;
    el.hidden = !text; el.classList.toggle('caution', caution);
  };
  let tamWas = cfg.tam || [];
  const timedPaper = setupTimedPaper(f, link?.pdf, previousPdf);
  const sync = () => {
    const fields = f.elements, hint = $('#omr-hint');
    // 탐구 두 칸에 같은 과목을 고르면 서로 맞바꿔요
    if (fields.tam0) {
      const now = [fields.tam0.value, fields.tam1.value];
      if (now[0] === now[1]) { const i = now[0] !== tamWas[0] ? 1 : 0; fields['tam' + i].value = tamWas[1 - i]; }
      tamWas = [fields.tam0.value, fields.tam1.value];
    }
    const paper = fields.omr.value === 'paper';
    timedPaper?.sync();
    // 종이 시험에서는 화면 OMR에 의존하는 옵션을 표시하지 않습니다.
    // 값은 유지해 화면 OMR로 돌아올 때 원래 선택을 복원합니다.
    $$('[data-omr-setting]', f).forEach(el => el.hidden = paper);
    $('#aid-summary').textContent = paper ? '돌발 상황 · 구간 목표' : '검토 시간 · 돌발 상황 · 구간 목표';
    $('#cp-note').textContent = paper ? '목표 문항 번호를 알려드립니다. 도달 여부는 화면 OMR에서만 기록합니다.' : '목표 시각까지 답을 표시한 가장 뒤 문항 번호로 판단합니다.';
    hint.textContent = paper
      ? '손목시계와 방송만으로 종이 시험에 응시하고, 끝난 뒤 필요하면 답을 입력해 채점합니다.'
      : '화면 답안지를 사용합니다.' + (device === 'tablet' ? ' 시험 중 시계만 보기로 전환할 수 있습니다.' : '');

    fields.nstep.disabled = fields.noise.value === 'off';
    if (room) room.hidden = fields.nstep.disabled || (fields.scope.value === 'one' ? fields.subject.value !== 'kor' : !dayForSetup(fields.scope.value).some(x => x.key === 'kor'));
    // 소리가 켜진 설정에서만 다운로드합니다. 디코딩과 오디오 활성화는 실제 사용자 입력 뒤에 처리합니다.
    if (examLevels({ noise: fields.noise.value })?.paper > 0) prefetchPages();
    $('#voice-hint').textContent = ({
      on: mode === 'naesin' ? '연습 방송과 타종을 사용합니다.' : 'ZIP/폴더/MP3로 불러온 녹음이 없으면 연습 방송이 나옵니다.' + (fields.sys.value === 'y28' ? ' 탐구 과목명은 합성 음성으로 안내합니다.' : ''),
      original: mode === 'naesin' ? '내신 원본은 제공되지 않아 화면으로 안내합니다.' : 'ZIP 또는 녹음 폴더 필요 · 원본 없는 안내는 화면으로 표시',
      bell: '안내 음성 없이 원본 또는 연습 타종만 울립니다.',
      off: '안내방송 대신 화면으로 안내합니다.',
    })[fields.voice.value] || '';
    const mix = fields.noise.value === 'custom' ? savedMix() : null, note = $('#mix-note');
    const step = mix?.step ?? NOISE_PRESETS.normal.step;
    note.hidden = !mix;
    if (!mix) note.textContent = '';
    else {
      const count = Object.keys(mix).filter(k => k !== 'step' && mix[k] > 0).length;
      note.textContent = count ? `주변음 ${count}종 · 시험지 넘김 ${mix.paper ? Math.round(100 * mix.paper) + '%' : '꺼짐'}` : '주변 소리가 모두 꺼져 있습니다.';
    }
    fields.nstep.options[0].text = fields.nstep.disabled ? '끄기' : `기본 ${step}단계`;
    if (mode === 'naesin') {
      $('#exam-summary').innerHTML = `<span>${esc(fields.nsub.value.trim() || '내신')}</span><span>${esc(fields.nq.value || 25)}문항 · ${esc(fields.nmin.value || 50)}분 · ${paper ? 'OMR 없음' : 'OMR'}</span>`;
      paintAudioReadiness(); return;
    }
    const scope = fields.scope.value, one = scope === 'one';
    f.classList.toggle('scope-one', one);
    $$('.day', f).forEach(x => (x.style.display = one ? 'none' : ''));
    const key = fields.subject.value, spec = subjectsForSetup()[key], day = dayForSetup(scope).filter(x => x.key);
    const subjects = one ? [key] : day.map(x => x.key);
    const custom = !one && fields.real.value === 'custom';
    // 교시 줄: 한 교시만 보면 그 칸을 칠하고, 이어 보면 들어가는 교시에 밑줄을 그어요
    $$('[data-period]', f).forEach(b => {
      b.setAttribute('aria-pressed', String(one && b.dataset.period === key));
      b.classList.toggle('in', !one && subjects.includes(b.dataset.period));
    });
    $('#custom-start').hidden = !custom; fields.customStart.disabled = !custom;
    if (fields.mathLayout) { const show = subjects.includes('math'); $('#math-layout').hidden = !show; fields.mathLayout.disabled = !show; }
    if (fields.lang2Choice) { const show = subjects.includes('lang2'); $('#lang2-option').hidden = !show; fields.lang2Choice.disabled = !show; }
    const entry = scriptFor(subjects[0], fields.sys.value).find(x => x.id === 'in');
    const choice = fields.prep.querySelector('[value=in]');
    choice.disabled = choice.hidden = !entry;
    if (entry) choice.text = `입실부터 · ${-entry.off / 60}분`;
    else if (fields.prep.value === 'in') fields.prep.value = 'pre';
    $('.enote', f).hidden = !subjects.includes('eng');
    syncGoals(subjects);
    const slot = day.find(x => x.key === key) || spec;
    let start = one ? slot.start : day[0].start, end = one ? slot.end : day.at(-1).end;
    if (custom && validClock(fields.customStart.value)) { start = fields.customStart.value; end = shiftedClock(start, clockMinutes(day.at(-1).end) - clockMinutes(day[0].start)); }
    const name = one ? `${spec.period}교시 ${key === 'lang2' && fields.lang2Choice?.value || spec.name}` : ranges[scope];
    const rangesText = {
      day: fields.sys.value === 'y28' ? '국어부터 통합과학까지' : '국어부터 탐구까지',
      day5: '국어부터 제2외국어/한문까지', fourth: '한국사 · 통합사회 · 통합과학',
    };
    const desc = one ? `${spec.q}문항 · ${spec.min}분` : rangesText[scope];
    const sample = subjects.includes('math') && fields.mathLayout?.value === 'sample28' ? '<small>수학 · 공개 예시문항 답안지</small>' : '';
    const fifth = subjectsForSetup().lang2;
    const timetableNote = !one && fields.sys.value === 'y28'
      ? `<small>통합사회·통합과학 각 25문항 40분<br>문·답지 교체 15분씩 2회${scope === 'day5' ? `<br>5교시 ${fifth.q}문항 ${fifth.min}분` : ''}</small>` : '';
    const big = text => esc(text).replace(/\d+(?=문항|분|과목)/g, '<b>$&</b>');
    $('#exam-summary').innerHTML = `<span>${esc(name)}</span><span>${big(one ? desc : day.length + '과목')} · ${fields.omr.value === 'paper' ? 'OMR 없음' : 'OMR'}</span>${relativeStart && !one && fields.real.value === '0' ? '<span class="es-time">직접 시작</span>' : start && end ? `<span class="es-time">${esc(start)} – ${esc(end)}</span>` : ''}`;
    $('#exam-schedule').innerHTML = `<strong>${relativeStart && !one && fields.real.value === '0' ? '직접 시작 · 시험 시작 버튼 기준' : start && end ? start + ' – ' + end : name}</strong><span>${desc}</span>${timetableNote}${sample}`;
    paintAudioReadiness();
  };
  // 기록의 과목명만으로는 내신과 수능, 선택 과목이나 시험 시간이 다른 시험을 구별할 수 없습니다.
  const matchingRecords = () => {
    const fields = f.elements, school = mode === 'naesin';
    const spec = school ? { name: fields.nsub.value.trim() || '내신', q: +fields.nq.value, min: +fields.nmin.value, max: 100 }
      : subjectSpec(cfg.sys, ck, fields.mathLayout?.value);
    if (!spec || !current()) return [];
    const choice = spec.tamgu ? fields[ck === 'tam1' ? 'tam0' : 'tam1'].value
      : ck === 'lang2' ? fields.lang2Choice?.value : spec.choices?.[fields[ck + 'C']?.value];
    const exam = { type: mode, sys: school ? null : cfg.sys, subject: spec.tamgu ? choice : spec.name,
      choice, mathLayout: spec.mathLayout, total: spec.q, max: spec.max };
    return recs().filter(r => r.limit === spec.min * 60 && sameExam(exam, r));
  };
  const paintLast = () => {
    clearPlan(); showPlans();
    const all = matchingRecords(), el = $('#lastline');
    $('#cpfill').hidden = !lastPace(all);
    const r = mode === 'naesin' || f.elements.scope.value === 'one' ? all.at(-1) : null, n = r?.subject;
    el.hidden=!r;if(!r)return;if(!hasVerifiedScore(r)){el.innerHTML=`<b>지난번 ${esc(n)}</b> · ${SCORE_UNCONFIRMED}`;return;}
    const goal = +goalsData().targets[n] || 0, tg = targetMax(n, all, goal) === maxOf(r) ? goal : 0, // 만점이 다른 목표와는 견주지 않습니다
       gap = tg ? Math.round((tg - r.score) * 10) / 10 : null;
    el.innerHTML = `<b>지난번 ${esc(n)}</b> ${r.date.slice(5).replace('-', '/')} · ${r.score}/${r.max}점 · 틀린 ${r.wrong.length}문항${tg ? ` · 목표 ${tg}점${gap > 0 ? `까지 ${gap}점` : ' 달성'}` : ''}`;
  };
  // 교시를 바꿔도 작성하던 목표는 원래 과목에 남겨 둡니다.
  let ck, baseGoal;
  const cp = f.elements.cpt, owner = store.get('owner', null);
  const goalText = (all, key) => String(all[key] ?? '').trim();
  // 첫 계정 확인이 늦어 기기 소유자가 뒤늦게 채워져도 같은 학생의 입력은 유지합니다.
  const current = () => f.isConnected && ownRun({ owner });
  const goalError = message => {
    const box = $('#cp-error');
    box.textContent = message; box.hidden = !message;
    cp.setAttribute('aria-invalid', String(!!message));
    if (message) { $('.stage-aid').open = true; cp.focus(); cp.scrollIntoView({ block: 'center' }); }
    return !message;
  };
  cp.addEventListener('input', () => goalError(''));
  const saveCp = (check = false) => {
    if (!current()) return false;
    if (trial && check) return true;
    clearPlan();
    const text = cp.value.trim(), key = ck;
    if (!key || (!check && text === baseGoal)) return true;
    const all = cpAll(), now = goalText(all, key);
    if (now !== baseGoal && text !== now) {
      if (text === baseGoal) {
        cp.value = baseGoal = now;
        return goalError('다른 화면에서 바뀐 구간 목표를 확인한 뒤 시작해 주세요.');
      }
      ask(`다른 화면에서 구간 목표가 바뀌었습니다.\n저장된 목표 · ${now || '없음'}\n내 입력 · ${text || '없음'}`, '내 입력 사용', '저장된 목표 사용', null).then(mine => {
        if (mine === null || !current() || ck !== key || cp.value.trim() !== text) return;
        if (goalText(cpAll(), key) !== now) return goalError('구간 목표가 다시 바뀌었습니다. 확인 후 다시 시도해 주세요.');
        baseGoal = now;
        if (!mine) cp.value = now;
        goalError(''); $('.stage-aid').open = true; cp.focus();
      });
      return false;
    }
    const spec = mode === 'naesin' ? { q: +f.elements.nq.value || 25, min: +f.elements.nmin.value || 50 } : subjectsForSetup()[key];
    const problem = goalProblem(text, spec);
    if (problem) return goalError(problem);
    if (text !== now) {
      if (text) all[key] = text; else delete all[key];
      if (!store.set('cp', all, { durable: true })) return goalError('구간 목표를 저장하지 못했습니다. 저장 공간을 확인해 주세요.');
    }
    baseGoal = text;
    return goalError('');
  };
  const plan = $('#cp-plan'), preview = $('#cp-preview');
  let trial;
  const plans = () => {
    const list = store.get('ex.pace', {})?.plans;
    return current() && Array.isArray(list) ? list : [];
  };
  const clearPlan = () => {
    if (!trial) return;
    cp.value = trial.before; $('#cpfill').hidden = trial.hideLast;
    trial = null; cp.disabled = plan.disabled = false;
    preview.textContent = '배분표 목표 확인';
  };
  const showPlans = () => {
    const box = $('#cp-plans');
    box.hidden = true;
    if (mode !== 'suneung' || f.elements.scope.value !== 'one') return;
    const spec = subjectsForSetup()[ck], previous = plan.value;
    plan.replaceChildren();
    for (const p of plans()) {
      const text = planGoals(p, spec);
      if (!text || !p.id || typeof p.id !== 'string' || typeof p.name !== 'string' || !p.name.trim()) continue;
      const option = new Option(p.name, p.id, false, previous === p.id);
      option.dataset.goals = text; plan.add(option);
    }
    box.hidden = !plan.length;
    plan.parentElement.hidden = plan.length < 2;
  };
  preview.onclick = async () => {
    if (!current()) return;
    if (trial) return clearPlan();
    const choice = plan.selectedOptions[0], spec = subjectsForSetup()[ck], before = cp.value, key = ck;
    if (!choice || mode !== 'suneung') return;
    const text = choice.dataset.goals, name = choice.textContent;
    const summary = text.replace(/(\d+):(\d+)/g, '$1번\u00a0$2분');
    const prompt = (name.length > 14 ? name.slice(0, 14) + '…' : name) + '\n' + spec.name + ' ' + spec.q + '문항 ' + spec.min + '분\n' + summary +
      '\n과목과 문항 배열이 맞나요?';
    if (!await ask(prompt, '이번만 적용', '취소')) return;
    if (!current() || ck !== key || cp.value !== before || choice !== plan.selectedOptions[0] || f.elements.scope.value !== 'one') return;
    if (!plans().some(p => p?.id === choice.value && p.name === name && planGoals(p, spec) === text)) {
      showPlans(); toast('배분표가 바뀌었습니다. 다시 선택해 주세요.'); return;
    }
    trial = { before, goals: parseCP(text, spec), hideLast: $('#cpfill').hidden };
    cp.value = text; cp.disabled = plan.disabled = $('#cpfill').hidden = true;
    goalError(''); preview.textContent = '이번 시험 배분표 해제';
  };
  const selectGoal = key => {
    if (ck === key) return;
    ck = key;
    cp.value = baseGoal = goalText(cpAll(), ck); goalError(''); paintLast();
  };
  const checkGoals = () => {
    if (!saveCp(true)) return false;
    const field = f.elements.cpk;
    if (!field || field.options.length < 2) return true;
    const all = cpAll();
    for (const { value } of field.options) {
      const problem = goalProblem(goalText(all, value), subjectsForSetup()[value]);
      if (problem) { field.value = value; selectGoal(value); return goalError(problem); }
    }
    return true;
  };
  const syncGoals = keys => {
    const field = f.elements.cpk, current = ck || cfg.cpk;
    if ([...field.options].map(o => o.value).join() === keys.join()) return;
    field.replaceChildren(...keys.map(k => new Option(subjectsForSetup()[k].name, k)));
    field.value = keys.includes(current) ? current : keys[0];
    selectGoal(field.value);
  };
  // 과목을 바꾸기 전에 원래 칸을 확인합니다. 충돌하거나 입력이 잘못되면 작성하던 과목을 유지합니다.
  const selection = () => ({ scope: f.elements.scope?.value, subject: f.elements.subject?.value, sys: cfg.sys });
  let previous = selection();
  f.addEventListener('change', e => {
    if (!['scope', 'subject', 'sys', 'cpk'].includes(e.target.name)) return;
    if (saveCp()) { previous = selection(); return; }
    e.stopImmediatePropagation();
    for (const [k, v] of Object.entries({ ...previous, cpk: ck })) if (f.elements[k]) f.elements[k].value = v;
  }, true);
  $$('[data-period]', f).forEach(b => b.onclick = () => {
    if (!saveCp()) return;
    f.elements.scope.value = 'one'; f.elements.subject.value = b.dataset.period;
    for (const k of ['scope', 'subject']) f.elements[k].dispatchEvent(new Event('change', { bubbles: true }));
  });
  if (mode === 'naesin') selectGoal('naesin');
  f.elements.cpk?.addEventListener('change', e => selectGoal(e.target.value));
  $('#cpfill').onclick = () => {
    const p = lastPace(matchingRecords());
    if (p) { cp.value = p; if (saveCp()) toast('지난 기록의 풀이 속도를 적용했습니다.'); }
  };
  f.elements.mathLayout?.addEventListener('change', () => { cfg.mathLayoutChosen = true; cfg.mathLayout = f.elements.mathLayout.value; });
  f.elements.omr.addEventListener('change', () => rememberMode(f.elements.omr.value));
  for (const k of ['scope', 'subject', 'korC', 'mathC', 'tam0', 'tam1', 'omr', 'noise', 'voice', 'mathLayout', 'lang2Choice', 'real', 'customStart']) f.elements[k]?.addEventListener('change', sync);
  for (const k of ['nsub', 'nq', 'nmin', 'customStart']) f.elements[k]?.addEventListener('input', sync);
  sync();
  mountBroadcast($('#setup-broadcast'), { form: f, mode, onState: paintAudioReadiness });
  for (const k of ['scope', 'korC', 'mathC', 'tam0', 'tam1', 'mathLayout', 'lang2Choice']) f.elements[k]?.addEventListener('change', paintLast);
  for (const k of ['nsub', 'nq', 'nmin']) f.elements[k]?.addEventListener('input', paintLast);
  let starting = false;
  f.onsubmit = async e => {
    e.preventDefault();
    if (starting || f.querySelector('[type=submit]').disabled) return;
    const pdf = timedPaper?.ready();
    if (pdf === false) return;
    if (!checkGoals()) return;
    starting = true;
    if (f.elements.real?.value === 'custom' && !f.elements.customStart.disabled && !validClock(f.elements.customStart.value)) { starting = false; toast('연습 시작 시각을 입력해 주세요.'); return; }
    if (!await canStart(f) || !checkGoals() || pdf !== timedPaper?.ready()) { starting = false; return; }
    if (pdf?.recent) {
      if (!await timedPaper.verify(pdf) || pdf!==timedPaper.ready() || !checkGoals()) { starting=false; return; }
      if (!isCurrent()) {
        starting=false;
        return toast('다른 탭에서 시험 답안이 바뀌었습니다. 진행 중인 시험을 먼저 확인해 주세요.');
      }
    }
    const d = Object.fromEntries(new FormData(f));
    if (mode === 'naesin') {
      const fill = (k, def, lo, hi) => { const n = Math.round(+d[k]); if (d[k] !== '' && n >= lo && n <= hi) { d[k] = n; return false; } d[k] = def; return true; };
      const a = fill('nq', 25, 5, 40), b = fill('nmin', 50, 10, 150);
      if (a || b) toast(`${a ? '문항 수는 25문항' : ''}${a && b ? ', ' : ''}${b ? '시험 시간은 50분' : ''}으로 입력했습니다.`, 'exam-preflight');
    }
    const c = { ...cfg, ...d, tam: d.tam0 ? [d.tam0, d.tam1] : cfg.tam };
    store.set('lastMode', mode); store.set('cfg', c);
    startRun(mode, c, trial?.goals, room && !room.hidden ? room.querySelector('input').files[0] : null, pdf);
  };
}

// 실행 때 일부만 읽히는 입력을 걸러 내고 실제 과목별 범위로 확인합니다.
function goalProblem(text, spec) {
  if (!text) return '';
  const parts = text.split(/[\s,，;·/]+(?=\d+\s*(?:번|:))/);
  if (parts.some(s => !/^\d+\s*(?:번(?:까지)?|:)\s*\d+\s*분?$/.test(s.trim()))) return '구간 목표를 15번 30분, 30번 60분처럼 입력해 주세요.';
  if (parseCP(text, spec).length !== parts.length) return `구간 목표는 1~${spec.q}번, 1~${spec.min - 1}분으로 입력해 주세요.`;
  return '';
}

// 시간 배분표는 구간별 소요 시간, 시험 목표는 시작부터의 누적 분입니다.
function planGoals(plan, spec) {
  if (!spec || plan?.subj !== spec.name || plan.q !== spec.q || plan.total !== spec.min || !Array.isArray(plan.segs)) return '';
  let q = 0, min = 0;
  const goals = [];
  for (const s of plan.segs) {
    if (!Number.isInteger(s?.to) || s.to <= q || s.to > spec.q || !Number.isInteger(s.min) || s.min < 1) return '';
    q = s.to; min += s.min;
    if (min < spec.min) goals.push(q + ':' + min);
  }
  if (q !== spec.q || !Number.isInteger(plan.buf) || plan.buf < 0 || min + plan.buf > spec.min) return '';
  const text = goals.join(', ');
  return text.length <= 80 ? text : '';
}
