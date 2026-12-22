import { go, onNavigate } from '../core/router.js';
import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { head, toast } from '../core/ui.js';
import { $, $$, app, esc, fmt, hm, ymd } from '../core/util.js';
import { NOISE_LABELS, NOISE_PRESETS } from '../domain/data.js';
import { isObj } from '../domain/model.js';
import { bell, meterLevel, previewSound, setLevel, stopNoise, stopPreview } from '../lib/noise.js';
import { mountBroadcast } from '../services/broadcast-panel.js';
import { keepAwake } from '../services/device.js';
import { nzFreq, nzStart } from '../services/sound.js';
import { STUDY_SUBS, addStudy, tabTitle } from './study.js';

// ───────── 시험장 소리 · 집중 타이머 ─────────
// 진행 중인 집중 타이머는 store 'focus' = { start, end, min, ramp, sub } (다른 화면에 다녀와도 이어져요)
export const focusRun = () => { const f = store.get('focus', null); return isObj(f) && Number.isFinite(+f.end) && Number.isFinite(+f.start) ? f : null; };
export const rampStep = f => Math.min(5, 1 + Math.floor(((Date.now() - f.start) / Math.max(1, f.end - f.start)) * 5));
export function endFocus(done) {
  const f = focusRun(); if (!f) return 0;
  const t1 = Math.min(Date.now(), f.end), sec = Math.max(0, (t1 - f.start) / 1000), d0 = ymd(new Date(f.start)), d1 = ymd(new Date(t1));
  store.set('focus', null); if (S.fTick) { clearInterval(S.fTick); S.fTick = null; }
  if (d0 === d1) addStudy(f.sub || '기타', sec, false, d0);
  else { const mid = new Date(t1); mid.setHours(0, 0, 0, 0); const before = Math.min(sec, Math.max(0, (mid - f.start) / 1000)); addStudy(f.sub || '기타', before, false, d0); addStudy(f.sub || '기타', sec - before, false, d1); }
  if (done) bell('end');
  if (document.body.dataset.view === 'noise') { stopNoise(); keepAwake(false); }
  toast(sec < 30 ? '30초보다 짧아 기록하지 않았습니다.' : done ? `${f.min}분 집중 끝 · 순공 ${hm(sec)} 기록했습니다.` : `순공 ${hm(sec)} 기록했습니다.`);
  return sec;
}
// 다른 화면에 있는 동안 시간이 다 됐으면 끝난 것으로 기록해요
// 화면을 옮길 때: 집중 타이머 화면이 아니면 화면 꺼짐 방지를 끄고, 끝난 집중 타이머를 기록해요
onNavigate(v => { if (v !== 'noise') disposeStudio?.(); if (v !== 'exam' && !(v === 'noise' && focusRun())) keepAwake(false); focusCheck(v); });
// 시험 화면으로 들어가거나 나올 때는 지난 집중 타이머 종소리를 울리지 않아요(기록만)
export function focusCheck(v) { const f = focusRun(); const quiet = ['exam', 'score'].includes(v) || ['exam', 'score'].includes(document.body.dataset.view); if (f && Date.now() >= f.end) endFocus(!quiet); }

