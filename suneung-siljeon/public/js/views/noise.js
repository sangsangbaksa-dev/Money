import { go, onNavigate } from '../core/router.js';
import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { head, toast } from '../core/ui.js';
import { $, $$, app, esc, fmt, hm } from '../core/util.js';
import { focusDays, isObj, otherTimer, newTimerId } from '../domain/model.js';
import { bell, meterLevel, stopNoise } from '../lib/noise.js';
import { mountBroadcast } from '../services/broadcast-panel.js';
import { keepAwake } from '../services/device.js';
import { glyph, mountMixer, savedMix, selectButton } from '../services/noise-mixer.js';
import { nzStart } from '../services/sound.js';
import { STUDY_SUBS, finishStudyTimer, tabTitle } from './study.js';
import {accountGuard} from '../lib/account-task.js';

// ───────── 시험장 소리 · 집중 타이머 ─────────
// 진행 중인 집중 타이머는 store 'focus' = { start, end, min, ramp, sub } (다른 화면에 다녀와도 이어져요)
export const focusRun = () => { const f = store.get('focus', null); return isObj(f) && Number.isFinite(+f.end) && Number.isFinite(+f.start) ? f : null; };
export const rampStep = f => Math.min(5, 1 + Math.floor(((Date.now() - f.start) / Math.max(1, f.end - f.start)) * 5));
export function endFocus(done, { quiet = false } = {}) {
  const f = focusRun(); if (!f) return 0;
  const t1 = Math.min(Date.now(), f.pendingEnd || f.end), days = focusDays(f, t1), sec = Object.values(days).reduce((a,b)=>a+b,0);
  if (S.fTick) { clearInterval(S.fTick); S.fTick = null; }
  if (!finishStudyTimer('focus', f.sub || '기타', days)) {
    store.set('focus', { ...f, pendingEnd: t1 });
    if (document.body.dataset.view === 'noise') { stopNoise(); keepAwake(false); }
    if (!quiet) toast('집중 시간을 아직 저장하지 못했습니다. 저장 공간을 확보한 뒤 다시 기록해 주세요.');
    return null;
  }
  if (done && !quiet) bell('end');
  if (document.body.dataset.view === 'noise') { stopNoise(); keepAwake(false); }
  if (!quiet) toast(Math.round(sec * 1000) < 30000 ? '30초보다 짧아 기록하지 않았습니다.' : done ? `${f.min}분 집중 끝 · 순공 ${hm(sec)} 기록했습니다.` : `순공 ${hm(sec)} 기록했습니다.`);
  return sec;
}
// 다른 화면에 있는 동안 시간이 다 됐으면 끝난 것으로 기록해요
// 화면을 옮길 때: 집중 타이머 화면이 아니면 화면 꺼짐 방지를 끄고, 끝난 집중 타이머를 기록해요
onNavigate(v => { if (v !== 'noise') disposeStudio?.(); if (v !== 'exam' && !(v === 'noise' && focusRun())) keepAwake(false); focusCheck(v); });
// 시험 화면으로 들어가거나 나올 때는 지난 집중 타이머 종소리를 울리지 않아요(기록만)
export function focusCheck(v) { const f = focusRun(); const quiet = ['exam', 'score'].includes(v) || ['exam', 'score'].includes(document.body.dataset.view); if (f && !f.pendingEnd && Date.now() >= f.end) endFocus(!quiet, { quiet }); }

// 다른 화면에 오래 머물러도 집중이 끝난 실제 시간에 기록하고, 시험 중에는 종소리를 섞지 않습니다.
setInterval(() => { if (document.body.dataset.view !== 'noise') focusCheck(document.body.dataset.view); }, 3000);

