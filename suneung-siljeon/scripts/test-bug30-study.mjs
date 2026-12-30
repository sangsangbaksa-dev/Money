// 공부 도구 버그 확인: 뽀모도로 기록 한도, 엑셀에서 붙여 넣은 카드, 실전쌤 카드 중복, 단원 여러 개 추가, 하루 돌아보기 합치기, 저장된 값 그대로 보여 주기
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-study.mjs`
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';

const noop = () => {}, mem = {}, toasts = [];
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const el = (o = {}) => ({ textContent: '', value: '', dataset: {}, style: {}, isConnected: true, hidden: false, elements: {}, validity: {}, listeners: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  addEventListener(n, f) { this.listeners[n] = f; }, setAttribute: noop, append: noop, remove: noop, focus: noop, closest: () => null, querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null, ...o });
// #app에 그린 글에 있는 id·data 단추만 찾아 주는 작은 화면
let html = '', seen = {};
const app = el(); Object.defineProperty(app, 'innerHTML', { get: () => html, set: v => { html = v; seen = {}; } });
const one = s => { if (s === '#app') return app; if (s === '#tabs') return el(); const m = /^#([\w-]+)$/.exec(s); return m && html.includes(`id="${m[1]}"`) ? (seen[s] ||= el()) : null; };
const many = s => { const m = /^\[(data-[\w-]+)\]$/.exec(s); if (!m) return []; const k = m[1].slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase());
  return (seen[s] ||= [...html.matchAll(new RegExp(`${m[1]}="([^"]*)"`, 'g'))].map(x => el({ dataset: { [k]: x[1] }, checked: true, getAttribute: () => x[1] }))); };
const body = el({ dataset: { view: '' }, append: t => toasts.push(t.textContent) });
globalThis.document = { visibilityState: 'visible', title: '', querySelector: one, querySelectorAll: many, getElementById: () => null, createElement: () => el(), addEventListener: noop, body, documentElement: el(), head: el(), activeElement: null };
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }), setInterval: () => 0, FormData: class { [Symbol.iterator]() { return [][Symbol.iterator](); } } });
const RealDate = Date, clock = new RealDate(2026, 11, 30, 20).getTime(), T = '2026-12-30';
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } };
const get = k => JSON.parse(mem['md.' + k] ?? 'null'), put = (k, v) => { mem['md.' + k] = JSON.stringify(v); };

const U = await import('../public/js/core/util.js'), { store } = await import('../public/js/core/store.js'), M = await import('../public/js/domain/model.js');
const C = await import('../public/js/views/cards.js'), { planBulk } = await import('../public/js/views/card-library.js');
let ids = 0; const views = {}, api = { store, app, $: one, $$: many, esc: U.esc, icon: () => '', head: t => t, ask: async () => true, toast: t => toasts.push(t), ...M, today: U.today, ymd: U.ymd, addDays: U.addDays, dayDiff: U.dayDiff, dayText: U.dayText, shortDay: U.shortDay, hm: U.hm, fmt: U.fmt, pad: U.pad,
  newId: () => 'n' + ++ids, fixIds: () => false, addIcon: noop, addTool: noop, addView: (n, f) => { views[n] = f; } };
for (const f of ['study', 'study2', 'learn', 'life']) (await import(`../public/js/views/feat/${f}.js`)).register(api);
const show = v => { body.dataset.view = v; views[v](); return html; };
let pass = 0, bad = 0; const test = async (name, f) => { for (const k in mem) delete mem[k]; toasts.length = 0; try { await f(); pass++; console.log('  ok   ' + name); } catch (e) { bad++; console.log('  FAIL ' + name + '\n       ' + String(e?.stack || e).split('\n').slice(0, 8).join('\n       ')); } };

