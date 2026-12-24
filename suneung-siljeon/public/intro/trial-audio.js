// 체험은 공개된 연습 음원만 씁니다. 사용자 계정·가져온 방송·저장한 음량에 접근하지 않습니다.
import { ac, openingPages, stopOpening, warmPages } from '../js/lib/noise.js';
import { roomIR } from '../js/lib/noise-synth.js';
import { practiceURL, signal } from '../js/lib/practice-voice.js';

const cue = id => ({ id, bell: id, integrated: true });
let active;

// 시험 방송과 같은 대역의 교실 스피커를 거쳐 재생합니다. 시작할 때마다 예약된 소리까지 함께 끊을 수 있습니다.
function speaker(ctx) {
  const front = ctx.createBiquadFilter(), air = ctx.createBiquadFilter();
  front.type = 'highpass'; front.frequency.value = 165; front.Q.value = .65;
  air.type = 'lowpass'; air.frequency.value = 6650; air.Q.value = .65;
  const output = ctx.createGain(), tail = ctx.createGain(), room = ctx.createConvolver();
  const wall = ctx.createDelay(.1), echo = ctx.createGain();
  output.gain.value = .61; tail.gain.value = .24; room.buffer = roomIR(ctx, .64);
  wall.delayTime.value = .036; echo.gain.value = .115;
  front.connect(air); air.connect(output);
  air.connect(wall); wall.connect(echo); echo.connect(output);
  air.connect(room); room.connect(tail); tail.connect(output);
  output.connect(ctx.destination);
  return { front, output };
}

export function stopTrialAudio() {
  stopOpening();
  if (!active) return;
  const job = active;
  active = null;
  clearTimeout(job.timer);
  job.request.abort();
  job.output.disconnect();
  for (const source of job.sources) {
    source.onended = null;
    try { source.stop(); } catch {}
    source.disconnect();
  }
}

function play(job, buffer, when, done) {
  const source = job.ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(job.front);
  source.onended = () => {
    source.disconnect();
    job.sources.delete(source);
    if (active === job) done?.();
  };
  job.sources.add(source);
  source.start(when);
}

// 시작 버튼을 누른 순간 타종과 22석의 첫 장을 함께 열고, 타종 뒤의 여백에 맞춰 음성을 이어 붙입니다.
// 미리 듣기는 준비 안내만 재생합니다. 음원을 기다리느라 30초 도전이 늦어지지 않습니다.
export async function playTrialAudio(subject, preview, onEnd) {
  stopTrialAudio();
  let job, due = 0;
  const finish = text => {
    if (active !== job) return;
    stopTrialAudio();
    onEnd(text);
  };
  try {
    const ctx = ac();
    if (!ctx) return onEnd('이 기기에서는 무음으로 진행합니다.', true);
    job = { ctx, ...speaker(ctx), sources: new Set(), request: new AbortController() };
    active = job;
    const entry = cue(preview ? 'ready' : 'start');
    if (preview) warmPages();
    else {
      const ring = signal(ctx, entry);
      const now = ctx.currentTime;
      play(job, ring, now);
      openingPages(.42)?.catch(() => {});
      due = now + ring.duration + .81;
    }
    job.timer = setTimeout(() => job.request.abort(), preview ? 6000 : 5000);
    const response = await fetch(practiceURL(subject, entry), { signal: job.request.signal });
    if (!response.ok) throw new Error('audio');
    const clip = await ctx.decodeAudioData(await response.arrayBuffer());
    if (active !== job) return;
    clearTimeout(job.timer);
    if (job.request.signal.aborted || (!preview && ctx.currentTime > due + .72)) throw new Error('late');
    const at = Math.max(ctx.currentTime, due);
    // 브라우저가 재생을 차단해 종료 이벤트가 오지 않아도 미리 듣기 버튼을 되돌립니다.
    job.timer = setTimeout(() => finish('소리를 재생할 수 없습니다.'), (at - ctx.currentTime + clip.duration + 2) * 1000);
    play(job, clip, at, () => {
      clearTimeout(job.timer);
      job.timer = setTimeout(() => finish(''), 360);
    });
  } catch {
    if (!job) return onEnd('이 기기에서는 무음으로 진행합니다.', true);
    if (active !== job) return;
    clearTimeout(job.timer);
    if (preview) return finish('준비 방송을 불러오지 못했습니다.');
    // 파일이 없어도 본령과 책장 소리가 끝날 때까지 소개 페이지의 정지 처리를 미룹니다.
    job.timer = setTimeout(() => finish('음성 안내 없이 진행합니다.'), Math.max(0, due - job.ctx.currentTime) * 1000);
  }
}
