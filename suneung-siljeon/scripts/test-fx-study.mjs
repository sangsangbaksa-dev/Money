// 날마다 쓰는 복습 도구: 카드 순서·겹치는 카드·채점 되돌리기, 오답 복습 큐와 진도·복습의 되돌리기·두 탭
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-fx-study.mjs`
import assert from 'node:assert/strict';

const noop = () => {}, mem = {}, toasts = [];
const el = (o = {}) => ({ textContent: '', value: '', dataset: {}, style: {}, isConnected: true, hidden: false, elements: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, listeners: {},
  addEventListener(n, f) { this.listeners[n] = f; }, setAttribute: noop, append: noop, remove: noop, focus: noop, querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null, ...o });
// #app에 그린 글에 있는 id·data 단추만 찾아 주는 작은 화면
let html = '', seen = {};
const app = el({ querySelector: () => null }); Object.defineProperty(app, 'innerHTML', { get: () => html, set: v => { html = v; seen = {}; } });
const one = s => { if (s === '#app') return app; if (s === '.fclist') return html.includes('class="fclist"') ? el() : null; const m = /^#([\w-]+)$/.exec(s); if (!m) return null; if (!html.includes(`id="${m[1]}"`)) return s === '#tabs' ? el() : null; return (seen[s] ||= el()); };
const many = s => { const m = /^\[(data-[\w-]+)\]$/.exec(s); if (!m) return []; const k = m[1].slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase());
  return (seen[s] ||= [...html.matchAll(new RegExp(`${m[1]}="([^"]*)"`, 'g'))].map(x => el({ dataset: { [k]: x[1] }, getAttribute: () => x[1] }))); };
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const body = el({ dataset: { view: '' } });
globalThis.document = { visibilityState: 'visible', querySelector: one, querySelectorAll: many, getElementById: () => null, createElement: () => el(), addEventListener: noop, body, documentElement: el(), head: el(), activeElement: null };
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }) });
// 오늘 날짜를 정해 둬요
const RealDate = Date, clock = new RealDate(2026, 11, 26, 20).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } };
const day = n => { const d = new RealDate(2026, 11, 26 + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const get = k => JSON.parse(mem['md.' + k] ?? 'null'), put = (k, v) => { mem['md.' + k] = JSON.stringify(v); };
const lastUndo = () => toasts.at(-1).undo; // 되돌리기 함수

const Q = await import('../public/js/domain/cardquiz.js');
let pass = 0; const test = async (name, f) => { await f(); pass++; console.log('  ok   ' + name); };
const T = day(0), card = (id, x = {}) => ({ id, deck: '', front: 'w' + id, back: '뜻' + id, due: T, ivl: 0, ease: 2.5, reps: 0, lapses: 0, ...x });

await test('오늘 복습 순서: 오래 밀린 카드 먼저, 새 카드는 넣은 순서대로 뒤에', () => {
  const list = [card('n1'), card('r1', { reps: 2, due: day(-1) }), card('n2'), card('r2', { reps: 4, due: day(-9) }), card('l', { lapses: 1 })];
  assert.deepEqual(Q.studyOrder(list).map(c => c.id), ['r2', 'r1', 'l', 'n1', 'n2']); assert.equal(list[0].id, 'n1', '원래 배열은 그대로');
});
await test('같은 단어장을 다시 붙여 넣으면 겹치는 줄은 빼고, 뜻이 다른 단어와 다른 덱은 남김', () => {
  const rows = [{ front: ' W1', back: '뜻1 ' }, { front: 'w1', back: '다른 뜻' }, { front: 'new', back: '새' }, { front: 'New', back: '새' }];
  assert.deepEqual(Q.newRows(rows, [card('1')], '').map(r => r.back), ['다른 뜻', '새']);
  assert.equal(Q.newRows([{ front: 'w1', back: '뜻1' }], [card('1', { deck: 'd' })], '').length, 1);
});

const C = await import('../public/js/views/cards.js');
const press = g => many('[data-g]')[g].onclick(), shown = () => /class="fcq">([^<]*)</.exec(html)?.[1];
await test('카드 채점 되돌리기: 간격과 순서가 누르기 전으로, 바로 다시 채점', () => {
  put('cards', { decks: [], cards: [card('1', { reps: 3, ivl: 20, due: day(-3) }), card('2')] }); body.dataset.view = 'cards'; C.openCards();
  const before = get('cards').cards[0]; assert.equal(shown(), 'w1'); one('#fcflip').onclick(); press(0);
  assert.equal(get('cards').cards[0].ivl, 0); assert.equal(shown(), 'w2'); one('#fcundo').onclick();
  assert.deepEqual(get('cards').cards[0], before); assert.equal(shown(), 'w1'); assert.match(html, /1 \/ 2</); press(3);
  assert.ok(get('cards').cards[0].ivl > 20); one('#fcflip').onclick(); press(2); assert.match(html, /오늘 복습 완료 2장/);
  one('#fcundo').onclick(); assert.equal(shown(), 'w2'); assert.equal(get('cards').cards[1].reps, 0); press(2);
});
await test('카드 채점 뒤 다른 기기에서 바뀐 카드는 되돌리지 않음', () => {
  const d = get('cards'); d.cards[1].back = '고친 뜻'; put('cards', d); one('#fcundo').onclick();
  assert.deepEqual(get('cards'), d); assert.equal(one('#fcundo'), null);
});
// ── 새 카드 하루 장수: 붙여 넣은 300장이 그날 모두 나오지 않게 ──
await test('새 카드 하루 장수: 복습 카드는 모두, 새 카드는 정한 장수만', () => {
  const list = [...Array.from({ length: 300 }, (_, i) => card('n' + i)), ...Array.from({ length: 35 }, (_, i) => card('r' + i, { reps: 2, ivl: 3, due: day(-1) })), card('l', { lapses: 1 }), card('later', { reps: 1, ivl: 5, due: day(5) })];
  const a = Q.todayCards(list, T, 20); assert.equal(a.due.length, 56); assert.equal(a.wait, 280); assert.ok(a.due.some(c => c.id === 'n19')); assert.ok(!a.due.some(c => c.id === 'n20'), '넣은 순서대로');
  assert.deepEqual([Q.todayCards(list, T, 0).due.length, Q.todayCards(list, T, 0).wait], [336, 0], '제한 없음은 예전 그대로');
  // 오늘 처음 본 카드는 '다시'를 눌러 남아 있어도 새 카드 자리를 차지하고, 다음 날에는 다시 20장
  const seen = list.map((c, i) => (i < 5 ? Q.spaceCard(c, i % 2 ? 2 : 0, T) : c)), b = Q.todayCards(seen, T, 20);
  assert.equal(b.due.filter(c => /^n/.test(c.id) && !c.lapses).length, 15); assert.equal(b.due.filter(c => c.lapses && c.id !== 'l').length, 3, '틀린 카드는 오늘 다시');
  assert.equal(Q.todayCards(seen, day(1), 20).due.filter(c => /^n/.test(c.id) && !c.reps && !c.lapses).length, 20);
  // 덱을 골라도 하루 장수는 모든 덱을 합쳐 세요
  const two = [...Array.from({ length: 30 }, (_, i) => card('a' + i, { deck: 'a' })).map((c, i) => (i < 12 ? Q.spaceCard(c, 2, T) : c)), ...Array.from({ length: 30 }, (_, i) => card('b' + i, { deck: 'b' }))];
  const inB = Q.todayCards(two.filter(c => c.deck === 'b'), T, 20, two); assert.deepEqual([inB.due.length, inB.wait], [8, 22]);
  assert.deepEqual([null, 0, 20, 15, '30', 50].map(Q.newLimit), [20, 0, 20, 20, 20, 50]);
});
await test('암기 카드 화면: 오늘 장수·내일부터 나올 장수·장수 바꾸기, 공부 화면이 쓰는 fcDue와 같은 수', () => {
  put('cards', { decks: [], cards: [...Array.from({ length: 300 }, (_, i) => card('n' + i)), card('r', { reps: 2, ivl: 3, due: day(-2) })] }); body.dataset.view = 'cards'; C.openCards();
  assert.equal(C.fcDue().length, 21); assert.match(html, /오늘 복습 21장/); assert.match(html, /1 \/ 21</); assert.match(html, /새 카드 280장은 내일부터 하루 20장씩/); assert.equal(shown(), 'wr');
  one('#fcflip').onclick(); press(2); one('#fcflip').onclick(); press(2); assert.equal(C.fcDue().length, 19); assert.match(html, /3 \/ 21</); assert.match(html, /새 카드 280장은/);
  C.openCards(); assert.match(html, /1 \/ 19</, '다시 열어도 하루 장수가 새로 채워지지 않음');
  const pick = one('#fcquota'); pick.value = '50'; pick.onchange(); assert.equal(get('cardNew'), 50); assert.equal(C.fcDue().length, 49); assert.match(html, /새 카드 250장은 내일부터 하루 50장씩/);
  one('#fcquota').value = '0'; one('#fcquota').onchange(); assert.equal(C.fcDue().length, 299); assert.doesNotMatch(html, /내일부터/); delete mem['md.cardNew'];
});
await test('새 카드 하루 장수: 되돌리면 자리도 돌아오고, 다 보면 남은 새 카드를 알림', () => {
  put('cards', { decks: [], cards: Array.from({ length: 22 }, (_, i) => card('n' + i)) }); C.openCards();
  one('#fcflip').onclick(); press(2); assert.equal(C.fcDue().length, 19); one('#fcundo').onclick(); assert.equal(C.fcDue().length, 20); assert.equal('first' in get('cards').cards[0], false); press(2);
  for (let i = 1; i < 20; i++) { one('#fcflip').onclick(); press(3); }
  assert.match(html, /오늘 복습 완료 20장/); assert.match(html, /새 카드 2장은 내일부터/); assert.equal(one('#fcagain'), null); assert.equal(C.fcDue().length, 0);
  many('[data-ft]').find(b => b.dataset.ft === 'manage').onclick(); assert.match(html, /새 카드 · 내일부터/);
});
// ── 기능 모듈(study3·learn): main.js가 주는 api를 흉내 내요 ──
const views = {}, wrong = [{ id: 'r1:7', q: 7, a: '2', k: '4', status: 'open', rec: { subject: '국어', title: '실전', date: day(-9) } }], U = await import('../public/js/core/util.js');
const api = { store: { get: (k, d) => get(k) ?? d, set: put }, app, $: one, $$: many, esc: U.esc, icon: () => '', head: t => t, ask: async () => true, toast: (text, key, undo) => toasts.push({ text, undo }),
  recs: () => [], wrongItems: () => wrong, studyLog: () => [], studyToday: () => 0, today: U.today, addDays: U.addDays, dayDiff: U.dayDiff, hm: U.hm, num: v => +v || 0, isObj: v => !!v && typeof v === 'object' && !Array.isArray(v), isDay: v => /^\d{4}-\d\d-\d\d$/.test(v), CIRCLED: U.CIRCLED, md: s => s, newId: () => 'x', fixIds: () => false, liveStudyRows: () => [], addIcon: noop, addTool: noop, addView: (n, f) => { views[n] = f; } };
globalThis.FormData = class { [Symbol.iterator]() { return [][Symbol.iterator](); } };
(await import('../public/js/views/feat/study3.js')).register(api); (await import('../public/js/views/feat/learn.js')).register(api);
const open = v => { body.dataset.view = v; views[v](); };
await test('오답 복습 큐: 잘못 누른 결과를 되돌리면 단계와 오늘 기록이 그대로', () => {
  const was = { s: 3, next: T, n: 3, last: day(-7), v: 2 }; put('st.review', { 'r1:7': was }); put('st.reviewLog', []); open('st-wrongq');
  one('#st-wqno').onclick({ detail: 0 }); assert.equal(get('st.review')['r1:7'].s, 0); lastUndo()();
  assert.deepEqual(get('st.review'), { 'r1:7': was }); assert.deepEqual(get('st.reviewLog'), []); assert.ok(one('#st-wqok'), '문제가 다시 나옴');
  put('st.review', {}); open('st-wrongq'); one('#st-wqok').onclick({ detail: 0 }); lastUndo()(); assert.deepEqual(get('st.review'), {}, '처음 하는 복습은 기록이 없던 때로');
});
await test('오답 복습 큐: 다른 탭에서 먼저 복습한 문제를 또 세지 않음', () => {
  open('st-wrongq'); const done = { 'r1:7': { s: 1, next: day(1), n: 1, last: T, v: 2 } }; put('st.review', done);
  one('#st-wqok').onclick({ detail: 0 }); assert.deepEqual(get('st.review'), done); assert.match(toasts.at(-1).text, /다른 화면에서/); assert.equal(one('#st-wqok'), null);
});
await test('진도·복습: 헷갈림을 잘못 눌러도 쌓아 둔 단계를 되돌림', () => {
  const unit = { id: 'u', t: '삼각함수', done: day(-11), st: 2, next: T, last: day(-7) }; put('syllabus', { books: [{ id: 'b', subj: '수학', name: '교재', units: [unit] }] }); open('syllabus');
  const units = () => get('syllabus').books[0].units[0], hit = s => many(`[${s}]`)[0].listeners.click({ detail: 0 });
  hit('data-shaky'); assert.equal(units().st, 0); lastUndo()(); assert.deepEqual(units(), unit); assert.equal(many('[data-rev]').length, 1);
  hit('data-shaky'); const undo = lastUndo(), d = get('syllabus'); d.books[0].units[0].st = 1; put('syllabus', d); undo(); assert.equal(units().st, 1, '그사이 바뀌었으면 되돌리지 않음');
});
console.log(`FX STUDY OK (${pass})`);
process.exit(0);
