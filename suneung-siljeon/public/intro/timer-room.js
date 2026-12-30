// 비회원 시계에서는 공개 녹음만 들려 줍니다. 시험과 미리 듣기가 소리를 공유하지 않습니다.
import { NOISE_PRESETS, stepRate, stepGain } from '../js/domain/data.js';
import { ac, startNoise, stopNoise, setMaster, setFreq, openingPages } from '../js/lib/noise.js';

const el = id => document.getElementById(id);
// 탭에 예전 HTML이 남아 있어도 시계와 종은 계속 쓸 수 있어야 합니다.
export const hasRoom = ['room','room-toggle','room-preview','room-status'].every(id => el(id));
let playing, timeout;

export const roomActive = () => !!playing;
export function stopRoom(message = '') {
  if (!hasRoom) return;
  clearTimeout(timeout);
  if (playing) stopNoise();
  const ended = playing?.onEnd;
  playing = null;
  el('room-preview').textContent = '미리 듣기';
  el('room-preview').setAttribute('aria-label', '시험장 소리 미리 듣기');
  el('room-preview').setAttribute('aria-pressed', 'false');
  el('room-toggle').checked = false;
  el('room-status').textContent = message;
  if (ended) queueMicrotask(ended);
}

export function playRoom({ preview = false, open = false, onEnd } = {}) {
  stopRoom();
  if (!hasRoom || document.hidden) return;
  const job = playing = { onEnd };
  const fail = () => {
    if (playing === job) stopRoom('시험장 소리를 불러올 수 없습니다. 연결과 기기 소리를 확인하세요.');
  };
  try {
    const context = ac();
    if (!context || context.state === 'closed') return fail();
    const mix = NOISE_PRESETS.normal;
    setFreq(stepRate(mix.step));
    setMaster(stepGain());
    startNoise(mix).then(ok => {
      if (!ok) fail();
    }, fail);
    if (open || preview) openingPages(mix.paper);
    if (preview) {
      el('room-preview').textContent = '듣기 중지';
      el('room-preview').setAttribute('aria-label', '시험장 소리 듣기 중지');
      el('room-preview').setAttribute('aria-pressed', 'true');
      timeout = setTimeout(() => { if (playing === job) stopRoom(); }, 6000);
    } else el('room-toggle').checked = true;
  } catch { fail(); }
}

export function checkRoom() {
  if (playing && !document.hidden && ac()?.state !== 'running')
    stopRoom('시험장 소리가 멈췄습니다. 다시 켜려면 시험장 소리를 선택하세요.');
}
