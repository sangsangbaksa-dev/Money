// 시험장 소음 엔진: 실제 녹음(CC0 공개 음원, 출처는 sounds/CREDITS.md)을 가상 교실에 배치해 튼다.
//
//   소리 하나 = 녹음 조각 → 거리만큼 고음을 깎고 작게 → 자리(좌우) → 직접음 + 교실 울림
//   교실 울림 = 즉석에서 만든 임펄스 응답 (잔향 약 0.5초)
//   배경 = 실제 방 소음 녹음 두 개를 좌우로 깔고 반복 + 벽시계 녹음
//
// 6줄 × 4열 교실에 24자리를 두고, 소리마다 자리를 골라 거리와 방향을 준다.
// 오디오를 못 쓰는 브라우저면 모든 함수가 조용히 넘어가요 (시험은 그대로 진행).
// 녹음이 없으면 합성 소리를 대신 내지 않습니다. 실제 녹음이 도착한 종류만 재생합니다.
import { FILES, loopPoints, roomIR, tone } from './noise-synth.js';
import { openBooklets, soundGroup, soundStage, fadeOut } from './noise-effects.js';
let stage, announcing = false;
const opening = soundGroup(src => stage.stop(src)), sample = soundGroup(src => stage.stop(src));
export const stopPreview = sample.stop, stopOpening = opening.stop;
let ctx = null, meter = null, meterBuf = null, master, comp, dryBus, wetBus, seats = [];
const timers = new Map(), bufs = {}, last = {};
let levels = {}, running = false, paused = false;
const beds = new Map();
const NAMES = ['hum', 'paper', 'pencil', 'cough', 'chair', 'steps', 'clock'];
export const DEFAULT_MASTER = .3;   // 5단계 = data.js NOISE_MASTER (2026-12-13 Waldo: 실제 시험장보다 커서 .8→.3)
const lvl = v => (Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : 0);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
// 남은 시간은 시스템 시계(Date.now)가 아니라 setTimeout과 같은 단조 시계로 잽니다. 시계를 뒤로 맞춰도 예약이 수십 분 밀리지 않습니다.
const clock = () => globalThis.performance?.now?.() ?? Date.now();
const later = (f, ms) => { const id = setTimeout(() => { timers.delete(id); f(); }, ms); timers.set(id, { f, due: clock() + ms }); return id; };

export function ac() {
  if (!ctx) {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    try {
      const c = new AC();
      ctx = c;
      master = c.createGain(); master.gain.value = DEFAULT_MASTER;
      comp = c.createDynamicsCompressor ? c.createDynamicsCompressor() : c.createGain();
      if (comp.threshold) { comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 2.5; comp.attack.value = .005; comp.release.value = .25; }
      dryBus = c.createGain(); wetBus = c.createGain();
      if (c.createConvolver) {
        const verb = c.createConvolver(); verb.buffer = roomIR(ctx, .5);
        const tone = c.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 4800;
        const lv = c.createGain(); lv.gain.value = .4;
        wetBus.connect(verb); verb.connect(tone); tone.connect(lv); lv.connect(comp);
      }
      dryBus.connect(comp); comp.connect(master); master.connect(c.destination);
      stage = soundStage(c, dryBus, wetBus, sceneLevel);
      // 통화·블루투스 전환이 끝나면 화면을 누르지 않아도 다시 켭니다.
      c.addEventListener?.('statechange', revive);
      if (c.createAnalyser) { meter = c.createAnalyser(); meter.fftSize = 1024; master.connect(meter); }
      seats = [];
      for (let r = 0; r < 6; r++) for (let col = 0; col < 4; col++) {
        const x = (col - 1.5) * 1.2, z = (r - 2.3) * 1.1;
        if (Math.abs(x) < .7 && Math.abs(z) < .6) continue;   // 내 자리
        seats.push({ pan: x / Math.hypot(x, 1 + .5 * Math.abs(z)), dist: Math.max(.9, Math.hypot(x, z)), back: z > 0 });
      }
    } catch { ctx = null; return null; }
  }
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') { try { ctx.resume?.()?.catch?.(() => {}); } catch {} }
  return ctx;
}

