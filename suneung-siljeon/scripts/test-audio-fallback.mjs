// node suneung-siljeon/scripts/test-audio-fallback.mjs
// 실제 음원·브라우저·기기 저장소 대신 메모리에서 재생 순서와 실패 처리를 검사합니다.
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';

const turn = () => new Promise(resolve => setImmediate(resolve));
const timers = new Map();
let now = 0, serial = 0;
Date.now = () => now;
// 오디오 시계·가상 타이머와 같은 단조 시계로 실제 타종 지연을 측정합니다.
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true });
globalThis.setTimeout = (fn, delay) => {
  const id = ++serial;
  timers.set(id, { id, at: now + delay, fn });
  return id;
};
globalThis.clearTimeout = id => timers.delete(id);
async function advance(ms) {
  await turn();
  const until = now + ms;
  for (;;) {
    const next = [...timers.values()].sort((a, b) => a.at - b.at)[0];
    if (!next || next.at > until) break;
    timers.delete(next.id);
    now = next.at;
    next.fn();
    await turn();
  }
  now = until;
}

const gains = [], starts = [], notices = [], requests = [];
const live = new Set();
let ctx, held = false, delayed = 0;
const options = { onFallback: note => notices.push(note) };
function audioNode() {
  const handlers = [];
  return {
    context: ctx,
    gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(v) { this.value = v; } },
    frequency: {}, Q: {}, delayTime: {},
    connect(target) { if (target.output) gains.push(this.gain); },
    disconnect() {},
    stop(at) { if (at == null && live.has(this)) this.finish(); },
    addEventListener(event, fn) { if (event === 'ended') handlers.push(fn); },
    start(at, offset, duration) {
      starts.push({ name: this.buffer.name || 'tone', at: at - ctx.currentTime, wall: now, offset, duration });
      this.finish = () => { live.delete(this); this.onended?.(); handlers.forEach(fn => fn()); };
      if (held) live.add(this); else queueMicrotask(this.finish);
    },
  };
}
let pending = '', offline = false;
globalThis.fetch = async url => {
  const name = String(url).split('/').at(-1);
  requests.push(name);
  if (offline) throw Error('offline');
  return { ok: true, arrayBuffer: async () => ({ name, duration: held ? 30 : 3 }) };
};
class Context extends EventTarget {
  constructor() { super(); ctx = this; }
  sampleRate = 1000;
  destination = { output: true };
  state = 'running';
  get currentTime() { return this.frozen ?? (now - delayed) / 1000; }
  createGain = audioNode;
  createConvolver = audioNode;
  createDelay = audioNode;
  createBiquadFilter = audioNode;
  createBufferSource = audioNode;
  createBuffer(c, n, rate) { return { duration: n / rate, getChannelData: () => new Float32Array(n) }; }
  async decodeAudioData(data) { return data.name === pending ? new Promise(() => {}) : data; }
}

const memory = new Map();
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', body: { dataset: { view: 'exam' } } });
globalThis.window = Object.assign(new EventTarget(), {
  AudioContext: Context,
  localStorage: {
    getItem: k => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
  },
});
globalThis.BroadcastChannel = class { postMessage() {} };
let unblock, blocked = false;
const stored = new Map([['volume', 0]]);
globalThis.indexedDB = {
  databases: async () => [],
  open() {
    const req = { result: {
      transaction() {
        const tx = { objectStore: () => ({
          getAllKeys: () => ({ result: [...stored.keys()] }),
          get: k => ({ result: stored.get(k) }),
          put: (v, k) => stored.set(k, v),
        }) };
        queueMicrotask(() => tx.oncomplete());
        return tx;
      },
    } };
    const open = () => req.onsuccess();
    if (blocked) unblock = open; else queueMicrotask(open);
    return req;
  },
};

