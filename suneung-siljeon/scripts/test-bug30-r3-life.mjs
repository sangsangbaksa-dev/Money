// 생활·공부 버그 점검(2026-12-30, 3차): 두 탭 컨디션 일지, 암기장, 주간 리포트의 오답 정리 수, 다시 그린 오답노트의 실전쌤 답
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-r3-life.mjs`
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const noop = () => {}, mem = {}, toasts = [];
const el = (o = {}) => ({ textContent: '', innerHTML: '', value: '', defaultValue: '', dataset: {}, style: {}, isConnected: true, hidden: false, elements: {}, files: [], validity: { badInput: false }, disabled: false,
  classList: { add: noop, remove: noop, toggle: noop, replace: noop, contains: () => false }, addEventListener: noop, removeEventListener: noop, setAttribute: noop, removeAttribute: noop, getAttribute: () => null, append: noop, remove: noop, focus: noop,
  insertAdjacentHTML: noop, reset() { Object.values(this.elements).forEach(x => (x.value = '')); }, closest: () => null, querySelector: () => null, querySelectorAll: () => [], ...o });
// #app에 그린 글에 있는 id·data 단추만 찾아 주는 작은 화면
const tabs = el(); let html = '', seen = {}, cards = [];
const app = el(); Object.defineProperty(app, 'innerHTML', { get: () => html, set: v => { html = v; seen = {}; cards.forEach(c => (c.isConnected = false)); cards = [...v.matchAll(/<article class="card note[^>]*data-id="([^"]*)"/g)].map(m => { const parts = {}; return el({ dataset: { id: m[1] }, parts, querySelector: s => (parts[s] ||= el({ value: s.includes('unit') ? '수열' : '' })) }); }); } });
const one = s => { if (s === '#app') return app; if (s === '#tabs') return tabs; if (/^#[\w-]+ \[name=/.test(s)) return el(); const m = /^#([\w-]+)$/.exec(s); if (!m || !html.includes(`id="${m[1]}"`)) return null;
  const tag = new RegExp(`<[^>]*id="${m[1]}"[^>]*>`).exec(html)[0], v = /value="([^"]*)"/.exec(tag)?.[1] ?? ''; return (seen[s] ||= el({ value: v, defaultValue: v })); };
const many = s => { if (s === '.note' || s === 'article.note') return cards; const m = /^\[(data-[\w-]+)\]$/.exec(s); if (!m) return []; const k = m[1].slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase());
  return (seen[s] ||= [...html.matchAll(new RegExp(`${m[1]}="([^"]*)"`, 'g'))].map(x => el({ dataset: { [k]: x[1] }, querySelector: () => el() }))); };
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const body = el({ dataset: { view: '' } });
globalThis.document = { title: '', visibilityState: 'visible', querySelector: one, querySelectorAll: many, getElementById: () => null, createElement: () => el(), addEventListener: noop, removeEventListener: noop, body, documentElement: el(), head: el(), activeElement: null };
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: noop, removeEventListener: noop, scrollTo: noop, matchMedia: () => ({ matches: false, addEventListener: noop }) });

const { store } = await import('../public/js/core/store.js'), U = await import('../public/js/core/util.js'), M = await import('../public/js/domain/model.js');
const t = U.today(), get = k => JSON.parse(mem['md.' + k] ?? 'null'), put = (k, v) => { mem['md.' + k] = JSON.stringify(v); }, clear = () => { for (const k in mem) delete mem[k]; };
let pass = 0, uid = 0; const test = async (name, f) => { clear(); toasts.length = 0; await f(); pass++; console.log('  ok   ' + name); };
const views = {}, went = [], api = { ...U, ...M, store, app: U.app, $: one, $$: many, icon: () => '', head: (s, b, x = '') => s + x, toast: m => toasts.push(m), ask: async () => (api.onAsk?.(), true), go: (...a) => went.push(a), newId: () => 'n' + ++uid,
  dayTotals: () => ({}), liveStudyRows: () => [], addIcon: noop, addTool: noop, addView: (k, f) => { views[k] = f; } };
for (const f of ['life', 'study3']) (await import(`../public/js/views/feat/${f}.js`)).register(api);
const pick = (k, v) => many(`[data-${k}]`).find(b => b.dataset[k] === String(v)).onclick();

await test('컨디션 일지: 다른 탭에서 먼저 적은 기분을 수면만 적은 탭이 지우지 않음', () => {
  views['lf-mood'](); one('#lfmSleep').value = '6.5'; // 빈 화면을 열어 두고 잔 시간만 적음
  put('lf.mood', { [t]: { m: 4, f: 5, s: null, n: '모의고사 날' } }); // 그사이 다른 탭에서 저장
  one('#lfmSave').onclick();
  assert.deepEqual(get('lf.mood')[t], { m: 4, f: 5, s: 6.5, n: '모의고사 날' });
});
await test('컨디션 일지: 이 화면에서 바꾼 값은 그대로 저장, 다른 탭에서 지웠으면 보이던 값으로 저장', () => {
  put('lf.mood', { [t]: { m: 2, f: 3, s: '7', n: '두통' } });
  views['lf-mood'](); pick('m', 5); one('#lfmNote').value = ''; one('#lfmSleep').value = ''; one('#lfmSave').onclick();
  assert.deepEqual(get('lf.mood')[t], { m: 5, f: 3, s: null, n: '' });
  views['lf-mood'](); pick('m', 1); put('lf.mood', {}); one('#lfmSave').onclick();
  assert.deepEqual(get('lf.mood')[t], { m: 1, f: 3, s: null, n: '' });
});
await test('컨디션 일지: 지우기를 묻는 동안 다른 탭에서 바뀐 기록은 지우지 않음', async () => {
  put('lf.mood', { [t]: { m: 2, f: 3, s: 7, n: '' } }); views['lf-mood']();
  api.onAsk = () => put('lf.mood', { [t]: { m: 2, f: 3, s: 7, n: '새로 적은 메모' } });
  await one('#lfmDel').onclick(); api.onAsk = null;
  assert.equal(get('lf.mood')[t]?.n, '새로 적은 메모'); assert.equal(toasts.length, 1);
  await one('#lfmDel').onclick(); assert.equal(get('lf.mood')[t], undefined, '바뀐 기록을 보고 다시 지우면 지워짐');
});

