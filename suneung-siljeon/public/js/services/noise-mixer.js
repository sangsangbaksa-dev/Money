import { onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { $, $$, app } from '../core/util.js';
import { NOISE_LABELS, NOISE_PRESETS, stepGain } from '../domain/data.js';
import { silence } from '../lib/exam-audio.js';
import { previewSound, setLevel, setMaster, stopNoise, stopPreview } from '../lib/noise.js';
import { examLevels, nzFreq, nzStart } from './sound.js';

// 집중 타이머와 시험 설정이 같은 음량·빈도·미리듣기를 씁니다.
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
export const glyph = key => `<svg class="ic ss-${key}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;

const tracks = Object.entries(NOISE_LABELS);
function mixPanel(use) {
  return `
    <div class="ss-frequency">
    <div class="ss-bar"><h2>소음 빈도</h2><b id="mvb"></b></div>
    <div class="seg" role="group" aria-label="소음 빈도 선택">${Object.entries(NOISE_PRESETS).map(([k, p]) => `<button type="button" data-p="${k}">${p.name}</button>`).join('')}</div>
    <div class="ss-rate"><input type="range" min="1" max="5" step="1" id="mv" aria-label="소음 빈도 1~5단계, 높을수록 자주">
      <div aria-hidden="true"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div></div>
    </div><div class="ss-levels">
    <div class="ss-bar"><h2>소리별 음량</h2><button type="button" id="ss-reset" aria-label="기본값 · 소리별 음량 복원">${glyph('reset')}기본값</button></div>
    ${tracks.map(([k, l]) => `<div class="slider">
      <label for="ss-${k}">${glyph(k)}${k === 'paper' ? '시험지 넘김' : l}</label>
      <input type="range" min="0" max="1" step=".05" data-n="${k}" id="ss-${k}" aria-label="${l} 음량">
      <span aria-hidden="true"></span>
      <button type="button" class="iconbtn sm" data-t="${k}" aria-label="${l} 들어보기">${glyph('play')}</button>
    </div>`).join('')}
    </div>
    ${use ? `<button type="button" id="ss-exam">내 소리로 시험 보기${glyph('arrow')}</button>` : ''}`;
}

// 폭이 좁은 화면에서도 손잡이 위치와 숫자가 동시에 보이도록 맞춥니다.
function paintRange(input, value, label) {
  input.value = value;
  input.setAttribute('aria-valuetext', label);
  input.style.setProperty('--filled', 100 * (value - input.min) / (input.max - input.min) + '%');
}
export function selectButton(b, active) {
  b.classList.toggle('on', active);
  b.setAttribute('aria-pressed', String(active));
}

export function savedMix() {
  const saved = store.get('noiseLv', {}), lv = { ...NOISE_PRESETS.normal }; delete lv.name;
  for (const [k] of tracks) if (Number.isFinite(saved?.[k])) lv[k] = Math.min(1, Math.max(0, saved[k]));
  if (+saved?.step >= 1 && +saved.step <= 5) lv.step = Math.round(+saved.step);
  return lv;
}

export function mountMixer(root, { lv, active, ramp = false, save, use }) {
  root.innerHTML = mixPanel(!!use);
  const slider = $('#mv', root), reset = $('#ss-reset', root), inputs = $$('[data-n]', root);
  const presets = $$('[data-p]', root);
  if (use) $('#ss-exam', root).onclick = use;

  let preview;
  const stopSample = () => {
    if (!preview) return;
    const { btn, label } = preview;
    preview = null; stopPreview();
    btn.innerHTML = glyph('play'); btn.classList.remove('ss-playing');
    btn.setAttribute('aria-label', label);
  };
  const showRate = step => {
    const label = step + '단계';
    paintRange(slider, step, label); slider.disabled = ramp;
    $('#mvb', root).textContent = (ramp ? '자동 · ' : '') + label;
    presets.forEach(b => {
      selectButton(b, NOISE_PRESETS[b.dataset.p].step === step); b.disabled = ramp;
    });
    if (active()) nzFreq(step);
  };
  const setRate = step => { lv.step = step; showRate(step); save?.(); };
  slider.oninput = () => setRate(+slider.value);
  presets.forEach(b => b.onclick = () => setRate(NOISE_PRESETS[b.dataset.p].step));
  showRate(lv.step);

  function paintVolume(input) {
    const k = input.dataset.n, label = Math.round(lv[k] * 100) + '%';
    paintRange(input, lv[k], label);
    input.nextElementSibling.textContent = label;
    const row = input.closest('.slider'), silent = lv[k] === 0;
    row.classList.toggle('ss-silent', silent);
    $('button', row).disabled = silent;
    reset.disabled = tracks.every(([n]) => lv[n] === NOISE_PRESETS.normal[n]);
    if (active()) setLevel(k, lv[k]);
  }
  for (const input of inputs) {
    paintVolume(input);
    input.oninput = () => {
      if (preview?.btn.dataset.t === input.dataset.n) stopSample();
      lv[input.dataset.n] = +input.value; paintVolume(input); save?.();
    };
  }
  reset.onclick = () => {
    stopSample();
    // 복원하면 이 버튼이 비활성화되어 포커스가 문서 처음으로 튑니다. 키보드 사용자를 첫 음량 슬라이더로 옮깁니다.
    const focused = document.activeElement === reset;
    for (const [k] of tracks) lv[k] = NOISE_PRESETS.normal[k];
    inputs.forEach(paintVolume);
    if (focused && reset.disabled) inputs[0]?.focus();
    // 첫 장 넘김 미리듣기의 사용 가능 여부도 함께 갱신합니다.
    $('#ss-paper', root).dispatchEvent(new Event('input', { bubbles: true }));
  };
  for (const btn of $$('[data-t]', root)) btn.onclick = async () => {
    const same = preview?.btn === btn;
    stopSample(); if (same) return;
    const current = preview = { btn, label: btn.getAttribute('aria-label') };
    btn.innerHTML = glyph('stop'); btn.classList.add('ss-playing');
    btn.setAttribute('aria-label', NOISE_LABELS[btn.dataset.t] + ' 미리듣기 정지');
    try {
      silence(); setMaster(stepGain());
      const played = await previewSound(btn.dataset.t, lv[btn.dataset.t]);
      if (played === false && preview === current) toast('녹음을 불러오지 못했습니다. 연결 또는 소리 설정을 확인해 주세요.');
    } catch { if (preview === current) toast('소리를 재생할 수 없습니다.'); }
    finally { if (preview === current) stopSample(); }
  };
  return { showRate, stopSample };
}

// 설정을 나가지 않고 조절합니다. 취소하거나 뒤로 가면 임시로 바꾼 값은 버립니다.
let dismiss;
onNavigate(() => dismiss?.());

export function openExamMixer(form) {
  dismiss?.(); silence();
  const { noise, nstep } = form.elements;
  const lv = NOISE_PRESETS[noise.value] ? examLevels({ noise: noise.value }) : savedMix();
  if (!nstep.disabled && +nstep.value) lv.step = +nstep.value;
  const sheet = document.createElement('dialog');
  sheet.className = 'ss-sheet';
  sheet.setAttribute('aria-labelledby', 'ss-title');
  sheet.innerHTML = `
    <header><h2 id="ss-title">주변 소리 조절</h2><button id="ss-listen" aria-pressed="false">${glyph('play')}함께 듣기</button></header>
    <section class="ss-mixer" aria-label="소음 빈도와 음량"></section>
    <footer><button class="btn" id="ss-cancel">취소</button><button class="btn pri" id="ss-apply">시험에 적용</button></footer>`;
  app.append(sheet);
  let listening = false;
  const ui = mountMixer($('.ss-mixer', sheet), { lv, active: () => listening });
  const listen = $('#ss-listen', sheet);
  // 공부 탭에서 실행 중인 소리가 있으면 그대로 유지합니다.
  listen.hidden = store.get('studyNoise', false) && store.get('studyRun', null)?.paused === false;
  listen.onclick = () => {
    ui.stopSample();
    listening = !listening;
    if (listening) nzStart(lv); else stopNoise();
    listen.setAttribute('aria-pressed', String(listening));
    listen.innerHTML = listening ? glyph('stop') + '듣기 중지' : glyph('play') + '함께 듣기';
  };
  const close = dismiss = () => {
    ui.stopSample(); if (listening) stopNoise();
    sheet.close(); sheet.remove(); dismiss = null;
  };
  sheet.oncancel = e => { e.preventDefault(); close(); };
  $('#ss-cancel', sheet).onclick = close;
  $('#ss-apply', sheet).onclick = () => {
    close();
    store.set('noiseLv', lv);
    store.set('cfg', { ...store.get('cfg', {}), noise: 'custom', nstep: '' });
    noise.value = 'custom'; nstep.value = '';
    noise.dispatchEvent(new Event('change', { bubbles: true }));
  };
  sheet.showModal();
}