// 이전 버전의 음량은 한 번만 옮기고, 새로 저장한 값은 녹음 저장소를 기다리지 않습니다.
const writer = await import('../public/js/lib/exam-recordings.js?writer');
await writer.prepareRecordings();
assert.equal(writer.broadcastLevel(), 0);
const [key] = memory.keys();
assert.ok(key && !key.startsWith('md.'));
assert.equal(memory.get(key), '0');
blocked = true;
for (const level of [55, 0]) {
  writer.adjustLevel(level);
  await writer.saveLevel();
  assert.equal(memory.get(key), String(level));
}
const { announce, announcementTime, dropAudioCache, setBroadcastLevel, silence } = await import('../public/js/lib/exam-audio.js');
const { broadcastLevel, prepareRecordings, saveLevel } = await import('../public/js/lib/exam-recordings.js');
const { scriptFor } = await import('../public/js/lib/broadcast.js');
const cue = id => scriptFor('kor').find(e => e.id === id);
const baselineListeners = [getEventListeners(document,'visibilitychange').length,getEventListeners(window,'pageshow').length];
const pages = () => starts.filter(s => s.name.startsWith('page'));
const cues = () => starts.filter(s => !s.name.startsWith('page'));
function reset() {
  dropAudioCache();
  requests.length = starts.length = notices.length = 0;
}
function near(a, b) { assert.ok(Math.abs(a - b) < .001, a + ' != ' + b); }

// 저장된 0%는 첫 화면에서 바로 적용하고, 첫 장 넘김은 별도로 재생합니다.
const loading = prepareRecordings();
assert.equal(broadcastLevel(), 0);
await announce('kor', cue('start'), { ...options, paper: .8 });
assert.equal(cues().length, 0);
assert.ok(requests.every(name => name.startsWith('page')));
assert.ok(pages().length >= 22);
assert.ok(pages()[0].at > .18 && pages()[0].at < .32, '지연 없는 첫 장의 자연스러운 간격');

// 저장소 지연 이후에도 정상 본령·첫 장·음성 간격을 지킵니다.
reset();
setBroadcastLevel(65);
await saveLevel();
const atOpening = now;
const opening = announce('kor', cue('start'), { ...options, paper: .8 });
await advance(250);
await opening;
assert.deepEqual(cues().map(s => s.name), ['tone', 'kor-start.mp3']);
near(cues()[0].at, 0);
near(cues()[0].duration, 3.47);
near(cues()[1].at, 4.28);
// 저장소 확인으로 실제로 250ms 지났으므로 첫 장의 대기 시간을 최대 170ms 줄입니다.
assert.equal(pages()[0].wall - atOpening, 250);
assert.ok(pages()[0].at > .019 && pages()[0].at < .141, '지연분을 반영한 첫 장 간격');
assert.ok((pages()[0].wall - atOpening) / 1000 + pages()[0].at < .4, '본령과 첫 장 시점');
unblock(); await loading;
assert.equal(broadcastLevel(), 65);
near(gains.at(-1).value, .65 * .74);
// 실제 본령 뒤 시작된 호출도 1.8초 안에서만 첫 소리를 냅니다. 시계는 조작하지 않습니다.
reset();
await announce('kor', cue('start'), { ...options, voice: 'off', paper: .8, openingLag: 1500 });
assert.ok(pages().length >= 22);
assert.ok(1.5 + pages()[0].at < 1.8);
reset();
await announce('kor', cue('start'), { ...options, voice: 'off', paper: .8, openingLag: 1700 });
assert.deepEqual(pages(), [], '이미 허용 지연을 넘긴 첫 장 재생 금지');
for (const level of [0, 35]) {
  writer.adjustLevel(level);
  await writer.saveLevel();
  window.dispatchEvent(Object.assign(new Event('storage'), { key }));
  assert.equal(broadcastLevel(), level);
  near(gains.at(-1).value, level / 100 * .74);
}

// 첫 음성 또는 이어지는 문장이 디코딩 중 멈춰도 종료되고, 다음 요청은 새로 읽습니다.
for (const [id, file, expected] of [['start', 'kor-start.mp3', ['tone']], ['ready', 'after-ready.mp3', ['tone', 'kor-ready.mp3']]]) {
  reset();
  pending = file;
  const job = announce('kor', cue(id), options);
  await advance(4999);
  assert.ok(announcementTime());
  await advance(1);
  await job;
  assert.equal(announcementTime(), null);
  assert.deepEqual(cues().map(s => s.name), expected);
  pending = '';
  await announce('kor', cue(id), options);
  assert.equal(requests.filter(x => x === file).length, 2);
  assert.equal(cues().at(-1).name, file);
}

