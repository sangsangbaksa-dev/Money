// 수능 타종, 방송, 첫 장 넘김을 같은 오디오 시계에서 시작합니다.
// 시험을 떠나거나 미리듣기를 바꾸면 불러오는 중인 녹음과 예약한 소리도 함께 취소합니다.
import { ac, duckNoise, openingPages, stopOpening, stopPreview, warmPages } from './noise.js';
import { roomIR } from './noise-synth.js';
import { hush, setSpeechVolume, speak } from './broadcast.js';
import { adjustLevel, broadcastLevel, broadcastSource, originalAvailability, onRecordingsChange, prepareRecordings, recordingBytes, recordingDecodeRevision, playbackTrack } from './exam-recordings.js';
import { practiceURL, followURL, signal } from './practice-voice.js';

let current, speaker, originalOutput;
export function silence() {
  const old = current;
  current = null;
  if (old) {
    for (const src of old.sources) { try { src.stop(); } catch {} }
    old.done();
  }
  stopOpening();
  duckNoise(false);
  hush();
}

// 통화나 절전으로 오디오 시계만 멈춘 시간만큼 지연을 계산합니다.
// 화면이 꺼져 있어도 소리가 정상적으로 흐른 긴 안내는 계속 재생합니다.
function watchPlayback(job, finished) {
  const { ctx } = job;
  if (!ctx) return;
  const created = Date.now(), audioStart = ctx.currentTime;
  let watchdog;
  const check = () => {
    clearTimeout(watchdog);
    if (current !== job) return;
    const played = Math.round((ctx.currentTime - audioStart) * 1000);
    const stalled = Date.now() - created - played;
    if (stalled >= 5000) {
      silence();
      job.onFallback?.('기기 소리가 중단되어 이번 안내 재생을 끝냈습니다.');
      return;
    }
    // 브라우저가 계속 suspended/interrupted 상태에 머문다면 다음 statechange가
    // 오지 않습니다. 5초 이상 멎은 미리듣기·안내를 스스로 끝내고 다시 재생할 수 있게 합니다.
    // 상태는 running인데 시계만 멈추는 기기도 있어 재생이 끝날 때까지 계속 확인합니다.
    watchdog = setTimeout(check, ctx.state === 'running' ? 5000 : Math.max(50, Math.min(5000, 5000 - stalled)));
  };
  const visible = () => { if (document.visibilityState === 'visible') check(); };
  ctx.addEventListener?.('statechange', check);
  globalThis.document?.addEventListener('visibilitychange', visible, { capture: true });
  globalThis.window?.addEventListener?.('pageshow', check, { capture: true });
  check();
  finished.then(() => {
    clearTimeout(watchdog);
    ctx.removeEventListener?.('statechange', check);
    globalThis.document?.removeEventListener?.('visibilitychange', visible, { capture: true });
    globalThis.window?.removeEventListener?.('pageshow', check, { capture: true });
  });
}

// 정면 스피커의 대역과 첫 반사음, 짧은 교실 잔향. 성우의 속도와 음높이는 그대로 둡니다.
function loudspeaker(ctx) {
  if (speaker?.ctx === ctx) return speaker.input;
  const filter = (type, hz) => {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = hz; f.Q.value = .65;
    return f;
  };
  const input = filter('highpass', 165), air = filter('lowpass', 6650);
  const output = ctx.createGain(), tail = ctx.createGain(), echo = ctx.createGain();
  output.gain.value = strength() * .74; tail.gain.value = .24; echo.gain.value = .115;
  const wall = ctx.createDelay(.1), verb = ctx.createConvolver();
  wall.delayTime.value = .036; verb.buffer = roomIR(ctx, .64);
  input.connect(air); air.connect(output);
  air.connect(wall); wall.connect(echo); echo.connect(output);
  air.connect(verb); verb.connect(tail); tail.connect(output);
  output.connect(ctx.destination);
  speaker = { input, output, ctx };
  return input;
}

// 실제 녹음에는 교실 효과를 다시 덧씌우지 않습니다. 타종·음성 원래 파형에 음량만 적용합니다.
// 책장 넘김과 주변음이 함께 흐를 때도 최대 음량이 넘치지 않도록 작은 여유를 둡니다.
const ORIGINAL_HEADROOM = .86;
function originalBus(ctx) {
  if (originalOutput?.ctx === ctx) return originalOutput.gain;
  const gain = ctx.createGain(); gain.gain.value = strength() * ORIGINAL_HEADROOM;
  gain.connect(ctx.destination); originalOutput = { ctx, gain };
  return gain;
}

