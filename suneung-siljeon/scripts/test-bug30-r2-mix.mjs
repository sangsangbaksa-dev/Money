// 2차 확인: 첫 터치 뒤 국어 녹음, 동기화 뒤 카드 퀴즈·되돌리기, 정답 비교, 붙여 넣은 카드, 원본 쪽 그리기 (브라우저 없이 확인)
// 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-r2-mix.mjs`
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.argv[2] === 'room') { await room(process.argv[3]); process.exit(0); }
for (const kind of ['first', 'scroll', 'blocked', 'mix']) execFileSync(process.execPath, [fileURLToPath(import.meta.url), 'room', kind], { stdio: 'inherit' });

// ── 국어 시간에 트는 내 녹음 (소리 상태가 모듈에 남으므로 경우마다 따로 돌립니다) ──
async function room(kind) {
  const listeners = {}, add = (type, fn) => (listeners[type] ??= []).push(fn), players = [], live = new Set();
  let gesture = false, made = 0, over = 0;
  // iPhone처럼 화면을 누른 동안 열지 않은 재생기는 막습니다.
  class Player {
    paused = true; ended = false; duration = NaN; volume = 1; src = ''; currentTime = 0; loads = 0; #open = gesture;
    constructor() { players.push(this); }
    load() { this.loads++; if (gesture) this.#open = true; this.paused = true; this.duration = NaN; }
    async play() { if (!this.#open && !gesture) throw Object.assign(Error('blocked'), { name: 'NotAllowedError' }); this.#open = true; this.paused = false; }
    pause() { this.paused = true; } removeAttribute() { this.src = ''; }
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
  globalThis.Audio = Player; globalThis.window = { Audio: Player, AudioContext: Context, addEventListener: add };
  URL.createObjectURL = () => { const url = 'blob:' + ++made; live.add(url); return url; };
  URL.revokeObjectURL = url => live.delete(url);
  const { ac, startPersonalRoom, stopNoise } = await import('../public/js/lib/noise.js');
  const settle = () => new Promise(resolve => setTimeout(resolve, 2));
  // 한 번 누르면 문서의 감시가 먼저, 단추의 동작이 나중에 실행됩니다.
  const tap = async (button = () => {}) => {
    gesture = true;
    for (const type of ['pointerdown', 'touchend', 'click']) for (const fn of listeners[type] || []) fn({ type });
    button(); gesture = false; await settle();
  };
  const begin = async at => { over = 0; startPersonalRoom({}, at, () => { over++; }); await settle(); };
  if (kind === 'first' || kind === 'scroll') {
    if (kind === 'scroll') for (const type of ['pointerdown', 'touchend', 'keydown']) for (const fn of listeners[type]) fn({ type }); // 첫 손짓이 화면 밀기
    await tap(ac); // 앱을 켜고 처음 누른 단추가 '시험 시작'. 그 뒤 종이에만 풀고 화면은 누르지 않습니다.
    await begin(0);
    assert.equal(over, 0, '시험 시작만 누르고 기다려도 본령에 녹음이 나옵니다');
    assert.equal(players.at(-1).paused, false);
  } else if (kind === 'blocked') {
    await begin(0); assert.equal(over, 1); // 새로고침으로 누름 없이 시작해 막힌 경우
    await tap(ac); await tap(); await begin(0);
    assert.equal(over, 0, '한 번 막혔어도 화면을 누른 뒤 다시 시작한 시험에서는 녹음이 나옵니다');
  } else {
    await tap(ac); await tap();
    for (let i = 0; i < 5; i++) await begin(i * 60);
    const loads = players.at(-1).loads;
    await tap(); assert.equal(players.at(-1).loads, loads, '나오는 중에 눌러도 끊기지 않습니다');
    assert.equal(players.at(-1).paused, false);
    assert.equal(live.size, 1, '여러 번 시작해도 파일 주소는 하나만 남습니다');
    stopNoise(); stopNoise(); await tap();
    assert.equal(players.at(-1).paused, true); assert.equal(live.size, 0); assert.equal(over, 0);
    assert.equal(players.filter(p => !p.paused).length, 0);
  }
}
console.log('  ok   국어 녹음: 첫 누름이 시험 시작이거나 한 번 막힌 뒤에도 재생되고, 여러 번 켜고 꺼도 남지 않음');

const noop = () => {}, mem = {}, toasts = []; globalThis.innerHeight = 800; globalThis.requestAnimationFrame = () => 0;
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const el = (o = {}) => ({ textContent: '', value: '', dataset: {}, style: {}, isConnected: true, hidden: false, elements: {}, validity: {}, listeners: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  addEventListener(n, f) { this.listeners[n] = f; }, setAttribute: noop, append: noop, remove: noop, focus: noop, closest: () => null, scrollIntoView: noop, getBoundingClientRect: () => ({ top: 0, bottom: 0 }), querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null, ...o });
// #app에 그린 글에 있는 id·data 단추만 찾아 주는 작은 화면
let html = '', seen = {};
const app = el(); Object.defineProperty(app, 'innerHTML', { get: () => html, set: v => { html = v; seen = {}; } });
const one = s => { if (s === '#app') return app; if (s === '#tabs') return el(); if (s === '#fqnext') return null; // 화면 위치 계산은 보지 않습니다.
  const m = /^#([\w-]+)$/.exec(s); return m && html.includes(`id="${m[1]}"`) ? (seen[s] ||= el()) : null; };
const many = s => { const m = /^\[(data-[\w-]+)\]$/.exec(s); if (!m) return []; const k = m[1].slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase());
  return (seen[s] ||= [...html.matchAll(new RegExp(`${m[1]}="([^"]*)"`, 'g'))].map(x => el({ dataset: { [k]: x[1] }, checked: true, getAttribute: () => x[1] }))); };
const body = el({ dataset: { view: '' }, append: t => toasts.push(t.textContent) });
globalThis.document = { visibilityState: 'visible', title: '', querySelector: one, querySelectorAll: many, getElementById: () => null, createElement: () => el(), addEventListener: noop, removeEventListener: noop, body, documentElement: el(), head: el(), activeElement: null };
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }), setInterval: () => 0, FormData: class { [Symbol.iterator]() { return [][Symbol.iterator](); } } });
const RealDate = Date, clock = new RealDate(2026, 11, 30, 20).getTime(), T = '2026-12-30';
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } };
const get = k => JSON.parse(mem['md.' + k] ?? 'null'), put = (k, v) => { mem['md.' + k] = JSON.stringify(v); };

