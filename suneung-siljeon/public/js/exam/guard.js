import { watchParts } from '../widgets/watch.js';
import {validDay} from '../lib/calendar-day.js';
import { go, onNavigate } from '../core/router.js';
import { S } from '../core/state.js';
import { closeDlg, toast } from '../core/ui.js';
import { $, fmt, ymd } from '../core/util.js';
import { announce, silence, warmAnnouncement } from '../lib/exam-audio.js';
import { ac, bell, playVisit, previewSound, startPersonalRoom, stopBell, stopNoise, stopPreview } from '../lib/noise.js';
import { showVisit, signStart, visitSeconds } from '../widgets/proctor.js';
import { nzStart } from '../services/sound.js';
import { broadcastLevel } from '../lib/exam-recordings.js';
import { exam } from './session.js';
import { breakTimes } from './timing.js';
import { isCurrent, saveRun } from './draft.js';
import { settleTapes } from './omr.js';
import { candidateIssues, practicedIdentity } from './candidate.js';
export { saveRun };

// ───────── 시험장 시계 · 화면 꺼짐 방지 · 화면 이탈 · 돌발 상황 ─────────
export function anaClock() {
  return `<svg class="ana" viewBox="-5 -29 110 162" role="img" aria-label="시험장 아날로그 손목시계">${watchParts()}</svg>`;
}
export function setHands(sec) {
  const set = (id, deg) => { const e = document.getElementById(id); if (e) e.setAttribute('transform', `rotate(${Math.round(deg * 10) / 10} 50 50)`); };
  set('hh', (sec / 120) % 360); set('mh', (sec / 10) % 360); set('sh', (Math.floor(sec) % 60) * 6);
  const hh = Math.floor(sec / 3600) % 24, mm = Math.floor(sec / 60) % 60, time = `${hh}시 ${mm}분`;
  const face = document.querySelector('.clock .ana'), label = `시험장 손목시계 ${time}`;
  if (face && face.getAttribute('aria-label') !== label) face.setAttribute('aria-label', label);
}
// 답을 고른 문항 수 (옮겨 적기 전에는 시험지 띠 기준)
export const answered = sess => { const s = new Set(Object.entries(sess.marks).filter(([k, v]) => /^\d+(_\d)?$/.test(k) && v.length).map(([k]) => k.split('_')[0])); Object.entries(sess.strip || {}).forEach(([k, v]) => v !== '' && v != null && s.add(String(k))); return s.size; };
export const examSess = () => { const s = S.run && S.tick && document.body.dataset.view === 'exam' && S.run.queue[S.run.i]; return s && !s.brk && s.away ? s : null; };
export function awayBack(s, quiet) {
  if (s?.awayAt == null) return;
  const start = Math.max(s.t0, s.awayAt), until = Math.min(Date.now(), s.t0 + s.spec.min * 60000);
  s.awayAt = null;
  if (until <= start) return;
  const sec = Math.max(1, Math.round((until - start) / 1000)); s.away.n++; s.away.sec += sec;
  if (!quiet) toast(`화면을 ${fmt(sec)} 벗어났습니다. 시험 시간은 계속 흐르고 있었습니다.`);
}
// 한 교시의 방송·주변음·음소거를 함께 관리합니다. 영어 듣기에는 외부 음원을 재생합니다.
export function examSound(sess, key, listenSec) {
  const run = S.run, voice = run.cfg.voice || 'on', mute = $('#mute');
  const live = () => S.run === run && run.queue[run.i] === sess && document.body.dataset.view === 'exam';
  const listening = () => key === 'eng' && Date.now() >= sess.t0 && Date.now() < sess.t0 + listenSec * 1000;
  let ambient, muted, inListening, bannerT, usingFile = false, fileDone = false;
  const syncNoise = () => {
    const lis = listening(), wait = sess.at && Date.now() < sess.t0 - 300000;
    if (lis && !inListening) { silence(); stopBell(); }
    inListening = lis;
    const want = live() && !!run.noise && !run.muted && !lis && !wait;
    const useFile = !!(want && key === 'kor' && run.roomFile && !fileDone && Date.now() >= sess.t0);
    if (want !== ambient || useFile !== usingFile) {
      ambient = want; usingFile = useFile;
      if (useFile) startPersonalRoom(run.roomFile, (Date.now() - sess.t0) / 1000, () => {
        fileDone = true;
        if (live()) { syncNoise(); toast('녹음이 끝났거나 재생할 수 없어 기본 주변 소리로 돌아갑니다.'); }
      });
      else if (want) nzStart(run.noise);
      else stopNoise();
    }
    if (muted === !!run.muted) return ambient;
    muted = !!run.muted;
    mute.disabled = !run.noise && voice === 'off';
    mute.classList.toggle('off', muted || mute.disabled);
    mute.setAttribute('aria-pressed', String(muted));
    mute.title = mute.disabled ? '소리 사용 안 함' : muted ? '소리 켜기' : '전체 음소거';
    mute.setAttribute('aria-label', mute.title);
    return ambient;
  };
  mute.onclick = () => {
    run.muted = !run.muted;
    if (run.muted) { silence(); stopBell(); }
    syncNoise(); saveRun(true);
    if (!run.muted && listening()) toast('듣기 평가가 끝나면 시험장 소리가 다시 재생됩니다.');
  };
  // 긴 답안지를 아래까지 내려도 고정된 교시 자리에 예고가 보입니다. 답안 칸 위를 덮지 않습니다.
  const period = $('.examtop .et-sub small'), original = period.textContent;
  const brief = label => {
    period.textContent = label || original;
    period.classList.toggle('time-cue', !!label);
  };
  const banner = (text, kind, label) => {
    const b = $('#banner');
    if (b.classList.contains('event')) stopPreview(); // 종료 예고와 돌발 효과음이 겹치지 않게 합니다.
    b.textContent = text; b.hidden = false; b.classList.remove('event');
    if (kind && voice !== 'off' && broadcastLevel() && !run.muted && !listening()) bell(kind, broadcastLevel() / 100);
    brief(label);
    clearTimeout(bannerT);
    bannerT = setTimeout(() => { b.hidden = true; brief(); }, 6000);
  };
  const unavailableNotices = new Set();
  const say = (entry, shown) => {
    const label = { w10: '종료 10분 전', w5: '종료 5분 전', transfer: 'OMR 옮기기' }[entry.id];
    banner(shown ?? entry.text, null, label);
    stopBell();
    if (run.muted || listening()) return;
    const paper = ambient ? run.noise.paper : 0;
    if (voice !== 'off' || (entry.id === 'start' && paper)) announce(key, entry, { voice, paper, openingLag: entry.id === 'start' ? Date.now() - sess.t0 : 0, onFallback: (note, code) => {
      // 미리듣기뿐 아니라 실제 시험에서도 원본 재생 실패나 대체 방송을 구분합니다.
      if (run.muted || S.run !== run) return;
      if (!live()) {
        // 종료령은 비동기로 확인하는 동안 이미 쉬는 시간/채점 화면이 열립니다.
        // 바로 끝난 같은 교시의 화면에서만 실패 이유를 남기고 다음 실제 교시에 가져가지 않습니다.
        const view = document.body.dataset.view, item = run.queue[run.i];
        const associated = entry.id === 'end' && run.done.at(-1) === sess && run.queue[run.i - 1] === sess &&
          (view === 'exam' && item?.brk && $('.breakv') || view === 'score' && run.i >= run.queue.length);
        if (!associated) return;
        const notice = $('#end-audio-notice');
        if (notice?.isConnected) {
          notice.hidden = false;
          notice.textContent = '종료령 · ' + sess.title + ' · ' + note;
        }
        return;
      }
      // 원본이 없는 교시라도 매번 타종 때 같은 알림으로 시험을 방해하지 않아요.
      if (code && unavailableNotices.has(code)) return;
      if (code) unavailableNotices.add(code);
      toast(note);
    } });
  };
  const warm = entry => {
    if (run.muted || voice === 'off' || listening() || (voice === 'bell' && !entry.bell)) return false;
    if (key === 'eng' && entry.id === 'start') return false;
    warmAnnouncement(key, entry, voice);
    return true;
  };
  return { live, listening, syncNoise, banner, say, warm };
}

