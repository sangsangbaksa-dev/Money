import { NOISE_PRESETS, stepGain, stepRate, SUNEUNG_DAY28, SUBJECTS28 } from '../js/domain/data.js';
import { ac, DEFAULT_MASTER, setFreq, setMaster, startNoise, stopNoise, previewSound, stopPreview } from '../js/lib/noise.js';
import { publicPage } from './public-page.js';
import { initTrial, today, shareTrial } from './trial.js?v=154';
import { subjects } from './trial-view.js?v=154';
import { drawTrial, saveTrialImage } from './trial-image.js?v=154';
import { playTrialAudio, stopTrialAudio } from './trial-audio.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const arrow = '<svg class="arr" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12h16M13 5l7 7-7 7"/></svg>';

// 앱의 시험 설정과 같은 시간표. 5교시는 선택이므로 정규 일과에서 따로 표시합니다.
const fifth = SUBJECTS28.lang2;
$('#periods').innerHTML = [...SUNEUNG_DAY28.filter(x => x.key), { key: 'lang2', ...fifth }].map(({ key, start, end }) => {
  const subject = SUBJECTS28[key];
  return `<a href="./?practice=${key}#setup" data-app>
    <span>${subject.period}교시</span><b>${subject.name}</b>
    <time>${start} – ${end}</time><small>${subject.q}문항 · ${subject.min}분</small>${arrow}
  </a>`;
}).join('');
// 실제 점수나 사용자 기록에 접근하지 않는 교정 예시. 칸을 바꿀 때 초점은 그대로 둡니다.
const sheet = $('#crows'), correct = [2, 3, 4, 5, 2], answers = [2, 4, 4, 1, 2];
const marks = [...answers];
const tick = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 5 5L20 6"/></svg>';
sheet.innerHTML = correct.map((k, i) => `<div class="marks" role="group" aria-label="${i + 11}번 문항 시험지 답 ${k}번">
  <span>${i + 11}</span><b>${k}</b>
  <div class="options">${[1, 2, 3, 4, 5].map(n => `<button data-row="${i}" data-value="${n}" type="button" aria-label="${n} · ${i + 11}번 문항 마킹"><i>${n}</i></button>`).join('')}</div>
  <span class="judge"></span></div>`).join('');
function showMarks() {
  let missed = 0;
  [...sheet.children].forEach((row, i) => {
    const different = marks[i] !== correct[i];
    if (different) missed++;
    row.classList.toggle('miss', different);
    row.querySelector('.judge').innerHTML = different ? '다름' : `${tick}<span class="sr">일치</span>`;
    for (const b of row.querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.dataset.value === marks[i]));
  });
  $('.check-title h3').textContent = missed === 2 ? '다른 두 칸을 고쳐 보세요' : missed ? '다른 칸을 고쳐 보세요' : '다섯 칸 점검 완료';
  $('#feedback').textContent = missed ? `시험지와 다른 답 ${missed}개` : '5칸 모두 정확합니다.';
  $('#feedback').classList.toggle('done', !missed);
  const face = $('#check-face'), pose = missed ? 'think-128' : 'happy-256';
  if (!face.src.endsWith(pose + '.webp?v=154')) face.src = 'img/mascot/' + pose + '.webp?v=154';
  $('#next-trial').hidden = !!missed;
}
sheet.addEventListener('click', e => {
  const btn = e.target.closest('[data-value]');
  if (!btn) return;
  marks[+btn.dataset.row] = +btn.dataset.value;
  showMarks();
});
$('#reset').onclick = () => { marks.splice(0, marks.length, ...answers); showMarks(); };
showMarks();