// 이 화면만 쓰는 아이콘. 재생 중에는 재생 아이콘을 정지 아이콘으로 바꿉니다.
const paths = {
  hum: 'M3 8h11a3 3 0 1 0-3-3M3 12h16a2 2 0 1 0-2-2M5 16h8a3 3 0 1 1-3 3',
  paper: 'M5 3h9l5 5v13H5zM14 3v6h5M8.5 13h7m-7 4h5',
  pencil: 'm4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4M4 16l4 4',
  cough: 'M4 20v-4a7 7 0 1 1 10-9l2 4h-3v4h-3v5M18 8l2-2m-2 6h3m-3 4 2 2',
  chair: 'M5 13V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v8M4 13h16v3H4zM7 16l-1 5m11-5 1 5',
  steps: 'M4 13C1 8 4 3 7 3c3 0 3 6 2 9zM5 16l4-1 .5 2a2 2 0 0 1-4 1zM15 16c-2-5-1-10 2-10 3 0 5 6 3 11zM15 19l4 1a2 2 0 0 1-4-1z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  reset: 'M4 10a8 8 0 1 1 1 7M4 5v5h5',
  bell: 'M8 20a5 5 0 0 0 8 0m-7-16a7 7 0 0 0-4 6c0 4-1 5-2 7h18c-1-2-2-3-2-7a7 7 0 0 0-4-6 3 3 0 0 0-6 0',
  play: 'M7 5v14l12-7z', stop: 'M6 6h12v12H6z', arrow: 'M4 12h15m-6-6 6 6-6 6',
};
const glyph = key => `<svg class="ic ss-${key}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;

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
      <div class="ring ss-clock"><span id="fstate">${f ? esc(f.sub) + ' · 집중 중' : '집중 타이머'}</span>
        <strong id="ftime" role="timer">${fmt(fc.min * 60)}</strong>
        <svg viewBox="0 0 120 4" aria-hidden="true"><path d="M2 2h116"/><path d="M2 2h116" id="frp" pathLength="100"/></svg>
      </div>
      <div class="ss-actions">
        <button class="btn" id="ftog">${glyph(f ? 'stop' : 'play')}${f ? '그만하고 기록' : '집중 시작'}</button>
        <button class="btn" id="tog"><span class="ss-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span>소리 켜기</span></button>
      </div>
    </div>
    <div class="ss-options">
      <div class="seg" id="fmin" role="group" aria-label="집중 시간">${[25, 50, 80, 100].map(m => `<button data-fm="${m}">${m}분</button>`).join('')}</div>
      <div id="fsub" role="group" aria-label="과목">${STUDY_SUBS.map(x => `<button class="chipb" data-fs="${x}">${x}</button>`).join('')}</div>
      <label class="switch ss-ramp"><span>점점 잦아지게<small>집중 시간 동안 소음 빈도 1단계부터 5단계까지</small></span>
        <input type="checkbox" role="switch" id="framp" ${(f || fc).ramp ? 'checked' : ''} ${f ? 'disabled' : ''}></label>
      <p>${glyph('bell')}끝나면 종료령이 울리고 순공 시간에 더해집니다.</p>
    </div>
  </section>`;
}

const tracks = Object.entries(NOISE_LABELS);
function mixPanel() {
  return `<section class="card ss-mixer" aria-label="시험장 소리 설정">
    <div class="ss-bar"><h2>소음 빈도</h2><b id="mvb"></b></div>
    <div class="seg" role="group" aria-label="소음 빈도 선택">${Object.entries(NOISE_PRESETS).map(([k, p]) => `<button data-p="${k}">${p.name}</button>`).join('')}</div>
    <div class="ss-rate"><input type="range" min="1" max="5" step="1" id="mv" aria-label="소음 빈도 1~5단계, 높을수록 자주">
      <div aria-hidden="true"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div></div>
    <div class="ss-bar"><h2>소리별 음량</h2><button id="ss-reset" aria-label="음량 기본값으로 복원">${glyph('reset')}기본값</button></div>
    ${tracks.map(([k, l]) => `<div class="slider">
      <label for="ss-${k}">${glyph(k)}${k === 'paper' ? '시험지 넘김' : l}</label>
      <input type="range" min="0" max="1" step=".05" data-n="${k}" id="ss-${k}" aria-label="${l}">
      <span aria-hidden="true"></span>
      <button class="iconbtn sm" data-t="${k}" aria-label="${l} 들어보기">${glyph('play')}</button>
    </div>`).join('')}
    <button id="ss-exam">내 소리로 시험 보기${glyph('arrow')}</button>
  </section>`;
}

