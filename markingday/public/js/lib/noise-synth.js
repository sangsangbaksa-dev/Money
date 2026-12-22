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

const synth = {};
export function synthHum(ctx) {
  if (synth.hum) return synth.hum;
  const sr = ctx.sampleRate || 44100, n = Math.floor(sr * 4), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  let br = 0;
  for (let i = 0; i < n; i++) { br = (br + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = br; }
  const fade = Math.floor(sr * .2);
  for (let i = 0; i < fade; i++) { const a = i / fade; d[i] = d[i] * a + d[n - fade + i] * (1 - a); }
  let m = 1e-6; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i]));
  for (let i = 0; i < n; i++) d[i] *= .25 / m;
  return (synth.hum = b);
}
export function synthTick(ctx) {
  if (synth.tick) return synth.tick;
  const sr = ctx.sampleRate || 44100, n = Math.floor(sr * .05), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.sin(2 * Math.PI * 2800 * i / sr) * Math.exp(-i / (sr * .006)) * .5;
  return (synth.tick = b);
}

// 마킹데이 고유 차임 (예비령·본령·종료령·안내): 종소리처럼 배음을 섞고 잔향을 조금
export function tone(ctx, comp, wetBus, freq, start, dur, gain) {
  [[1, 1], [2.01, .35], [3.02, .12]].forEach(([m, a]) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq * m;
    g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(gain * a, start + .015);
    g.gain.exponentialRampToValueAtTime(.0001, start + dur / m ** .5);
    o.connect(g); g.connect(comp); g.connect(wetBus);
    o.onended = () => [o, g].forEach(n => n.disconnect());
    o.start(start); o.stop(start + dur + .05);
  });
}
