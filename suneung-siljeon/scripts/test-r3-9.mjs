// node suneung-siljeon/scripts/test-r3-9.mjs
// 브라우저가 소리를 멈춰 둔 동안(터치 전, 전화 수신) 예약한 소리가 쌓였다가 한꺼번에 나지 않는지 봅니다.
import assert from 'node:assert/strict';

// 예약 간격을 1000배 줄여 몇 분 분량을 짧게 돌립니다.
const realSet = setTimeout;
globalThis.setTimeout = (f, ms, ...a) => realSet(f, (ms || 0) / 1000, ...a);

const doc = { visibilityState: 'visible', body: { dataset: { view: 'noise' } }, addEventListener() {} };
class Param {
  constructor(v = 0) { this.value = v; }
  setValueAtTime() {} linearRampToValueAtTime() {} exponentialRampToValueAtTime() {}
  setTargetAtTime(v) { this.value = v; } cancelScheduledValues() {} cancelAndHoldAtTime() {}
}
class Node { constructor(c) { this.context = c; } connect(n) { return n; } disconnect() {} }
let made = 0;
class Src extends Node {
  constructor(c) { super(c); this.playbackRate = new Param(1); }
  addEventListener() {} start() { if (!this.loop) made++; }   // 반복 바탕음은 깨어나면 그대로 이어지므로 세지 않습니다
  stop() { if (!this.ended) { this.ended = true; queueMicrotask(() => this.onended?.()); } }
}
class Buf {
  constructor(ch, len, sr) { Object.assign(this, { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr }); this.d = Array.from({ length: ch }, () => new Float32Array(len)); }
  getChannelData(i) { return this.d[i]; }
}
class Ctx {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'suspended'; this.destination = new Node(this); }
  createGain() { const n = new Node(this); n.gain = new Param(1); return n; }
  createDynamicsCompressor() { return this.createGain(); }
  createConvolver() { return new Node(this); }
  createBiquadFilter() { const n = new Node(this); n.frequency = new Param(); return n; }
  createStereoPanner() { const n = new Node(this); n.pan = new Param(); return n; }
  createBuffer(c, l, s) { return new Buf(c, l, s); }
  createBufferSource() { return new Src(this); }
  decodeAudioData(a, ok) { const b = new Buf(1, this.sampleRate * 4, this.sampleRate); ok(b); return Promise.resolve(b); }
  resume() { return new Promise(() => {}); }   // 터치 전이라 깨어나지 않음
}
globalThis.document = doc;
globalThis.window = { AudioContext: Ctx };
globalThis.fetch = async () => ({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)});

const N = await import('../public/js/lib/noise.js');
const wait = ms => new Promise(r => realSet(r, ms));
const lv = { hum: 0, clock: 0, pencil: .5, paper: .5, cough: .5, chair: .5, steps: .5 };

// 1) 멈춘 상태로 약 4분: 시계가 멈춰 있으니 소리를 하나도 예약하지 않아야 합니다.
N.setFreq(.4); N.startNoise(lv);
await wait(250);
const queued = made;
N.stopNoise();
assert.equal(queued, 0, `멈춘 동안 소리 ${queued}개가 쌓임`);

// 2) 깨어난 뒤에는 평소처럼 소리가 납니다.
N.ac().state = 'running';
N.startNoise(lv);
await wait(250);
N.stopNoise();
assert.ok(made > 0, '깨어난 뒤에도 소리가 나지 않음');
console.log('R3-9 OK');
process.exit(0);
