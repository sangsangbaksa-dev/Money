// 시험장 소음 엔진: 실제 녹음(CC0 공개 음원, 출처는 sounds/CREDITS.md)을 가상 교실에 배치해 튼다.
//
//   소리 하나 = 녹음 조각 → 거리만큼 고음을 깎고 작게 → 자리(좌우) → 직접음 + 교실 울림
//   교실 울림 = 즉석에서 만든 임펄스 응답 (잔향 약 0.5초)
//   배경 = 실제 방 소음 녹음 두 개를 좌우로 깔고 반복 + 벽시계 녹음
//
// 6줄 × 4열 교실에 24자리를 두고, 소리마다 자리를 골라 거리와 방향을 준다.
// 오디오를 못 쓰는 브라우저면 모든 함수가 조용히 넘어가요 (시험은 그대로 진행).
// 녹음을 못 받으면(첫 실행이 오프라인 등) 공조음·초침만 짧은 합성음으로 대신하고 나머지는 조용히 넘어가요.
import { FILES, roomIR, synthHum, synthTick, tone } from './noise-synth.js';
import { openBooklets, soundGroup } from './noise-effects.js';
const opening = soundGroup(), sample = soundGroup();
let capturing = null, announcing = false;
export const stopPreview = sample.stop, stopOpening = opening.stop;
let ctx = null, meter = null, meterBuf = null, master, comp, dryBus, wetBus, seats = [];
let timers = new Set(), levels = {}, running = false, paused = false;
const live = new Set();   // 이미 예약된 한 번짜리 소리(발소리 여러 걸음 등). 끌 때 같이 멈춰요
let bufs = {}, beds = [], tickTimer = null;
const NAMES = ['hum', 'paper', 'pencil', 'cough', 'chair', 'steps', 'clock'];
export const DEFAULT_MASTER = .3;   // 5단계 = data.js NOISE_MASTER (2026-12-13 Waldo: 실제 시험장보다 커서 .8→.3)
const lvl = v => (Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : 0);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const unhook = nodes => nodes.forEach(n => { try { n?.disconnect?.(); } catch {} });
const later = (f, ms) => { const id = setTimeout(() => { timers.delete(id); f(); }, ms); timers.add(id); return id; };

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
      if (c.createAnalyser) { meter = c.createAnalyser(); meter.fftSize = 1024; master.connect(meter); }
      seats = [];
      for (let r = 0; r < 6; r++) for (let col = 0; col < 4; col++) {
        const x = (col - 1.5) * 1.2, z = (r - 2.3) * 1.1;
        if (Math.abs(x) < .7 && Math.abs(z) < .6) continue;   // 내 자리
        seats.push({ pan: Math.max(-.9, Math.min(.9, x / 2.4)), dist: Math.max(.9, Math.hypot(x, z)) });
      }
    } catch { ctx = null; return null; }
  }
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') { try { ctx.resume?.()?.catch?.(() => {}); } catch {} }
  return ctx;
}

// 새로고침 직후처럼 터치 없이 만든 소리는 브라우저가 멈춰 둬요. 다음 터치·키 입력 때 다시 깨워요.
if (typeof document !== 'undefined') {
  const wake = () => { if (ctx && ctx.state === 'suspended') { try { ctx.resume?.()?.catch?.(() => {}); } catch {} } };
  document.addEventListener('pointerdown', wake, true);
  document.addEventListener('keydown', wake, true);
}


