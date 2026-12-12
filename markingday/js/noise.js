// 시험장 소음 엔진: 실제 녹음(CC0 공개 음원, 출처는 sounds/CREDITS.md)을 가상 교실에 배치해 튼다.
//
//   소리 하나 = 녹음 조각 → 거리만큼 고음을 깎고 작게 → 자리(좌우) → 직접음 + 교실 울림
//   교실 울림 = 즉석에서 만든 임펄스 응답 (잔향 약 0.5초)
//   배경 = 실제 방 소음 녹음 두 개를 좌우로 깔고 반복
//
// 6줄 × 4열 교실에 24자리를 두고, 소리마다 자리를 골라 거리와 방향을 준다.
let ctx, meter, meterBuf, master, comp, dryBus, wetBus, timers = [], levels = {}, seats = [], running = false;
let bufs = {}, loading = null, room = [], clockSrc = null;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

const FILES = {
  room: ['room1', 'room2'],
  pencil: ['pencil1', 'pencil2', 'pencil3', 'pencil4', 'pencil5'],
  click: ['click1', 'click2'],
  paper: ['page1', 'page2', 'page3', 'page4', 'page5'],
  cough: ['cough1', 'cough2', 'cough3', 'cough4', 'cough5', 'cough6'],
  sniff: ['sniff1'],
  chair: ['chair1', 'chair2'],
  knock: ['knock1', 'knock2'],
  step: ['step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'step7', 'step8'],
  clock: ['clock1'],
};

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 2.5; comp.attack.value = .005; comp.release.value = .25;
    master = ctx.createGain(); master.gain.value = .8;
    dryBus = ctx.createGain(); wetBus = ctx.createGain();
    const verb = ctx.createConvolver(); verb.buffer = roomIR(.5);
    const verbTone = ctx.createBiquadFilter(); verbTone.type = 'lowpass'; verbTone.frequency.value = 4800;
    const verbLevel = ctx.createGain(); verbLevel.gain.value = .4;
    wetBus.connect(verb); verb.connect(verbTone); verbTone.connect(verbLevel); verbLevel.connect(comp);
    dryBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    meter = ctx.createAnalyser(); meter.fftSize = 1024; master.connect(meter);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) {
      const x = (c - 1.5) * 1.2, z = (r - 2.3) * 1.1;
      if (Math.abs(x) < .7 && Math.abs(z) < .6) continue;   // 내 자리
      seats.push({ pan: Math.max(-.9, Math.min(.9, x / 2.4)), dist: Math.max(.9, Math.hypot(x, z)) });
    }
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function roomIR(rt60) {
  const sr = ctx.sampleRate, len = Math.floor(sr * rt60 * 1.5), ir = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch), k = 6.9 / (rt60 * sr);
    let lp = 0;
    for (let i = 0; i < len; i++) { const a = 1 - Math.min(.9, i / len * 1.3); lp += a * ((Math.random() * 2 - 1) - lp); d[i] = lp * Math.exp(-k * i) * .3; }
  }
  return ir;
}

// 녹음 파일 불러오기 (처음 한 번만)
function load() {
  ac();
  if (loading) return loading;
  const base = new URL('../sounds/', import.meta.url);
  const names = Object.values(FILES).flat();
  loading = Promise.all(names.map(n => fetch(new URL(n + '.mp3', base)).then(r => r.arrayBuffer())
    .then(a => new Promise((ok, no) => ctx.decodeAudioData(a, ok, no))).then(b => { bufs[n] = b; }).catch(() => {})));
  return loading;
}
const get = kind => { const have = FILES[kind].filter(n => bufs[n]); return have.length ? bufs[pick(have)] : null; };

// 녹음 조각을 자리에 놓고 재생. offset/dur로 긴 녹음의 일부만, 앞뒤는 부드럽게
function play(b, { seat = pick(seats), gain = 1, offset = 0, dur, rate = 1, at = 0, lp, hp } = {}) {
  if (!ctx || !b || gain <= 0) return;
  const t = ctx.currentTime + at, src = ctx.createBufferSource();
  src.buffer = b; src.playbackRate.value = rate;
  const len = Math.min(dur ?? b.duration, b.duration - offset) / rate;
  const fade = Math.min(.08, len / 4);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(1, t + fade);
  env.gain.setValueAtTime(1, t + len - fade); env.gain.linearRampToValueAtTime(0, t + len);
  let node = src; node.connect(env); node = env;
  if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; node.connect(f); node = f; }
  const air = ctx.createBiquadFilter(); air.type = 'lowpass'; air.frequency.value = Math.min(lp || 18000, 16000 / (.55 + seat.dist * .4));
  const g = ctx.createGain(); g.gain.value = gain / (.55 + seat.dist * .45);
  const send = ctx.createGain(); send.gain.value = .08 + seat.dist * .06;
  node.connect(air); air.connect(g);
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = seat.pan; g.connect(p); p.connect(dryBus); p.connect(send); }
  else { g.connect(dryBus); g.connect(send); }
  send.connect(wetBus);
  src.start(t, offset); src.stop(t + len + .02);
}

