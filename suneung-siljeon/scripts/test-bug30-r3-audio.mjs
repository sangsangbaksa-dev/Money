// node suneung-siljeon/scripts/test-bug30-r3-audio.mjs
// 본령·안내방송이 다른 소리의 전환이나 화면 복귀와 겹칠 때도 빠지거나 두 번 나오지 않는지 가짜 오디오로 봅니다.
import assert from 'node:assert/strict';

const listeners = {}, add = (type, fn) => (listeners[type] ??= []).push(fn);
const fire = type => { for (const fn of listeners[type] || []) fn({ type }); };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const players = [];
class Player {
  paused = true; ended = false; duration = NaN; volume = 1; src = ''; currentTime = 0; muted = false;
  constructor() { players.push(this); }
  load() {} removeAttribute() { this.src = ''; }
  async play() { this.paused = false; }
  pause() { this.paused = true; }
}
const starts = [], sounding = new Set(), t0 = performance.now();
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
let ctx, decodeMs = 0, offline = false;
const node = () => ({ context: ctx, gain: param(), frequency: param(), Q: param(), delayTime: param(), connect() {}, disconnect() {} });
class Context {
  constructor() { ctx = this; }
  state = 'running'; sampleRate = 1000; destination = {};
  get currentTime() { return (performance.now() - t0) / 1000; }
  createGain() { return node(); } createBiquadFilter() { return node(); } createConvolver() { return node(); } createDelay() { return node(); }
  createBuffer(n, len, rate) { const data = Array.from({ length: n }, () => new Float32Array(len)); return { name: 'tone', duration: len / rate, getChannelData: i => data[i] }; }
  createBufferSource() {
    const ended = [];
    const src = { ...node(), addEventListener: (_, fn) => ended.push(fn),
      start(at, offset) { starts.push({ src, name: src.buffer.name, offset, at }); sounding.add(src); },
      stop(at) { if (at > ctx.currentTime + .1 || !sounding.delete(src)) return; queueMicrotask(() => { src.onended?.(); ended.forEach(fn => fn()); }); } };
    return src;
  }
  async decodeAudioData(data) { await sleep(decodeMs); return { name: data.name, duration: 40, length: 40, sampleRate: 1, numberOfChannels: 1, getChannelData: () => new Float32Array(40) }; }
  async resume() {}
}
globalThis.document = { visibilityState: 'visible', body: { dataset: { view: 'exam' } }, addEventListener: add, removeEventListener() {} };
globalThis.Audio = Player;
globalThis.window = { Audio: Player, AudioContext: Context, addEventListener: add, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
globalThis.BroadcastChannel = class { postMessage() {} };
globalThis.fetch = async url => { if (offline) throw Error('offline'); return { ok: true, arrayBuffer: async () => ({ name: String(url).split('/').at(-1) }) }; };
URL.createObjectURL = () => 'blob:1'; URL.revokeObjectURL = () => {};
const stored = new Map();
globalThis.indexedDB = { databases: async () => [], open() {
  const req = { result: { transaction() {
    const tx = { objectStore: () => ({ getAllKeys: () => ({ result: [...stored.keys()] }),
      get: k => { const r = { result: stored.get(k) }; queueMicrotask(() => r.onsuccess?.()); return r; } }) };
    setTimeout(() => tx.oncomplete?.(), 1);
    return tx;
  } } };
  queueMicrotask(() => req.onsuccess());
  return req;
} };

const { startNoise, startPersonalRoom, stopNoise } = await import('../public/js/lib/noise.js');
const { announce, dropAudioCache, silence } = await import('../public/js/lib/exam-audio.js');
const { scriptFor } = await import('../public/js/lib/broadcast.js');
const { prepareRecordings } = await import('../public/js/lib/exam-recordings.js');
const cue = id => scriptFor('kor').find(e => e.id === id);
const notes = [], onFallback = note => notes.push(note);
const flips = () => starts.filter(s => s.name.startsWith('page') && sounding.has(s.src)).length;
const reset = () => { silence(); stopNoise(); dropAudioCache(); starts.length = notes.length = 0; sounding.clear(); };

// 1. 국어 시간에 고른 내 녹음을 읽지 못해 기본 소리로 바뀌어도, 본령의 첫 장 넘김은 그대로 들립니다.
for (const ms of [20, 400]) { // 첫 장을 기다리는 동안, 이미 넘기는 동안
  startPersonalRoom({}, 0, () => startNoise({ hum: .5, paper: .8 }));
  announce('kor', cue('start'), { paper: .8, onFallback });
  await sleep(ms); players.at(-1).onerror?.(); await sleep(450 - ms);
  assert.ok(flips() >= 10, `${ms}ms 뒤 전환: 첫 장 ${flips()}`);
  reset();
}

// 2. 녹음을 읽는 짧은 사이에 화면으로 돌아와도(목록을 다시 확인해도) 같은 녹음으로 방송합니다.
stored.set(3, { slice: () => ({ name: 'original' }) });
fire('visibilitychange'); await prepareRecordings();
decodeMs = 80;
for (const voice of ['original', 'on']) {
  announce('kor', cue('pre'), { voice, onFallback });
  await sleep(40); fire('visibilitychange'); await sleep(250);
  assert.deepEqual([starts.map(s => s.name), notes], [['original'], []], voice);
  reset();
}
decodeMs = 0; stored.clear(); fire('visibilitychange'); await prepareRecordings();

// 3. 앞 방송이 끝나기 전에 다음 방송이 시작되면 앞 방송은 멎고, 다음 방송만 한 번 나옵니다.
decodeMs = 30;
announce('kor', cue('pre'), { onFallback }); await sleep(10);
announce('kor', cue('ready'), { onFallback }); await sleep(150);
assert.deepEqual(starts.filter(s => sounding.has(s.src)).map(s => s.name), ['tone', 'kor-ready.mp3', 'after-ready.mp3']);
reset(); decodeMs = 0;

// 4. 녹음을 받지 못해 예비 음성으로 넘어갈 때도 타종은 한 번만 울리고, 멈춘 뒤에는 늦게 나오지 않습니다.
offline = true;
announce('kor', cue('ready'), { onFallback }); await sleep(30);
assert.deepEqual(starts.map(s => s.name), ['tone']);
reset();
let played = 0;
Player.prototype.play = async function () { played++; this.paused = false; };
announce('kor', cue('in'), { onFallback }); await sleep(30); silence(); await sleep(150);
assert.equal(played, 0, '멈춘 방송이 뒤늦게 나오지 않습니다');
assert.equal(sounding.size, 0);
announce('kor', cue('in'), { onFallback }); await sleep(200);
assert.equal(played, 1);
reset();
console.log('test-bug30-r3-audio ok');
process.exit(0);
