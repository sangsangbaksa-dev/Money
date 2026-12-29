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

// 시험 당일 시간표: 2028은 통합사회 15:35·통합과학 16:30, 2027까지는 '4교시 탐구' 한 줄. 16시에 '일정이 모두 지났다'고 하지 않습니다.
{
  const { register: register2 } = await import('../public/js/views/feat/exam2.js');
  const tab = { dataset: { dt: 'tt' } }, page = { innerHTML: '' }, Real = Date;
  const { examComparison } = await import('../public/js/views/exam-compare.js');
  register2({ ...api, examComparison, app: page, $$: s => (s === '[data-dt]' ? [tab] : []), recs: () => [], goalsData: () => ({}), today: () => '2026-12-24' });
  const at4pm = sys => {
    for (const k in mem) delete mem[k];
    if (sys) store.set('cfg', { sys });
    globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : ['2026-12-24T16:00:00'])); } };
    views['ex-dday'](); tab.onclick(); globalThis.Date = Real;
    return page.innerHTML;
  };
  for (const sys of ['', 'y28']) { const h = at4pm(sys); assert.match(h, /16:30 4교시 통합과학/); assert.match(h, /value="15:35"[\s\S]*?value="4교시 통합사회"/); }
  const old = at4pm('y27'); assert.match(old, /오늘 일정이 모두 지났습니다/); assert.match(old, /value="4교시 탐구"/); assert.doesNotMatch(old, /통합/);
  for (const k in mem) delete mem[k];
}

// 처음 쓰는 학생의 홈: 목표일을 안 정해도 2028학년도 수능(2027년 11월 18일) D-day가 보이고, 정한 목표일은 그대로 우선합니다.
const ls = new Map(), nodes = {}, node = () => ({ innerHTML: '', textContent: '', dataset: {}, style: {}, closest: () => null, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, insertAdjacentHTML() {}, querySelectorAll: () => [], elements: {} });
globalThis.localStorage = { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k), key: i => [...ls.keys()][i], get length() { return ls.size; } };
globalThis.document = { ...node(), body: node(), documentElement: node(),
  querySelector: s => (nodes[s] ||= { ...node(), remove() { if (nodes[s] === this) delete nodes[s]; } }),
  createElement: node };
const heard = {}; globalThis.document.addEventListener = (t, f) => (heard[t] ||= []).push(f);
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.location = new URL('https://example.test/'); globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { home } = await import('../public/js/views/home.js');
const RealDate = Date, at = day => { globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [day + 'T09:00:00'])); } }; };
const goal = () => { home(); return nodes['#app'].innerHTML.match(/<button class="dash-goal"[\s\S]*?<\/button>/)[0].replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); };
at('2026-12-24'); assert.equal(goal(), '2028 수능 D-329'); assert.equal(ls.has('md.goals'), false, '보여 주기만 하고 저장하지 않음');
at('2027-11-18'); assert.equal(goal(), '2028 수능 D-DAY');
at('2027-11-19'); assert.equal(goal(), '목표일 정하기');
at('2026-12-24'); ls.set('md.goals', JSON.stringify({ dday: { label: '6월 모의평가', date: '2027-06-03' }, targets: {} })); assert.equal(goal(), '6월 모의평가 D-161');
// 목표 화면의 날짜 칸도 홈의 D-day와 같은 날로 채워 두고, 한 번이라도 저장했으면(날짜를 비웠어도) 그 값을 그대로 둡니다.
const { goals } = await import('../public/js/views/goals.js');
const form = () => { goals(); const h = nodes['#app'].innerHTML; return [h.match(/name="label" value="([^"]*)"/)[1], h.match(/name="date" type="date" value="([^"]*)"/)[1]]; };
ls.delete('md.goals'); at('2026-12-24'); assert.deepEqual(form(), ['2028 수능', '2027-11-18']); assert.equal(ls.has('md.goals'), false, '열기만 해서는 저장하지 않음');
at(form()[1]); assert.equal(goal(), '2028 수능 D-DAY', '홈의 D-day와 같은 날');
at('2027-11-19'); assert.deepEqual(form(), ['수능', '']);
at('2026-12-24'); for (const [label, date] of [['6월 모의평가', '2027-06-03'], ['수능', '']]) { ls.set('md.goals', JSON.stringify({ dday: { label, date }, targets: {} })); assert.deepEqual(form(), [label, date]); }
ls.set('md.goals', JSON.stringify({ targets: { 국어: 90 } })); assert.deepEqual(form(), ['2028 수능', '2027-11-18']);

