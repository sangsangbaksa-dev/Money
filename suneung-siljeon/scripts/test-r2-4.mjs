// node suneung-siljeon/scripts/test-r2-4.mjs
// 교실용 타이머: 멈춰 있던 소리를 깨워 종료음을 울리고, 깨우지 못하면 알리며, 진행 화면은 꺼지지 않게 합니다.
import assert from 'node:assert/strict';

const wait = ms => new Promise(r => setTimeout(r, ms));
let skew = 0;
const now0 = performance.now.bind(performance), date0 = Date.now;
performance.now = () => now0() + skew;
Date.now = () => date0() + skew;

// 아무 메서드나 받아 주는 오디오 노드·캔버스 대역
const node = () => new Proxy({ gain: { value: 1 } }, {
  get: (t, k) => k in t ? t[k] : (k === 'then' ? undefined : () => node()),
  set: (t, k, v) => { t[k] = v; return true; },
});
let started = 0, resumeMode = 'ok';
class FakeContext {
  constructor() { this.state = 'running'; this.sampleRate = 800; this.currentTime = 0; this.destination = node(); }
  createBuffer(ch, len) { const d = [...Array(ch)].map(() => new Float32Array(len)); return { duration: len / 800, getChannelData: i => d[i] }; }
  createBufferSource() { const s = node(); s.start = () => { started++; }; return s; }
  createGain() { return node(); }
  createConvolver() { return node(); }
  createBiquadFilter() { return node(); }
  createDynamicsCompressor() { return node(); }
  createAnalyser() { return node(); }
  createDelay() { return node(); }
  decodeAudioData() { return Promise.reject(Error('none')); }
  resume() {
    if (resumeMode === 'ok') return new Promise(r => setTimeout(() => { this.state = 'running'; r(); }, 30));
    return new Promise(() => {}); // iOS interrupted: 끝나지 않음
  }
}

const els = new Map();
const el = sel => {
  if (els.has(sel)) return els.get(sel);
  const attrs = { href: 'intro.html?set=202801&subject=kor#trial' };
  const e = {
    hidden: false, disabled: false, textContent: '', style: {}, dataset: {},
    classList: { toggle() {}, add() {}, remove() {} },
    setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: k => attrs[k],
    querySelector: s => el(sel + ' ' + s), append() {}, addEventListener() {},
    focus() { document.activeElement = e; }, select() {},
    getContext: () => node(),
  };
  els.set(sel, e);
  return e;
};
const docEvents = new EventTarget();
let awake = [];
globalThis.document = {
  hidden: false, visibilityState: 'visible', body: { dataset: { phase: 'ready' } }, activeElement: null,
  querySelector: el, querySelectorAll: () => [], createElement: () => el('new' + Math.random()),
  addEventListener: (...a) => docEvents.addEventListener(...a), documentElement: {},
};
globalThis.window = { AudioContext: FakeContext, scrollTo() {}, addEventListener() {} };
globalThis.fetch = () => Promise.reject(Error('offline'));
Object.defineProperty(globalThis, 'navigator', { value: {
  wakeLock: { request: async () => { awake.push(true); const l = new EventTarget(); l.release = async () => { awake.push(false); }; return l; } },
}, configurable: true });

await import('../public/intro/classroom.js?r2-4');
const notice = el('#notice');
const begin = () => { skew = 0; el('#begin').onclick(); };

// 1) 소리가 멈춰 있어도 깨어나면 종료음을 울립니다.
begin();
await wait(20);
assert.deepEqual(awake, [true], '진행 중 화면 꺼짐 방지');
const ctx = (await import('../public/js/lib/noise.js')).ac();
ctx.state = 'interrupted';
const before = started;
skew = 30050;
await wait(150);
assert.equal(started, before + 1, '깨운 뒤 종료음 재생');
assert.equal(notice.textContent, '30초가 지났습니다. 이제 펜을 내려놓으세요.');

// 2) 끝내 깨지 않으면 실패를 알립니다.
el('#cancel').onclick(); // 끝난 뒤의 처음으로 = 첫 화면
await wait(20);
assert.deepEqual(awake, [true, false], '첫 화면에서는 꺼짐 방지 해제');
begin();
await wait(20);
ctx.state = 'interrupted'; resumeMode = 'never';
const n = started;
skew = 30050;
await wait(1000);
assert.equal(started, n, '깨지 않으면 재생 안 함');
assert.equal(notice.textContent, '30초가 지났습니다. 종료음을 재생할 수 없습니다.');

// 3) 기다리는 사이 화면을 떠나면 늦게 울리거나 실패를 알리지 않습니다.
el('#cancel').onclick();
begin();
await wait(20);
const m = started;
ctx.state = 'interrupted';
skew = 30050;
await wait(150);
el('#show').onclick(); // 대조표로 이동
resumeMode = 'ok'; ctx.state = 'running';
await wait(900);
assert.equal(started, m, '떠난 뒤에는 울리지 않음');
assert.equal(notice.textContent, '');
console.log('R2 LANE 4 OK');
process.exit(0);
