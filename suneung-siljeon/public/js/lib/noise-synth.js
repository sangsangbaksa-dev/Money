// 시험장 소음 엔진의 재료: 녹음 파일 목록, 교실 울림(임펄스 응답), 안내 차임.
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

// 수능실전 고유 차임 (예비령·본령·종료령·안내): 종소리처럼 배음을 섞고 잔향을 조금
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