function emit(job, buffer, { offset = 0, until, at = 0, original = false } = {}) {
  if (job !== current) return;
  const { ctx, sources } = job;
  const src = ctx.createBufferSource(), env = ctx.createGain();
  const dur = Math.min(until || buffer.duration, buffer.duration) - offset;
  if (dur <= .06) return;
  const t = ctx.currentTime + at;
  job.started ??= ctx.currentTime;
  job.until = Math.max(job.until || 0, t + dur);
  src.buffer = buffer;
  // 원본만 들을 때는 파형·음량을 그대로 유지하고, 첫 장 넘김이 동시에 들릴 때만
  // 일정한 음량 여유를 두어 두 소리가 합쳐져 찌그러지지 않게 합니다.
  const scale = original ? (job.originalScale ?? 1) : 1;
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(scale, t + .015);
  env.gain.setValueAtTime(scale, t + dur - .04);
  env.gain.linearRampToValueAtTime(0, t + dur);
  src.connect(env); env.connect(original ? originalBus(ctx) : loudspeaker(ctx));
  sources.add(src);
  return new Promise(resolve => {
    src.onended = () => { src.disconnect(); env.disconnect(); sources.delete(src); resolve(); };
    src.start(t, offset, dur);
  });
}

// 음량은 주위 소리와 별개입니다. 진행 중에도 바뀐 값까지 부드럽게 이동합니다.
const strength = () => broadcastLevel() / 100;
export function setBroadcastLevel(value) {
  adjustLevel(value);
  applyLevel();
}
function applyLevel() {
  setSpeechVolume(strength());
  if (!broadcastLevel()) hush();
  if (speaker) speaker.output.gain.setTargetAtTime(strength() * .74, speaker.ctx.currentTime, .025);
  if (originalOutput) originalOutput.gain.gain.setTargetAtTime(strength() * ORIGINAL_HEADROOM, originalOutput.ctx.currentTime, .025);
}

// 미리듣기와 실제 타종이 겹쳐 요청해도 같은 디코딩을 기다립니다.
// 앞뒤 두 구간까지만 보관합니다. 시험이 길어져도 음원이 계속 쌓이지 않습니다.
const prepared = new Map();
export function dropAudioCache() {
  for (const item of prepared.values()) item.abort.abort();
  prepared.clear();
}
let replaced = 0; // 녹음을 실제로 바꾼 횟수. 화면 복귀로 목록만 다시 읽은 때는 세지 않습니다.
onRecordingsChange(kind => { if (kind === 'recordings' || kind === 'rechecked') replaced++; if (kind === 'status' || kind === 'rechecked') return; if (kind === 'recordings') dropAudioCache(); applyLevel(); });

// 저장소가 열리지 않거나 디코딩이 지연돼도 타종과 첫 장 넘김을 계속 기다리지 않습니다.
async function within(promise, ms) {
  let timer;
  try {
    return await Promise.race([promise, new Promise(resolve => { timer = setTimeout(() => resolve(null), ms); })]);
  } catch { return null; } finally { clearTimeout(timer); }
}

function decoded(ctx, url, track) {
  const id = url || track?.n;
  if (!id) return Promise.resolve(null);
  const revision = track ? recordingDecodeRevision() : null;
  const hit = prepared.get(id);
  if (hit?.ctx === ctx && hit.revision === revision) return hit.promise;
  if (hit) { hit.abort.abort(); prepared.delete(id); }
  if (prepared.size >= 2) prepared.delete(prepared.keys().next().value);
  const abort = new AbortController();
  const item = { ctx, abort, revision };
  prepared.set(id, item);
  async function load() {
    let bytes;
    if (track) bytes = await recordingBytes(track);
    else {
      const res = await fetch(url, { signal: abort.signal });
      if (res.ok) bytes = await res.arrayBuffer();
    }
    if (bytes && !abort.signal.aborted) return ctx.decodeAudioData(bytes);
  }
  // 요청을 취소해도 이미 시작된 디코딩은 멈추지 않으므로 전체 대기 시간을 제한합니다.
  item.promise = within(load(), 5000).then(buffer => {
    if (buffer && !abort.signal.aborted && (!track || revision === recordingDecodeRevision())) return buffer;
    abort.abort();
    if (prepared.get(id) === item) prepared.delete(id);
    return null;
  });
  return item.promise;
}