// 재생 허용 상태만 확인합니다. 음원 디코딩·스피커 실제 출력까지 보장하지 않습니다.
export function audioPlaybackState() {
  if (ctx) return ctx.state || 'waiting';
  return typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext) ? 'waiting' : 'unsupported';
}

// 새로고침 직후처럼 터치 없이 만든 소리는 브라우저가 멈춰 둬요. 다음 터치·키 입력 때 다시 깨워요.
// 손가락 터치의 pointerdown은 소리 권한을 주지 않아서 손을 뗄 때(touchend·click)도 다시 시도합니다.
const revive = () => { if (ctx && globalThis.document?.visibilityState !== 'hidden') ac(); resumeRoom(); };
if (typeof document !== 'undefined') {
  const wake = e => { if (ctx) ac(); if (e?.type !== 'pointerdown') openRoomPlayer(e?.type === 'click'); resumeRoom(); };
  for (const type of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(type, wake, { capture: true, passive: true });
  // 시험 중에 잠금을 풀고 돌아온 때도 바로 깨웁니다. 답을 누르지 않는 종이 시험에서도 소리가 이어집니다.
  document.addEventListener('visibilitychange', revive);
  globalThis.window?.addEventListener?.('pageshow', revive);
}


// 녹음 파일 불러오기 (처음 한 번만). 못 받은 게 있으면 다음에 다시 시도. 절대 reject하지 않아요.
function decodeWith(decoder, a) {
  return new Promise((ok, no) => {
    try { const p = decoder.decodeAudioData(a, ok, no); p?.then?.(ok, no); } catch (e) { no(e); }
  });
}
// kinds: 받을 종류(FILES의 키). 없으면 전부. 파일마다 따로 받아서, 들어보기는 그 소리만 받아요.
// (서비스 워커가 처음 받은 녹음을 저장해 두어 다음부터는 오프라인에서도 나요.)
const pending = {};
// 네 개의 작은 CC0 시험지 파일만 먼저 받습니다. 원시 바이트를 재사용하므로
// 설정 화면에서 실시간 AudioContext를 열거나 음원을 재생하지 않습니다.
const pageBytes = new Map(), pagePrefetched = new Set(), pagePrepared = new Map();
let pageDecoder;
function offlineDecoder() {
  if (pageDecoder !== undefined) return pageDecoder;
  // OfflineAudioContext는 출력 장치가 없으며 재생 작업을 시작하지 않습니다.
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  try { pageDecoder = Offline ? new Offline(1, 1, 44100) : null; } catch { pageDecoder = null; }
  return pageDecoder;
}
function soundBytes(n, base) {
  return fetch(new URL(n + '.mp3', base), { signal: globalThis.AbortSignal?.timeout?.(7000) })
    .then(r => { if (!r || !r.ok) throw new Error('sound'); return r.arrayBuffer(); });
}
function pageData(n, base) {
  if (pageBytes.has(n)) return pageBytes.get(n);
  const task = Promise.resolve().then(() => soundBytes(n, base)).catch(e => {
    if (pageBytes.get(n) === task) pageBytes.delete(n);
    throw e;
  });
  pageBytes.set(n, task);
  return task;
}
export function prefetchPages() {
  if (typeof window === 'undefined' || !(window.AudioContext || window.webkitAudioContext) || typeof fetch !== 'function') return;
  const base = new URL('../../sounds/', import.meta.url);
  for (const n of FILES.paper) if (!bufs[n] && !pending[n] && !pagePrefetched.has(n)) {
    pagePrefetched.add(n);
    const raw = pageData(n, base), decoder = offlineDecoder();
    if (!decoder) { raw.catch(() => {}); continue; }
    // 원본 바이트는 복사본 디코딩이 실패할 경우 실제 오디오 연결에서 다시 쓸 수 있습니다.
    const prepared = raw.then(bytes => decodeWith(decoder, bytes.slice(0))).then(b => {
      if (b) { if (!bufs[n]) bufs[n] = b; pageBytes.delete(n); }
      return b;
    }).catch(() => null).finally(() => pagePrepared.delete(n));
    pagePrepared.set(n, prepared);
  }
}
function load(kinds) {
  if (!ac()) return Promise.resolve();
  if (typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') return Promise.resolve();
  let base;
  try { base = new URL('../../sounds/', import.meta.url); } catch { return Promise.resolve(); }
  const names = (kinds || Object.keys(FILES)).flatMap(k => k === 'signature' ? ['proctor-sign'] : FILES[k] || []);
  return Promise.all(names.map(n => {
    if (bufs[n]) return null;
    if (pending[n]) return pending[n];
    const page = FILES.paper.includes(n);
    let p;
    try { p = page ? pageData(n, base) : soundBytes(n, base); } catch { return null; }
    const prep = page && pagePrepared.get(n);
    return (pending[n] = Promise.resolve(p).then(bytes => {
      if (!prep) return decodeWith(ctx, bytes);
      // 미지원뿐 아니라 오프라인 디코딩이 멈춘 경우도 실제 연결에서 복구합니다.
      // 먼저 끝난 정상 버퍼만 쓰고, 이미 준비되어 있으면 재디코딩하지 않습니다.
      return Promise.any([prep.then(b => { if (!b) throw Error('predecode'); return b; }),
        within(prep, 850).then(b => b || decodeWith(ctx, bytes))]);
    }).then(b => { if (b) bufs[n] = b; }).catch(() => {})
      .finally(() => {
        if (page && pageBytes.get(n) === p) pageBytes.delete(n);
        if (prep && pagePrepared.get(n) === prep) pagePrepared.delete(n);
        delete pending[n];
      }));
  })).catch(() => {});
}
export const warmPages = () => load(['paper']);
function within(task, ms) {
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(resolve, ms); });
  return Promise.race([task, timeout]).finally(() => clearTimeout(timer));
}
async function openingReady() {
  const loading = warmPages();
  const have = () => FILES.paper.some(n => bufs[n]);
  await within(loading, 160);
  if (have()) return;
  // 첫 방문에서 160ms 안에 디코딩을 마치지 못하면, 실제 녹음이 도착하는 동안
  // 디코딩이 느린 기기도 고려해 전체 약 1.55초까지만 기다립니다.
  // 안내방송과 시험 시계는 별도로 진행하며, 그 이후 도착한 소리는 첫 장에 사용하지 않습니다.
  const first = Promise.any(FILES.paper.map(n => Promise.resolve(pending[n]).then(() => {
    if (!bufs[n]) throw new Error('page unavailable');
  }))).catch(() => {});
  await within(first, 1390);
  // 동시에 도착하는 녹음을 조금 더 받아 한 가지 소리를 반복하지 않도록 합니다.
  if (have()) await within(loading, 60);
}
export function openingPages(level, deadline = clock() + 1650) {
  if (!level || !ac() || clock() > deadline) return;
  const start = ctx.currentTime;
  return opening.play(openingReady(), group => {
    // 이벤트 루프에 작업이 밀려도 본령과 무관한 늦은 첫 장을 틀지 않습니다.
    const now = clock();
    if (now > deadline) return;
    const lag = Math.max(ctx.currentTime - start, (now - (deadline - 1650)) / 1000);
    openBooklets(seats, bufs, lvl(level), (b, opts) => stage.play(b, { ...opts, group }), lag);
  });
}
function get(kind, files = FILES[kind], source = bufs) {
  const have = files.map(f => source[f]).filter(Boolean);
  if (!have.length) return;
  const choices = have.length > 1 ? have.filter(b => b !== last[kind]) : have;
  return (last[kind] = pick(choices));
}

