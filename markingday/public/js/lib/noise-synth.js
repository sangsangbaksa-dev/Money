// 시험장 소음 엔진의 재료: 녹음 파일 목록, 교실 울림(임펄스 응답), 녹음 대신 쓰는 짧은 합성음.
// ctx(AudioContext)를 받아서 만들기만 해요. 상태는 noise.js가 들고 있어요.

export const FILES = {
  room: ['room1', 'room2'],
  pencil: ['pencil1', 'pencil2', 'pencil3', 'pencil4', 'pencil5'],
  click: ['click1', 'click2'],
  paper: ['page1', 'page2', 'page3', 'page4'],
  cough: ['cough1', 'cough2', 'cough3'],
  sniff: ['sniff1'],
  chair: ['chair1'],
  knock: ['knock1', 'knock2'],
  step: ['step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'step7', 'step8'],
  clock: ['clock1'],
};

export function roomIR(ctx, rt60) {
  const sr = ctx.sampleRate || 44100, len = Math.floor(sr * rt60 * 1.5), ir = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch), k = 6.9 / (rt60 * sr);
    let lp = 0;
    for (let i = 0; i < len; i++) { const a = 1 - Math.min(.9, i / len * 1.3); lp += a * ((Math.random() * 2 - 1) - lp); d[i] = lp * Math.exp(-k * i) * .3; }
  }
  return ir;
}

// 끝을 처음과 살짝 겹쳐서 공조음이 반복될 때 나는 딱 소리를 줄입니다.
// 초침은 녹음의 두 초를 정확히 반복합니다. 시간축이 짧아지면 실제 시계보다 빨라집니다.
const loops = new WeakMap();
export function loopPoints(buffer, clock = false) {
  if (loops.has(buffer)) return loops.get(buffer);
  const { sampleRate: sr, length } = buffer, ticks = clock && length > sr * 2.55;
  const start = ticks ? Math.round(sr * .5) : 0;
  const blend = Math.min(Math.floor(length / 4), Math.round(sr * (ticks ? .012 : .22)));
  const end = ticks ? start + sr * 2 : length - blend;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < blend; i++) {
      const f = Math.PI * .5 * i / blend;
      data[start + i] = data[end + i] * Math.cos(f) + data[start + i] * Math.sin(f);
    }
  }
  const bounds = { start: start / sr, end: end / sr };
  loops.set(buffer, bounds);
  return bounds;
}

const synth = {};
export function synthHum(ctx) {
  if (synth.hum) return synth.hum;
  const sr = ctx.sampleRate || 44100, n = Math.floor(sr * 4), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  let br = 0;
  for (let i = 0; i < n; i++) { br = (br + .012 * (Math.random() * 2 - 1)) / 1.012; d[i] = br; }
  let m = 1e-6; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i]));
  for (let i = 0; i < n; i++) d[i] *= .32 / m;
  return (synth.hum = b);
}
export function synthTick(ctx) {
  if (synth.tick) return synth.tick;
  const sr = ctx.sampleRate || 44100, b = ctx.createBuffer(1, 3 * sr, sr), d = b.getChannelData(0);
  for (const sec of [1, 2]) {
    const gap = sec === 1 ? .032 : .024, decay = 1 - Math.exp(-10500 / sr);
    let shell = 0;
    for (let i = 0; i < sr * .11; i++) {
      const t = i / sr;
      const drive = Math.exp(-t / .015) + (t > gap ? Math.exp(-(t - gap) / .008) * .64 : 0);
      shell += (Math.random() * 2 - 1 - shell) * decay;
      d[sec * sr + i] = .93 * drive * shell;
    }
  }
  return (synth.tick = b);
}

// 첫 접속에서 녹음이 늦어지면 종이를 펴는 마찰과 짧은 구김을 직접 만듭니다.
// 종이가 휘는 지점, 펴지는 속도, 잔주름의 크기를 다르게 해서 세 장을 만들어 둡니다.
export function synthPages(ctx) {
  if (synth.pages) return synth.pages;
  const sr = ctx.sampleRate, n = Math.floor(sr * 2.1);
  const hi = 1 - Math.exp(-2 * Math.PI * 4450 / sr), lo = 1 - Math.exp(-2 * Math.PI * 680 / sr);
  // 샘플링 주파수가 높아져도 같은 대역에서 종이 소리의 크기를 유지합니다.
  const scale = Math.sqrt(sr / 28000), fall = Math.exp(-1 / (sr * .006));
  const page = (peak, width) => {
    const b = ctx.createBuffer(1, n, sr), data = b.getChannelData(0);
    let air = 0, body = 0, fold = 0, pressure = 0, target = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      if (Math.random() < 48 / sr) target = .35 + Math.random();
      if (Math.random() < 17 / sr) fold = .3 + Math.random() * .8;
      fold *= fall;
      pressure += (target - pressure) * (130 / sr);
      air += hi * (Math.random() * 2 - 1 - air);
      body += lo * (air - body);
      const sweep = Math.exp(-(((t - peak) / width) ** 2)) + .38 * Math.exp(-(((t - peak - .28) / .11) ** 2));
      data[i] = scale * (.56 * air + .72 * body) * (.018 + sweep * (.22 * pressure + fold));
    }
    return b;
  };
  return (synth.pages = { page1: page(1.14, .27), page2: page(.62, .19), page3: page(.84, .21) });
}

// 마킹데이 고유 차임 (예비령·본령·종료령·안내): 종소리처럼 배음을 섞고 잔향을 조금
export function tone(ctx, comp, wetBus, freq, start, dur, gain, ringing) {
  [[1, 1], [2.01, .35], [3.02, .12]].forEach(([m, a]) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq * m;
    g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(gain * a, start + .015);
    g.gain.exponentialRampToValueAtTime(.0001, start + dur / m ** .5);
    o.connect(g); g.connect(comp); g.connect(wetBus);
    ringing.set(o, { volume: g.gain, at: start });
    o.onended = () => { ringing.delete(o); o.disconnect(); g.disconnect(); };
    o.start(start); o.stop(start + dur + .05);
  });
}
