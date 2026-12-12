// 시험장 소음: 녹음 파일 없이 Web Audio로 직접 합성 (저작권 걱정 없음)
let ctx, master, noiseBuf, timers = [], humNodes = [], levels = {};

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = .8; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function burst({ dur, freq, q = 1, type = 'bandpass', gain = .5, attack = .01, pan = Math.random() * 1.6 - .8, sweep }) {
  const t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  if (sweep) f.frequency.linearRampToValueAtTime(sweep, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  src.connect(f); f.connect(g);
  if (p) { p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master);
  src.start(t, Math.random()); src.stop(t + dur + .05);
}

function tone(freq, start, dur, gain = .3) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(gain, start + .02);
  g.gain.exponentialRampToValueAtTime(.0001, start + dur);
  o.connect(g); g.connect(ctx.destination); o.start(start); o.stop(start + dur + .05);
}

const SOUNDS = {
  paper: v => { const n = 2 + Math.random() * 3; for (let i = 0; i < n; i++) setTimeout(() => burst({ dur: .08 + Math.random() * .12, freq: 2500 + Math.random() * 3000, q: .7, gain: v * .5 }), i * 45); },
  pencil: v => { const n = 6 + Math.random() * 14; for (let i = 0; i < n; i++) setTimeout(() => burst({ dur: .03 + Math.random() * .04, freq: 4000 + Math.random() * 2500, q: 3, gain: v * .22 }), i * (55 + Math.random() * 60)); },
  cough: v => { const two = Math.random() < .5; [0, two ? 260 : -1].forEach(d => d >= 0 && setTimeout(() => { burst({ dur: .25, freq: 600 + Math.random() * 300, q: 1.5, gain: v * .7, attack: .005 }); burst({ dur: .18, freq: 1600, q: 2, gain: v * .3, attack: .005 }); }, d)); },
  chair: v => burst({ dur: .35 + Math.random() * .3, freq: 250, sweep: 900 + Math.random() * 500, q: 12, gain: v * .35, attack: .05 }),
  steps: v => { const n = 4 + Math.random() * 4, pan = Math.random() * 1.6 - .8; for (let i = 0; i < n; i++) setTimeout(() => burst({ dur: .12, freq: 140, type: 'lowpass', q: 1, gain: v * .9, attack: .004, pan: pan + i * .08 }), i * 620); },
};
const RATE = { paper: [6, 18], pencil: [2, 7], cough: [40, 120], chair: [25, 70], steps: [45, 110] };

function schedule(name) {
  const [a, b] = RATE[name];
  const wait = (a + Math.random() * (b - a)) * 1000 * (1.3 - (levels[name] || 0));
  timers.push(setTimeout(() => { if (levels[name] > 0) SOUNDS[name](levels[name]); schedule(name); }, wait));
}

export function startNoise(lv) {
  ac(); stopNoise(); levels = { ...lv };
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
  const g = ctx.createGain(); g.gain.value = (levels.hum || 0) * .25;
  src.connect(f); f.connect(g); g.connect(master); src.start();
  humNodes = [src, g];
  Object.keys(RATE).forEach(schedule);
  const tick = () => { if (levels.clock > 0) burst({ dur: .02, freq: 3200, q: 8, gain: levels.clock * .25, attack: .001, pan: .6 }); };
  timers.push(setInterval(tick, 1000));
}
export function setLevel(name, v) {
  levels[name] = v;
  if (name === 'hum' && humNodes[1]) humNodes[1].gain.value = v * .25;
}
export function setMaster(v) { ac(); master.gain.value = v; }
export function stopNoise() {
  timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers = [];
  if (humNodes[0]) { try { humNodes[0].stop(); } catch (e) {} } humNodes = [];
}
export function previewSound(name) { ac(); (SOUNDS[name] || (() => burst({ dur: .3, freq: 380, type: 'lowpass', gain: .5 })))(.7); }

// 마킹데이 고유 차임 (예비령·본령·종료령·안내)
export function bell(kind) {
  ac(); const t = ctx.currentTime;
  const seq = { ready: [659, 784], start: [523, 659, 784, 1047], warn: [880, 880], end: [1047, 784, 659, 523] }[kind] || [880];
  seq.forEach((f, i) => tone(f, t + i * .45, 1.1, .25));
}
