// 시험장 소리: 녹음 파일 없이 Web Audio로 합성 (저작권 걱정 없음).
// 소리마다 파형을 직접 만들고, 거리·방향·교실 울림(잔향)을 입혀 실제 고사실처럼 들리게 함.
let ctx, master, bus, verbIn, roomNodes = [], timers = new Set(), levels = {}, SR = 44100;
// 소리 이름: 이 밖의 이름은 setLevel에서 무시해요.
const NAMES = ['hum', 'paper', 'pencil', 'cough', 'chair', 'steps', 'clock'];
const lvl = v => (Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : 0);
const unhook = nodes => nodes.forEach(nd => { try { nd.disconnect?.(); } catch {} });
const drop = nodes => { nodes.forEach(nd => { try { nd.stop?.(); } catch {} }); unhook(nodes); };

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

// ── 기본 장치 ──
// 오디오를 못 쓰는 브라우저면 null을 돌려주고, 모든 소리 함수는 조용히 넘어가요 (시험은 그대로 진행).
function ac() {
  if (!ctx) {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
    SR = ctx.sampleRate;
    master = ctx.createGain(); master.gain.value = .8;
    const comp = ctx.createDynamicsCompressor ? ctx.createDynamicsCompressor() : null;
    if (comp) { comp.threshold.value = -14; comp.ratio.value = 3; master.connect(comp); comp.connect(ctx.destination); }
    else master.connect(ctx.destination);
    bus = ctx.createGain(); bus.connect(master);
    verbIn = ctx.createGain(); verbIn.gain.value = 1;
    if (ctx.createConvolver) { const cv = ctx.createConvolver(); cv.buffer = roomIR(1.5); verbIn.connect(cv); cv.connect(master); }
  }
  if (ctx.state === 'suspended') { try { ctx.resume?.()?.catch?.(() => {}); } catch {} }
  return ctx;
}

// 교실 크기 방의 울림: 초기 반사 + 높은 소리가 먼저 사라지는 꼬리
function roomIR(sec) {
  const n = Math.floor(SR * sec), b = ctx.createBuffer(2, n, SR);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, damp = .55 - .5 * Math.min(1, t / sec);
      y += damp * ((Math.random() * 2 - 1) - y);
      d[i] = y * Math.exp(-t / .32) * (t < .012 ? t / .012 : 1);
    }
    [.011, .017, .023, .031, .043].forEach((r, k) => { const i = Math.floor((r + c * .002) * SR); if (i < n) d[i] += (k % 2 ? -.5 : .6) / (k + 1); });
  }
  return b;
}

// ── 신호 도구 (자바스크립트로 직접 계산) ──
function coef(type, f, Q) {
  const w = 2 * Math.PI * Math.min(f, SR * .45) / SR, cs = Math.cos(w), al = Math.sin(w) / (2 * Q);
  let b0, b1, b2;
  if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
  else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
  else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al;
  return [b0 / a0, b1 / a0, b2 / a0, -2 * cs / a0, (1 - al) / a0];
}
function filt(x, type, f, Q = .707) {
  const [b0, b1, b2, a1, a2] = coef(type, f, Q), y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
const mix = (a, b, g = 1) => { for (let i = 0; i < a.length && i < b.length; i++) a[i] += b[i] * g; return a; };
const white = n => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = Math.random() * 2 - 1; return x; };
const norm = (x, peak = 1) => { let m = 1e-6; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] *= peak / m; return x; };
const N = s => Math.max(1, Math.floor(s * SR));

// 한 번 소리 내기: 크기, 좌우, 거리(멀수록 작고 둔하고 울림이 많음), 시작 시각
function play(x, { gain = 1, pan = 0, dist = 2, at = 0 } = {}) {
  if (!x || !x.length) return;
  const b = ctx.createBuffer(1, x.length, SR); b.getChannelData(0).set(x);
  const s = ctx.createBufferSource(); s.buffer = b;
  const g = ctx.createGain(); g.gain.value = gain / Math.max(.6, dist);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 16000 / (1 + dist * .55);
  const send = ctx.createGain(); send.gain.value = Math.min(.9, .12 + dist * .11) * gain / Math.max(.6, dist) * 2.2;
  s.connect(g); g.connect(lp);
  let p = null;
  if (ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); lp.connect(p); p.connect(bus); }
  else lp.connect(bus);
  lp.connect(send); send.connect(verbIn);
  // 다 울리면 연결을 끊어 오래 켜 둬도 노드가 쌓이지 않게 해요.
  s.onended = () => unhook([s, g, lp, send, p].filter(Boolean));
  s.start(ctx.currentTime + Math.max(0, at));
}