// 할 일을 지우면 '되돌리기'가 뜨고, 있던 자리로 돌아옵니다.
const { study } = await import('../public/js/views/study.js');
let shown = [];
globalThis.document.createElement = () => { const n = { ...node(), kids: [], remove() { shown = shown.filter(x => x !== n); }, append(...k) { n.kids.push(...k); }, contains: () => false }; return n; };
const find = globalThis.document.querySelector; globalThis.document.querySelector = s => (s === '.askcard' || s === '.dlg' ? null : find(s));
globalThis.document.body.append = t => { shown.push(t); }; globalThis.document.querySelectorAll = s => (s === '.toast' ? [...shown] : []);
const day = '2026-12-24', put = l => { ls.set('md.todos', JSON.stringify({ [day]: l.map(t => ({ t, done: t === '나' })) })); study(); }, left = (d = day) => JSON.parse(ls.get('md.todos'))[d].map(x => x.t + (x.done ? '✓' : '')).join();
const del = i => nodes['#todo'].onclick({ detail: 0, target: { closest: () => ({ dataset: { del: String(i) } }) } }), undo = (t = shown.at(-1)) => t.kids[0].onclick({ detail: 0 });
put(['가', '나', '다']); del(1); assert.equal(left(), '가,다'); assert.equal(shown.length, 1); assert.equal(shown[0].kids[0].textContent, '되돌리기');
undo(); assert.equal(left(), '가,나✓,다', '같은 자리에 체크한 그대로'); assert.equal(shown.length, 0, '누르면 알림이 사라져 두 번 누를 수 없음');
put(['가', '나', '다']); del(0); del(0); assert.equal(shown.length, 1, '되돌리기 알림은 마지막 것 하나만'); undo(); assert.equal(left(), '나✓,다');
put(['가', '가', '나']); del(1); undo(); assert.equal(left(), '가,가,나✓', '이름이 같은 할 일');
// 되돌리기 전에 다른 기기에서 목록이 바뀌어 와도 그 목록에 더하기만 하고, 이미 돌아와 있으면 또 넣지 않습니다.
put(['가', '나', '다']); del(2); ls.set('md.todos', JSON.stringify({ [day]: [{ t: '새 일', done: false }] })); undo(); assert.equal(left(), '새 일,다');
put(['가', '나']); del(0); ls.set('md.todos', JSON.stringify({ [day]: [{ t: '나', done: true }, { t: '가', done: false }] })); undo(); assert.equal(left(), '나✓,가');
// 지운 뒤 자정이 지나도 지운 날의 목록으로 돌아가고 새 날 목록은 그대로입니다.
put(['가', '나']); del(0); at('2026-12-25'); undo(); assert.equal(left(), '가,나✓'); assert.equal(JSON.parse(ls.get('md.todos'))['2026-12-25'], undefined);
// 그사이 계정이 바뀌면 앞 사람의 할 일을 넣지 않습니다.
at(day); put(['가', '나']); del(0); ls.set('md.owner', '"other"'); undo(); assert.equal(left(), '나✓');
// 20점짜리 쪽지시험 기록만 있어도 수능 만점까지 목표를 적을 수 있고, 옛 100점 목표와 100점 내신 기록도 그대로 받습니다.
{
  const top = (s, records, targets = {}) => { ls.set('md.records', JSON.stringify(records.map((r, i) => ({ id: 'r' + i, date: day, score: 10, ...r })))); ls.set('md.goals', JSON.stringify({ targets })); goals(); return +nodes['#app'].innerHTML.match(new RegExp(`name="t:${s}" type="number" min="0" max="(\\d+)"`))[1]; };
  assert.equal(top('국어', []), 100); assert.equal(top('국어', [{ subject: '국어', max: 20 }]), 100); assert.equal(top('통합사회', [{ subject: '통합사회', max: 20 }]), 50); assert.equal(top('통합과학', []), 50);
  assert.equal(top('통합사회', [{ subject: '통합사회', max: 100 }]), 100); assert.equal(top('통합사회', [], { 통합사회: 80 }), 100); ls.delete('md.records');
  const { badPhoto } = await import('../public/js/views/photo.js'); assert.match(badPhoto({ size: 31e6 }), /30MB보다 작은/); assert.match(badPhoto({ size: 2e6 }), /JPG나 PNG/);
}
// 앱을 켜 둔 채 날이 바뀌면 홈도 다시 볼 때 한 번만 새로 그립니다(어제의 D-day와 할 일이 남지 않게).
const { registerViews, render: draw } = await import('../public/js/core/router.js');
let drawn = 0; registerViews({ home: () => { drawn++; } }); at('2026-12-24'); draw('home'); globalThis.document.visibilityState = 'visible';
const back = () => { drawn = 0; heard.visibilitychange.forEach(f => f()); return drawn; };
assert.equal(back(), 0); at('2026-12-25'); assert.equal(back(), 1); assert.equal(back(), 0);
globalThis.Date = RealDate;
// 시험지로 OMR 만들기: 이어서 채점 카드의 단추를 눌러 보던 시험이 없어져도, 골라 둔 시험지와 적던 정답이 있는 화면은 다시 그리지 않습니다.
{
  const { S } = await import('../public/js/core/state.js'), { omrscan } = await import('../public/js/exam/scan.js');
  const app = nodes['#app'], held = {}; let removed = 0;
  globalThis.document.getElementById = id => (held[id] ||= { ...node(), isConnected: true, addEventListener(t, f) { this[t] = f; } });
  nodes['.resumerun'] = { ...node(), remove() { removed++; } };
  S.run = { mode: 'naesin', cfg: {}, queue: [], i: 0, done: [{ title: '국어', spec: { min: 50 }, marks: { 1: [3] } }] };
  omrscan();
  assert.match(app.innerHTML, /채점하지 않은 답안이 있습니다/); assert.match(app.innerHTML, /id="scanq"/);
  app.innerHTML += '<!--적던 내용-->'; S.run = null; held.resume.click({ currentTarget: held.resume });
  assert.ok(app.innerHTML.endsWith('<!--적던 내용-->'), '입력하던 화면을 다시 그리지 않음'); assert.equal(removed, 1, '안내 카드만 치움');
}
console.log('test-r3-13 통과');
process.exit(0); // 계정 모듈의 타이머가 남아 있어 직접 끝냄
