// 기록·통계 버그 점검(2026-12-30): '통계에서 빼기'가 홈·주간 리포트·성적표·목표 계산에도 적용되는지, 홈의 다음 학력평가
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-r2-records.mjs`
import assert from 'node:assert/strict';

const noop = () => {}, mem = {}, els = {};
const cls = { add: noop, remove: noop, toggle: noop, contains: () => false };
const el = () => ({ innerHTML: '', textContent: '', value: '', dataset: {}, style: { setProperty: noop }, classList: cls, isConnected: true, hidden: false, files: [], elements: {},
  setAttribute: noop, removeAttribute: noop, getAttribute: () => null, append: noop, appendChild: noop, remove: noop, addEventListener: noop, removeEventListener: noop, insertAdjacentHTML: noop, focus: noop, closest: () => null, querySelector: () => null, querySelectorAll: () => [] });
const one = s => (els[s] ||= el());
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
globalThis.document = { visibilityState: 'visible', querySelector: one, querySelectorAll: () => [], getElementById: id => one('#' + id), createElement: el, addEventListener: noop, removeEventListener: noop, body: el(), documentElement: el(), head: el() };
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: noop, removeEventListener: noop, scrollTo: noop, matchMedia: () => ({ matches: false, addEventListener: noop }) });

const { store } = await import('../public/js/core/store.js'), U = await import('../public/js/core/util.js'), M = await import('../public/js/domain/model.js');
const W = await import('../public/js/widgets/stats.js'), E = await import('../public/js/lib/exam-record.js'); W.useStore(store);
const { records } = await import('../public/js/views/records.js'), { examComparison } = await import('../public/js/views/exam-compare.js');
const { addDays, today } = U, t = today(), text = h => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const put = data => { for (const k in mem) delete mem[k]; for (const k in els) if (k !== '#app') delete els[k]; for (const [k, v] of Object.entries(data)) mem['md.' + k] = JSON.stringify(v); };
let n = 0; const test = (name, f) => { f(); n++; console.log('  ok   ' + name); };

const views = {}, api = { ...U, ...E, store, app: U.app, $: one, $$: () => [], icon: () => '', head: s => s, toast: noop, isObj: M.isObj, isDay: M.isDay, num: M.num, recs: M.recs, goalsData: M.goalsData, md: U.shortDay,
  subjects: () => ({}), targetMax: W.targetMax, examComparison, isPlus: () => true, dayTotals: () => ({}), addIcon: noop, addTool: noop, addView: (k, f) => { views[k] = f; } };
for (const f of ['exam2', 'weekly']) (await import(`../public/js/views/feat/${f}.js`)).register(api);

const rec = (id, subject, score, back, x = {}) => ({ id, date: addDays(t, -back), type: 'suneung', sys: 'y28', subject, score, max: 100, total: 45, right: 40, wrong: [], used: 4000, ...x });
// 국어를 94점으로 보고, 같은 날 시험을 눌러 보기만 한 2점짜리 기록(z)을 통계에서 뺀 학생
const R = [rec('a', '국어', 92, 7), rec('b', '국어', 94, 0), rec('c', '영어', 70, 0), rec('z', '국어', 2, 0, { used: 5 })];
const skipped = { records: R, statSkip: { z: true }, exams: [{ id: 'e', name: '모의고사', date: addDays(t, 3) }] };

test('홈의 약한 과목: 통계에서 뺀 기록은 세지 않음', () => {
  put(skipped); const box = el(); W.renderNextExam(box);
  assert.match(text(box.innerHTML), /약한 과목 영어 \(최근 평균 70%\)/, '뺀 2점 때문에 국어 63%로 나오던 것');
  put({ ...skipped, statSkip: {} }); W.renderNextExam(box); assert.match(text(box.innerHTML), /약한 과목 국어 \(최근 평균 63%\)/, '빼지 않았으면 그대로');
  put({ ...skipped, statSkip: null }); W.renderNextExam(box); assert.match(text(box.innerHTML), /약한 과목 국어/);
});
test('주간 리포트: 시험 평균과 약한 과목에서 뺌', () => {
  put(skipped); const p = api.weeklyParts();
  assert.match(text(p.table), /시험 기록 3번 · 평균 82%/); assert.match(text(p.next), /영어 먼저/);
  put({ ...skipped, statSkip: {} }); assert.match(text(api.weeklyParts().table), /시험 기록 3번 · 평균 55%/);
});
test('모의고사 성적표: 그날의 마지막 점수·지난번 차이·합계에서 뺌', () => {
  put(skipped); records(); let card = text(one('#rcard').innerHTML);
  assert.match(card, /국어 94 \/100 - \+2 /, '2점, -90으로 나오던 것'); assert.match(card, /전체 합 164 \/200/);
  put({ ...skipped, statSkip: { a: true, b: true, c: true, z: true } }); records(); card = text(one('#rcard').innerHTML);
  assert.match(card, /국어 2 \/100/, '모두 뺐으면 분석 화면처럼 뺀 기록으로 보여 줌');
});
test('목표까지 몇 문항: 최근 점수로 쓰지 않음', () => {
  put({ ...skipped, goals: { targets: { 국어: 97 }, dday: {} } }); views['ex-target']();
  assert.match(text(one('#ext-list').innerHTML), /국어 최근 94\/100점/);
  put({ records: [R[3]], statSkip: { z: true } }); views['ex-target'](); assert.match(text(one('#ext-list').innerHTML), /국어 최근 2\/100점/, '한 번뿐인 기록을 빼도 화면은 열림');
});
test('홈의 다음 학력평가: 가장 가까운 회차, 학생이 넣은 날짜 우선', () => {
  const D = Date, at = (day, ...exams) => { const now = new D(day + 'T09:00:00').getTime(); put({ exams: exams.map(([name, date], i) => ({ id: String(i), name, date })) });
    globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } };
    try { const x = W.nextMock(); return x && [x.name, x.date, !!x.plan].join(' '); } finally { globalThis.Date = D; } };
  assert.equal(at('2027-01-10'), '3월 학력평가 2027-03-24 true');
  assert.equal(at('2027-01-10', ['10월 학력평가', '2027-10-19']), '3월 학력평가 2027-03-24 true', '10월만 넣었다고 3월을 건너뛰지 않음');
  assert.equal(at('2027-01-10', ['3월 학력평가', '2027-04-01']), '3월 학력평가 2027-04-01 false', '바뀐 날짜는 학생이 넣은 것을 씀');
  assert.equal(at('2027-03-21', ['학력평가', '2027-03-20']), '5월 학력평가 2027-05-11 true', '앞당겨 이미 본 회차를 또 세지 않음');
  assert.equal(at('2027-03-24', ['3월 학평', '2027-03-24']), '3월 학평 2027-03-24 false');
  assert.equal(at('2027-10-20'), null);
});
console.log(`BUG30 R2 RECORDS OK (${n})`);
process.exit(0);