// ── 소리 만들기 ──
// 시험지 넘기기: 들어 올림(사각) → 넘김(바스락 잔결) → 내려앉음(툭)
function pageTurn() {
  const len = rnd(.55, .9), n = N(len), x = white(n), env = new Float32Array(n);
  const flipA = rnd(.12, .2) * SR, flipB = flipA + rnd(.18, .3) * SR, land = Math.floor(Math.min(n - 1, flipB + rnd(.02, .06) * SR));
  let spike = 0;
  for (let i = 0; i < n; i++) {
    let e = i < flipA ? .18 * (i / flipA) : i < flipB ? .55 + .45 * Math.sin(Math.PI * (i - flipA) / (flipB - flipA)) : .5 * Math.exp(-(i - flipB) / (.05 * SR));
    if (i > flipA * .6 && i < flipB && Math.random() < .004) spike = rnd(.6, 1.6);
    spike *= .992;
    env[i] = e * (.35 + spike);
  }
  for (let i = 0; i < n; i++) x[i] *= env[i];
  let y = filt(filt(x, 'hp', 900), 'bp', rnd(2200, 3400), .55);
  const thud = white(N(.12)); for (let i = 0; i < thud.length; i++) thud[i] *= Math.exp(-i / (.025 * SR));
  const t2 = filt(thud, 'lp', 260);
  for (let i = 0; i < t2.length && land + i < n; i++) y[land + i] += t2[i] * 2.5;
  return norm(y);
}
// 종이 사르륵(시험지 정리·문지르기)
function shuffle() {
  const n = N(rnd(.6, 1.2)), x = white(n), r = rnd(4, 9);
  for (let i = 0; i < n; i++) { const t = i / n; x[i] *= Math.sin(Math.PI * t) * (.55 + .45 * Math.sin(2 * Math.PI * r * i / SR + Math.sin(i / 900))); }
  return norm(filt(filt(x, 'hp', 700), 'bp', rnd(1500, 2400), .6));
}
// 사인펜으로 쓰기: 획마다 사각사각, 끝에 가끔 톡
function writing() {
  const strokes = Math.floor(rnd(4, 11)), parts = [];
  let total = 0;
  for (let k = 0; k < strokes; k++) {
    const d = rnd(.07, .26), gap = rnd(.03, .16), n = N(d), x = white(n);
    let grit = 0;
    for (let i = 0; i < n; i++) { grit += .08 * ((Math.random() * 2 - 1) - grit); x[i] *= Math.pow(Math.sin(Math.PI * i / n), .6) * (.55 + 3 * Math.abs(grit)); }
    parts.push([filt(filt(x, 'hp', 1800), 'bp', rnd(3200, 5600), 1.1), total]);
    total += d + gap;
  }
  const out = new Float32Array(N(total + .1));
  parts.forEach(([p, o]) => mix(out.subarray(N(o)), p));
  if (Math.random() < .5) { const i0 = N(total); const tap = white(N(.03)); for (let i = 0; i < tap.length; i++) tap[i] *= Math.exp(-i / (.004 * SR)); mix(out.subarray(Math.min(i0, out.length - tap.length)), filt(tap, 'bp', 1400, 6), 2); }
  return norm(out);
}
// 기침: 숨 들이쉼 → 성대가 터지듯 열림 → 목소리 섞인 바람 소리(모음 공명)
function cough() {
  const times = Math.random() < .55 ? 1 : Math.random() < .7 ? 2 : 3, f0 = Math.random() < .5 ? rnd(105, 140) : rnd(190, 240);
  const vowel = pick([[620, 1150, 2600], [700, 1250, 2500], [540, 950, 2450]]);
  const segs = []; let t = 0;
  if (Math.random() < .5) { const n = N(.28), x = white(n); for (let i = 0; i < n; i++) x[i] *= .12 * (i / n); segs.push([filt(x, 'bp', 2200, .8), 0]); t = .33; }
  for (let k = 0; k < times; k++) {
    const d = rnd(.2, .34) * (k ? .8 : 1), n = N(d), ex = white(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const tt = i / SR, e = (1 - Math.exp(-tt / .006)) * Math.exp(-tt / (d * .35));
      ph += (f0 * (1 - tt * .6)) / SR; if (ph > 1) ph -= 1;
      ex[i] = (ex[i] * .8 + (ph < .12 ? 1.4 : -.15) * .55 * Math.exp(-tt / .09)) * e;
    }
    const y = filt(ex, 'bp', vowel[0], 3); mix(y, filt(ex, 'bp', vowel[1], 4), .7); mix(y, filt(ex, 'bp', vowel[2], 5), .35); mix(y, filt(ex, 'hp', 3000), .18);
    segs.push([y, t]); t += d + rnd(.06, .14);
  }
  const out = new Float32Array(N(t + .1)); segs.forEach(([s, o]) => mix(out.subarray(N(o)), s));
  return norm(out);
}
// 의자: 나무 삐걱(마찰로 떨리는 소리) 또는 바닥에 끌리는 소리
function chair() {
  if (Math.random() < .55) {
    const d = rnd(.25, .6), n = N(d), exc = new Float32Array(n);
    let next = 0, rate = rnd(28, 55); const sweep = rnd(1.4, 2.6);
    for (let i = 0; i < n; i++) { if (i >= next) { exc[i] = rnd(.6, 1); next = i + SR / (rate * (1 + (sweep - 1) * Math.sin(Math.PI * i / n)) * rnd(.85, 1.15)); } }
    const env = i => Math.sin(Math.PI * i / n);
    const y = filt(exc, 'bp', rnd(380, 520), 14); mix(y, filt(exc, 'bp', rnd(850, 1100), 16), .6); mix(y, filt(exc, 'bp', rnd(1600, 2100), 18), .3);
    for (let i = 0; i < n; i++) y[i] *= env(i);
    return norm(y);
  }
  const d = rnd(.18, .45), n = N(d), x = white(n);
  for (let i = 0; i < n; i++) x[i] *= Math.sin(Math.PI * i / n) * (.6 + .4 * Math.sin(i / (SR / rnd(60, 140))));
  const y = filt(filt(x, 'bp', rnd(700, 1100), 2), 'lp', 2200);
  const th = white(N(.1)); for (let i = 0; i < th.length; i++) th[i] *= Math.exp(-i / (.02 * SR));
  mix(y.subarray(Math.max(0, n - th.length)), filt(th, 'lp', 180), 3);
  return norm(y);
}
// 발소리 한 걸음: 뒤꿈치 쿵 + 밑창 탁
function step(heavy = 1) {
  const n = N(.22), out = new Float32Array(n);
  const h = white(N(.09)); for (let i = 0; i < h.length; i++) h[i] *= Math.exp(-i / (.014 * SR));
  mix(out, filt(h, 'lp', rnd(150, 230), 1.2), 3 * heavy);
  let ph = 0; const f = rnd(70, 95);
  for (let i = 0; i < N(.08); i++) { ph += f / SR; out[i] += Math.sin(2 * Math.PI * ph) * Math.exp(-i / (.02 * SR)) * .6 * heavy; }
  const c = white(N(.03)); for (let i = 0; i < c.length; i++) c[i] *= Math.exp(-i / (.005 * SR));
  mix(out.subarray(N(rnd(.05, .08))), filt(c, 'bp', rnd(1500, 2400), 2.5), 1.1);
  return norm(out);
}
// 벽시계 초침: 짧은 톡 + 금속 울림, 똑/딱 번갈아
let tickAlt = 0;
function tick() {
  const n = N(.06), x = new Float32Array(n), f = tickAlt++ % 2 ? 2650 : 2950;
  const c = white(N(.004)); x.set(filt(c, 'hp', 2000));
  let ph = 0; for (let i = 0; i < n; i++) { ph += f / SR; x[i] += Math.sin(2 * Math.PI * ph) * Math.exp(-i / (.008 * SR)) * .35; }
  return norm(x);
}

