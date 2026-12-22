// 수능 타종, 방송, 첫 장 넘김을 같은 오디오 시계에서 시작합니다.
// 시험을 떠나거나 미리듣기를 바꾸면 불러오는 중인 녹음과 예약한 소리도 함께 취소합니다.
import { ac, duckNoise, openingPages, stopOpening, stopPreview, warmPages } from './noise.js';
import { roomIR } from './noise-synth.js';
import { clipUrl, hush, speak } from './broadcast.js';
import { hasRecording, installed, prepareRecordings, recordingBytes, recordingFor } from './exam-recordings.js';

let current, speaker;
export function silence() {
  const old = current;
  current = null;
  if (old) {
    old.abort.abort();
    for (const src of old.sources) { try { src.stop(); } catch {} }
    old.done();
  }
  stopOpening();
  duckNoise(false);
  hush();
}

// 정면 스피커의 대역과 첫 반사음, 짧은 교실 잔향. 성우의 속도와 음높이는 그대로 둡니다.
function loudspeaker(ctx) {
  if (speaker) return speaker;
  const filter = (type, hz) => {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = hz; f.Q.value = .65;
    return f;
  };
  const input = filter('highpass', 165), air = filter('lowpass', 6650);
  const output = ctx.createGain(), tail = ctx.createGain(), echo = ctx.createGain();
  output.gain.value = .63; tail.gain.value = .23; echo.gain.value = .12;
  const wall = ctx.createDelay(.1), verb = ctx.createConvolver();
  wall.delayTime.value = .036; verb.buffer = roomIR(ctx, .64);
  input.connect(air); air.connect(output);
  air.connect(wall); wall.connect(echo); echo.connect(output);
  air.connect(verb); verb.connect(tail); tail.connect(output);
  output.connect(ctx.destination);
  return speaker = input;
}

function emit(job, buffer, { offset = 0, until, at = 0 } = {}) {
  if (job !== current) return;
  const { ctx, sources } = job;
  const src = ctx.createBufferSource(), env = ctx.createGain();
  const dur = Math.min(until || buffer.duration, buffer.duration) - offset;
  const t = ctx.currentTime + at;
  src.buffer = buffer;
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(1, t + .015);
  env.gain.setValueAtTime(1, t + dur - .04);
  env.gain.linearRampToValueAtTime(0, t + dur);
  src.connect(env); env.connect(loudspeaker(ctx));
  sources.add(src);
  return new Promise(resolve => {
    src.onended = () => { src.disconnect(); env.disconnect(); sources.delete(src); resolve(); };
    src.start(t, offset, dur);
  });
}

// 원본이 없을 때도 긴 본령과 예비령·준비령·종료령의 서로 다른 간격을 유지합니다.
const signals = {
  pre: Array.from({ length: 4 }, (_, i) => [[2.62 * i, 1.3], [2.62 * i + 1.74, .42]]).flat(),
  ready: Array.from({ length: 4 }, (_, i) => [[2 * i, .4], [2 * i + .6, .4]]).flat(),
  start: [[0, 3.42]],
  end: Array.from({ length: 8 }, (_, i) => [i * .63, .4]),
  warn: [[0, .24], [.46, .24]],
};
function signal(ctx, entry) {
  if (!entry.bell) return null;
  const seq = signals[entry.id] || signals[entry.bell];
  const rate = ctx.sampleRate, [t, d] = seq.at(-1);
  const buf = ctx.createBuffer(1, Math.ceil((t + d + .05) * rate), rate);
  const out = buf.getChannelData(0);
  for (const [at, dur] of seq) {
    for (let i = 0; i < dur * rate; i++) {
      const s = i / rate, phase = 2 * Math.PI * 523.25 * s;
      const edge = Math.min(1, s / .022, (dur - s) / .038);
      const wave = .37 * Math.sin(phase) + Math.sin(phase * 2) + .42 * Math.sin(phase * 3)
        + .29 * Math.sin(phase * 4) + .17 * Math.sin(phase * 5);
      out[Math.floor(at * rate) + i] = wave * edge * .103;
    }
  }
  return buf;
}

async function builtIn(job, entry, voice) {
  const { ctx, abort } = job;
  const chime = signal(ctx, entry);
  const ringing = chime && emit(job, chime);
  if (voice === 'bell') return ringing;
  const text = entry.audioText || entry.text;
  const url = clipUrl(text);
  const due = ctx.currentTime + (chime ? chime.duration + .52 : 0);
  // 로컬 녹음이 없는 경우에도 타종이 끝나기 전에 안내를 준비합니다.
  const timer = setTimeout(() => abort.abort(), 5000);
  try {
    if (url) {
      const res = await fetch(url, { signal: abort.signal });
      if (res.ok) {
        const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
        const until = { start: 3.36, end: 3.68, w10: 2.1, ready: 3.4, pre: 3.6 }[entry.id];
        // 영어 듣기와 과목별 별도 대본은 문장 중간이 잘리지 않게 합니다.
        return await emit(job, buffer, { at: Math.max(0, due - ctx.currentTime), until: url.includes('/common-') ? until : undefined });
      }
    }
  } catch {} finally { clearTimeout(timer); }
  if (job === current) return new Promise(onend => speak(text, { delay: Math.max(0, due - ctx.currentTime) * 1000, onend }));
}

async function run(job, key, entry, voice, paper) {
  const { ctx } = job;
  if (!ctx) {
    if (voice === 'on') await new Promise(onend => speak(entry.audioText || entry.text, { onend }));
    return;
  }
  const first = entry.id === 'start' && key !== 'eng' && paper > 0;
  if (first) warmPages();
  if (voice !== 'off') await prepareRecordings();
  if (current !== job) return;
  const track = recordingFor(key, entry.id);
  const real = hasRecording(track);
  // 설치한 한 세트 안에서는 원본에 없는 보조 안내를 다른 목소리로 읽지 않습니다.
  if (!real && key !== 'naesin' && installed(key === 'lang2' ? 36922 : 36921)) voice = 'off';
  if (voice === 'bell' && !entry.bell) voice = 'off';
  let buffer;
  if (real && voice !== 'off' && (voice !== 'bell' || track.bellEnd)) {
    try {
      const bytes = await recordingBytes(track);
      if (bytes) buffer = await ctx.decodeAudioData(bytes);
    } catch { voice = 'bell'; }
    if (current !== job) return;
  }
  if (first || voice !== 'off') duckNoise(true);
  const pages = first && openingPages(paper);
  let announcement;
  if (voice !== 'off') {
    if (buffer) {
      // 타종과 음성이 한 파일입니다. 파일 앞 무음만 덜어내고 종을 겹쳐 울리지 않습니다.
      const offset = ({ pre: .52, ready: .57, start: .62, end: .72 })[entry.id] || .4;
      announcement = emit(job, buffer, { offset, until: voice === 'bell' ? track.bellEnd : track.until });
    } else announcement = builtIn(job, entry, voice);
  }
  await Promise.all([pages, announcement]);
}

export function announce(key, entry, { voice = 'on', paper = 0 } = {}) {
  silence(); stopPreview();
  const ctx = ac();
  let done;
  const finished = new Promise(resolve => { done = resolve; });
  const job = current = { ctx, sources: new Set(), abort: new AbortController(), done };
  run(job, key, entry, voice, paper).catch(() => {}).finally(() => {
    if (current === job) { current = null; duckNoise(false); }
    done();
  });
  return finished;
}
