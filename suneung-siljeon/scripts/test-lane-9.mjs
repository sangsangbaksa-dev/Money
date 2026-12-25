// node suneung-siljeon/scripts/test-lane-9.mjs
// 시험장 소음 엔진을 가짜 Web Audio로 돌려 봅니다: 빈도 변경, 켜고 끄기 반복, 탭 숨김.
import assert from 'node:assert/strict';

// 예약된 타이머를 들여다보기 위해 setTimeout을 감쌉니다.
const pending = new Map(), realSet = setTimeout, realClear = clearTimeout;
globalThis.setTimeout = (f, ms, ...a) => {
  const id = realSet(() => { pending.delete(id); f(...a); }, ms);
  pending.set(id, { ms, at: Date.now() });
  return id;
};
globalThis.clearTimeout = id => { pending.delete(id); realClear(id); };

const on = {}, doc = { visibilityState: 'visible', body: { dataset: { view: 'noise' } },
  addEventListener(t, f) { (on[t] ||= []).push(f); } };
const fire = t => (on[t] || []).forEach(f => f());
class Param {
  constructor(v = 0) { this.value = v; }
  setValueAtTime() {} linearRampToValueAtTime() {} exponentialRampToValueAtTime(v) { if (!v) throw new RangeError(); }
  setTargetAtTime(v) { this.value = v; } cancelScheduledValues() {} cancelAndHoldAtTime() {}
}
class Node { constructor(c) { this.context = c; } connect(n) { return n; } disconnect() {} }
const playing = new Set();
class Src extends Node {
  constructor(c) { super(c); this.playbackRate = new Param(1); this.ev = []; }
  addEventListener(_, f) { this.ev.push(f); }
  start() { playing.add(this); }
  stop(t = 0) { if (t <= this.context.currentTime && !this.ended) { this.ended = true; playing.delete(this); queueMicrotask(() => { this.onended?.(); this.ev.forEach(f => f()); }); } }
}
class Buf {
  constructor(ch, len, sr) { Object.assign(this, { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr }); this.d = Array.from({ length: ch }, () => new Float32Array(len)); }
  getChannelData(i) { return this.d[i]; }
}
class Ctx {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; this.destination = new Node(this); }
  createGain() { const n = new Node(this); n.gain = new Param(1); return n; }
  createDynamicsCompressor() { const n = new Node(this); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = new Param(); return n; }
  createConvolver() { return new Node(this); }
  createBiquadFilter() { const n = new Node(this); n.frequency = new Param(); return n; }
  createStereoPanner() { const n = new Node(this); n.pan = new Param(); return n; }
  createAnalyser() { return new Node(this); }
  createBuffer(c, l, s) { return new Buf(c, l, s); }
  createBufferSource() { return new Src(this); }
  decodeAudioData(a, ok) { const b = new Buf(1, this.sampleRate * 4, this.sampleRate); ok(b); return Promise.resolve(b); }
  createOscillator() { const o = new Src(this); o.frequency = new Param(); return o; }
  resume() { return Promise.resolve(); }
}
globalThis.document = doc;
globalThis.window = { AudioContext: Ctx };
globalThis.fetch = () => Promise.reject(new Error('offline'));   // 원본 없으면 무음

const N = await import('../public/js/lib/noise.js');
const tick = () => new Promise(r => realSet(r, 0)), wait = ms => new Promise(r => realSet(r, ms));
const lv = { hum: .4, clock: .25, pencil: .4, paper: .35, cough: .2, chair: .15, steps: .25 };
const longest = () => Math.max(...[...pending.values()].map(p => p.ms - (Date.now() - p.at)));

// 1) 1단계(간격 2.6배)에서 5단계(0.4배)로 올리면 이미 예약된 소리도 앞당겨집니다.
N.setFreq(2.6); N.startNoise(lv);
const slow = longest();
assert.ok(slow > 300 * 1000, '1단계 기침 간격이 길어야 함');
N.setFreq(.4);
assert.ok(longest() <= slow * .4 / 2.6 + 50, '빈도를 올렸는데 예약된 소리가 그대로 늦음');
N.setFreq(.4);   // 같은 값은 아무 것도 바꾸지 않음
N.stopNoise(); await tick();
assert.equal(longest(), -Infinity, '멈춘 뒤 예약이 남음');