// 초대장을 연 시점의 한국 날짜를 고정합니다. 자정이 지나도 두 사람이 같은 세트로 시작합니다.
function prepareInvite() {
  const ticket = $('#together'), select = $('#set-subject'), qr = $('#set-qr');
  const start = $('#set-start'), copy = $('#set-copy'), field = $('#set-url'), note = $('#set-message');
  const seed = today(), date = $('#set-date');
  date.dateTime = `${seed.slice(0, 4)}-${seed.slice(4, 6)}-${seed.slice(6)}`;
  date.textContent = `${+seed.slice(4, 6)}월 ${+seed.slice(6)}일 세트`;
  for (const key of subjects) {
    select.add(new Option(SUBJECTS28[key].name, key));
  }
  const change = () => {
    const subject = select.value;
    $('label[for="set-subject"]').textContent = `초대할 세트 · ${SUBJECTS28[subject].period}교시`;
    const url = new URL('intro.html', location.href);
    url.search = new URLSearchParams({ set: seed, subject });
    url.hash = 'trial';
    field.value = start.href = url.href;
    const customInvite = $('#custom-invite');
    if (customInvite) customInvite.href = 'invite.html?subject=' + subject;
    field.hidden = true;
    note.textContent = '';
    try {
      drawTrial(qr.getContext('2d'), 0, 0, 8, seed, subject);
    } catch {
      // 그리기를 제한한 브라우저에서도 링크 초대와 직접 연습은 가능합니다.
      ticket.querySelector('.meet-ticket').classList.add('no-code');
    }
  };
  select.addEventListener('change', change);
  const share = $('#set-share');
  share.hidden = typeof navigator.share !== 'function';
  // 글꼴을 기다려야 하면 저장이 끝난 뒤 결과를 안내합니다. 두 번 누름의 두 번째는 버립니다.
  $('#set-save').addEventListener('click', async e => {
    if (e.detail > 1) return;
    const url = start.href;
    let ok = true;
    try {
      const job = saveTrialImage(select.value, seed, null, $('.meet-top img'), $('.meet-buddy'));
      if (typeof job?.then === 'function') {
        note.textContent = '이미지를 준비하고 있습니다.';
        ok = (await job) !== false;
      }
    } catch { ok = false; }
    if (url === start.href) note.textContent = ok ? '초대장 다운로드를 요청했습니다.' : '저장할 수 없습니다. 초대 링크를 복사해 주세요.';
  });
  for (const button of [copy, share]) button.addEventListener('click', async () => {
    const url = start.href;
    try {
      if (button === share) await shareTrial(url);
      else await navigator.clipboard.writeText(url);
      if (url !== start.href) return;
      field.hidden = true;
      note.textContent = button === share ? '' : `${SUBJECTS28[select.value].name} 초대 링크를 복사했습니다.`;
    } catch (err) {
      if (url !== start.href || (button === share && err?.name === 'AbortError')) return;
      if (button === share) {
        note.textContent = '공유 메뉴를 열 수 없습니다. 링크 복사를 이용하세요.';
        return;
      }
      note.textContent = '아래 링크를 선택해 복사하세요.';
      field.hidden = false;
      field.focus();
      field.select();
    }
  });
  change();
  ticket.hidden = false;
}
prepareInvite();

// 첫 화면은 1교시 준비 방송과 본령을 짧게 잇습니다. 고사실 소음은 실전과 같은 빈도·음량을 씁니다.
const listen = $('#listen'), scene = $('#scene'), ambient = $('#ambient'), note = $('#ambient-status');
const defaultScene = scene.textContent, initialNote = note.textContent;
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
  listen.setAttribute('aria-pressed', 'false');
  scene.textContent = defaultScene;
  ambient.setAttribute('aria-pressed', 'false');
  ambient.textContent = '주변 소리 듣기';
  note.textContent = initialNote;
  queueMicrotask(update);
}
listen.onclick = () => {
  if (playing === 'preview') return stopSound();
  stopSound();
  playing = 'preview';
  const id = ++run;
  listen.setAttribute('aria-pressed', 'true');
  scene.textContent = '1교시 준비 방송';
  const finish = err => {
    if (run !== id) return;
    stopSound();
    if (err) scene.textContent = '소리를 다시 시도하세요';
  };
  // 바탕음은 방송 사이에도 낮게 이어지며 체험이나 다른 화면으로 넘어가면 함께 꺼집니다.
  previewSound('hum', .55, 20).catch(() => {});
  playTrialAudio('kor', true, err => {
    if (run !== id) return;
    if (err) return finish(err);
    scene.textContent = '본령과 책장 넘김';
    playTrialAudio('kor', false, finish);
  });
  stopAt = setTimeout(() => finish(true), 21000);
};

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
    for (const e of entries) if (!e.isIntersecting && e.target === (playing === 'preview' ? listen : ambient)) stopSound();
  });
  observer.observe(listen);
  observer.observe(ambient);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopSound(); });
window.addEventListener('pagehide', stopSound);
const update = publicPage(() => !!playing || !!$('#ss-trial[open]'));
initTrial({ stopSound });
$('#ss-trial')?.addEventListener('close', update);