// 통화와 화면 복귀를 따로 재현합니다. 멈춘 시간만 합산하고 정상 재생한 30초는 제외합니다.
held = true;
for (const [event, pause] of [['statechange', 5000], ['visibilitychange', 6100], ['pageshow', 8000], ['statechange', 4999], ['visibilitychange', 0]]) {
  reset();
  const job = announce('kor', cue('start'), { ...options, paper: pause ? .8 : 0 });
  await turn();
  assert.equal(cues().length, 2);
  if (pause) assert.ok(pages().length >= 22);
  assert.equal(live.size, starts.length);
  if (event === 'visibilitychange') {
    document.visibilityState = 'hidden';
    document.dispatchEvent(new Event(event));
  }
  if (pause) { await advance(125); ctx.frozen = ctx.currentTime; }
  if (event === 'statechange') {
    ctx.state = 'interrupted';
    ctx.dispatchEvent(new Event(event));
  }
  await advance(pause || 30000);
  delayed += pause;
  ctx.frozen = null;
  ctx.state = 'running';
  document.visibilityState = 'visible';
  const target = event === 'statechange' ? ctx : event === 'visibilitychange' ? document : window;
  target.dispatchEvent(new Event(event));
  if (pause < 5000) {
    assert.equal(live.size, starts.length);
    near(announcementTime().elapsed, pause ? .125 : 30);
    silence();
  }
  assert.equal(announcementTime(), null);
  assert.equal(live.size, 0);
  await job;
}
// 통화 등으로 계속 중단된 채 다음 statechange가 오지 않으면 시간 제한으로 종료합니다.
reset();
const suspended = announce('kor', cue('start'), options);
await turn();
await advance(125);ctx.frozen = ctx.currentTime;ctx.state = 'suspended';
ctx.dispatchEvent(new Event('statechange'));
await advance(4999);assert.ok(announcementTime());assert.ok(live.size > 0);
await advance(1);await suspended;
assert.equal(announcementTime(), null);assert.equal(live.size, 0);
assert.match(notices.at(-1), /기기 소리가 중단/);
delayed += 5000;ctx.frozen = null;ctx.state = 'running';ctx.dispatchEvent(new Event('statechange'));
// 복구한 뒤에는 새 요청을 다시 재생할 수 있습니다.
reset();const restarted = announce('kor', cue('start'), options);await turn();assert.ok(announcementTime());silence();await restarted;
held = false;

// 상태는 running인데 소리 시계만 멈춘 기기에서도 안내가 끝나지 않고 남지 않습니다.
held = true; reset();
const frozen = announce('kor', cue('start'), options);
await turn(); await advance(125); ctx.frozen = ctx.currentTime;
await advance(10000); await frozen;
assert.equal(announcementTime(), null); assert.equal(live.size, 0);
assert.match(notices.at(-1), /기기 소리가 중단/);
delayed += 10000; ctx.frozen = null; held = false;

// 휴대폰은 손을 뗄 때, 시험 중에는 화면 복귀·통화 종료 때 멈춘 소리를 다시 켭니다.
let resumed = 0;
ctx.resume = () => { resumed++; return Promise.reject(Error('gesture')); };
for (const [target, event] of [[document, 'touchend'], [document, 'click'], [document, 'visibilitychange'], [window, 'pageshow'], [ctx, 'statechange']]) {
  const before = resumed;
  ctx.state = 'interrupted'; target.dispatchEvent(new Event(event));
  assert.ok(resumed > before, event);
  ctx.state = 'running'; target.dispatchEvent(new Event(event));
}
document.visibilityState = 'hidden'; ctx.state = 'interrupted';
const asleep = resumed; ctx.dispatchEvent(new Event('statechange'));
assert.equal(resumed, asleep, '숨은 화면에서 소리를 켬');
document.visibilityState = 'visible'; ctx.state = 'running';

// 막힌 동안의 종소리는 2초 뒤 취소해 한참 뒤 첫 터치에 울리지 않습니다. 정상 상태에서는 그대로 둡니다.
const { bell, stopBell } = await import('../public/js/lib/noise.js');
const oscillators = [];
ctx.createOscillator = () => {
  const o = { ...audioNode(), start() {}, stop(at) { if (at == null) this.cancelled = true; } };
  oscillators.push(o); return o;
};
for (const state of ['suspended', 'running']) {
  oscillators.length = 0; ctx.state = state;
  bell('warn'); await advance(2100);
  assert.ok(oscillators.length && oscillators.every(o => !!o.cancelled === (state === 'suspended')), state);
  ctx.state = 'running'; stopBell();
}

// 오프라인에서 브라우저 음성도 쓸 수 없으면 종료 예고와 짧은 내신 OMR 전환을 한 번만 울립니다.
offline = true;
const transfer = { id: 'transfer', text: 'OMR에 옮겨 적으세요.', bell: 'warn' };
function checkWarning() {
  assert.equal(starts.length, 1);
  assert.equal(starts[0].name, 'tone');
  near(starts[0].duration, .74);
  assert.match(notices.at(-1), /알림음/);
}
for (const message of [cue('w10'), cue('w5'), transfer]) {
  reset();
  await announce('naesin', message, options);
  checkWarning();
}