// 재생을 예약하지 않고 파일과 타종만 준비합니다. 음소거·화면 안내는 네트워크를 사용하지 않습니다.
export function warmAnnouncement(key, entry, voice = 'on') {
  if (!entry || voice === 'off' || !broadcastLevel()) return;
  const ctx = ac();
  if (!ctx) return;
  prepareRecordings().then(() => {
    if (!broadcastLevel()) return;
    const source = broadcastSource(key, entry, voice);
    if (source === 'recording') return decoded(ctx, null, playbackTrack(key, entry, voice));
    if (source !== 'none') signal(ctx, entry, source === 'bell');
    if (source === 'practice') {
      decoded(ctx, practiceURL(key, entry));
      const more = followURL(key, entry);
      if (more) decoded(ctx, more);
    }
  }).catch(() => {});
}

// 본령처럼 이미 타종한 구간은 반복하지 않습니다. 음성만 있는 종료 예고는 실패할 때 짧게 울립니다.
async function backupVoice(job, entry, delay = 0, preferred) {
  const text = entry.audioText || entry.text;
  const onstart = () => job.onFallback?.('기기 음성으로 안내합니다. 음량은 다음 재생부터 적용됩니다.');
  const ok = await new Promise(onend => speak(text, { delay, preferred, volume: strength(), onstart, onend }));
  if (ok || current !== job || !broadcastLevel()) return;
  if (job.ctx && entry.bell === 'warn') {
    job.onFallback?.('음성을 재생하지 못해 알림음으로 안내합니다.');
    return emit(job, signal(job.ctx, entry, true));
  }
  job.onFallback?.(job.ctx && entry.bell ? '음성을 재생하지 못해 타종만 울립니다.' : '음성을 재생할 수 없습니다. 소리 설정을 확인해 주세요.');
}

async function builtIn(job, key, entry, onlyBell) {
  const { ctx } = job;
  const chime = signal(ctx, entry, onlyBell);
  const ringing = chime && emit(job, chime);
  if (onlyBell) return ringing;
  const url = practiceURL(key, entry);
  // 시보가 끝나고 안내가 이어질 때 실제 녹음과 비슷한 여백을 둡니다.
  const gap = { pre: 1.08, ready: 1.07, start: .81, end: .76 };
  const due = ctx.currentTime + (chime ? chime.duration + (gap[entry.id] ?? .5) : .08);
  const main = decoded(ctx, url);
  const more = followURL(key, entry);
  const tail = more && decoded(ctx, more);
  const buffer = await main;
  if (job !== current || !broadcastLevel()) return ringing;
  const wait = Math.max(0, due - ctx.currentTime);
  if (buffer) {
    const first = emit(job, buffer, { at: wait });
    const nextAt = ctx.currentTime + wait + buffer.duration + .86;
    const extra = tail && await tail;
    if (current !== job || !extra || !broadcastLevel()) return first;
    return Promise.all([first, emit(job, extra, { at: Math.max(0, nextAt - ctx.currentTime) })]);
  }
  // 설치 직후 네트워크가 끊기면 기존 연습 파일 또는 기기 음성으로 보완합니다.
  await Promise.all([ringing, backupVoice(job, entry, wait * 1000)]);
}

