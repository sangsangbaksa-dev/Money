// 3차 레인 13: 저장된 내신 기록이 없을 때(처음 쓰는 사람) 과목 추가·학기 이름 바꾸기가 저장되는지
// 2차의 edit(매번 다시 읽기)가 저장 전 기본 학기를 매번 새 아이디로 만들어 아무것도 저장하지 못했음
import assert from 'node:assert/strict';
const { register } = await import('../public/js/views/feat/exam.js');
const num = v => (v !== '' && v != null && Number.isFinite(+v) ? +v : 0);
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);

const mem = {}; let n = 0;
const store = { get: (k, d) => (k in mem ? JSON.parse(mem[k]) : d), set: (k, v) => { mem[k] = JSON.stringify(v); } };
let els = {}, cutInputs = [];
const el = sel => (els[sel] ||= { innerHTML: '', value: '', on: {}, addEventListener(t, f) { this.on[t] = f; }, focus() {}, select() {} });
const views = {};
const api = {
  store, app: { innerHTML: '' }, $: s => el(s),
  $$: s => (s === '[data-cut]' ? cutInputs : []), esc: s => String(s ?? ''), icon: () => '', head: () => '', toast() {},
  ask: () => Promise.resolve(true), fmt: s => String(s), num, isObj, newId: () => 'id' + ++n,
  fixIds: list => { let c = false; const seen = new Set(); for (const x of list) { let id = x.id == null ? '' : String(x.id); if (!id || seen.has(id)) { id = 'id' + ++n; c = true; } x.id = id; seen.add(id); } return c; },
  addIcon() {}, addView: (id, fn) => { views[id] = fn; }, addTool() {}, subjects: () => ({}),
};
register(api);
const render = () => {
  els = {};
  cutInputs = Array.from({ length: 8 }, (_, i) => ({ dataset: { cut: String(i) }, value: '', on: {}, addEventListener(t, f) { this.on[t] = f; } }));
  views['ex-grade']();
};
const pull = fn => { const g = store.get('ex.grade'); fn(g); store.set('ex.grade', g); }; // 다른 기기에서 받아 온 것처럼
const typeRow = (ri, f, value) => el('#exg-rows').on.input({ target: { value, dataset: { f }, closest: () => ({ dataset: { ri: String(ri) } }) } });
const base = () => store.set('ex.grade', { cur: 'a', cuts: { n: 5, pct: [] }, sems: [{ id: 'a', name: '1학년 1학기', rows: [{ id: 'k1', subj: '국어', unit: '4', raw: '80' }] }] });
render();
el('#exg-addrow').onclick();
let g = store.get('ex.grade');
assert.ok(g, '처음 과목 추가가 저장됨'); assert.equal(g.sems.length, 1); assert.equal(g.sems[0].rows.length, 1); assert.equal(g.cur, g.sems[0].id);
render();
typeRow(0, 'subj', '국어');
assert.equal(store.get('ex.grade').sems[0].rows[0].subj, '국어');
for (const k in mem) delete mem[k];
render();
el('#exg-ren').onclick(); el('#exg-renin').value = '고1 1학기'; el('#exg-renok').onclick();
assert.equal(store.get('ex.grade')?.sems[0].name, '고1 1학기', '처음 학기 이름 바꾸기가 저장됨');
console.log('test-r3-13 통과');