const SOUNDS = {
  paper: v => (Math.random() < .7 ? play(pageTurn(), { gain: v * .55, pan: rnd(-.9, .9), dist: rnd(1, 3.2) }) : play(shuffle(), { gain: v * .35, pan: rnd(-.9, .9), dist: rnd(1, 3) })),
  pencil: v => play(writing(), { gain: v * .32, pan: rnd(-.8, .8), dist: rnd(.8, 2.4) }),
  cough: v => play(cough(), { gain: v * .7, pan: rnd(-.9, .9), dist: rnd(2, 4.5) }),
  chair: v => play(chair(), { gain: v * .45, pan: rnd(-.9, .9), dist: rnd(1.5, 4) }),
  steps: v => {
    const n = Math.floor(rnd(5, 11)), from = rnd(-1, 1), to = -from * rnd(.4, 1), gap = rnd(.5, .62), heavy = rnd(.7, 1.1);
    for (let i = 0; i < n; i++) { const t = i / (n - 1); play(step(heavy), { gain: v * .5 * (i % 2 ? .85 : 1), pan: from + (to - from) * t, dist: 1.6 + 1.6 * Math.abs(t - .5) * 2, at: i * gap * rnd(.95, 1.05) }); }
  },
};
const RATE = { paper: [5, 16], pencil: [1.5, 6], cough: [35, 110], chair: [22, 65], steps: [45, 110] };

function schedule(name) {
  const [a, b] = RATE[name];
  const wait = (a + Math.random() * (b - a)) * 1000 * (1.3 - lvl(levels[name]));
  const id = setTimeout(() => { timers.delete(id); if (levels[name] > 0) { try { SOUNDS[name](lvl(levels[name])); } catch {} } schedule(name); }, wait);
  timers.add(id);
}