// 탭이나 기기가 깨어나면 다음 타이머를 기다리지 않고 한 번에 현재 시각까지 진행합니다.
let resumeClock, hiddenAt;
onNavigate(next => {
  if (resumeClock) {
    if (next !== 'exam' && S.run) saveRun(true);
    stopBell();
  }
  resumeClock = null; hiddenAt = null;
});
export function runClock(step, interval = 250) {
  if (S.tick) clearInterval(S.tick);
  const tick = force => {
    if (S.tick !== timer || document.body.dataset.view !== 'exam') return;
    step();
    if (force || !S.run?.queue[S.run.i]?.brk) saveRun(force);
  };
  const timer = S.tick = setInterval(() => tick(false), interval);
  // 본령 전이나 쉬는 시간부터 화면이 숨겨져 있어도 실제 시험 구간만 셉니다.
  const s = examSess();
  if (s && hiddenAt != null) s.awayAt ??= hiddenAt;
  resumeClock = () => tick(true);
  tick(true);
}
function wake() {
  if (document.visibilityState === 'hidden') return;
  resumeClock?.(); hiddenAt = null;
  const s = examSess();
  if (s?.awayAt != null) { awayBack(s); saveRun(true); }
  if (s && !S.run.muted && (S.run.noise || S.run.cfg.voice !== 'off')) ac();
}
document.addEventListener('visibilitychange', () => {
  const s = examSess();
  if (document.visibilityState === 'hidden') {
    if (!S.tick) return;
    hiddenAt ??= Date.now();
    if (s) s.awayAt ??= hiddenAt;
    saveRun(true);
    return;
  }
  wake();
});
window.addEventListener('pageshow', e => { if (e.persisted) wake(); });
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing) return;
  if (document.body.dataset.view !== 'exam' || e.target.matches?.('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.dlg')) return;
  if (/^[lLㅣ]$/.test(e.key) && !e.repeat) { e.preventDefault(); $('#lap')?.click(); }
  else if (e.key === '?' && !e.repeat) { e.preventDefault(); showKeys(); }
});
export const EXAM_KEYS = [['1 ~ 5', '객관식 마킹 후 다음 문항으로'], ['↓ · Enter', '다음 문항 (단답형 Enter는 자리 선택, 버튼에서는 Enter로 선택)'], ['0 ~ 9 · ←→', '단답형 숫자 마킹·자리 이동(↑↓로 자리 안 숫자 이동)'], ['↑', '이전 문항'], ['Backspace · Delete', '현재 문항 마킹 지우기 · 숫자 칸에서는 그 자리만 지우기'], ['0 (객관식)', '객관식 마킹 지우기'], ['N', '다음 빈 문항으로 이동'], ['L', '여기까지 (구간 시간)'], ['?', '이 단축키 표 열기']];
export function showKeys() {
  if (document.querySelector('.dlg,.examtop.watch-only')) return;
  const previous = document.activeElement;
  const d = document.createElement('div'); d.className = 'dlg';
  d.innerHTML = `<div class="dlgbox keysheet" role="dialog" aria-modal="true" aria-labelledby="keysh"><h3 id="keysh">시험 중 단축키</h3><dl class="keys">${EXAM_KEYS.map(([k, t]) => `<dt><kbd>${k}</kbd></dt><dd>${t}</dd>`).join('')}</dl><small class="muted">입력 칸에 글을 쓰는 중에는 단축키가 동작하지 않습니다</small><div class="dlgact"><button class="btn pri" data-a="1">닫기</button></div></div>`;
  // Tab 순환과 Esc는 공통 대화상자가 처리합니다. 닫은 뒤 원래 문항으로 돌아갑니다.
  d.cancel = () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  const close = () => { d.remove(); d.cancel(); };
  d.onclick = e => { if (e.target.closest('[data-a]') || e.target === d) close(); };
  d.onkeydown = e => {
    if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) close();
  };
  document.body.append(d); $('[data-a="1"]', d).focus();
}
export const EVENTS = [
  { msg: '감독관이 답안지에 서명합니다. 계속 풀어 주세요.', visit: true },
  { msg: '옆자리에서 기침 소리가 이어집니다', snd: ['cough'] },
  { msg: '뒷자리에서 의자 끄는 소리가 납니다', snd: ['chair'] },
  { msg: '앞자리에서 시험지를 크게 넘기는 소리가 납니다', snd: ['paper'] },
  { msg: '감독관이 교실 앞을 가로질러 지나갑니다', snd: ['steps'] },
];
let eventT = 0;
export function suddenEvent(sess, loud) {
  if (S.run?.cfg?.events !== 'on' || S.run.queue[S.run.i] !== sess) return;
  // 첫 돌발 상황은 감독관 확인으로 고정하고, 같은 교시에 두 번 서명하지 않습니다.
  const ev = sess.events || sess.said?.proctor ? EVENTS[1 + Math.floor(Math.random() * (EVENTS.length - 1))] : EVENTS[0];
  sess.events++;
  const b = $('#banner');
  if (b) {
    b.textContent = ev.msg; b.hidden = false; b.classList.add('event'); clearTimeout(eventT);
    if (ev.visit) {
      // 예전 돌발 횟수와 구분하고, 직후 복귀해도 서명과 효과음을 반복하지 않습니다.
      (sess.said ??= {}).proctor = 1;
      saveRun(true);
      showVisit(b);
    }
    eventT = setTimeout(() => { if (b.classList.contains('event')) { b.hidden = true; b.classList.remove('event'); } }, ev.visit ? visitSeconds * 1000 : 5000);
  }
  if (!loud || !S.run?.noise) return;
  if (ev.visit) {
    const { steps = 0, pencil = 0 } = S.run.noise;
    playVisit(steps * 2, pencil * 2, signStart)?.catch(() => {});
    return;
  }
  // 무작위 소리가 나기를 기다리면 4초 안에 아무 소리도 나지 않을 수 있습니다.
  for (const n of ev.snd) {
    const v = S.run.noise[n];
    if (v > 0) previewSound(n, Math.min(1, v * 2 + .25)).catch(() => {});
  }
}
export function finishSession() {
  const sess = S.run?.queue[S.run.i];
  // 본령 전에는 제출할 수 없지만 준비 타이머는 계속 흘러야 합니다.
  if (!sess || sess.brk || S.run.done.includes(sess) || !isCurrent() ||
      !Number.isFinite(sess.t0) || Date.now() < sess.t0) return;
  clearInterval(S.tick); S.tick = null; stopBell(); stopNoise(); closeDlg();
  awayBack(sess, true);
  settleTapes(sess, Math.min(Date.now(), sess.t0 + sess.spec.min * 60000), true);
  // 인적사항 연습을 시작한 학생에게만 빠진 칸을 알려 줘요. 선택과목이 어긋난 것은 늘 알려요
  if (S.run.mode === 'suneung' && S.run.cfg.omr !== 'paper') sess.identityIncomplete = practicedIdentity(sess) ? candidateIssues(sess).map(x => x.text) : [];
  // 쉬는 시간 화면이 저장되기 전에 앱이 닫혀도 실제 제출 시각을 되살립니다.
  const finished = Date.now();
  if(!validDay(sess.examDay))sess.examDay=ymd(new Date(sess.t0));
  sess.endedAt = Math.min(finished, sess.t0 + sess.spec.min * 60000);
  sess.used = Math.min(sess.spec.min * 60, Math.max(0, (finished - sess.t0) / 1000));
  if (sess.tr) sess.transfer = sess.tx ? Math.round(Math.max(0, sess.used - Math.max(0, sess.tx - sess.t0) / 1000)) : null;
  S.run.done.push(sess); S.run.i++; saveRun(true);
  if (S.run.queue.slice(S.run.i).some(x => !x.brk)) exam(); else go('score');
}