// ───────── 소리들 ─────────
function pencil(v, seat) {
  const b = get('pencil'); if (!b) return;
  const dur = Math.min(b.duration, rnd(1.5, 5)), off = rnd(0, Math.max(0, b.duration - dur));
  play(b, { seat, gain: v * .7, offset: off, dur, rate: rnd(.95, 1.05) });
  if (Math.random() < .1) play(get('click'), { seat, gain: v * .8, at: dur + rnd(.3, 1) });   // 샤프 딸깍
}
function paper(v, seat) { play(get('paper'), { seat, gain: v * .9, rate: rnd(.93, 1.07) }); }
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
  const n = Math.floor(rnd(7, 12)), gap = rnd(.52, .62), x0 = rnd(-1, 1), x1 = -x0 + rnd(-.3, .3), z = rnd(-3, 3);
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1), x = x0 + (x1 - x0) * p;
    const seat = { pan: Math.max(-.9, Math.min(.9, x)), dist: Math.max(.9, Math.hypot(x * 2.5, z)) };
    play(bufs[pick(set)] || get('step'), { seat, gain: v * .9 * (i % 2 ? .85 : 1), at: i * gap + rnd(-.02, .02), rate: rnd(.96, 1.04) });
  }
}
const SOUNDS = { pencil, paper, cough, chair, steps };

// ───────── 배경: 방 소음 + 벽시계 (계속 반복) ─────────
function loopSrc(b, pan, gain) {
  const src = ctx.createBufferSource(); src.buffer = b; src.loop = true; src.loopStart = .05; src.loopEnd = b.duration - .05;
  const g = ctx.createGain(); g.gain.value = gain;
  let node = g;
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); node = p; }
  src.connect(g); node.connect(dryBus); src.start(ctx.currentTime, rnd(0, b.duration / 2));
  return { src, g };
}
function startBeds() {
  stopBeds();
  const h = levels.hum || 0;
  if (bufs.room1) room.push(loopSrc(bufs.room1, -.55, h * .9));
  if (bufs.room2) room.push(loopSrc(bufs.room2, .55, h * .9));
  if (bufs.clock1) clockSrc = loopSrc(bufs.clock1, .35, (levels.clock || 0) * .35);
}
function stopBeds() {
  [...room, clockSrc].forEach(n => { if (n) try { n.src.stop(); } catch (e) {} });
  room = []; clockSrc = null;
}

// ───────── 스케줄 ─────────
const RATE = { paper: [5, 16], cough: [35, 110], chair: [18, 60], steps: [40, 100] };
function schedule(name) {
  const [a, b] = RATE[name];
  timers.push(setTimeout(() => { if (!running) return; if (levels[name] > 0) SOUNDS[name](levels[name]); schedule(name); }, rnd(a, b) * 1000 * (1.35 - (levels[name] || 0))));
}
function writer() {
  const seat = pick(seats);
  const loop = () => {
    if (!running) return;
    if (levels.pencil > 0) pencil(levels.pencil * rnd(.6, 1), seat);
    timers.push(setTimeout(loop, rnd(3, 9) * 1000 * (Math.random() < .25 ? 2.5 : 1)));
  };
  timers.push(setTimeout(loop, rnd(0, 4000)));
}

export function startNoise(lv) {
  ac(); stopNoise(); levels = { ...lv }; running = true;
  load().then(() => {
    if (!running) return;
    startBeds();
    Object.keys(RATE).forEach(schedule);
    for (let i = 0; i < Math.round(2 + (levels.pencil || 0) * 4); i++) writer();
  });
}
export function setLevel(name, v) {
  levels[name] = v;
  if (name === 'hum') room.forEach(n => (n.g.gain.value = v * .9));
  if (name === 'clock' && clockSrc) clockSrc.g.gain.value = v * .35;
}
export function setMaster(v) { ac(); master.gain.value = v; }
export function stopNoise() {
  running = false;
  timers.forEach(t => clearTimeout(t)); timers = [];
  stopBeds();
}
// 들어보기: 가까운 자리에서 한 번
export async function previewSound(name) {
  await load();
  const near = { pan: rnd(-.5, .5), dist: 1.3 };
  if (name === 'hum' || name === 'clock') {
    if (running) return;
    const b = name === 'hum' ? bufs.room1 : bufs.clock1; if (!b) return;
    play(b, { seat: { pan: 0, dist: .9 }, gain: name === 'hum' ? 1.6 : .5, offset: rnd(0, b.duration - 3.5), dur: 3 });
    return;
  }
  if (name === 'steps') return steps(.8);
  (SOUNDS[name] || pencil)(.8, near);
}

// 지금 나오는 소리 크기 (0~1 정도). 화면의 막대 표시용
export function meterLevel() {
  if (!meter) return 0;
  meterBuf = meterBuf || new Float32Array(meter.fftSize);
  meter.getFloatTimeDomainData(meterBuf);
  let s = 0; for (const x of meterBuf) s += x * x;
  return Math.min(1, Math.sqrt(s / meterBuf.length) * 6);
}

// 마킹데이 고유 차임 (예비령·본령·종료령·안내): 종소리처럼 배음을 섞고 잔향을 조금
function tone(freq, start, dur, gain) {
  [[1, 1], [2.01, .35], [3.02, .12]].forEach(([m, a]) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq * m;
    g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(gain * a, start + .015);
    g.gain.exponentialRampToValueAtTime(.0001, start + dur / m ** .5);
    o.connect(g); g.connect(comp); g.connect(wetBus); o.start(start); o.stop(start + dur + .05);
  });
}
export function bell(kind) {
  ac(); const t = ctx.currentTime;
  const seq = { ready: [659, 784], start: [523, 659, 784, 1047], warn: [880, 880], end: [1047, 784, 659, 523] }[kind] || [880];
  seq.forEach((f, i) => tone(f, t + i * .45, 1.3, .22));
  load();   // 사용자가 누른 순간에 미리 받아 두기
}