// ── 뽀모도로 ──
const pomo = n => Array.from({ length: n }, (_, i) => ({ id: `pomo-${String(i).padStart(12, 'a')}-${U.addDays(T, -1 - Math.floor(i / 10))}`, date: U.addDays(T, -1 - Math.floor(i / 10)), subject: '한국사', sec: 1500, full: true, at: clock }));
await test('뽀모도로 기록이 3000개를 넘어도 끝난 집중이 저장되고 다음 단계로 넘어감', () => {
  put('st.pomo', pomo(3000)); put('st.pomoRun', { sid: 'last', phase: 'focus', subject: '수학', start: clock - 1501e3, dur: 1500, days: {}, paused: false, left: 1500, cycle: 1 });
  const h = show('st-pomo'); assert.equal(get('st.pomo').length, 3001); assert.equal(get('st.pomo').at(-1).sec, 1500);
  assert.equal(get('st.pomoRun'), null); assert.equal(get('st.pomoNext').phase, 'brk'); assert.match(h, /id="st-pgo"/); assert.equal(M.studyToday(), 1500);
});
await test('뽀모도로 5000개도 계정의 한 항목 한도(1MB) 안', () => { // 계산은 test-fx4.mjs의 공부 기록 한도와 같아요
  const jsonb = pomo(5000).reduce((n, r) => n + 8 + Object.entries(r).reduce((a, [k, v]) => a + 8 + k.length + (typeof v === 'string' ? Buffer.byteLength(v) : 12), 0), 0); assert.ok(jsonb < 9e5, String(jsonb));
});

// ── 카드 여러 장 붙여 넣기 ──
const plan = (t, cards = []) => { const r = planBulk(t, cards, '', 2000); return { add: r.add.map(x => [x.front, x.back]), rest: r.rest, head: r.report[0] }; };
await test('엑셀 칸 안의 줄바꿈: 카드 한 장으로 들어가고 감싼 따옴표는 빠짐', () => {
  assert.deepEqual(plan('abandon\t"버리다\n포기하다"\nkeep\t지키다'), { add: [['abandon', '버리다\n포기하다'], ['keep', '지키다']], rest: '', head: '2장 추가' });
  assert.deepEqual(plan('a\t"첫째\r\n""둘째"" 뜻"\r\n"두 줄\r\n앞면"\t"뒤\r\n면"\r\n').add, [['a', '첫째\n"둘째" 뜻'], ['두 줄\n앞면', '뒤\n면']]);
});
await test('직접 적은 따옴표와 닫지 않은 따옴표는 그대로, 못 넣은 줄은 원문 그대로 돌려줌', () => {
  assert.deepEqual(plan('he said "hi"\t"안녕" 인사\n"인용"\t뜻\n"안 닫힘\t뜻\nkeep\t"지키다"').add, [['he said "hi"', '"안녕" 인사'], ['"인용"', '뜻'], ['"안 닫힘', '뜻'], ['keep', '"지키다"']]);
  assert.deepEqual(plan('"한 칸\n뿐"\na | b'), { add: [['a', 'b']], rest: '"한 칸\n뿐"', head: '1장 추가 · 2줄 미저장' });
  const long = `앞\t"${'가'.repeat(300)}\n${'나'.repeat(300)}"`; assert.deepEqual(plan(long), { add: [], rest: long, head: '0장 추가 · 1줄 미저장' });
});
await test('실전쌤 카드: 같은 글로 다시 만들어 넣어도 카드가 겹치지 않음', () => {
  const made = [{ front: 'abandon', back: '버리다' }, { front: 'keep', back: '지키다' }], addAi = list => { C.fc.tab = 'ai'; C.fc.ai = list; C.cards(); one('#fcput').onclick({ currentTarget: el() }); };
  body.dataset.view = 'cards'; C.openCards(); addAi(made); assert.equal(get('cards').cards.length, 2);
  addAi(made); assert.equal(get('cards').cards.length, 2); assert.match(toasts.at(-1), /같은 카드가 이미/);
  addAi([...made, { front: 'abandon', back: '포기하다' }]); assert.deepEqual(get('cards').cards.map(c => c.back), ['버리다', '지키다', '포기하다']);
});