// ───────── 자리에서 들리는 소리 ─────────
function pencil(hit, v) {
  const b = get('pencil'); if (!b) return;
  const dur = Math.min(b.duration * .92, rnd(1.35, 4.25)), rate = rnd(.94, 1.06);
  const offset = rnd(0, b.duration - dur);
  hit(b, { gain: v * (b === bufs.pencil2 ? .49 : .68), offset, dur, rate, hp: 115, lp: rnd(6400, 10000) });
  if (Math.random() < .1) hit(get('click'), { gain: v * .77, at: dur / rate + rnd(.3, 1) });
}
function paper(hit, v) {
  const b = get('paper', ['page1', 'page2', 'page3']) || get('paper');
  if (!b) return;
  hit(b, { gain: v * .96, offset: rnd(.03, .24), rate: rnd(.91, 1.11), hp: 240, dur: rnd(1.52, 2.34) });
  if (Math.random() < .24) hit(bufs.page4, { gain: v * .43, hp: 350, at: rnd(1.42, 1.91) });
}
function cough(hit, v) {
  hit(get('cough'), { gain: v * 1.1, rate: rnd(.92, 1.06) });
  if (Math.random() < .3) hit(get('sniff'), { gain: v * .7, at: rnd(1.2, 2.5) });
}
function chair(hit, v) {
  const b = get('chair'), dur = rnd(.5, 1.4);
  if (b) hit(b, { gain: v * 1.1, offset: rnd(0, Math.max(0, b.duration - dur)), dur, hp: 85, lp: 2400, rate: rnd(.8, 1) });
  if (Math.random() < .5) hit(get('knock'), { gain: v * .6, at: rnd(.2, 1) });
}
// 감독관은 같은 신발로 통로를 따라 이동합니다. 첫 걸음은 지금, 다음부터 보폭을 조금씩 다르게 합니다.
function steps(hit, v) {
  const start = Math.random() < .5 ? 0 : 4, set = FILES.step.slice(start, start + 4);
  const n = Math.floor(rnd(7, 12)), gap = rnd(.62, .74), x0 = pick([-1, 1]) * rnd(.55, .9);
  const x1 = -x0 + rnd(-.2, .2), z = rnd(-3, 3);
  let at = 0;
  for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * i / (n - 1);
    const seat = { pan: Math.max(-.9, Math.min(.9, x)), dist: Math.max(.9, Math.hypot(x * 2.5, z)), back: z > 0 };
    hit(get('step', set) || get('step'), { seat, gain: v * .65 * (i % 2 ? .85 : 1), at, rate: rnd(.96, 1.04) });
    at += gap + rnd(-.04, .04);
  }
}
const SOUNDS = { pencil, paper, cough, chair, steps };
// 한 사람이 통로를 걸어와 책상 앞에서 펜을 쓰고 다시 멀어집니다.
// 늦게 도착한 음원은 지난 발걸음을 건너뛰고 현재 장면에 맞춥니다.
export function playVisit(foot, pen, signAt, elapsed = 0) {
  if ((!foot && !pen) || !ac()) return;
  const start = clock();
  return sample.play(within(load([...(foot ? ['step'] : []), ...(pen ? ['signature'] : [])]), 1100), group => {
    const lag = elapsed + (clock() - start) / 1000;
    const shoes = FILES.step.slice(0, 4);
    if (foot) [0, .56, 1.16, 3.94, 4.57, 5.19, 5.78].forEach((t, i) => {
      if (t < lag - .12) return;
      const pan = [-.85, -.52, -.24, -.1, .21, .55, .85][i];
      stage.play(get('step', shoes) || get('step'), { group, at: t - lag, gain: lvl(foot) * .78,
        seat: { pan, dist: .9 + Math.abs(pan) * 3 }, rate: i % 2 ? .98 : 1.02 });
    });
    if (pen && lag < signAt + 1.8) stage.play(bufs['proctor-sign'], {
      group, at: signAt - lag, offset: Math.max(0, lag - signAt), gain: lvl(pen) * .45, seat: { pan: -.16, dist: .85 }
    });
  });
}
function spot(name, v = 1, seat = pick(seats), group) {
  const hit = (b, opts) => stage.play(b, { seat, kind: group ? null : name, group, ...opts });
  SOUNDS[name](hit, v);
}