// 녹음 파일 불러오기 (처음 한 번만). 못 받은 게 있으면 다음에 다시 시도. 절대 reject하지 않아요.
function decode(a) {
  return new Promise((ok, no) => {
    try { const p = ctx.decodeAudioData(a, ok, no); p?.then?.(ok, no); } catch (e) { no(e); }
  });
}
// kinds: 받을 종류(FILES의 키). 없으면 전부. 파일마다 따로 받아서, 들어보기는 그 소리만 받아요.
// (서비스 워커가 처음 받은 녹음을 저장해 두어 다음부터는 오프라인에서도 나요.)
const pending = {};
function load(kinds) {
  if (!ac()) return Promise.resolve();
  if (typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') return Promise.resolve();
  let base;
  try { base = new URL('../../sounds/', import.meta.url); } catch { return Promise.resolve(); }
  const names = (kinds || Object.keys(FILES)).flatMap(k => FILES[k] || []);
  return Promise.all(names.map(n => {
    if (bufs[n]) return null;
    if (pending[n]) return pending[n];
    let p;
    try { p = fetch(new URL(n + '.mp3', base)); } catch { return null; }
    return (pending[n] = Promise.resolve(p).then(r => { if (!r || !r.ok) throw new Error('sound'); return r.arrayBuffer(); })
      .then(decode).then(b => { if (b) bufs[n] = b; }).catch(() => {}).finally(() => { delete pending[n]; }));
  })).catch(() => {});
}
export const warmPages = () => load(['paper']);
export function openingPages(level) {
  if (!level || !ac()) return;
  const start = ctx.currentTime;
  const ready = warmPages();
  const timeout = new Promise(resolve => setTimeout(resolve, 1400));
  return opening.play(Promise.race([ready, timeout]), group => {
    openBooklets(seats, bufs, lvl(level), (b, opts) => play(b, { ...opts, group }), ctx.currentTime - start);
  });
}
const get = kind => { const have = FILES[kind].filter(n => bufs[n]); return have.length ? bufs[pick(have)] : null; };
const lenOf = b => (Number.isFinite(b?.duration) ? b.duration : (b?.length || 0) / (ctx.sampleRate || 44100));

// 녹음 조각을 자리에 놓고 재생. offset/dur로 긴 녹음의 일부만, 앞뒤는 부드럽게. 다 울리면 연결을 끊어요.
function play(b, { seat = pick(seats), gain = 1, offset = 0, dur, rate = 1, at = 0, lp, hp, group = capturing } = {}) {
  if (!ctx || !b || !seat || !(gain > 0)) return;
  const total = lenOf(b);
  offset = Math.max(0, Math.min(offset, total));
  const len = Math.min(dur ?? total, total - offset) / rate;
  if (!(len > 0)) return;
  const t = ctx.currentTime + at, src = ctx.createBufferSource();
  src.buffer = b; if (src.playbackRate) src.playbackRate.value = rate;
  const fade = Math.min(.08, len / 4);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(1, t + fade);
  env.gain.setValueAtTime(1, t + len - fade); env.gain.linearRampToValueAtTime(0, t + len);
  const nodes = [src, env];
  src.connect(env); let node = env;
  if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; node.connect(f); node = f; nodes.push(f); }
  const air = ctx.createBiquadFilter(); air.type = 'lowpass'; air.frequency.value = Math.min(lp || 18000, 16000 / (.55 + seat.dist * .4));
  const g = ctx.createGain(); g.gain.value = gain / (.55 + seat.dist * .45);
  const send = ctx.createGain(); send.gain.value = .08 + seat.dist * .06;
  node.connect(air); air.connect(g); nodes.push(air, g, send);
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = seat.pan; g.connect(p); p.connect(dryBus); p.connect(send); nodes.push(p); }
  else { g.connect(dryBus); g.connect(send); }
  send.connect(wetBus);
  live.add(src); group?.add(src);
  src.onended = () => { live.delete(src); unhook(nodes); };
  src.start(t, offset); src.stop(t + len + .02);
}

