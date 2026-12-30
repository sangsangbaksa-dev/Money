// node suneung-siljeon/scripts/test-bug30-sound.mjs
// 국어 시간에 트는 내 녹음: 본령은 타이머로 시작하고, 통화로 멈추고, 중간에 음소거를 풉니다.
// 가짜 재생기는 iPhone처럼 누른 순간에 열지 않은 재생기를 막고, 파일 정보를 읽기 전에 정한 위치를 무시합니다.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// 화면 하나를 그리는 검사는 다른 가짜 문서를 쓰므로 따로 돌립니다.
if (process.argv[2] === 'view') { await studyNoiseView(); process.exit(0); }
execFileSync(process.execPath, [fileURLToPath(import.meta.url), 'view'], { stdio: 'inherit' });

const listeners = {}, add = (type, fn) => (listeners[type] ??= []).push(fn);
let gesture = false;
const players = [], live = new Set();
class Player {
  paused = true; ended = false; duration = NaN; volume = 1; src = ''; #at = 0; #ready = false; #open = gesture;
  constructor() { players.push(this); }
  get currentTime() { return this.#at; }
  set currentTime(v) { if (this.#ready) this.#at = v; }
  load() { if (gesture) this.#open = true; this.#ready = false; this.#at = 0; this.paused = true; }
  async play() {
    if (!this.#open && !gesture) throw Object.assign(Error('blocked'), { name: 'NotAllowedError' });
    this.#open = true; this.paused = false;
  }
  pause() { this.paused = true; }
  removeAttribute() { this.src = ''; }
  read(duration) { this.#ready = true; this.duration = duration; this.onloadedmetadata?.(); }
}
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} });
const node = () => ({ gain: param(), frequency: param(), Q: param(), connect() {}, disconnect() {} });
class Context {
  state = 'running'; sampleRate = 8000; currentTime = 0; destination = {};
  createGain() { return node(); } createBiquadFilter() { return node(); } createConvolver() { return node(); }
  createBuffer(n, len) { const data = Array.from({ length: n }, () => new Float32Array(len)); return { getChannelData: i => data[i] }; }
  async resume() {}
}
globalThis.document = { visibilityState: 'visible', body: { dataset: { view: 'exam' } }, addEventListener: add };
globalThis.Audio = Player;
globalThis.window = { Audio: Player, AudioContext: Context, addEventListener: add };
let made = 0;
URL.createObjectURL = () => { const url = 'blob:' + ++made; live.add(url); return url; };
URL.revokeObjectURL = url => live.delete(url);

const { ac, duckNoise, startPersonalRoom, stopNoise } = await import('../public/js/lib/noise.js');
const settle = () => new Promise(resolve => setTimeout(resolve, 2));
async function fire(type, touched = false) {
  gesture = touched;
  for (const fn of listeners[type] || []) fn({ type });
  gesture = false;
  await settle();
}
let over = 0;
const file = {}, playing = () => players.at(-1);
const begin = async elapsed => { over = 0; startPersonalRoom(file, elapsed, () => { over++; }); await settle(); };

// 1. 시험 시작을 눌러 둔 뒤 몇 분 지나 타이머로 울리는 본령에도 녹음이 나옵니다.
ac(); await fire('click', true);
await begin(0);
assert.equal(over, 0, '본령에서 기본 소리로 넘어가지 않습니다');
assert.equal(playing().paused, false);
playing().read(4800);
assert.equal(playing().currentTime, 0);

// 2. 통화가 끝나 돌아오면 그사이 흐른 시험 시각의 위치에서 이어 갑니다. 화면이 숨어 있으면 켜지 않습니다.
const now = Date.now;
playing().pause();
Date.now = () => now() + 90000;
document.visibilityState = 'hidden'; await fire('visibilitychange');
assert.equal(playing().paused, true);
document.visibilityState = 'visible'; await fire('visibilitychange');
Date.now = now;
assert.equal(playing().paused, false);
assert.ok(Math.abs(playing().currentTime - 90) < 1, String(playing().currentTime));

// 돌아온 순간 아직 소리를 쓸 수 없으면 기본 소리로 바꾸지 않고 다음 터치에서 이어 갑니다.
const play = Player.prototype.play;
playing().pause(); Player.prototype.play = async () => { throw Object.assign(Error('busy'), { name: 'NotAllowedError' }); };
await fire('visibilitychange');
Player.prototype.play = play;
assert.equal(over, 0);
await fire('click', true);
assert.equal(playing().paused, false);

// 3. 안내방송 중에는 줄였다가 되돌립니다.
const usual = playing().volume;
duckNoise(true); assert.ok(playing().volume < usual * .5);
duckNoise(false); assert.equal(playing().volume, usual);

// 4. 음소거하면 끝나고, 다시 눌러도 스스로 켜지지 않습니다.
stopNoise(); await fire('click', true); await fire('visibilitychange');
assert.equal(playing().paused, true);
assert.equal(live.size, 0, '파일 주소를 남기지 않습니다');
assert.equal(over, 0);

// 5. 10분 뒤 음소거를 풀면 10분 지점부터, 그보다 짧은 파일은 처음부터 틀지 않고 기본 소리로 넘어갑니다.
await begin(600); playing().read(4800);
assert.ok(Math.abs(playing().currentTime - 600) < 1);
await begin(600); playing().read(300);
assert.equal(over, 1);
assert.equal(playing().paused, true);

// 6. 읽지 못하는 형식은 한 번만 기본 소리로 넘어갑니다. 재생기는 하나만 씁니다.
await begin(0); playing().onerror(); await settle();
assert.equal(over, 1);
assert.equal(players.length, 1);
assert.equal(live.size, 0);

// 7. 1~4교시 원본을 저장하고 '타종만'을 고르면, 자료에 없는 탐구 예비령은 조용히 넘어가지 않고 연습 타종으로 울립니다.
const stored = new Map(Array.from({ length: 30 }, (_, i) => [i + 2, new ArrayBuffer(8)]));
globalThis.indexedDB = { databases: async () => [], open() {
  const req = { result: { transaction() {
    const tx = { objectStore: () => ({ getAllKeys: () => ({ result: [...stored.keys()] }), get: k => ({ result: stored.get(k) }) }) };
    queueMicrotask(() => tx.oncomplete());
    return tx;
  } } };
  queueMicrotask(() => req.onsuccess());
  return req;
} };
const R = await import('../public/js/lib/exam-recordings.js'), { scriptFor } = await import('../public/js/lib/broadcast.js');
await R.prepareRecordings();
assert.equal(R.archiveComplete(36921), true);
const from = (key, id, voice, sys = 'y28') => R.broadcastSource(key, scriptFor(key, sys).find(x => x.id === id), voice);
for (const sys of ['y28', 'y27']) for (const key of ['kor', 'math', 'eng', 'hist', 'tam1', 'tam2'])
  for (const cue of scriptFor(key, sys)) if (cue.bell && cue.bell !== 'warn')
    assert.notEqual(R.broadcastSource(key, cue, 'bell'), 'none', `${sys} ${key} ${cue.id}`);
assert.equal(from('tam1', 'pre', 'bell'), 'bell');
assert.equal(from('tam1', 'ready', 'bell'), 'recording');
assert.equal(from('tam1', 'pre', 'original'), 'none'); // 실제 녹음만 고르면 합성 타종을 섞지 않습니다.
assert.equal(from('kor', 'w5', 'bell'), 'none');
console.log('test-bug30-sound ok');
process.exit(0);

// 8. 공부 타이머와 함께 켠 소리를 '시험장 소리' 화면에서 끄면, 다른 화면에 다녀와도 다시 켜지지 않습니다.
async function studyNoiseView() {
  class El {
    #kids = new Map(); dataset = {}; attrs = {}; value = ''; textContent = ''; innerHTML = ''; isConnected = true;
    style = { setProperty() {}, removeProperty() {} };
    classList = { toggle() {}, add() {}, remove() {}, contains: () => false };
    querySelector(s) { if (!this.#kids.has(s)) this.#kids.set(s, new El()); return this.#kids.get(s); }
    querySelectorAll(s) { return s === 'button' ? [this.querySelector('b1'), this.querySelector('b2')] : []; }
    get lastElementChild() { return this.querySelector(':last-child'); }
    setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k]; }
    removeAttribute() {} addEventListener() {} removeEventListener() {} append() {} remove() {}
  }
  const saved = new Map(), idle = () => {};
  const audio = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} });
  const part = () => ({ gain: audio(), frequency: audio(), Q: audio(), connect() {}, disconnect() {} });
  globalThis.document = Object.assign(new El(), { body: new El(), head: new El(), documentElement: new El(), visibilityState: 'visible', title: '',
    createElement: () => new El(), getElementById: id => document.querySelector('#' + id) });
  document.body.dataset.view = 'noise';
  Object.assign(globalThis, { window: globalThis, addEventListener: idle, removeEventListener: idle, setInterval: () => 0,
    requestAnimationFrame: () => 0, cancelAnimationFrame: idle, matchMedia: () => ({ matches: false, addEventListener: idle }),
    location: { hash: '#noise', href: 'http://localhost/#noise', origin: 'http://localhost', pathname: '/', search: '' }, history: { replaceState: idle } });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, String(v)),
    removeItem: k => saved.delete(k), key: i => [...saved.keys()][i], get length() { return saved.size; } } });
  globalThis.AudioContext = class {
    state = 'running'; sampleRate = 8000; currentTime = 0; destination = {};
    createGain() { return part(); } createBiquadFilter() { return part(); } createConvolver() { return part(); }
    createBuffer(n, len) { const data = Array.from({ length: n }, () => new Float32Array(len)); return { getChannelData: i => data[i] }; }
    async resume() {}
  };
  // 주변음 엔진은 켜져 있는 동안 다음 소리 일곱 개를 예약해 둡니다. 버튼 표시와 실제 소리를 함께 봅니다.
  const waiting = new Set(), later = globalThis.setTimeout, cancel = globalThis.clearTimeout;
  globalThis.setTimeout = (fn, ms) => { const id = later(fn, ms); if (ms >= 250) waiting.add(id); return id; };
  globalThis.clearTimeout = id => { waiting.delete(id); cancel(id); };
  const { store } = await import('../public/js/core/store.js'), { noise: view } = await import('../public/js/views/noise.js');
  const toggle = document.querySelector('#tog');
  const noise = () => { toggle.attrs['aria-pressed'] = 'false'; view(); };
  const sounding = () => {
    const shown = toggle.attrs['aria-pressed'] === 'true';
    assert.equal(waiting.size >= 7, shown, `버튼은 ${shown ? '켜짐' : '꺼짐'}인데 소리는 반대입니다`);
    return shown;
  };
  store.set('studyNoise', true);
  store.set('studyRun', { sid: 'test', subject: '국어', start: Date.now(), t0: Date.now(), acc: 0, paused: false });
  noise(); assert.equal(sounding(), true, '공부 중 켠 소리는 이 화면에서도 이어집니다');
  toggle.onclick(); assert.equal(sounding(), false);
  noise(); assert.equal(sounding(), false, '끈 소리가 다시 켜지지 않습니다');
  assert.equal(store.get('studyNoise', true), false);
  // 9. 동기화로 화면을 다시 그려도 소리가 나는 동안에는 버튼이 '끄기'로 남아 한 번에 꺼집니다. 끝난 집중 타이머의 소리는 남지 않습니다.
  store.set('studyRun', null);
  noise(); assert.equal(sounding(), false);
  toggle.onclick(); noise();
  assert.equal(sounding(), true, '소리가 나는데 버튼이 꺼짐으로 바뀌지 않습니다');
  toggle.onclick(); noise(); assert.equal(sounding(), false);
  store.set('focus', { sid: 'f', start: Date.now(), end: Date.now() + 3000000, min: 50, ramp: false, sub: '국어' });
  noise(); assert.equal(sounding(), true);
  store.set('focus', null); // 다른 탭에서 먼저 끝냄
  noise(); assert.equal(sounding(), false);
}