// ───────── 공조음과 벽시계 ─────────
const sceneLevel = k => lvl(levels[k]) * (announcing ? .42 : 1);
export function duckNoise(on) {
  announcing = on;
  stage?.adjust(null, on ? .07 : .32);
  if (personalRoom) personalRoom.audio.volume = roomVolume();
}
function bed(name, v = 1, group, duration = 3) {
  const clock = name === 'clock', sources = [];
  const place = (b, pan, balance) => {
    if (!b) return;
    const loop = loopPoints(b, clock);
    const offset = clock ? loop.start : rnd(0, loop.end);
    const src = stage.play(b, { seat: { pan, dist: 1 }, kind: group ? null : name, group, gain: v * balance,
      hp: clock ? 170 : 42, lp: clock ? 3900 : 4600, offset, loop, dur: group ? duration : undefined });
    if (src) sources.push(src);
  };
  if (clock) place(bufs.clock1, .35, .25);
  else if (bufs.room1 && bufs.room2) {
    // 실제 파일의 42Hz~4.6kHz 구간 RMS는 room1 -24.8dB, room2 -25.7dB입니다.
    // 약 0.9dB의 차이만 상쇄하여 좌우 소리를 균형 있게 유지합니다.
    place(bufs.room1, -.55, .43);
    place(bufs.room2, .55, .48);
  } else place(bufs.room1 || bufs.room2, 0, .45);
  return sources;
}
const BED_FILES = { hum: FILES.room, clock: FILES.clock };
function startBeds() {
  if (!running || paused) return;
  for (const [name, files] of Object.entries(BED_FILES)) {
    const signature = files.filter(n => bufs[n]).join('|'), previous = beds.get(name);
    if (!signature || previous?.signature === signature) continue;
    // 두 번째 공조음이 도착하면 단일 중앙 소리에서 좌우 소리로만 교체합니다.
    // 이미 재생되는 초침은 끊거나 중복하지 않습니다.
    const sources = bed(name);
    if (sources.length) {
      previous?.sources.forEach(src => stage.stop(src));
      beds.set(name, { signature, sources });
    }
  }
}