// ───────── 소리들 ─────────
function pencil(v, seat) {
  const b = get('pencil'); if (!b) return;
  const dur = Math.min(b.duration, rnd(1.5, 5)), off = rnd(0, Math.max(0, b.duration - dur));
  play(b, { seat, gain: v * .7, offset: off, dur, rate: rnd(.95, 1.05) });
  if (Math.random() < .1) play(get('click'), { seat, gain: v * .8, at: dur + rnd(.3, 1) });   // 샤프 딸깍
}
function paper(v, seat) { play(get('paper'), { seat, gain: v * .96, rate: rnd(.93, 1.07), hp: 145, dur: rnd(1.65, 2.4) }); }
function cough(v, seat) {
  const s = seat || pick(seats);
  play(get('cough'), { seat: s, gain: v * 1.1, rate: rnd(.92, 1.06) });
  if (Math.random() < .3) play(get('sniff'), { seat: s, gain: v * .7, at: rnd(1.2, 2.5) });
}
function chair(v, seat) {
  const s = seat || pick(seats), b = get('chair');
  if (b) { const dur = rnd(.5, 1.4); play(b, { seat: s, gain: v * 1.1, offset: rnd(0, Math.max(0, b.duration - dur)), dur, lp: 2400, rate: rnd(.8, 1) }); }
  if (Math.random() < .5) play(get('knock'), { seat: s, gain: v * .6, at: rnd(.2, 1) });
}
// 감독관: 걸음 녹음을 이어 붙여 교실을 가로지르게
function steps(v) {
  const set = Math.random() < .5 ? ['step1', 'step2', 'step3', 'step4'] : ['step5', 'step6', 'step7', 'step8'];
  const n = Math.floor(rnd(7, 12)), gap = rnd(.62, .74), x0 = rnd(-1, 1), x1 = -x0 + rnd(-.3, .3), z = rnd(-3, 3);
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1), x = x0 + (x1 - x0) * p;
    const seat = { pan: Math.max(-.9, Math.min(.9, x)), dist: Math.max(.9, Math.hypot(x * 2.5, z)) };
    play(bufs[pick(set)] || get('step'), { seat, gain: v * .65 * (i % 2 ? .85 : 1), at: i * gap + rnd(-.02, .02), rate: rnd(.96, 1.04) });
  }
}
const SOUNDS = { pencil, paper, cough, chair, steps };

// 합성음(공조음·초침)은 noise-synth.js에 있어요.

// ───────── 배경: 방 소음 + 벽시계 (계속 반복) ─────────
function loopSrc(b, pan, gain, kind) {
  const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
  const dur = lenOf(b);
  if (dur > .2) { src.loopStart = .05; src.loopEnd = dur - .05; }
  if (kind === 'clock' && dur > 3) { src.loopStart = .5; src.loopEnd = 2.5; }
  const g = ctx.createGain(); g.gain.value = gain;
  const nodes = [src, g];
  src.connect(g);
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(dryBus); nodes.push(p); }
  else g.connect(dryBus);
  src.start(ctx.currentTime, rnd(0, dur / 2));
  return { src, g, nodes, kind };
}
// 바탕음은 아주 낮게(공조 .9→.45 ≈ -6dB, 시계 .35→.25 ≈ -3dB): 실제 고사실은 거의 조용하고 소리가 가끔 들려요.
const BED = { hum: .45, clock: .25 };
const bedLevel = k => lvl(levels[k]) * BED[k] * (announcing ? .42 : 1);
export function duckNoise(on) {
  announcing = on;
  for (const { g, kind } of beds) g.gain.setTargetAtTime(bedLevel(kind), ctx.currentTime, on ? .07 : .32);
}
function startBeds() {
  stopBeds();
  const h = bedLevel('hum'), ck = bedLevel('clock');
  if (bufs.room1 || bufs.room2) {
    if (bufs.room1) beds.push(loopSrc(bufs.room1, -.55, h, 'hum'));
    if (bufs.room2) beds.push(loopSrc(bufs.room2, .55, h, 'hum'));
  } else beds.push(loopSrc(synthHum(ctx), 0, h, 'hum'));
  if (bufs.clock1) beds.push(loopSrc(bufs.clock1, .35, ck, 'clock'));
  else {
    const tick = () => { if (!running) return; if (levels.clock > 0) play(synthTick(ctx), { seat: { pan: .35, dist: 3 }, gain: bedLevel('clock') }); tickTimer = later(tick, 1000); };
    tickTimer = later(tick, 1000);
  }
}
function stopBeds() {
  beds.forEach(n => { try { n.src.stop(); } catch {} unhook(n.nodes); });
  beds = [];
  if (tickTimer) { clearTimeout(tickTimer); timers.delete(tickTimer); tickTimer = null; }
}