// 실내 공조음: 낮게 깔리는 바람 + 아주 약한 기계 웅웅, 천천히 숨 쉬듯 변함
function roomTone() {
  const len = 6, n = N(len), b = ctx.createBuffer(2, n, SR);
  for (let c = 0; c < 2; c++) {
    let br = 0; const x = new Float32Array(n);
    for (let i = 0; i < n; i++) { br = (br + .02 * (Math.random() * 2 - 1)) / 1.02; x[i] = br * 3.5; }
    const air = filt(white(n), 'bp', 520, .5); mix(x, air, .06);
    for (let i = 0; i < n; i++) x[i] += (Math.sin(2 * Math.PI * 60 * i / SR) * .012 + Math.sin(2 * Math.PI * 120 * i / SR) * .006);
    const fade = N(.25); for (let i = 0; i < fade; i++) { const a = i / fade; x[i] = x[i] * a + x[n - fade + i] * (1 - a); }
    let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m > .95) for (let i = 0; i < n; i++) x[i] *= .95 / m;
    b.getChannelData(c).set(x);
  }
  const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = 0; s.loopEnd = len - .25;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const g = ctx.createGain(); g.gain.value = lvl(levels.hum) * .5;
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = .07; lg.gain.value = lvl(levels.hum) * .1;
  lfo.connect(lg); lg.connect(g.gain);
  s.connect(lp); lp.connect(g); g.connect(bus); s.start(); lfo.start();
  return [s, g, lfo, lg, lp];
}

export function startNoise(lv) {
  stopNoise(); if (!ac()) return;
  levels = {}; for (const k of NAMES) if (lv && k in lv) levels[k] = lvl(lv[k]);
  roomNodes = roomTone();
  Object.keys(RATE).forEach(schedule);
  timers.add(setInterval(() => { if (levels.clock > 0) { try { play(tick(), { gain: levels.clock * .3, pan: .65, dist: 3 }); } catch {} } }, 1000));
}
export function setLevel(name, v) {
  if (!NAMES.includes(name)) return;
  levels[name] = v = lvl(v);
  if (name === 'hum' && roomNodes[1]) { roomNodes[1].gain.value = v * .5; roomNodes[3].gain.value = v * .1; }
}
export function setMaster(v) { if (!ac() || !Number.isFinite(+v)) return; master.gain.value = Math.max(0, Math.min(1.5, +v)); }
export function stopNoise() {
  timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers.clear();
  drop(roomNodes); roomNodes = [];
}
export function previewSound(name) {
  if (!ac()) return;
  if (name === 'clock') { for (let i = 0; i < 3; i++) play(tick(), { gain: .35, pan: .65, dist: 2.5, at: i }); return; }
  if (name === 'hum') { const was = levels.hum; levels.hum = .7; const nodes = roomTone(); levels.hum = was; setTimeout(() => drop(nodes), 2500); return; }
  SOUNDS[name]?.(.8);
}

// 마킹데이 고유 차임: 학교 스피커로 울리는 종소리처럼 (실제 종 배음 + 스피커 대역 + 교실 울림)
const BELL = [[.5, .5], [1, 1], [1.19, .45], [1.5, .3], [2, .4], [2.52, .2], [3, .15], [4.17, .08]];
function chime(freq, t, dur = 2.6, vol = .22) {
  const spk = ctx.createBiquadFilter(); spk.type = 'bandpass'; spk.frequency.value = 1400; spk.Q.value = .35;
  const g = ctx.createGain(); g.gain.value = vol;
  const send = ctx.createGain(); send.gain.value = .5;
  spk.connect(g); g.connect(master); g.connect(send); send.connect(verbIn);
  let left = BELL.length;
  BELL.forEach(([r, a], k) => {
    const o = ctx.createOscillator(), e = ctx.createGain(), tau = dur / Math.pow(r + .3, .7);
    o.frequency.value = freq * r * (k === 1 ? 1 : 1 + rnd(-.002, .002));
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a, t + .004);
    e.gain.exponentialRampToValueAtTime(.0001, t + tau);
    o.connect(e); e.connect(spk); o.start(t); o.stop(t + tau + .05);
    o.onended = () => { unhook([o, e]); if (!--left) unhook([spk, g, send]); };
  });
}
export function bell(kind) {
  if (!ac()) return; const t = ctx.currentTime + .03;
  const seq = { ready: [659.3, 784], start: [523.3, 659.3, 784, 1046.5], warn: [880, 698.5], end: [1046.5, 784, 659.3, 523.3] }[kind] || [880];
  seq.forEach((f, i) => chime(f, t + i * .62, i === seq.length - 1 ? 3.4 : 2.4));
}