// ───────── 스케줄 ─────────
// 등장 간격(초). 이슈 #8 피드백으로 약 2배 넓힘: 시험지 넘김 10~30초, 기침 2~5분, 의자 45~120초, 감독관 발소리 1.5~3.5분.
const RATE = { paper: [10, 30], cough: [120, 300], chair: [45, 120], steps: [90, 210] };
// 2026-12-15: 단계 = 빈도. freq는 간격 배수(작을수록 자주). 소리 크기 슬라이더는 간격에 영향을 주지 않아요.
let freq = 1;
export function setFreq(m) {
  if (!(Number.isFinite(+m) && +m > 0) || +m === freq) return;
  // 이미 예약된 다음 소리도 남은 시간을 새 빈도에 맞춥니다. 1단계에서 5단계로 올려도 1단계 간격(기침은 최대 13분)을 다 기다리지 않습니다.
  const ratio = +m / freq, now = clock();
  freq = +m;
  for (const [id, { f, due }] of [...timers]) { clearTimeout(id); timers.delete(id); later(f, Math.max(0, due - now) * ratio); }
}
// 브라우저가 소리를 멈춰 둔 동안(터치 전·전화 수신) 예약한 소리는 시계가 멈춰 쌓였다가 깨어날 때 한꺼번에 납니다. 그동안은 건너뜁니다.
const quiet = () => paused || announcing || ctx?.state === 'suspended' || ctx?.state === 'interrupted';
function schedule(name) {
  const [a, b] = RATE[name];
  later(() => {
    if (!running) return;
    if (levels[name] > 0 && !quiet()) { try { spot(name); } catch {} }
    schedule(name);
  }, rnd(a, b) * 1000 * freq);
}
function writer(seat, index) {
  const loop = () => {
    if (!running) return;
    const count = freq <= .5 ? 3 : freq <= 1 ? 2 : 1;
    if (index < count && levels.pencil > 0 && !quiet()) {
      try { spot('pencil', rnd(.6, 1), seat); } catch {}
    }
    later(loop, rnd(6, 16) * 1000 * freq * (Math.random() < .25 ? 2.5 : 1));
  };
  later(loop, rnd(250, 4000));
}