// ───────── 스케줄 ─────────
// 등장 간격(초). 이슈 #8 피드백으로 약 2배 넓힘: 시험지 넘김 10~30초, 기침 2~5분, 의자 45~120초, 감독관 발소리 1.5~3.5분.
const RATE = { paper: [10, 30], cough: [120, 300], chair: [45, 120], steps: [90, 210] };
// 2026-12-15: 단계 = 빈도. freq는 간격 배수(작을수록 자주). 소리 크기 슬라이더는 간격에 영향을 주지 않아요.
let freq = 1;
export function setFreq(m) { if (Number.isFinite(+m) && +m > 0) freq = +m; }
function schedule(name) {
  const [a, b] = RATE[name];
  later(() => {
    if (!running) return;
    if (levels[name] > 0 && !paused && !announcing) { try { SOUNDS[name](lvl(levels[name])); } catch {} }
    schedule(name);
  }, rnd(a, b) * 1000 * freq);
}
function writer() {
  const seat = pick(seats);
  const loop = () => {
    if (!running) return;
    if (levels.pencil > 0 && !paused && !announcing) { try { pencil(lvl(levels.pencil) * rnd(.6, 1), seat); } catch {} }
    later(loop, rnd(6, 16) * 1000 * freq * (Math.random() < .25 ? 2.5 : 1));   // 필기 간격 6~16초 × 빈도
  };
  later(loop, rnd(0, 4000));
}

export function startNoise(lv) {
  stopNoise(); if (!ac()) return;
  const me = levels = {};
  for (const k of NAMES) if (lv && k in lv) levels[k] = lvl(lv[k]);
  running = true; paused = hideNow();
  Object.keys(RATE).forEach(schedule);
  for (let i = 0; i < (freq <= .5 ? 3 : freq <= 1 ? 2 : 1); i++) writer();   // 동시에 쓰는 사람: 빈도가 높을수록 많게(1~3명)
  if (levels.paper) warmPages();
  load(['room', 'clock']).then(() => { if (running && levels === me && !paused) { try { startBeds(); } catch {} } }).catch(() => {});
  load();
}
export function setLevel(name, v) {
  if (!NAMES.includes(name)) return;
  levels[name] = v = lvl(v);
  beds.forEach(n => { if (n.kind === name) n.g.gain.setTargetAtTime(bedLevel(name), ctx.currentTime, .04); });
}
export function setMaster(v) { if (!ac() || !Number.isFinite(+v)) return; master.gain.value = Math.max(0, Math.min(1.5, +v)); }
export function stopNoise() {
  running = false; stopPreview(); stopOpening();
  timers.forEach(t => clearTimeout(t)); timers.clear();
  try { stopBeds(); } catch {}
  live.forEach(src => { try { src.stop(); } catch {} }); live.clear();
}
// 화면이 숨겨지면(다른 앱·탭, 화면 끔) 소리를 멈췄다가 돌아오면 다시 켜요. 진행 중인 시험만 예외(시험장 소리는 계속)
const hideNow = () => { try { return document.visibilityState === 'hidden' && document.body?.dataset.view !== 'exam'; } catch { return false; } };
try {
  document.addEventListener('visibilitychange', () => {
    const p = hideNow(); if (p === paused) return;
    paused = p;
    if (p) { stopPreview(); stopOpening(); try { stopBeds(); } catch {} live.forEach(src => { try { src.stop(); } catch {} }); live.clear(); }
    else if (running && ctx) { ac(); try { startBeds(); } catch {} }
  });
} catch {}
// 들어보기: 가까운 자리에서 한 번
const NEED = { hum: ['room'], clock: ['clock'], pencil: ['pencil', 'click'], paper: ['paper'], cough: ['cough', 'sniff'], chair: ['chair', 'knock'], steps: ['step'] };
export async function previewSound(name, gain = .8) {
  if (!ac() || !NEED[name]) return;
  return sample.play(load(NEED[name]), group => {
    const seat = { pan: rnd(-.4, .4), dist: 1.2 };
    capturing = group;
    try {
      if (name === 'clock' && !bufs.clock1) {
        for (let i = 0; i < 3; i++) play(synthTick(ctx), { seat, gain: .5, at: i });
      } else if (name === 'hum' || name === 'clock') {
        const b = name === 'hum' ? bufs.room1 || bufs.room2 || synthHum(ctx) : bufs.clock1;
        play(b, { seat, gain: name === 'hum' ? 1.6 : .5, dur: 3 });
      } else SOUNDS[name](lvl(gain), seat);
    } finally { capturing = null; }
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

export function bell(kind) {
  if (!ac()) return;
  try {
    const t = ctx.currentTime + .02;
    const seq = { ready: [659, 784], start: [523, 659, 784, 1047], warn: [880, 880], end: [1047, 784, 659, 523] }[kind] || [880];
    seq.forEach((f, i) => tone(ctx, comp, wetBus, f, t + i * .45, 1.3, .22));
  } catch {}
}