// 이 화면만 쓰는 아이콘. 재생 중에는 재생 아이콘을 정지 아이콘으로 바꿉니다.
// 창가에 놓인 시험지와 1교시 본령 시각을 가리키는 벽시계
const classroom = `<svg class="ss-classroom" viewBox="0 0 246 164" fill="none" aria-hidden="true">
  <defs>
    <linearGradient id="ss-sky" x2="0" y2="1"><stop stop-color="#82b5ff"/><stop offset="1" stop-color="#e0f2ff"/></linearGradient>
    <linearGradient id="ss-light"><stop stop-color="#9acfff" stop-opacity="0"/><stop offset="1" stop-color="#9acfff" stop-opacity=".32"/></linearGradient>
    <pattern id="ss-answers" width="7" height="6" patternUnits="userSpaceOnUse"><ellipse cx="3" cy="3" rx="1.5" ry="2" stroke="#7395d9" stroke-width=".7"/></pattern>
  </defs>
  <path fill="url(#ss-light)" d="M150 0H246V126H0z"/>
  <rect x="157" y="-4" width="102" height="92" fill="url(#ss-sky)"/>
  <path fill="#eff8ff" d="M164 31q7-7 14-4 6-12 18-2 7-2 12 6zM219 15q4-5 9-4 4-7 13-3l6 7z"/>
  <path fill="#8cafe7" d="M155 87V62h14V51h17v20h14V59h18V44h24v24h5v19z"/>
  <path fill="#6896da" d="M155 70q10-12 20-2 12-3 16 9 10-5 20 3 3-12 13-13 9-12 22-5v27h-91z"/>
  <path stroke="#5282d4" stroke-width="6" d="M157 0v88h90M211 0v88M157 38h90"/>
  <path stroke="#b2d3ff" stroke-width="2" d="M161 0v85h86M215 0v85M161 41h86"/>
  <path stroke="#88b3f2" stroke-width="4" d="M151 90h95"/>
  <circle cx="96" cy="49" r="25" fill="#102858" opacity=".36"/>
  <circle cx="99" cy="46" r="24" fill="#e1edff" stroke="#162e67" stroke-width="4"/>
  <circle cx="99" cy="46" r="19" stroke="#788fbf" stroke-width="2" stroke-dasharray="1 8.95"/>
  <path d="M89 48l10-2-14 8" stroke="#182f66" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path fill="#3155ae" d="M58 103h188v61H17z"/>
  <path fill="#648de3" d="M65 103h181v7H58z"/>
  <path fill="url(#ss-light)" d="M138 103h108v61H38z"/>
  <g transform="translate(94 104) skewX(-29) rotate(4)">
    <path d="M0 3h91v45H0z" fill="#244481" opacity=".5"/>
    <path d="M2 2h88v43H2z" fill="#afcaff"/>
    <path d="M0 0h90v43H0z" fill="#f2f7ff"/>
    <path d="M8 6h73v3H8z" fill="#7a9fe5"/>
    <path d="M7 12h33v25H7zM49 12h33v25H49z" fill="url(#ss-answers)"/>
    <path d="M17 13v4m7 2v4m-14 2v4m21 2v4m28-22v4m14 2v4" stroke="#263f70" stroke-width="3"/>
  </g>
  <path d="m158 154 58-38" stroke="#3153a6" stroke-width="8" stroke-linecap="round"/>
  <path d="m163 151 52-35" stroke="#ffca85" stroke-width="6" stroke-linecap="round"/>
  <path d="m156 156 6-8 4 5z" fill="#edf4ff"/><path d="m211 119 6-4" stroke="#203e78" stroke-width="6"/>
</svg>`;

function focusPanel(fc, f) {
  return `<section class="card focusc" aria-label="집중 타이머">
    <div class="ss-player">
      ${classroom}
      <div class="ring ss-clock"><span id="fstate">${f ? esc(f.sub) + (f.pendingEnd ? ' · 저장 대기' : ' · 집중 중') : '집중 타이머'}</span>
        <strong id="ftime" role="timer">${fmt(fc.min * 60)}</strong>
        <svg viewBox="0 0 120 4" aria-hidden="true"><path d="M2 2h116"/><path d="M2 2h116" id="frp" pathLength="100"/></svg>
      </div>
      <div class="ss-actions">
        <button class="btn" id="ftog">${glyph(f ? 'stop' : 'play')}${f?.pendingEnd ? '다시 기록' : f ? '종료 후 기록' : '집중 시작'}</button>
        <button class="btn" id="tog" aria-pressed="false"><span class="ss-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span>주변음 켜기</span></button>
      </div>
    </div>
    <div class="ss-options">
      <div class="seg" id="fmin" role="group" aria-label="집중 시간">${[25, 50, 80, 100].map(m => `<button data-fm="${m}">${m}분</button>`).join('')}</div>
      <div id="fsub" role="group" aria-label="과목">${STUDY_SUBS.map(x => `<button class="chipb" data-fs="${x}">${x}</button>`).join('')}</div>
      <label class="switch ss-ramp"><span>소음 빈도 자동 조절<small>집중 시간 동안 1단계에서 5단계까지</small></span>
        <input type="checkbox" role="switch" id="framp" ${(f || fc).ramp ? 'checked' : ''} ${f ? 'disabled' : ''}></label>
      <p>${glyph('bell')}종료령이 울리면 순공 시간에 더해집니다.</p>
    </div>
  </section>`;
}

// 직전 다섯 번의 실제 출력값을 재생 버튼 옆에 표시합니다.
function monitor() {
  const bars = $$('.ss-meter i'), recent = bars.map(() => 0);
  let frame, last = 0;
  const draw = now => {
    if (!bars[0].isConnected) return;
    if (now - last > 90) {
      recent.shift(); recent.push(Math.min(1, Math.sqrt(meterLevel() * 8)));
      bars.forEach((b, i) => b.style.transform = `scaleY(${.22 + recent[i] * .78})`);
      last = now;
    }
    frame = requestAnimationFrame(draw);
  };
  return running => {
    cancelAnimationFrame(frame);
    if (running && !matchMedia('(prefers-reduced-motion: reduce)').matches) frame = requestAnimationFrame(draw);
    else bars.forEach(b => b.style.removeProperty('transform'));
  };
}

