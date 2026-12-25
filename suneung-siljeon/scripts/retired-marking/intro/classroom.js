import { publicPage } from '../../../public/intro/public-page.js';
import { playTrialAudio, stopTrialAudio } from '../../../public/intro/trial-audio.js';
import { ac } from '../../../public/js/lib/noise.js';
import { signal } from '../../../public/js/lib/practice-voice.js';
import { drawCode } from '../../../public/intro/qr.js';
import { keepAwake } from '../../../public/js/services/device.js';

const $ = s => document.querySelector(s);
const sound = $('#sound'), preview = $('#preview'), expand = $('#expand'), clock = $('#clock');
const cancel = $('#cancel'), show = $('#show'), count = $('#count'), bar = $('.bar div');
const route = $('.code').getAttribute('href');
let running = false, listening = false, enabled = true, endBell, started, wall, interval, confirmAt = 0, back = 'ready', noticeTimer, ringJob = 0;
const update = publicPage(() => running || listening || !!endBell);

// 첫 세트는 인쇄용 intro/30s-omr.pdf의 시험지 답입니다. 휴대폰은 같은 과목의 새 세트로 연결합니다.
[3, 5, 2, 1, 2, 4, 5, 4, 3, 1].forEach((v, i) => {
  const row = document.createElement('li');
  row.innerHTML = `<small>${i + 1}번</small><b>${v}</b>`;
  $('#key').append(row);
});
drawCode($('#qr').getContext('2d'), 0, 0, 16, route);

