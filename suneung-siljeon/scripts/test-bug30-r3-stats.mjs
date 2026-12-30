// 3차 점검(2026-12-30): 통계에서 뺀 기록과 정답을 넣기 전에 저장한 답안을 화면마다 같은 기준으로 세는지, 기록이 없어도 열리는지
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-r3-stats.mjs`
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
const said = {}; // 시간 배분 코치 화면 글
api.aiTools = { limitNote: () => '', when: () => '', arr: v => (Array.isArray(v) ? v : []), keep: noop, cut: s => s, countBox: () => '', subjSelect: () => '', frame: (t, k, h) => { said[k] = h; return el(); } };
Object.assign(api, { fmt: String, aiBtn: () => '', rich: String, askAI: async () => null });
for (const f of ['exam2', 'weekly', 'ai']) (await import(`../public/js/views/feat/${f}.js`)).register(api);
const B = await import('../public/js/domain/academy-book.js'), D = await import('../public/js/domain/academy.js');

const rec = (id, subject, score, back, x = {}) => ({ id, date: addDays(t, -back), type: 'suneung', sys: 'y28', subject, score, max: 100, total: 45, right: 40, wrong: [], used: 4000, ...x });
const pace = () => { views['ai-pacecoach'](); return text(said['ai-pacecoach']); };

test('기록이 하나도 없거나 통계 제외 값이 깨져도 화면이 열림', () => {
  for (const statSkip of [undefined, null, {}, { z: true }, 'x', []]) {
    put({ records: [], ...(statSkip === undefined ? {} : { statSkip }) });
    records(); W.renderNextExam(el()); views['ex-target'](); const p = api.weeklyParts();
    assert.match(pace(), /아직 시험 기록이 없습니다/); assert.doesNotMatch(text(p.table + p.next), /NaN|undefined|null/);
  }
});
test('시간 배분 코치: 뺀 기록은 세지 않고, 모두 뺐으면 기록이 없다고 하지 않음', () => {
  const R = [rec('a', '국어', 92, 7), rec('z', '수학', 2, 0, { used: 5 })];
  put({ records: R, statSkip: { z: true } }); assert.match(pace(), /분석할 시험 1 번/);
  put({ records: R, statSkip: { a: true, z: true } }); const s = pace(); assert.match(s, /분석할 시험 2 번/); assert.doesNotMatch(s, /아직 시험 기록이 없습니다/);
});
test('모의고사 성적표: 모의고사를 모두 빼고 내신 기록만 남아도 성적표가 사라지지 않음', () => {
  put({ records: [rec('n', '수학', 80, 3, { type: 'naesin', sys: undefined }), rec('a', '국어', 92, 7)], statSkip: { a: true } }); records();
  const card = text(one('#rcard').innerHTML); assert.match(card, /국어 92 \/100/); assert.doesNotMatch(card, /치르고 채점하면/);
});

// ── 학원: 정답을 넣기 전에 사진으로 먼저 저장한 시험 ──
const st = [0, 1, 2, 3].map(i => ({ id: 's' + i, name: '학생' + i })), a = [1, 2, 3, 4, 5];
const exam = (id, exam_date, answers) => ({ id, title: id, exam_date, n: 5, choices: 5, answers, points: [20, 20, 20, 20, 20], tags: [] });
const res = (x, v = a) => ({ answers: v, ...D.grade(x, v) }), all = (x, l = st) => Object.fromEntries(l.map(s => [s.id, res(x)]));
const x = exam('1차', '2026-12-20', a), y = exam('2차', '2026-12-27', []), z = exam('3차', '2026-12-28', a), ids = l => l.map(e => e.id);
test('누적 성적표: 표에서 뺀 채점 전 시험은 채점 전 시험 안내에 나오고, 정답을 넣으면 표와 평균에 들어감', () => {
  const R = { '1차': all(x), '2차': all(y) };
  assert.deepEqual(ids(B.gradeBook(st, [y, x], R).exams), ['1차']); assert.deepEqual(ids(B.ungraded([z, y, x], [y, x], R)), ['2차', '3차']);
  const x0 = { ...x, answers: [] }; assert.deepEqual(ids(B.ungraded([y, x0], [y, x0], { ...R, '1차': all(x0) })), ['1차', '2차'], '불러온 시험 중 가장 오래된 시험도 알려 줌');
  const sum = B.classSummary(st, [y, x], R, [z, y, x]); assert.deepEqual([sum.last.title, sum.pending], ['1차', 2]); assert.match(B.summaryText([{ name: 'A반', s: sum }]), /새 시험 2개 채점 전/);
  const y2 = { ...y, answers: a }, book = B.gradeBook(st, [y2, x], R); assert.deepEqual(book.avg, [100, 100]); assert.deepEqual(B.ungraded([y2, x], [y2, x], R), []);
});
test('학부모 리포트: 아무도 채점하지 않은 시험을 그 학생만 기록이 없다고 하지 않음', () => {
  const rep = R => D.parentReport(st[0], [y, x], R, st), R = { '1차': all(x), '2차': all(y, st.slice(1)) };
  assert.deepEqual(rep(R).missed, []); assert.equal(B.gradeBook(st, [y, x], R).rows[0].miss, 0);
  assert.deepEqual(ids(D.parentReport(st[0], [z, x], { '1차': all(x), '3차': all(z, st.slice(1)) }, st).missed), ['3차'], '채점한 시험이면 그대로 셈');
});
test('점수만 남은 옛 기록과 채점 전 답이 섞인 시험: 채점 전 답을 0점으로 평균에 넣지 않음', () => {
  const R = { '1차': all(x), '2차': { s0: { answers: [], score: 80, max: 100, wrong: [3] }, s1: res(y), s2: res(y) } }, book = B.gradeBook(st, [y, x], R);
  assert.deepEqual(book.rows.map(r => r.cells[1]), [80, null, null, null]); assert.deepEqual([book.avg[1], book.sat[1]], [80, 1]);
  const last = D.parentReport(st[0], [y, x], R, st).tries.at(-1); assert.deepEqual([last.avg, last.showAvg], [80, false], '전에는 27%, 3명으로 셈');
});
console.log(`BUG30 R3 STATS OK (${n})`);
process.exit(0);