const U = await import('../public/js/core/util.js'), { store } = await import('../public/js/core/store.js'), M = await import('../public/js/domain/model.js');
const C = await import('../public/js/views/cards.js'), { planBulk } = await import('../public/js/views/card-library.js');
let pass = 0, bad = 0; const test = async (name, f) => { for (const k in mem) delete mem[k]; toasts.length = 0; try { await f(); pass++; console.log('  ok   ' + name); } catch (e) { bad++; console.log('  FAIL ' + name + '\n       ' + String(e?.stack || e).split('\n').slice(0, 8).join('\n       ')); } };

// ── 암기 카드 ──
// 다른 기기의 변경을 받으면 서버(jsonb)가 칸 순서를 이름 길이·글자 순으로 바꿔 돌려줍니다.
const jsonb = v => Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(v[k])])) : v;
const deckOf = n => ({ decks: [], cards: Array.from({ length: n }, (_, i) => ({ id: 'c' + i, deck: '', front: 'word' + i, back: '뜻' + i, due: T, ivl: 0, ease: 2.5, reps: 0, lapses: 0 })) });
const other = edit => { const d = jsonb(get('cards')); edit?.(d); put('cards', d); C.cards(); };
await test('빠른 퀴즈: 푸는 중에 다른 기기의 카드 추가를 받아도 끊기지 않고 채점됨', () => {
  put('cards', deckOf(8)); body.dataset.view = 'cards'; C.openCards(); C.fc.tab = 'quiz'; C.cards();
  one('#fqgo').onclick({ detail: 0 }); C.cards(); assert.match(html, /data-pick="0"/);
  other(d => d.cards.push({ id: 'new', back: '새 뜻', deck: '', due: T, front: 'new', ivl: 0, ease: 2.5, reps: 0, lapses: 0 }));
  many('[data-pick]')[0].onclick({ detail: 0 });
  assert.deepEqual(toasts, []); assert.equal(get('cards').cards.filter(c => c.reps || c.lapses).length, 1);
});
await test('빠른 퀴즈: 묻고 있는 카드의 채점 기록이 실제로 바뀌었으면 덮어쓰지 않고 중단', async () => {
  put('cards', deckOf(8)); C.openCards(); C.fc.tab = 'quiz'; C.cards(); await null; one('#fqstop')?.onclick?.({}); toasts.length = 0;
  one('#fqgo').onclick({ detail: 0 }); C.cards();
  other(d => d.cards.forEach(c => { c.reps = 3; c.ivl = 9; }));
  many('[data-pick]')[0].onclick({ detail: 0 });
  assert.match(toasts.at(-1), /퀴즈를 중단했습니다/); assert.ok(get('cards').cards.every(c => c.reps === 3 && c.ivl === 9));
});
await test('오늘 복습: 채점한 뒤 다른 기기의 변경을 받아도 방금 채점을 되돌릴 수 있음', () => {
  put('cards', deckOf(3)); C.openCards(); C.fc.tab = 'study'; C.fc.q = null; C.cards();
  one('#fcflip').onclick(); many('[data-g]')[0].onclick(); assert.equal(get('cards').cards[0].lapses, 1);
  other(d => { d.cards[2].back = '다른 기기에서 고친 뜻'; }); toasts.length = 0;
  one('#fcundo').onclick(); assert.deepEqual(toasts, []);
  assert.equal(get('cards').cards[0].lapses, 0); assert.equal(get('cards').cards[2].back, '다른 기기에서 고친 뜻');
});