export function startNoise(lv) {
  stopNoise(); if (!ac()) return;
  const me = levels = {};
  for (const k of NAMES) if (lv && k in lv) levels[k] = lvl(lv[k]);
  running = true; paused = hideNow();
  Object.keys(RATE).forEach(schedule);
  const table = [...seats];
  for (let i = 0; i < 3; i++) writer(table.splice(Math.floor(Math.random() * table.length), 1)[0], i);
  if (levels.paper) warmPages();
  load(['room', 'clock']);
  // 이미 디코딩한 녹음은 바로 재생하고, 나머지도 각 파일의 준비 시각에 맞춥니다.
  // 다른 긴 요청에 묶이지 않으며 정지한 시험, 숨긴 화면의 소리를 다시 켜지 않습니다.
  const ready = () => { if (levels === me) startBeds(); };
  for (const n of [...FILES.room, ...FILES.clock]) pending[n]?.then(ready).catch(() => {});
  ready();
  load();
}
export function setLevel(name, v) {
  if (!NAMES.includes(name)) return;
  levels[name] = lvl(v);
  stage?.adjust(name, levels[name] ? .04 : .006);
}
export function setMaster(v) {
  if (!ac() || !Number.isFinite(+v)) return;
  master.gain.setTargetAtTime(Math.max(0, Math.min(1.5, +v)), ctx.currentTime, .012);
}
function stopScene() {
  stopPreview(); stopOpening();
  stage?.stopAll(); beds.clear();
}
// 긴 녹음은 메모리에 전부 디코딩하지 않고 선택한 기기에서만 재생합니다.
// 본령은 누른 순간이 아니라 타이머로 시작합니다. iPhone은 그때 새로 만든 재생기를 막으므로, 화면을 눌렀을 때 열어 둔 재생기 하나를 계속 씁니다.
// 앱을 켜고 처음 누른 단추가 '시험 시작'일 수 있어 소리를 켜기 전 터치에도 엽니다. 누르기 전에 만들어져 막힌 재생기도 다음 터치에서 엽니다.
let personalRoom, roomPlayer, roomOpened = false, handover = false;
const roomVolume = () => .65 * (announcing ? .42 : 1); // 안내방송 중에는 다른 주변 소리와 같은 비율로 줄입니다.
// 화면을 밀고 손을 뗀 때(touchend)나 Tab 키는 누른 것으로 치지 않는 기기가 있어, 실제로 누른(click) 뒤에만 열렸다고 봅니다.
function openRoomPlayer(clicked) {
  if (roomOpened || personalRoom || typeof Audio !== 'function') return;
  try { roomPlayer ||= new Audio(); roomPlayer.load(); roomOpened = clicked; } catch {}
}
export function startPersonalRoom(file, elapsed, fallback) {
  stopNoise();
  const audio = roomPlayer ||= new Audio(), began = Date.now(); // 위치는 시험 시계와 같은 기준으로 셉니다.
  const room = personalRoom = { url: URL.createObjectURL(file), audio };
  const failed = () => {
    if (personalRoom !== room) return;
    // 내 녹음만 기본 소리로 바꿉니다. 같은 때 나오는 본령의 첫 장 넘김은 끊지 않습니다.
    handover = true;
    try { stopNoise(); fallback(); } finally { handover = false; }
  };
  // 파일 정보를 읽기 전에 정한 위치를 무시하는 기기가 있어 읽은 뒤에 다시 맞춥니다. 이미 다 지난 짧은 파일은 처음부터 틀지 않습니다.
  const place = () => {
    const at = elapsed + Math.max(0, Date.now() - began) / 1000;
    if (at >= audio.duration) return failed();
    if (Math.abs(audio.currentTime - at) > 1) audio.currentTime = at;
  };
  room.place = place;
  audio.onloadedmetadata = place;
  audio.onerror = failed;
  audio.onended = failed;
  audio.volume = roomVolume();
  audio.src = room.url;
  audio.currentTime = elapsed;
  audio.play().catch(e => { if (e?.name !== 'AbortError') failed(); });
}
// 통화나 다른 앱이 멈춘 녹음은 스스로 다시 켜지지 않습니다. 돌아오면 지금 시험 시각의 위치에서 이어 갑니다.
// 통화가 아직 소리를 쓰고 있어 실패하면 다음 터치에서 다시 시도합니다.
function resumeRoom() {
  const room = personalRoom;
  if (!room?.audio.paused || room.audio.ended || globalThis.document?.visibilityState === 'hidden') return;
  room.place();
  if (personalRoom === room) room.audio.play().catch(() => {});
}
export function stopNoise() {
  if (personalRoom) {
    const { url, audio } = personalRoom;
    personalRoom = null;
    audio.onerror = audio.onended = audio.onloadedmetadata = null;
    audio.pause(); audio.removeAttribute('src'); audio.load();
    URL.revokeObjectURL(url);
  }
  running = false;
  timers.forEach((_, id) => clearTimeout(id)); timers.clear();
  if (!handover) stopScene();
}
// 화면이 숨겨지면(다른 앱·탭, 화면 끔) 소리를 멈췄다가 돌아오면 다시 켜요. 진행 중인 시험만 예외(시험장 소리는 계속)
const hideNow = () => { try { return document.visibilityState === 'hidden' && document.body?.dataset.view !== 'exam'; } catch { return false; } };
try {
  document.addEventListener('visibilitychange', () => {
    const p = hideNow(); if (p === paused) return;
    paused = p;
    if (p) stopScene();
    else if (running && ctx) { ac(); try { startBeds(); } catch {} }
  });
} catch {}
// 들어보기: 가까운 자리에서 한 번
const NEED = { hum: ['room'], clock: ['clock'], pencil: ['pencil', 'click'], paper: ['paper'], cough: ['cough', 'sniff'], chair: ['chair', 'knock'], steps: ['step'] };
export async function previewSound(name, gain = .8, duration = 3) {
  const v = lvl(gain);
  if (!v || !Object.hasOwn(NEED, name)) { stopPreview(); return; }
  if (!ac()) { stopPreview(); return false; }
  return sample.play(within(load(NEED[name]), 2500), group => {
    if (name === 'hum' || name === 'clock') bed(name, v, group, Math.max(1, Math.min(30, Number(duration) || 3)));
    else spot(name, v, { pan: rnd(-.4, .4), dist: 1.2 }, group);
  });
}