function notice(text, quiet = false) {
  clearTimeout(noticeTimer);
  $('#notice').classList.toggle('sr', quiet);
  $('#notice').textContent = text;
  if (text) noticeTimer = setTimeout(() => { $('#notice').textContent = ''; }, 3200);
}
function stop() {
  ringJob++;
  stopTrialAudio();
  listening = false;
  preview.textContent = '준비 방송 듣기';
  preview.setAttribute('aria-pressed', 'false');
  if (endBell) {
    endBell.onended = null;
    endBell.stop();
    endBell.disconnect();
    endBell = null;
  }
  queueMicrotask(update);
}
function scene(id) {
  stop();
  notice('');
  $('#manual').hidden = true;
  document.body.dataset.phase = id;
  // 타이머와 대조표, QR은 교실 화면에 띄워 두므로 첫 화면이 아닐 때는 화면이 꺼지지 않게 합니다.
  keepAwake(id !== 'ready');
  for (const panel of document.querySelectorAll('main > section')) panel.hidden = id !== panel.id;
  $('#' + id + ' :is(h1,h2)').focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function setSound(on) {
  enabled = on;
  sound.setAttribute('aria-pressed', String(on));
  sound.querySelector('span').textContent = on ? '소리 켜짐' : '무음';
  // 무음이 되며 비활성화될 버튼에 포커스가 있으면 소리 버튼으로 옮겨 키보드 위치를 잃지 않게 합니다.
  if (!on && document.activeElement === preview) sound.focus();
  preview.disabled = !on;
  if (!on) stop();
}
sound.onclick = () => {
  setSound(!enabled);
  if (enabled && running) {
    try { ac(); } catch {}
    notice('종료음부터 재생합니다.');
  }
};
preview.onclick = () => {
  if (listening) return stop();
  if (!enabled || running) return;
  preview.setAttribute('aria-pressed', 'true');
  preview.textContent = '듣기 중지';
  listening = true;
  playTrialAudio('kor', true, (text, silent) => {
    stop();
    if (silent) setSound(false);
    if (text) notice(text);
  });
};

// 종료 때는 실전 타종 중 두 번만 재생합니다. 오래 숨겨 뒀던 탭에서 뒤늦게 울리지 않게 합니다.
// iOS처럼 소리가 잠시 멈춰 있으면 잠깐 깨워 보고, 그사이 화면을 떠나거나 소리를 끄면 울리지 않습니다.
async function ringEnd() {
  const job = ringJob;
  try {
    const ctx = ac();
    if (!ctx) return true;
    if (ctx.state !== 'running') {
      await Promise.race([ctx.resume?.()?.catch?.(() => {}), new Promise(r => setTimeout(r, 800))]);
      if (job !== ringJob) return true;
      if (ctx.state !== 'running') return false;
    }
    const output = ctx.createGain(), src = ctx.createBufferSource();
    output.gain.value = .58;
    src.buffer = signal(ctx, { id: 'end', bell: 'end' });
    src.connect(output);
    output.connect(ctx.destination);
    src.onended = () => {
      src.disconnect();
      output.disconnect();
      if (endBell === src) endBell = null;
      update();
    };
    endBell = src;
    src.start(0, 0, 1.19);
    return true;
  } catch { return job !== ringJob; }
}
function resetCancel() {
  confirmAt = 0;
  cancel.textContent = '처음으로';
}
function tick() {
  if (!running) return;
  // 절전 중에 멈추는 성능 시계와 시스템 시간 중 더 많이 지난 쪽을 택합니다.
  const elapsed = Math.max(performance.now() - started, Date.now() - wall);
  const left = Math.max(0, 30000 - elapsed);
  const display = '00:' + String(Math.ceil(left / 1000)).padStart(2, '0');
  if (display !== count.textContent) count.textContent = display;
  bar.style.transform = 'scaleX(' + left / 30000 + ')';
  clock.classList.toggle('urgent', left <= 5000);
  if (confirmAt && elapsed > confirmAt) resetCancel();
  if (left) return;
  clearInterval(interval);
  running = false;
  resetCancel();
  stop();
  $('#clock h2').textContent = '이제 펜을 내려놓으세요';
  show.hidden = false;
  notice('30초가 지났습니다. 이제 펜을 내려놓으세요.', true);
  // 종료음 재생이 실패하면 종료 안내와 실패 알림을 한 번에 보여 줍니다.
  if (enabled && !document.hidden && elapsed < 30750) ringEnd().then(ok => {
    if (!ok) notice('30초가 지났습니다. 종료음을 재생할 수 없습니다.');
  });
}
$('#begin').onclick = () => {
  if (running) return;
  $('#clock h2').textContent = '답을 옮기세요';
  scene('clock');
  show.hidden = true;
  running = true;
  started = performance.now();
  wall = Date.now();
  tick();
  interval = setInterval(tick, 80);
  if (enabled) playTrialAudio('kor', false, (text, silent) => {
    if (silent) setSound(false);
    if (text && running) notice(text);
  });
};
// 키를 누르고 있는 동안 생기는 반복 Enter를 두 번째 확인으로 세지 않습니다.
cancel.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.repeat) e.preventDefault();
});
cancel.onclick = () => {
  if (running && !confirmAt) {
    confirmAt = Math.max(performance.now() - started, Date.now() - wall) + 3500;
    cancel.textContent = '한 번 더 누르면 중단';
    return;
  }
  clearInterval(interval);
  running = false;
  resetCancel();
  scene('ready');
};
show.onclick = () => scene('review');
for (const b of document.querySelectorAll('[data-join]')) b.onclick = () => {
  back = document.body.dataset.phase;
  scene('join');
};
for (const b of document.querySelectorAll('[data-back]')) b.onclick = () => {
  scene(document.body.dataset.phase === 'join' ? back : 'ready');
};
$('#copy').onclick = async () => {
  const link = new URL(route, 'https://suneungsiljeon.vercel.app/').href;
  try {
    await navigator.clipboard.writeText(link);
    notice('국어 세트 참여 링크를 복사했습니다.');
  } catch {
    if (document.body.dataset.phase !== 'join') return;
    const input = $('#manual');
    input.hidden = false;
    input.value = link;
    input.focus();
    input.select();
    notice('선택된 주소를 복사해 주세요.');
  }
};
if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
  expand.hidden = false;
  expand.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { notice('이 브라우저에서는 전체 화면을 사용할 수 없습니다.'); }
  };
  document.addEventListener('fullscreenchange', () => {
    expand.querySelector('span').textContent = document.fullscreenElement ? '화면 줄이기' : '전체 화면';
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
  tick();
});
window.addEventListener('pagehide', stop);
window.addEventListener('pageshow', tick);