let disposeStudio;
export function noise() {
  // 다른 기기의 기록을 받아 같은 화면을 다시 그릴 때, 켜 둔 주변음과 버튼 표시가 어긋나지 않게 이어 갑니다.
  const kept = disposeStudio?.();
  const lv = savedMix();
  const fc = { min: 50, ramp: false, sub: '기타', ...store.get('focusCfg', {}) };
  if (![25, 50, 80, 100].includes(fc.min)) fc.min = 50;
  const f=focusRun(),ramp=!!f?.ramp&&!f?.pendingEnd,current=accountGuard(),snapshot=JSON.stringify(f);
  app.innerHTML = head('시험장 소리') + `<div class="ss-studio">
    <div class="ss-left">${focusPanel(fc, f)}<div id="studio-broadcast"></div></div>
    <section class="card ss-mixer" aria-label="시험장 소리 설정"></section>
  </div>`;
  let on = false;
  const save = () => store.set('noiseLv', lv);
  const { stopSample, showRate } = mountMixer($('.ss-mixer'), {
    lv, active: () => on, ramp, save,
    use: () => {
      save();
      store.set('cfg', { ...store.get('cfg', {}), noise: 'custom', nstep: '' });
      go('setup');
    },
  });
  const release = mountBroadcast($('#studio-broadcast'), { levels: () => lv });
  const tog = $('#tog'), watch = monitor(), slider = $('#mv');
  if (ramp) showRate(rampStep(f));
  disposeStudio = () => {
    watch(false); stopSample(); release?.(); disposeStudio = null;
    return on && !f; // 집중 타이머의 소리는 타이머가 켜고 끕니다.
  };
  const setOn = v => {
    stopSample(); on = v;
    if (on) nzStart({ ...lv, step: ramp ? rampStep(f) : lv.step }); else stopNoise();
    tog.lastElementChild.textContent = on ? '주변음 끄기' : '주변음 켜기';
    tog.setAttribute('aria-pressed', String(on));
    watch(on);
  };
  // 공부 타이머와 함께 켠 소리는 '공부하는 동안 시험장 소리 켜기' 설정과 같이 바꿉니다. 여기서 끈 소리가 돌아올 때마다 다시 켜지지 않습니다.
  const studying = !(f && !f.pendingEnd) && store.get('studyNoise', false) && store.get('studyRun', null)?.paused === false;
  tog.onclick = () => { setOn(!on); if (studying) store.set('studyNoise', on); };

  // 시간·과목 선택과 집중 기록
  const choose = (selector, key, value) => {
    const buttons = $$(selector);
    const paint = () => buttons.forEach(b => selectButton(b, value(b) === (f || fc)[key]));
    for (const b of buttons) {
      b.disabled = !!f;
      b.onclick = () => {
        fc[key] = value(b); store.set('focusCfg', fc); paint();
        $('#ftime').textContent = fmt(fc.min * 60);
      };
    }
    paint();
  };
  choose('[data-fm]', 'min', b => +b.dataset.fm);
  choose('[data-fs]', 'sub', b => b.dataset.fs);
  $('#framp').onchange = e => { fc.ramp = e.target.checked; store.set('focusCfg', fc); };
  $('#ftog').onclick = () => {
    if(!current()||document.body.dataset.view!=='noise')return;
    if(JSON.stringify(focusRun())!==snapshot){noise();toast('다른 화면에서 집중 타이머가 바뀌었습니다. 현재 타이머를 확인해 주세요.');return;}
    if (f) { endFocus(false); return noise(); }
    if (store.get('studyRun', null)) return toast('공부 탭의 타이머가 실행 중입니다. 먼저 저장해 주세요.');
    const busy = otherTimer('noise'); if (busy) return toast(busy);
    const start = Date.now();
    store.set('focus', { sid:newTimerId(),start, end: start + fc.min * 60000, min: fc.min, ramp: !!fc.ramp, sub: fc.sub });
    bell('start'); noise();
  };
  if (f && !f.pendingEnd) { setOn(true); keepAwake(true); }
  else if (studying || kept) setOn(true);
  else stopNoise();
  const upd = () => {
    const x = focusRun(); if (!$('#ftime')) return;
    if (!x) { tabTitle(''); $('#ftime').textContent = fmt(fc.min * 60); $('#frp').style.strokeDashoffset = 100; return; }
    if (x.pendingEnd) { $('#ftime').textContent = fmt((x.pendingEnd - x.start) / 1000); tabTitle(''); return; }
    const left = (x.end - Date.now()) / 1000, tot = (x.end - x.start) / 1000;
    $('#ftime').textContent = fmt(left); tabTitle(left > 0 ? $('#ftime').textContent : ''); $('#frp').style.strokeDashoffset = Math.max(0, 100 * left / tot);
    if (ramp && +slider.value !== rampStep(x)) showRate(rampStep(x));
    if (left <= 0) { endFocus(true); noise(); }
  };
  if (S.fTick) clearInterval(S.fTick);
  S.fTick = f && !f.pendingEnd ? setInterval(upd, 500) : null; upd();
}