// 지난 교시와 그 앞 쉬는 시간을 순서에서 빼요. 남겨 두면 되살릴 때 채점 목록과 순서가 어긋나요.
export function skipPast(start) {
  const q = S.run.queue;
  let i = S.run.i, n = 0, resume;
  for (;;) {
    const gone = q[i], end = start + gone.spec.min * 60000;
    q.splice(i, 1); n++;
    if (q[i - 1]?.brk) q.splice(--i, 1);
    const item = q[i]?.brk ? q[i] : null, next = q.slice(i).find(x => !x.brk);
    if (!next) { i = q.length; break; }
    // 쉬는 시간의 끝과 다음 본령은 원래 시간표대로 이어 가요
    const times = item ? breakTimes({ ...S.run, queue: [{ t0: start, spec: gone.spec }, item], i: 1 }, item, next) : null;
    start = next.at ?? times?.nextStart ?? end;
    if (start + next.spec.min * 60000 > Date.now()) { resume = start; break; }
    if (item) i++;
  }
  S.run.i = i;
  const skipped = `시간이 지난 ${n}개 교시는 건너뛰었습니다.`;
  if (i < q.length) { saveRun(true); exam(resume); toast(skipped); return; }
  clearInterval(S.tick); S.tick = null; silence(); stopNoise(); closeDlg();
  const graded = S.run.done.length > 0;
  if (!graded) S.run = null;
  saveRun(true);
  // 화면을 그리는 중에 다른 화면으로 가면 주소가 되돌아가서, 다 그린 뒤에 옮겨요.
  // 안내는 이동 후 표시해야 이전 시험 시계와 함께 사라지지 않습니다.
  queueMicrotask(() => { go(graded ? 'score' : 'setup'); toast(graded ? skipped : '시험 시간이 모두 지나 시험을 마쳤습니다.'); });
}
