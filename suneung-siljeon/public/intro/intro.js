import { NOISE_PRESETS, stepGain, stepRate, SUBJECTS28 } from '../js/domain/data.js';
import { ac, DEFAULT_MASTER, setFreq, setMaster, startNoise, stopNoise, previewSound, stopPreview } from '../js/lib/noise.js';
import { mountRetryDemo } from './retry-demo.js';
import { publicPage } from './public-page.js';
import { initStage } from './stage.js';
import { sampleSheet } from '../js/views/consult-paper.js';
import { initToday, periods } from './today.js';
import { mascot3d } from '../js/widgets/mascot3d.js';
import { playTrialAudio, stopTrialAudio } from './trial-audio.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const arrow = '<svg class="arr" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12h16M13 5l7 7-7 7"/></svg>';

mountRetryDemo($('#after .review-days'));
$('#periods').innerHTML = periods.map(({ key, start, end }) => {
  const subject = SUBJECTS28[key];
  return `<a href="./?practice=${key}#setup" data-app>
    <span>${subject.period}교시</span><b>${subject.name}</b>
    <time>${start} – ${end}</time><small>${subject.q}문항 · ${subject.min}분</small>${arrow}
  </a>`;
}).join('');
$('.subject-list').innerHTML = periods.map(({ key }) => {
  const { name, min, q } = SUBJECTS28[key];
  return `<a href="./?practice=${key}#setup" data-app><b>${name}</b><small>${q}문항 · ${min}분</small></a>`;
}).join('');
initToday();
initStage($('#stage'));
// 듣기 단추는 1교시 준비 방송과 본령을 짧게 잇습니다. 고사실 소음은 실전과 같은 빈도·음량을 씁니다.
const listen = $('#listen'), scene = $('#scene'), ambient = $('#ambient'), note = $('#ambient-status');
const quick = $('#quick-listen'), status = $('#quick-status'), initialNote = note.textContent;
const previews = [[quick, status], [listen, scene]];
let source;
let playing = '', run = 0, stopAt = 0, preset = NOISE_PRESETS.normal;
$('#wave').innerHTML = Array.from({ length: 38 }, (_, i) => {
  const height = 4 + 6 * Math.sin(i * .37) ** 2 + 20 * Math.abs(Math.sin(i * .21) * Math.cos(i * 1.38));
  return `<i style="height:${height.toFixed(1)}px;animation-delay:-${(i * .13).toFixed(2)}s"></i>`;
}).join('');
function stopSound() {
  if (!playing) return;
  ++run;
  clearTimeout(stopAt);
  if (playing === 'preview') { stopTrialAudio(); stopPreview(); }
  else { stopNoise(); setMaster(DEFAULT_MASTER); }
  playing = '';
  if (source) {
    source.setAttribute('aria-pressed', 'false');
    quick.querySelector('span').textContent = '방송 듣기';
    source = null;
    for (const [, el] of previews) el.textContent = el.dataset.idle;
  }
  ambient.setAttribute('aria-pressed', 'false');
  ambient.textContent = '주변 소리 듣기';
  note.textContent = initialNote;
  queueMicrotask(update);
}
for (const [button, message] of previews) {
  message.dataset.idle = message.textContent;
  button.onclick = () => playBroadcast(button, message);
}
function playBroadcast(button, message) {
  if (source === button) return stopSound();
  stopSound();
  playing = 'preview';
  const id = ++run;
  source = button;
  button.setAttribute('aria-pressed', 'true');
  if (button === quick) quick.querySelector('span').textContent = '듣기 중지';
  message.textContent = '1교시 준비 방송';
  const finish = err => {
    if (run !== id) return;
    stopSound();
    if (err) message.textContent = '재생할 수 없습니다. 다시 눌러 주세요.';
  };
  // 바탕음은 방송 사이에도 낮게 이어지며 체험이나 다른 화면으로 넘어가면 함께 꺼집니다.
  previewSound('hum', .55, 20).catch(() => {});
  playTrialAudio('kor', true, err => {
    if (run !== id) return;
    if (err) return finish(err);
    message.textContent = '본령과 책장 넘김';
    playTrialAudio('kor', false, finish);
  });
  // 느린 연결의 음원 로딩 시간은 각 구간의 playTrialAudio에서 따로 제한합니다.
}

function roomDemo() {
  if (!ac()) { note.textContent = '이 브라우저에서는 소리를 재생할 수 없습니다.'; return; }
  playing = 'room';
  setFreq(stepRate(preset.step));
  startNoise(preset);
  setMaster(stepGain());
  previewSound('paper', .65).catch(() => {});
  ambient.setAttribute('aria-pressed', 'true');
  ambient.textContent = '듣기 중지';
  note.textContent = '주변 소리의 빈도만 달라집니다. 30초 뒤에 멈춥니다.';
  clearTimeout(stopAt);
  stopAt = setTimeout(stopSound, 30000);
}
for (const button of $$('#seg [data-level]')) button.onclick = () => {
  preset = NOISE_PRESETS[button.dataset.level];
  for (const other of $$('#seg [data-level]')) other.setAttribute('aria-pressed', String(other === button));
  if (playing === 'room') roomDemo();
};
ambient.onclick = () => {
  if (playing === 'room') return stopSound();
  stopSound();
  roomDemo();
};
$('#ambience').addEventListener('toggle', e => { if (playing === 'room' && !e.target.open) stopSound(); });
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const e of entries) if (!e.isIntersecting && e.target === (source || ambient)) stopSound();
  });
  for (const [button] of previews) observer.observe(button);
  observer.observe(ambient);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopSound(); });
window.addEventListener('pagehide', stopSound);
const consult = $('#consult');
const update = publicPage(() => !!playing);
// 예시는 같은 서식을 사용하며, 공개 소개에서는 개인 기록을 읽지 않습니다.
const sample = $('#consult-sample');
consult.addEventListener('toggle', () => {
  if (consult.open && !sample.firstChild) sample.innerHTML = sampleSheet();
});
// 공유한 주소와 브라우저 뒤로 가기에서도 선택한 안내 하나만 표시합니다.
const guides = $('#guides');
const links = $$('.guide-links a');
function showGuide(hash, scroll) {
  const target = document.getElementById(hash.slice(1));
  const panel = target?.closest('#guides > [id]');
  guides.hidden = !panel;
  for (const section of guides.children) {
    section.hidden = section !== panel && !(section.matches('.count') && panel?.id === 'day');
  }
  for (const link of links) {
    if (link.hash === '#' + panel?.id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  if (!panel) return;
  if (target.matches('details')) target.open = true;
  if (scroll) requestAnimationFrame(() => {
    if (location.hash === hash) (target === panel ? $('.guide-links') : target).scrollIntoView();
  });
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  if (guides.contains(document.getElementById(a.hash.slice(1)))) showGuide(a.hash, true);
});
window.addEventListener('hashchange', () => showGuide(location.hash, true));
showGuide(location.hash, true);
// 예전에 공유한 체험 주소는 현재 소개로 정규화합니다.
if (['#trial', '#check', '#together'].includes(location.hash)) { const url = new URL(location.href); url.hash = ''; url.searchParams.delete('set'); url.searchParams.delete('subject'); history.replaceState(history.state, '', url); }

// D-day 옆의 펭귄. 누르면 뛰고, 마우스를 따라 봅니다.
mascot3d(document.querySelector('.count-buddy'), { pose: 'wave' });
