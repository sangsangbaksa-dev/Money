// 2차 레인 13: 내신 계산기에서 입력·버튼이 화면을 그릴 때 잡은 데이터 전체를 저장해
// 그 사이 다른 기기에서 받아 온 내용을 덮지 않는지 확인 (브라우저 없이, 가짜 DOM으로)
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

// 1) 과목 칸에 입력하는 동안 받아 온 학기·과목·등급 기준이 남음
base(); render();
pull(g => { g.sems.push({ id: 'b', name: '1학년 2학기', rows: [] }); g.sems[0].rows.push({ id: 'k2', subj: '수학', raw: '70' }); g.cuts.pct = ['10', '34', '66', '90']; });
typeRow(0, 'raw', '95');
let g = store.get('ex.grade');
assert.deepEqual(g.sems.map(s => s.id), ['a', 'b']);
assert.deepEqual(g.sems[0].rows.map(r => [r.subj, r.raw]), [['국어', '95'], ['수학', '70']]);
assert.deepEqual(g.cuts.pct, ['10', '34', '66', '90']);

// 2) 다른 기기에서 지운 과목에 입력해도 다시 살아나지 않음
base(); render();
pull(g => { g.sems[0].rows = []; });
typeRow(0, 'subj', '국어2');
assert.deepEqual(store.get('ex.grade').sems[0].rows, []);

// 3) 과목 추가·학기 이름 바꾸기도 받아 온 내용을 남김
base(); render();
pull(g => { g.sems[0].rows.push({ id: 'k2', subj: '수학' }); });
el('#exg-addrow').onclick();
assert.deepEqual(store.get('ex.grade').sems[0].rows.map(r => r.subj), ['국어', '수학', '']);
base(); render();
pull(g => { g.sems.push({ id: 'b', name: '2학기', rows: [] }); });
el('#exg-ren').onclick(); el('#exg-renin').value = '  고1 1학기 '; el('#exg-renok').onclick();
g = store.get('ex.grade');
assert.deepEqual(g.sems.map(s => s.name), ['고1 1학기', '2학기']);

// 4) 등급 비율 입력: 받아 온 과목은 남고, 등급 수가 바뀌었으면 쓰지 않음
base(); render();
pull(g => { g.sems[0].rows.push({ id: 'k2', subj: '수학' }); });
cutInputs[0].value = '12'; cutInputs[0].on.input();
g = store.get('ex.grade');
assert.equal(g.sems[0].rows.length, 2); assert.equal(g.cuts.pct[0], '12');
base(); render();
pull(g => { g.cuts = { n: 9, pct: ['4'] }; });
cutInputs[0].value = '50'; cutInputs[0].on.input();
assert.deepEqual(store.get('ex.grade').cuts, { n: 9, pct: ['4'] });

// 5) 기본 비율 채우기·학기 추가
base(); render();
el('#exg-std').onclick();
assert.deepEqual(store.get('ex.grade').cuts.pct, ['10', '34', '66', '90']);
pull(g => { g.sems.push({ id: 'b', name: '1학년 2학기', rows: [] }); });
el('#exg-addsem').onclick();
g = store.get('ex.grade');
assert.deepEqual(g.sems.map(s => s.name), ['1학년 1학기', '1학년 2학기', '2학년 1학기']);
assert.equal(g.cur, g.sems[2].id);

console.log('test-r2-13 통과');