// 1-1) 시스템 시계를 뒤로 맞춰도 남은 시간이 부풀지 않고, 0·음수·숫자가 아닌 빈도는 무시합니다.
N.setFreq(1); N.startNoise(lv);
const maxMs = () => Math.max(...[...pending.values()].map(p => p.ms));
const normal = maxMs(), realNow = Date.now;
Date.now = () => realNow() - 3600e3;
N.setFreq(.62);
Date.now = realNow;
assert.ok(maxMs() <= normal * .62 + 50, '시계를 바꾸자 예약이 크게 밀림');
const count = pending.size;
for (const bad of [0, -1, NaN, 'x', Infinity]) N.setFreq(bad);
assert.equal(pending.size, count, '잘못된 빈도에 예약이 바뀜');
N.stopNoise(); N.setFreq(1); await tick();

// 녹음이 준비되기 전에는 합성 바탕음을 만들지 않습니다.
N.startNoise(lv); await tick(); assert.equal(playing.size,0); N.stopNoise();
let release;
const delayed = new Promise(resolve => { release = resolve; });
globalThis.fetch = async url => {
  if (!/room1\.mp3$|clock1\.mp3$/.test(String(url))) return {ok:false};
  await delayed;
  return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};
};
N.startNoise(lv); await wait(1900);
assert.equal(playing.size,0,'실제 녹음 대기 중 무음 유지');
release(); await tick(); await tick();
assert.equal(playing.size,2,'늦게 도착한 바탕음이 정확히 한 번 재생');
N.stopNoise(); await tick(); assert.equal(playing.size,0);

// 2) 켜고 끄기를 여러 번 반복해도 바탕음은 두 개(공조음·초침)만 남습니다.
N.setFreq(1);
for (let i = 0; i < 6; i++) { N.startNoise(lv); N.stopNoise(); }
N.startNoise(lv);
await wait(1900); await tick();
assert.equal(playing.size, 2, '반복 후 바탕음 개수');

// 3) 다른 화면에서 탭을 숨기면 멈추고, 돌아오면 다시 켜집니다. 시험 화면은 계속 재생합니다.
doc.visibilityState = 'hidden'; fire('visibilitychange'); await tick();
assert.equal(playing.size, 0, '숨긴 동안 재생');
doc.visibilityState = 'visible'; fire('visibilitychange'); await tick();
assert.equal(playing.size, 2, '돌아온 뒤 바탕음');
doc.body.dataset.view = 'exam';
doc.visibilityState = 'hidden'; fire('visibilitychange'); await tick();
assert.equal(playing.size, 2, '시험 중에는 숨겨도 계속');
doc.visibilityState = 'visible'; fire('visibilitychange'); await tick();
N.stopNoise(); await tick();
assert.equal(playing.size, 0);

// 4) 숨긴 상태에서 켜면 돌아올 때 한 번만 켜집니다.
doc.body.dataset.view = 'noise'; doc.visibilityState = 'hidden';
N.startNoise(lv); await wait(1900); await tick();
assert.equal(playing.size, 0);
doc.visibilityState = 'visible'; fire('visibilitychange'); await tick();
assert.equal(playing.size, 2);
N.stopNoise(); await tick();

// 5) 음량은 0~1, 전체 음량은 0~1.5 밖의 값이나 숫자가 아닌 값을 받아도 깨지지 않습니다.
N.setLevel('hum', 7); N.setLevel('hum', -1); N.setLevel('nope', .5); N.setMaster('x'); N.setMaster(9);
await N.previewSound('hum', 0);
assert.equal(playing.size, 0);
console.log('LANE 9 OK');
process.exit(0);