async function run(job, key, entry, voice, paper) {
  const { ctx } = job;
  const first = entry.id === 'start' && key !== 'eng' && paper > 0;
  // 방송 디코딩을 기다린 시간도 첫 장의 허용 지연에 포함합니다.
  const openingDeadline = first && (globalThis.performance?.now?.() ?? Date.now()) + 1650 - job.openingLag;
  if (first && ctx) warmPages();
  if (voice !== 'off' && broadcastLevel()) await within(prepareRecordings(), 250);
  if (current !== job) return;
  let source = broadcastLevel() ? broadcastSource(key, entry, voice) : 'none';
  if (voice === 'original' && source === 'none' && broadcastLevel()) {
    // 원본만 선택한 경우, 앞 교시와 달리 다음 교시의 파일이 없을 수도 있습니다.
    // 원래 존재하지 않는 개별 안내는 정상적인 화면 안내이므로 불필요한 경고를 하지 않아요.
    const reason = originalAvailability(key, entry);
    if (reason === 'checking') job.onFallback?.('원본 녹음 확인이 지연되어 이번 안내는 화면으로 제공합니다.', 'original-checking');
    if (reason === 'storage') job.onFallback?.('기기 녹음 저장소를 읽지 못해 이번 안내는 화면으로 제공합니다.', 'original-storage');
    if (reason === 'incomplete') job.onFallback?.('이 교시의 원본 녹음 일부가 없어 이번 안내는 화면으로 제공합니다.', 'original-incomplete');
    if (reason === 'archive') job.onFallback?.('이 교시 원본 녹음을 찾지 못해 안내방송은 화면으로 제공합니다.', 'original-archive');
    if (reason === 'disabled') job.onFallback?.('교육청 녹음 사용이 꺼져 있어 안내방송은 화면으로 제공합니다.', 'original-disabled');
  }
  if (broadcastLevel() && (voice === 'on' && !entry.integrated || voice === 'bell' && entry.bell) && originalAvailability(key, entry) === 'incomplete') {
    job.onFallback?.(source === 'bell' ? '원본 녹음 일부를 찾지 못해 연습 타종으로 안내합니다.' : '원본 녹음 일부가 없어 이번 안내는 화면으로 제공합니다.', 'original-incomplete');
  }
  const track = playbackTrack(key, entry, voice);
  if (!ctx) {
    if (source !== 'none' && voice === 'on' && broadcastLevel()) {
      await backupVoice(job, entry, 0, practiceURL(key, entry));
    } else if (source !== 'none' || first) job.onFallback?.('이 기기에서 소리를 재생할 수 없습니다. 브라우저의 소리 설정을 확인해 주세요.');
    return;
  }
  let buffer;
  const originalOffset = track?.edited ? 0 : ({ pre: .52, ready: .57, start: .62, end: .72 })[entry.id] || .4;
  if (source === 'recording') {
    // 읽는 사이 화면으로 돌아와 목록만 다시 확인했으면 남은 시간 안에서 한 번 더 읽습니다. 녹음이 교체됐으면 이전 음원을 쓰지 않습니다.
    const clock = () => globalThis.performance?.now?.() ?? Date.now(), limit = clock() + (first ? 850 : 1600), before = replaced;
    let revision;
    do {
      revision = recordingDecodeRevision();
      buffer = await within(decoded(ctx, null, track), limit - clock());
      if (current !== job) return;
      if (revision !== recordingDecodeRevision()) buffer = null;
    } while (revision !== recordingDecodeRevision() && replaced === before && clock() < limit);
    // 디코딩이 성공했어도 잘린 파일이 재생 시작점보다 짧으면 실제로 아무 소리도 나지 않습니다.
    const until = voice === 'bell' ? track?.bellEnd : track?.until;
    if (buffer && Math.min(until || buffer.duration, buffer.duration) - originalOffset <= .06) buffer = null;
    if (buffer && voice !== 'bell' && track?.next && buffer.duration < track.next[1]) buffer = null;
    if (!buffer) {
      if (voice === 'original' || !entry.bell) { job.onFallback?.('원본 녹음을 재생하지 못했습니다. 화면 안내만 제공합니다.'); source = 'none'; }
      else { job.onFallback?.('녹음을 재생하지 못했습니다. 연습 타종으로 안내합니다.'); source = 'bell'; }
    }
  }
  if (!broadcastLevel()) source = 'none';
  if (first || source !== 'none') duckNoise(true);
  job.originalScale = first && source === 'recording' ? 1 - .22 * Math.max(0, Math.min(1, paper)) : 1;
  const pages = first && openingPages(paper, openingDeadline);
  let announcement;
  if (source === 'recording') {
    // 타종과 음성은 같은 파일에 있습니다. 음높이와 재생 속도를 그대로 유지합니다.
    const offset = originalOffset;
    const until = voice === 'bell' ? track.bellEnd : track.until;
    announcement = emit(job, buffer, { offset, until, original: true });
    if (voice !== 'bell' && track.next && buffer.duration >= track.next[1]) {
      const [from, end] = track.next;
      const next = emit(job, buffer, { offset: from, until: end, at: until - offset + .35, original: true });
      announcement = Promise.all([announcement, next]);
    }
  } else if (source !== 'none') announcement = builtIn(job, key, entry, source === 'bell');
  await Promise.all([pages, announcement]);
}

// 재생 위치는 브라우저 타이머 대신 실제 소리가 흐르는 시계로 읽습니다.
export function announcementTime() {
  if (!current?.ctx || current.started == null || !current.until) return null;
  const { ctx, started, until } = current;
  return { elapsed: Math.max(0, ctx.currentTime - started), total: until - started };
}

export function announce(key, entry, { voice = 'on', paper = 0, openingLag = 0, onFallback } = {}) {
  silence(); stopPreview();
  const ctx = ac();
  let done;
  const finished = new Promise(resolve => { done = resolve; });
  const job = current = { ctx, onFallback, openingLag: Math.max(0, Number(openingLag) || 0), sources: new Set(), done };
  watchPlayback(job, finished);
  run(job, key, entry, voice, paper).catch(() => {
    if (current === job) onFallback?.('안내방송을 재생하지 못했습니다. 소리 설정을 확인해 주세요.');
  }).finally(() => {
    if (current === job) { current = null; duckNoise(false); }
    done();
  });
  return finished;
}
