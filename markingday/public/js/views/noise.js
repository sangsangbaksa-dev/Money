import { onNavigate } from '../core/router.js';
import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { head, toast } from '../core/ui.js';
import { $, $$, app, esc, fmt, hm, ymd } from '../core/util.js';
import { NOISE_LABELS, NOISE_PRESETS } from '../domain/data.js';
import { isObj } from '../domain/model.js';
import { bell, previewSound, setLevel, stopNoise } from '../lib/noise.js';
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
onNavigate(v => { if (v !== 'noise') app.oninput = null; if (v !== 'exam' && !(v === 'noise' && focusRun())) keepAwake(false); focusCheck(v); });
// 시험 화면으로 들어가거나 나올 때는 지난 집중 타이머 종소리를 울리지 않아요(기록만)
export function focusCheck(v) { const f = focusRun(); const quiet = ['exam', 'score'].includes(v) || ['exam', 'score'].includes(document.body.dataset.view); if (f && Date.now() >= f.end) endFocus(!quiet); }
export function noise() {
  const lv = store.get('noiseLv', { ...NOISE_PRESETS.normal }); delete lv.name;
  const fc = { min: 50, ramp: false, sub: '기타', ...store.get('focusCfg', {}) };
  if (![25, 50, 80, 100].includes(fc.min)) fc.min = 50;
  const f = focusRun();
  let on = !!f;
  app.innerHTML = head('시험장 소리') + `
  <div class="card focusc">
    <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="rt"/><circle cx="60" cy="60" r="52" class="rp" id="frp" pathLength="100"/></svg>
      <div><strong id="ftime">${fmt((f ? f.end - Date.now() : fc.min * 60000) / 1000)}</strong><small id="fstate">${f ? `${esc(f.sub)} · 집중 중` : '집중 타이머'}</small></div></div>
    <div class="seg" id="fmin">${[25, 50, 80, 100].map(m => `<button class="${(f ? f.min : fc.min) === m ? 'on' : ''}" data-fm="${m}" ${f ? 'disabled' : ''}>${m}분</button>`).join('')}</div>
    <div class="chips center" id="fsub">${STUDY_SUBS.map(x => `<button class="chipb ${(f ? f.sub : fc.sub) === x ? 'on' : ''}" data-fs="${x}" ${f ? 'disabled' : ''}>${x}</button>`).join('')}</div>
    <label class="switch"><input type="checkbox" id="framp" ${(f ? f.ramp : fc.ramp) ? 'checked' : ''} ${f ? 'disabled' : ''}> 점점 잦아지게 · 소음 빈도 1단계에서 시작해 끝날 때 5단계까지</label>
    <button class="btn pri big" id="ftog">${f ? '그만하고 기록' : '집중 시작'}</button>
    <p class="muted center">끝나면 종료령이 울리고 순공 시간에 더해집니다.</p>
  </div>
  <div class="card">
    <div class="chips">${Object.entries(NOISE_PRESETS).map(([k, p]) => `<button class="chipb" data-p="${k}">${p.name}</button>`).join('')}</div>
    ${Object.entries(NOISE_LABELS).map(([k, l]) => `<div class="slider"><span>${l}</span><input type="range" min="0" max="1" step=".05" data-n="${k}" value="${Number.isFinite(+lv[k]) ? +lv[k] : 0}" aria-label="${l}"><button class="iconbtn sm" data-t="${k}" aria-label="${l} 들어보기">▶</button></div>`).join('')}
    <div class="slider"><span>소음 빈도 <b id="mvb">${lv.step || 3}단계</b></span><input type="range" min="1" max="5" step="1" id="mv" value="${lv.step || 3}" aria-label="소음 빈도 1~5단계, 높을수록 자주"><span></span></div>
    <button class="btn big" id="tog">${on ? '소리 끄기' : '소리 켜기'}</button>
    <p class="muted center">모든 소리는 앱이 즉석에서 만들어 내는 합성음입니다. 이어폰으로 들으면 방향과 거리가 더 잘 느껴집니다.</p>
  </div>`;
  const tog = $('#tog');
  const setOn = v => { on = v; on ? nzStart(lv) : stopNoise(); const r = on && focusRun(); if (r?.ramp) nzFreq(rampStep(r)); tog.textContent = on ? '소리 끄기' : '소리 켜기'; };
  tog.onclick = () => setOn(!on);
  app.oninput = e => { const n = e.target.dataset.n; if (n) { lv[n] = +e.target.value; setLevel(n, lv[n]); store.set('noiseLv', lv); } if (e.target.id === 'mv') { lv.step = +e.target.value; $('#mvb').textContent = lv.step + '단계'; const r = focusRun(); if (!r?.ramp) nzFreq(lv.step); store.set('noiseLv', lv); } };
  $$('[data-t]').forEach(b => b.onclick = () => previewSound(b.dataset.t));
  $$('[data-p]').forEach(b => b.onclick = () => { const p = { ...NOISE_PRESETS[b.dataset.p] }; delete p.name; store.set('noiseLv', p); app.oninput = null; stopNoise(); noise(); });
  // 집중 타이머
  $$('[data-fm]').forEach(b => b.onclick = () => { fc.min = +b.dataset.fm; store.set('focusCfg', fc); $$('[data-fm]').forEach(x => x.classList.toggle('on', x === b)); $('#ftime').textContent = fmt(fc.min * 60); });
  $$('[data-fs]').forEach(b => b.onclick = () => { fc.sub = b.dataset.fs; store.set('focusCfg', fc); $$('[data-fs]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#framp').onchange = e => { fc.ramp = e.target.checked; store.set('focusCfg', fc); };
  $('#ftog').onclick = () => {
    if (focusRun()) { endFocus(false); return noise(); }
    if (store.get('studyRun', null)) return toast('공부 탭의 타이머가 실행 중입니다. 먼저 저장해 주세요.');
    store.set('focus', { start: Date.now(), end: Date.now() + fc.min * 60000, min: fc.min, ramp: !!fc.ramp, sub: fc.sub });
    bell('start'); noise();
  };
  if (f) { // 진행 중: 소리를 켜고 화면을 켜 둬요
    setOn(true);
    if (f.ramp) nzFreq(rampStep(f));
    keepAwake(true);
  }
  const upd = () => {
    const x = focusRun(); if (!$('#ftime')) return;
    if (!x) { tabTitle(''); $('#ftime').textContent = fmt(fc.min * 60); $('#frp').style.strokeDashoffset = 100; return; }
    const left = (x.end - Date.now()) / 1000, tot = (x.end - x.start) / 1000;
    $('#ftime').textContent = fmt(left); tabTitle(left > 0 ? $('#ftime').textContent : ''); $('#frp').style.strokeDashoffset = Math.max(0, 100 * left / tot);
    if (x.ramp) { const st = rampStep(x); if (st !== upd.st) { upd.st = st; nzFreq(st); } $('#fstate').textContent = `${x.sub} · 소음 빈도 ${st}단계`; }
    if (left <= 0) { endFocus(true); noise(); }
  };
  if (S.fTick) clearInterval(S.fTick);
  S.fTick = f ? setInterval(upd, 500) : null; upd();
}