// ── 진도·복습, 생활 리듬 ──
await test('단원을 30개 넘게 한 번에 더하면 빠진 개수를 알려 줌', () => {
  put('syllabus', { books: [{ id: 'b', subj: '수학', name: '수1', units: [{ id: 'u', t: '지수' }] }] });
  globalThis.prompt = () => Array.from({ length: 40 }, (_, i) => `단원${i + 1}`).join(', ');
  show('syllabus'); many('[data-open]')[0].onclick(); many('[data-addu]')[0].onclick();
  assert.equal(get('syllabus').books[0].units.length, 31); assert.match(toasts.at(-1) || '', /30개.*10개/);
  globalThis.prompt = () => '하나, 둘'; toasts.length = 0; many('[data-addu]')[0].onclick(); assert.equal(get('syllabus').books[0].units.length, 33); assert.deepEqual(toasts, []);
});
await test('하루 돌아보기: 어제 할 것을 옮긴 뒤 적다 만 글을 어제 기록에 합치면 늘어난 것도 옮길 수 있음', () => {
  put('reflect', { '2026-12-29': { learn: '', stuck: '', next: '수학', moved: true } }); put('todos', { [T]: [{ t: '수학', done: true }] });
  put('reflectDraft', { old: [{ d: '2026-12-29', learn: '', stuck: '', next: '영어 단어' }] });
  show('st-reflect'); one('#s2lkeep').onclick(); assert.equal(get('reflect')['2026-12-29'].next, '수학\n영어 단어');
  one('#s2carry').onclick(); assert.deepEqual(get('todos')[T].map(x => [x.t, x.done]), [['수학', true], ['영어 단어', false]]); assert.equal(one('#s2carry'), null);
  put('reflectDraft', { old: [{ d: '2026-12-29', learn: '새로 안 것', stuck: '', next: '' }] }); show('st-reflect'); one('#s2lkeep').onclick(); assert.equal(get('reflect')['2026-12-29'].moved, true); assert.equal(one('#s2carry'), null);
});
await test('백지 복습·문제집: 오래 써도 앞의 글과 푼 문항 수가 사라지지 않음', () => {
  const page = (i, text) => ({ id: 'b' + i, d: '2026-05-01', subj: '수학', topic: '주제' + i, text, score: 80, miss: '' }), write = () => { put('blankDraft', { subj: '수학', topic: '새 주제', t0: 1, text: '글', stage: 'check' }); show('st-blank'); const f = one('#s2bsave'); f.elements = { score: { value: '90' }, miss: { value: '' } }; f.onsubmit({ preventDefault: noop }); };
  put('blank', Array.from({ length: 200 }, (_, i) => page(i, '글'))); write(); assert.equal(get('blank').length, 201); assert.equal(get('blank')[0].id, 'b0'); assert.equal(get('blank').at(-1).topic, '새 주제');
  put('blank', Array.from({ length: 260 }, (_, i) => page(i, '가'.repeat(4000)))); write(); assert.equal(get('blank').length, 200); assert.equal(get('blank').at(-1).topic, '새 주제'); // 글이 많으면 예전처럼 200장
  put('psets', { sets: [{ id: 's', subj: '수학', name: '기출', total: 3200, logs: Array.from({ length: 300 }, () => ({ d: '2026-12-01', n: 10, ok: 5 })) }] }); show('st-sets');
  const f = many('[data-log]')[0]; f.elements = { n: { value: '10' }, ok: { value: '7' } }; f.onsubmit({ preventDefault: noop }); assert.match(html, /3010\/3200문항/);
});
await test('저장된 시각·순번에 기호가 있어도 화면에는 글자로만 보임', () => {
  put('lf.sleep', { log: { [T]: { wake: '06:30', bed: '<i>"' } } }); assert.doesNotMatch(show('lf-sleep'), /<i>"/);
  put('st.pomoRun', { sid: 'a', phase: 'focus', subject: '수학', start: clock - 6e4, dur: 1500, days: {}, paused: false, left: 1500, cycle: '<i>"' }); assert.doesNotMatch(show('st-pomo'), /<i>"/);
});

console.log(bad ? `BUG30 STUDY FAIL ${bad}` : `BUG30 STUDY OK ${pass}`); process.exit(bad ? 1 : 0);