// ── 문제집 정답 비교 ──
const W = await import('../public/js/lib/workbook.js'), { answerKey } = await import('../public/js/lib/workbook-paper.js');
await test('정답표에 적은 그대로 답하면 맞음: 25℃·5㎝·3㎧도 저장하면서 바뀐 글자와 어긋나지 않음', () => {
  const graded = (key, mine) => W.answerMatches({ choices: [], answer: answerKey('1:' + key, [{ n: 1, choices: [] }]).result.get(1) }, mine);
  for (const a of ['25℃', '5㎝', '3㎧', 'x²', '9㎠', '½', '１０％', '－3', 'Ⅱ', '2ˣ', 'H₂O', '0.5', '1/2']) assert.ok(graded(a, a), a);
  for (const [key, mine] of [['5㎝', '5cm'], ['5cm', '5㎝'], ['3㎧', '3m/s'], ['25℃', '25°C'], ['-3', '−3']]) assert.ok(graded(key, mine), key + ' ' + mine);
  // 뜻이 다른 답은 여전히 다릅니다.
  for (const [key, mine] of [['x²', 'x2'], ['2ˣ', '2x'], ['9㎠', '9cm2'], ['a', 'A'], ['5cm', '5m'], ['3', '-3'], ['1/2', '12']]) assert.ok(!graded(key, mine), key + ' ' + mine);
});

