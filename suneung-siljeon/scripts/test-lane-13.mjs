// 레인 13: 시간 배분 플래너·내신 성적 계산기 계산 확인 (브라우저 없이, 가짜 DOM으로)
import assert from 'node:assert/strict';
const { register } = await import('../public/js/views/feat/exam.js');
// domain/model.js의 num·isObj와 같은 정의 (그 파일은 document를 바로 써서 node에서 못 불러옴)
const num = v => (v !== '' && v != null && Number.isFinite(+v) ? +v : 0);
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);

const mem = {}; let n = 0;
const store = { get: (k, d) => (k in mem ? JSON.parse(mem[k]) : d), set: (k, v) => { mem[k] = JSON.stringify(v); } };
const els = {};
const el = sel => (els[sel] ||= { innerHTML: '', value: '', on: {}, addEventListener(t, f) { this.on[t] = f; }, focus() {}, select() {} });
const views = {}; let askAns = true;
const api = {
  store, app: { innerHTML: '' }, $: s => el(s), $$: () => [], esc: s => String(s ?? ''), icon: () => '', head: () => '', toast() {},
  ask: () => Promise.resolve(askAns), fmt: s => String(s), num, isObj, newId: () => 'id' + ++n,
  fixIds: list => { let c = false; const seen = new Set(); for (const x of list) { let id = x.id == null ? '' : String(x.id); if (!id || seen.has(id)) { id = 'id' + ++n; c = true; } x.id = id; seen.add(id); } return c; },
  addIcon() {}, addView: (id, fn) => { views[id] = fn; }, addTool() {}, subjects: () => ({}),
};
register(api);

// 내신: Z, 단위수 가중 평균, 등급
store.set('ex.grade', { cuts: { n: 9, pct: ['4', '11', '23', '40', '60', '77', '89', '96'] }, sems: [{ id: 'a', name: '1학년 1학기', rows: [
  { subj: '국어', unit: '4', raw: '90', avg: '70', sd: '10', rank: '4', n: '100' },   // Z +2.00, 1등급
  { subj: '수학', unit: '2', raw: '60', avg: '70', sd: '20', rank: '41', n: '100' },  // Z -0.50, 5등급
  { subj: '빈칸', unit: '', raw: '50', avg: '', sd: '', rank: '', n: '' },              // 단위수 없음 → 제외
  { subj: '음수', unit: '1', raw: '-10', avg: '70', sd: '10', rank: '', n: '' },       // 음수 원점수 → 제외
] }] });
views['ex-grade']();
const sum = el('#exg-sum').innerHTML;
// 단위수 합 7, Z = (2*4 + -0.5*2)/6 = 1.1667, 원점수 = (90*4+60*2)/6 = 80, 등급 = (1*4+5*2)/6 = 2.33
assert.match(sum, /단위수 합<\/span><b>7</);
assert.match(sum, /가중 평균 Z<\/span><b>\+1\.17</);
assert.match(sum, /가중 평균 원점수<\/span><b>80</);
assert.match(sum, /가중 평균 등급<\/span><b>2\.33</);
const g = store.get('ex.grade');
assert.ok(g.sems[0].rows.every(r => r.id), '과목 줄마다 아이디가 생김');

// 단위수 소수 합 표시
store.set('ex.grade', { cuts: { n: 5, pct: [] }, sems: [{ id: 'a', name: 'x', rows: [{ id: 'r1', unit: '0.1', raw: '1' }, { id: 'r2', unit: '0.2', raw: '1' }] }] });
views['ex-grade']();
assert.match(el('#exg-sum').innerHTML, /단위수 합<\/span><b>0\.3</);

// 확인 창이 떠 있는 동안 다른 기기에서 줄이 하나 앞에 들어와도, 누른 줄만 지우고 받아 온 줄은 남김
store.set('ex.grade', { cuts: { n: 5, pct: [] }, sems: [{ id: 'a', name: 'x', rows: [{ id: 'k1', subj: '국어', raw: '80' }, { id: 'k2', subj: '수학', raw: '70' }] }] });
views['ex-grade']();
let release; askAns = new Promise(r => { release = r; });
el('#exg-rows').on.click({ target: { closest: s => (s === '[data-rdel]' ? { dataset: { rdel: '1' } } : null) } }); // 수학 지우기
const pulled = store.get('ex.grade'); pulled.sems[0].rows.unshift({ id: 'k0', subj: '영어', raw: '90' }); store.set('ex.grade', pulled);
release(true); await new Promise(r => setTimeout(r, 0));
assert.deepEqual(store.get('ex.grade').sems[0].rows.map(r => r.subj), ['영어', '국어']);

// 시간 배분 계획 삭제도 같은 경우에 받아 온 계획을 남김
store.set('ex.pace', { plans: [{ id: 'p1', name: 'A', segs: [] }, { id: 'p2', name: 'B', segs: [] }] });
views['ex-pace']();
let rel2; askAns = new Promise(r => { rel2 = r; }); // ask는 register 때 꺼내 두므로 askAns로 답을 늦춤
el('#exp-plans').on.click({ target: { closest: s => (s === '[data-pdel]' ? { dataset: { pdel: 'p1' } } : null) } });
const pp = store.get('ex.pace'); pp.plans.push({ id: 'p3', name: 'C', segs: [] }); store.set('ex.pace', pp);
rel2(true); await new Promise(r => setTimeout(r, 0));
assert.deepEqual(store.get('ex.pace').plans.map(p => p.id), ['p2', 'p3']);

console.log('test-lane-13 통과');