let say;
window.SpeechSynthesisUtterance = class {};
window.speechSynthesis = { cancel() {}, speak: u => say(u) };
for (const mode of ['error', 'timeout', 'success', 'cancel', 'mute']) {
  reset();
  let utterance;
  say = u => {
    utterance = u;
    if (mode === 'error') u.onerror();
    if (mode === 'success') { u.onstart(); u.onend(); }
  };
  const job = announce('kor', cue('w10'), options);
  await advance(100);
  assert.ok(utterance);
  if (mode === 'cancel') silence();
  if (mode === 'mute') setBroadcastLevel(0);
  await advance(3100);
  await job;
  utterance.onerror();
  await turn();
  if (mode === 'timeout' || mode === 'error') checkWarning();
  else assert.deepEqual(starts, []);
  if (mode === 'success') assert.match(notices.at(-1), /기기 음성/);
}
// HTML 재생기에서 음량 조절, 시작 거부, 재생 중 오류와 사용자의 중지를 구분합니다.
let player, reject;
window.Audio = class {
  constructor() { player = this; }
  play() {
    if (reject) return Promise.reject(Error('blocked'));
    this.paused = false;
    this.onplaying();
    return Promise.resolve();
  }
  pause() { this.paused = true; }
};
say = u => u.onerror();
for (const mode of ['success', 'failure', 'cancel', 'mute', 'blocked']) {
  reset();
  setBroadcastLevel(65);
  reject = mode === 'blocked';
  const job = announce('kor', cue('w5'), options);
  await advance(100);
  if (!reject) {
    assert.equal(player.paused, false);
    setBroadcastLevel(35);
    assert.equal(player.volume, .35);
    if (mode === 'failure') player.onerror();
    if (mode === 'success') player.onended();
    if (mode === 'cancel') silence();
    if (mode === 'mute') setBroadcastLevel(0);
  }
  await job;
  assert.equal(player.paused, true);
  if (mode === 'failure' || reject) checkWarning();
  else assert.deepEqual(starts, []);
}

// 기기 저장소가 읽기 전용이면 저장 실패를 알리고, 차단되어 있으면 기존 방식으로 저장합니다.
window.localStorage.setItem = () => { throw Error('readonly'); };
writer.adjustLevel(0);
await assert.rejects(writer.saveLevel(), /저장하지 못했습니다/);
window.localStorage.getItem = () => { throw Error('blocked'); };
writer.adjustLevel(55);
await writer.saveLevel();
assert.equal(stored.get('volume'), 55);
writer.adjustLevel(0);
await writer.saveLevel();
assert.equal(stored.get('volume'), 0);
assert.equal(timers.size, 0);
assert.deepEqual([getEventListeners(document,'visibilitychange').length,getEventListeners(window,'pageshow').length],baselineListeners,'완료한 방송의 감시 이벤트가 남음');
// 원본 파일은 넣지 않고 가상 저장 키로 미설치·비활성·개별 안내 없음의 구분을 검증합니다.
blocked=false;
const missing=await import('../public/js/lib/exam-recordings.js?availabilityMissing');await missing.prepareRecordings();
assert.equal(missing.originalAvailability('kor',cue('start')),'archive');
stored.set(5,new Uint8Array([0]));stored.set('practice',true);
const off=await import('../public/js/lib/exam-recordings.js?availabilityOff');await off.prepareRecordings();
assert.equal(off.originalAvailability('kor',cue('start')),'disabled');
assert.equal(off.broadcastSource('kor',cue('start'),'original'),'none');
stored.delete('practice');
const on=await import('../public/js/lib/exam-recordings.js?availabilityOn');await on.prepareRecordings();
assert.equal(on.originalAvailability('kor',cue('start')),'ready');
assert.equal(on.originalAvailability('kor',cue('w5')),'cue');
assert.equal(on.originalAvailability('kor',cue('w10')),'incomplete');
assert.equal(on.broadcastSource('kor',cue('w10'),'original'),'none');
assert.equal(on.broadcastSource('kor',cue('w10'),'on'),'bell');
assert.equal(on.originalAvailability('lang2',cue('start')),'archive');
stored.delete(5);
console.log('AUDIO FALLBACK OK');