// ── 화면 시험지 ──
await test('시험지 쪽을 지나쳤다 바로 돌아와도 오류 문구 없이 그려지고, 실제 실패만 오류로 표시', async () => {
  const { mountPaper } = await import('../public/js/lib/paper.js');
  const wait = async () => { for (let i = 0; i < 20; i++) await null; await new Promise(r => setTimeout(r)); };
  let notify, openPage, failing = false; const renders = [], marks = [];
  globalThis.IntersectionObserver = class { constructor(fn) { notify = fn; } observe() {} disconnect() {} };
  globalThis.__pdfjs = { getDocument: () => ({ promise: Promise.resolve({ numPages: 1, destroy: noop,
    getPage: () => new Promise(r => { openPage = () => r({ getViewport: ({ scale }) => ({ width: 100 * scale, height: 140 * scale }),
      render() { if (failing) return { promise: Promise.reject(Error('broken')), cancel: noop };
        const t = {}; t.promise = new Promise((ok, no) => { t.ok = ok; t.cancel = () => no(Object.assign(Error('cancelled'), { name: 'RenderingCancelledException' })); }); renders.push(t); return t; } }); }) }) }) };
  const ctx = () => ({ fillRect: noop, clearRect: noop, setTransform: noop }), cvs = [el({ width: 0, getContext: ctx }), el({ width: 0, getContext: ctx })];
  let err = false;
  const sheet = el({ dataset: { p: 0 }, querySelector: s => cvs[s === '.pgc' ? 0 : 1], querySelectorAll: () => cvs,
    classList: { add: k => { if (k === 'err') { err = true; marks.push(k); } }, remove: k => { if (k === 'err') err = false; } } });
  const box = el({ querySelector: () => el(), querySelectorAll: s => (s === '.pp' ? [sheet] : []) });
  const opening = mountPaper(box, { kind: 'pdf', buf: new ArrayBuffer(8) }, {}); await wait();
  const see = isIntersecting => notify([{ isIntersecting, target: sheet }]);
  openPage(); const paper = await opening; await wait();
  see(true); see(false); see(true); // 그리기 시작 전에 지나쳤다 돌아옴
  await wait(); renders.at(-1).ok(); await wait();
  assert.ok(cvs[0].width > 0); assert.equal(err, false); assert.deepEqual(marks, []);
  see(false); await wait(); assert.equal(cvs[0].width, 0);
  failing = true; see(true); await wait(); assert.equal(err, true);
  see(false); failing = false; see(true); await wait(); renders.at(-1).ok(); await wait();
  assert.equal(err, false); assert.ok(cvs[0].width > 0);
  paper.destroy(); delete globalThis.IntersectionObserver; delete globalThis.__pdfjs;
});

// ── 과목 선택 ──
await test('과목 선택: 맥에서 복사한 과목 이름도 알아보고, 학교에 있는 앞 과목을 빼고 뒤 과목만 권하지 않음', async () => {
  const K = await import('../public/js/domain/course.js'), D = JSON.parse((await import('node:fs')).readFileSync(new URL('../public/data/course-reco.json', import.meta.url), 'utf8')), names = K.catalogNames(D);
  assert.deepEqual(K.parseOffered('화법과 언어\n대수(4)\n영어1'.normalize('NFD'), names), ['화법과 언어', '대수', '영어Ⅰ']);
  for (const grade of [1, 2, 3]) for (const major of [null, ...D.majors]) for (const per of [3, 4, 5, 6]) for (const track of ['nat', 'hum', '']) for (const p of K.makePlans(D, { grade, major, per, track, offered: [], records: [] }).plans) {
    const all = p.sems.flatMap(x => x.subjects); assert.equal(new Set(all).size, all.length);
    for (const n of all) if (K.PREREQ[n]) assert.ok(all.includes(K.PREREQ[n]), `${grade}학년 ${major?.label ?? '미정'} ${per}과목 ${p.title}: ${K.PREREQ[n]} 없이 ${n}`);
    assert.ok(p.sems.every(x => x.subjects.length <= per));
  }
});
//MORE
console.log(bad ? `BUG30 R2 MIX FAIL ${bad}` : `BUG30 R2 MIX OK ${pass + 1}`);
process.exit(bad ? 1 : 0);