// 지금 나오는 소리 크기 (0~1 정도). 화면의 막대 표시용
export function meterLevel() {
  if (!meter || !meter.getFloatTimeDomainData) return 0;
  try {
    meterBuf = meterBuf || new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(meterBuf);
    let s = 0; for (const x of meterBuf) s += x * x;
    const v = Math.sqrt(s / meterBuf.length) * 6;
    return Number.isFinite(v) ? Math.min(1, v) : 0;
  } catch { return 0; }
}

const ringing = new Map();
let lateBell;
export function stopBell() {
  for (const [src, { volume, at }] of ringing) fadeOut(src, volume, at);
  ringing.clear();
}

export function bell(kind, level = 1) {
  if (!ac()) return;
  stopBell();
  try {
    const t = ctx.currentTime + .02;
    const seq = { ready: [659, 784], start: [523, 659, 784, 1047], warn: [880, 880], end: [1047, 784, 659, 523] }[kind] || [880];
    seq.forEach((f, i) => tone(ctx, comp, wetBus, f, t + i * .45, 1.3, .22 * level, ringing));
    // 소리가 막혀 있으면 지난 종이 한참 뒤 첫 터치에 울립니다. 2초 안에 켜지지 않으면 취소합니다.
    clearTimeout(lateBell);
    if (ctx.state !== 'running') lateBell = setTimeout(() => { if (ctx.state !== 'running') stopBell(); }, 2000);
  } catch {}
}