const deck = (...cards) => ({ decks: [{ id: 'd', name: '덱', cards }], cur: 'd' }), card = id => ({ id, f: 'f' + id, b: 'b' + id, box: 0, ok: 0, no: 0, seen: 0 });
const openDeck = () => { views['st-words'](); many('[data-dk]')[0]?.onclick?.(); };
const form = (s, vals) => { const f = one(s); f.elements = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, el({ value: v })])); return { preventDefault: noop, target: f }; };
const realFD = globalThis.FormData; globalThis.FormData = class { [Symbol.iterator]() { return [][Symbol.iterator](); } };
await test('암기장: 다른 탭에서 지운 덱에 카드를 넣으면 추가했다고 하지 않음', () => {
  put('st.words', { ...deck(card('1')), cur: '' }); openDeck();
  const e = form('#st-cadd', { f: 'abandon', b: '버리다' });
  put('st.words', { decks: [{ id: 'z', name: '다른 덱', cards: [] }], cur: 'z' });
  one('#st-cadd').onsubmit(e);
  assert.ok(!toasts.includes('카드를 추가했습니다.'), toasts.join()); assert.equal(toasts.length, 1); assert.equal(get('st.words').decks[0].cards.length, 0);
});
await test('암기장: 외우는 중 다른 탭에서 지운 카드에서 멈추지 않고 다음 카드로 감', () => {
  put('st.words', { ...deck(card('1'), card('2')), cur: '' }); openDeck();
  one('#st-wgo').onclick(); one('#st-flip').onclick(); assert.match(html, /b1/);
  put('st.words', deck(card('2'))); one('#st-wok').onclick({ detail: 0 });
  assert.match(html, /f2/); assert.equal(get('st.words').decks[0].cards[0].ok, 0);
});
globalThis.FormData = realFD;

const solvedN = () => /오답 정리와 복습<\/span><b>(\d+)<small>개 · (\d+)번/.exec(html)?.slice(1).map(Number);
await test('주간 리포트: 사진 풀이 해결도 세고, 옛 번호(01) 사본은 두 번 세지 않음', () => {
  put('photoNotes', [{ id: 'p1', status: 'done', solved: t }, { id: 'p2', status: 'open', solved: '' }]);
  put('st.reviewLog', [{ d: t, ok: true, id: 'p1' }]);
  views['st-report'](); assert.deepEqual(solvedN(), [1, 1]);
  put('notes', { 'r:01': { status: 'done', solved: t }, 'r:1': { status: 'done', solved: t }, 'r:02': { status: 'done', solved: t }, 'r:03': { status: 'done', solved: t }, 'r:3': { status: 'open', solved: '' } });
  views['st-report'](); assert.deepEqual(solvedN(), [3, 1], '1번·2번·사진 1개. 되돌린 3번은 빼요');
});
// 서버를 부르지 않게 실전쌤 요청만 바꿔 끼워요
registerHooks({ load(url, ctx, next) { const r = next(url, ctx); return url.endsWith('/services/ai.js') ? { ...r, source: String(r.source).replace('export async function askAI(', 'export const askAI = (...a) => globalThis.fakeAI(...a);\nasync function realAskAI(') } : r; } });
await test('오답노트: 실전쌤 답을 기다리는 동안 목록이 다시 그려져도 받은 답을 저장하고 새 카드에 보여 줌', async () => {
  const { notes } = await import('../public/js/views/notes.js');
  const rec = { id: 'r', date: t, type: 'suneung', sys: 'y28', subject: '수학', title: '모의', score: 90, max: 100, total: 30, right: 28, used: 100, wrong: [{ q: 3, a: '1', k: '2' }, { q: 4, a: '1', k: '2' }] };
  const run = async between => { put('records', [rec]); put('notes', {}); body.dataset.view = 'notes'; notes({ filter: { st: 'open' } });
    let answer; globalThis.fakeAI = () => new Promise(r => (answer = r));
    const card = cards.find(c => c.dataset.id === 'r:3'), b = el({ dataset: { sim: '1' } }), job = card.onclick({ target: { closest: () => b } });
    await new Promise(r => setTimeout(r)); between(notes); answer({ text: '비슷한 문제 글' }); await job; };
  await run(() => {}); assert.equal(get('notes')['r:3'].sim, '비슷한 문제 글');
  await run(draw => draw({ filter: { st: 'open' } }));
  assert.equal(get('notes')['r:3']?.sim, '비슷한 문제 글', '카드가 새로 그려졌다고 버리던 것'); assert.match(cards.find(c => c.dataset.id === 'r:3').parts['.simout'].innerHTML, /비슷한 문제 글/);
  await run(() => put('records', [])); assert.equal(get('notes')['r:3'], undefined, '그사이 지운 시험에는 저장하지 않음');
});
console.log(`생활·공부 3차 점검 ${pass}개 통과`);
process.exit(0);