// 폭이 좁은 화면에서도 손잡이 위치와 숫자가 동시에 보이도록 맞춥니다.
function paintRange(input, value, label) {
  input.value = value;
  input.setAttribute('aria-valuetext', label);
  input.style.setProperty('--filled', 100 * (value - input.min) / (input.max - input.min) + '%');
}
function selectButton(b, active) {
  b.classList.toggle('on', active);
  b.setAttribute('aria-pressed', String(active));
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
  disposeStudio?.();
  const saved = store.get('noiseLv', {}), lv = { ...NOISE_PRESETS.normal }; delete lv.name;
  for (const [k] of tracks) if (Number.isFinite(saved?.[k])) lv[k] = Math.min(1, Math.max(0, saved[k]));
  if (+saved?.step >= 1 && +saved.step <= 5) lv.step = Math.round(+saved.step);
  const fc = { min: 50, ramp: false, sub: '기타', ...store.get('focusCfg', {}) };
  if (![25, 50, 80, 100].includes(fc.min)) fc.min = 50;
  const f = focusRun(), ramp = !!f?.ramp;
  app.innerHTML = head('시험장 소리') + `<div class="ss-studio">
    <div class="ss-left">${focusPanel(fc, f)}<div id="studio-broadcast"></div></div>${mixPanel()}
  </div>`;
  const release = mountBroadcast($('#studio-broadcast'), { levels: () => lv });
  const tog = $('#tog'), watch = monitor(), slider = $('#mv'), reset = $('#ss-reset');
  let on = false, preview = null;

  const stopSample = () => {
    if (!preview) return;
    const { btn, label } = preview;
    preview = null; stopPreview();
    btn.innerHTML = glyph('play'); btn.classList.remove('ss-playing');
    btn.setAttribute('aria-label', label);
  };
  disposeStudio = () => {
    watch(false); stopSample(); release?.(); disposeStudio = null;
  };
  const setOn = v => {
    stopSample(); on = v;
    if (on) nzStart({ ...lv, step: ramp ? rampStep(f) : lv.step }); else stopNoise();
    tog.lastElementChild.textContent = on ? '소리 끄기' : '소리 켜기';
    tog.setAttribute('aria-pressed', String(on));
    watch(on);
  };
  tog.onclick = () => setOn(!on);
  $('#ss-exam').onclick = () => {
    store.set('noiseLv', lv);
    store.set('cfg', { ...store.get('cfg', {}), noise: 'custom', nstep: '' });
    go('setup');
  };

  const showRate = step => {
    const label = step + '단계';
    paintRange(slider, step, label); slider.disabled = ramp;
    $('#mvb').textContent = (ramp ? '자동 · ' : '') + label;
    $$('[data-p]', $('.ss-mixer')).forEach(b => {
      selectButton(b, NOISE_PRESETS[b.dataset.p].step === step); b.disabled = ramp;
    });
    if (on) nzFreq(step);
  };
  const setRate = step => {
    lv.step = step; showRate(step); store.set('noiseLv', lv);
  };
  slider.oninput = () => setRate(+slider.value);
  $$('[data-p]', $('.ss-mixer')).forEach(b => b.onclick = () => setRate(NOISE_PRESETS[b.dataset.p].step));
  showRate(ramp ? rampStep(f) : lv.step);

  const inputs = $$('.ss-mixer [data-n]');
  const paintVolume = input => {
    const k = input.dataset.n, label = Math.round(lv[k] * 100) + '%';
    paintRange(input, lv[k], label);
    input.nextElementSibling.textContent = label;
    input.closest('.slider').classList.toggle('ss-silent', lv[k] === 0);
    reset.disabled = tracks.every(([n]) => lv[n] === NOISE_PRESETS.normal[n]);
    if (on) setLevel(k, lv[k]);
  };
  for (const input of inputs) {
    paintVolume(input);
    input.oninput = () => { lv[input.dataset.n] = +input.value; paintVolume(input); store.set('noiseLv', lv); };
  }
  reset.onclick = () => {
    for (const [k] of tracks) lv[k] = NOISE_PRESETS.normal[k];
    inputs.forEach(paintVolume); store.set('noiseLv', lv);
  };
  for (const btn of $$('.ss-mixer [data-t]')) btn.onclick = async () => {
    const same = preview?.btn === btn;
    stopSample(); if (same) return;
    const current = { btn, label: btn.getAttribute('aria-label') };
    preview = current;
    btn.innerHTML = glyph('stop'); btn.classList.add('ss-playing');
    btn.setAttribute('aria-label', NOISE_LABELS[btn.dataset.t] + ' 미리듣기 정지');
    try { await previewSound(btn.dataset.t); }
    catch { if (preview === current) toast('소리를 재생할 수 없습니다.'); }
    finally { if (preview === current) stopSample(); }
  };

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
    if (focusRun()) { endFocus(false); return noise(); }
    if (store.get('studyRun', null)) return toast('공부 탭의 타이머가 실행 중입니다. 먼저 저장해 주세요.');
    const start = Date.now();
    store.set('focus', { start, end: start + fc.min * 60000, min: fc.min, ramp: !!fc.ramp, sub: fc.sub });
    bell('start'); noise();
  };
  if (f) { setOn(true); keepAwake(true); }
  else if (store.get('studyNoise', false) && store.get('studyRun', null)?.paused === false) setOn(true);
  const upd = () => {
    const x = focusRun(); if (!$('#ftime')) return;
    if (!x) { tabTitle(''); $('#ftime').textContent = fmt(fc.min * 60); $('#frp').style.strokeDashoffset = 100; return; }
    const left = (x.end - Date.now()) / 1000, tot = (x.end - x.start) / 1000;
    $('#ftime').textContent = fmt(left); tabTitle(left > 0 ? $('#ftime').textContent : ''); $('#frp').style.strokeDashoffset = Math.max(0, 100 * left / tot);
    if (ramp && +slider.value !== rampStep(x)) showRate(rampStep(x));
    if (left <= 0) { endFocus(true); noise(); }
  };
  if (S.fTick) clearInterval(S.fTick);
  S.fTick = f ? setInterval(upd, 500) : null; upd();
}
