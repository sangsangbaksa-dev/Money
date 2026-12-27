// 시험 도우미(내신 등급·목표 점수 역산·실수 유형·시험 전날 체크): 계산이 기준과 맞는지, 다른 탭에서 먼저 저장한 것을 덮지 않는지
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-fx-exam.mjs`
import assert from 'node:assert/strict';

const noop = () => {}, mem = {}, toasts = [];
const el = (o = {}) => ({ textContent: '', innerHTML: '', value: '', dataset: {}, style: {}, isConnected: true, hidden: false, elements: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, listeners: {},
  addEventListener(n, f) { this.listeners[n] = f; }, setAttribute: noop, append: noop, remove: noop, focus: noop, querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null, ...o });
let html = '', seen = {};
const app = el(); Object.defineProperty(app, 'innerHTML', { get: () => html, set: v => { html = v; seen = {}; } });
const one = (s, root) => { if (root?.pick) return root.pick(s); if (s === '#app') return app; const m = /^#([\w-]+)$/.exec(s), c = /^\.([\w-]+)$/.exec(s);
  if (m ? !html.includes(`id="${m[1]}"`) : !c || !new RegExp(`class="[^"]*\\b${c[1]}\\b`).test(html)) return s === '#tabs' ? el() : null; return (seen[s] ||= el()); };
const many = s => { const m = /^\[(data-[\w-]+)\]$/.exec(s); if (!m) return []; const k = m[1].slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase());
  return (seen[s] ||= [...html.matchAll(new RegExp(`${m[1]}="([^"]*)"`, 'g'))].map(x => el({ dataset: { [k]: x[1] } }))); };
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const body = el({ dataset: { view: '' } });
globalThis.document = { visibilityState: 'visible', querySelector: one, querySelectorAll: many, getElementById: () => null, createElement: () => el(), addEventListener: noop, body, documentElement: el(), head: el(), activeElement: null };
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }) });

const U = await import('../public/js/core/util.js'), M = await import('../public/js/domain/model.js'), { SUBJECTS28 } = await import('../public/js/domain/data.js');
const get = k => JSON.parse(mem['md.' + k] ?? 'null'), put = (k, v) => { mem['md.' + k] = JSON.stringify(v); };
let pass = 0; const test = async (name, f) => { await f(); pass++; console.log('  ok   ' + name); };
const views = {}, W = q => ({ q, a: '1', k: '2' }), rec = (id, subject, score, max, x = {}) => ({ id, subject, score, max, date: '2026-12-2' + id.slice(-1), type: 'suneung', title: '실전', wrong: [W(1), W(2), W(3)], total: 25, right: 22, ...x });
let R = [rec('r1', '통합사회', 40, 50), rec('r2', '국어', 80, 100)];
const api = { store: { get: (k, d) => get(k) ?? d, set: put }, app, $: one, $$: many, esc: U.esc, icon: () => '', head: t => t, ask: async () => true, toast: (text, key, undo) => toasts.push({ text, undo }), printInProgress: () => false, printPageOnly: noop,
  recs: () => R, goalsData: () => ({ targets: {} }), today: () => '2026-12-26', dayText: U.dayText, shortDay: U.shortDay, fmt: String, num: M.num, isObj: M.isObj, newId: () => 'n' + Math.random().toString(36).slice(2), fixIds: () => false, subjects: () => SUBJECTS28, addIcon: noop, addTool: noop, addView: (n, f) => { views[n] = f; } };
const { recordName, latestComparable, orderedRecords, hasVerifiedScore } = await import('../public/js/lib/exam-record.js');
const { targetMax } = await import('../public/js/widgets/stats.js');
const { examComparison } = await import('../public/js/views/exam-compare.js');
Object.assign(api, { recordName, latestComparable, orderedRecords, hasVerifiedScore, targetMax, examComparison });
(await import('../public/js/views/feat/exam.js')).register(api); (await import('../public/js/views/feat/exam2.js')).register(api);
const open = v => { body.dataset.view = v; views[v](); }, near = d => ({ target: { closest: s => (d[s] ? { dataset: d[s] } : null) } });

// ── 내신 등급 ──
await test('내신 등급: 등급별 누적 인원은 수강자 수 × 누적 비율을 반올림', () => {
  const grade = (rank, n, cuts, pct) => { put('ex.grade', { sems: [{ id: 's', name: '1학년 1학기', rows: [{ id: 'a', subj: '수학', unit: '4', raw: '', avg: '', sd: '', rank: String(rank), n: String(n) }] }], cur: 's', cuts: { n: cuts, pct: pct.map(String) } }); open('ex-grade');
    return /가중 평균 등급<\/span><b>([\d.]+|-)/.exec(one('#exg-sum').innerHTML)[1]; };
  const P5 = [10, 34, 66, 90], P9 = [4, 11, 23, 40, 60, 77, 89, 96];
  // 178명의 1등급은 17.8명을 반올림한 18명까지예요. 18등(상위 10.1%)이 2등급으로 나오던 것
  assert.equal(grade(18, 178, 5, P5), '1.00'); assert.equal(grade(19, 178, 5, P5), '2.00');
  assert.equal(grade(3, 25, 5, P5), '1.00', '2.5명은 3명'); assert.equal(grade(4, 25, 5, P5), '2.00');
  assert.equal(grade(1, 13, 9, P9), '1.00', '0.52명은 1명'); assert.equal(grade(2, 12, 9, P9), '3.00', '4% 0.48명은 0명, 11% 1.32명은 1명');
  assert.equal(grade(17, 170, 5, P5), '1.00'); assert.equal(grade(18, 170, 5, P5), '2.00'); assert.equal(grade(170, 170, 5, P5), '5.00');
  assert.equal(grade(0, 25, 5, P5), '-'); assert.equal(grade(30, 25, 5, P5), '-'); assert.equal(grade(3, 25, 5, [10, 34]), '-');
});

// ── 목표 점수 역산 ──
await test('목표 역산: 통합사회·통합과학은 1.5·2·2.5점, 국어는 2·3점으로 셈', () => {
  put('ex.target', { goals: { '통합사회': 46, '국어': 89 }, pts: { '통합사회': 3 } }); open('ex-target');
  const li = one('#ext-list').innerHTML.split('<li').slice(1), soc = li.find(x => x.includes('통합사회')), kor = li.find(x => x.includes('국어'));
  assert.deepEqual([...soc.matchAll(/<option value="([\d.]+)"/g)].map(x => x[1]), ['1.5', '2', '2.5']); assert.doesNotMatch(soc, /4점/);
  assert.match(soc, /<b class="ex-big">3문항<\/b>/); assert.match(soc, /1\.5점짜리면 4개, 2점 3개, 2\.5점 3개/); // 없는 3점으로 2문항이라고 하던 것
  assert.match(kor, /<b class="ex-big">3문항<\/b>/); assert.match(kor, /2점짜리면 5개, 3점 3개/); assert.doesNotMatch(kor, /4점/);
  R = [rec('r3', '수학', 70, 100, { type: 'naesin' })]; put('ex.target', { goals: { '수학': 80 } }); open('ex-target'); assert.match(one('#ext-list').innerHTML, /4점 3개/, '내신은 배점을 모르니 예전 그대로');
  R = [rec('r1', '통합사회', 40, 50), rec('r2', '국어', 80, 100)];
});
await test('목표 역산: 다른 탭에서 넣은 목표를 덮지 않음', () => {
  put('ex.target', { goals: {}, pts: {} }); open('ex-target'); put('ex.target', { goals: { '국어': 95 }, pts: {}, basis: 'avg3' });
  one('#ext-list').listeners.change({ target: { value: '47.5', dataset: { goal: '통합사회' } } });
  assert.deepEqual(get('ex.target').goals, { '국어': 95, '통합사회': 47.5 }); assert.equal(get('ex.target').basis, 'avg3');
});

// ── 실수 유형 체크 ──
await test('실수 유형: 다른 탭에서 붙인 이유와 항목이 남음', () => {
  put('ex.mistake', {}); open('ex-mistake'); put('ex.mistake', { tags: { r2: { 1: 'read' }, r1: { 2: 'time' } }, check: { items: [{ t: '밑줄 긋기', done: false }] } });
  one('#exm-list').listeners.click(near({ '[data-t]': { q: '3', t: 'calc' } }));
  const m = get('ex.mistake'), id = Object.keys(m.tags).find(k => m.tags[k][3]); assert.equal(m.tags[id][3], 'calc'); assert.equal(m.tags.r2[1], 'read'); assert.equal(m.tags.r1[2], 'time'); assert.equal(m.check.items.length, 1);
});
await test('실수 유형 체크리스트: 그사이 늘어난 항목은 남기고 누른 항목만 체크·삭제', () => {
  const A = { t: '가', done: false }, B = { t: '나', done: false }, N = { t: '새 항목', done: false };
  put('ex.mistake', { check: { items: [A, B] } }); open('ex-mistake'); many('[data-mt]').find(b => b.dataset.mt === 'list').onclick();
  put('ex.mistake', { check: { items: [N, A, B] } }); one('#exm-checks').listeners.click(near({ '[data-ci]': { ci: '1' } }));
  assert.deepEqual(get('ex.mistake').check.items, [N, A, { ...B, done: true }]);
  put('ex.mistake', { check: { items: [N, A] } }); one('#exm-checks').listeners.click(near({ '[data-cdel]': { cdel: '1' } }));
  assert.deepEqual(get('ex.mistake').check.items, [N]); toasts.at(-1).undo(); assert.deepEqual(get('ex.mistake').check.items.map(x => x.t), ['새 항목', '가']);
});

// ── 시험 전날·당일 체크 ──
await test('시험 전날 체크: 다른 탭에서 체크하거나 넣은 항목이 남음', async () => {
  put('ex.dday', {}); open('ex-dday'); const list = () => get('ex.dday').eve, was = html.match(/data-ci="/g).length;
  put('ex.dday', { eve: [{ t: '수험표', done: true }, { t: '신분증', done: false }, { t: '안경', done: false, c: 1 }], day: [{ t: '물 마시기', done: true }] });
  one('#exd-list').listeners.click(near({ '[data-ci]': { ci: '1' } })); // 이 화면의 1번은 신분증
  assert.ok(was > 3); assert.deepEqual(list(), [{ t: '수험표', done: true }, { t: '신분증', done: true }, { t: '안경', done: false, c: 1 }]); assert.deepEqual(get('ex.dday').day, [{ t: '물 마시기', done: true }]);
  put('ex.dday', { ...get('ex.dday'), eve: [{ t: '상비약', done: false, c: 1 }, ...list()] }); one('#exd-list').listeners.click(near({ '[data-cdel]': { cdel: '2' } })); await null; await null;
  assert.deepEqual(list().map(x => x.t), ['상비약', '수험표', '신분증']);
});
await test('당일 시간표: 다른 탭에서 넣은 일정이 남고, 고친 줄만 바뀜', () => {
  put('ex.dday', {}); put('cfg', { sys: 'y28' }); open('ex-dday'); many('[data-dt]').find(b => b.dataset.dt === 'tt').onclick();
  const base = get('ex.dday')?.tt || null; assert.equal(base, null);
  put('ex.dday', { tt: [{ time: '06:00', label: '스트레칭' }, { time: '06:30', label: '일어나기' }, { time: '08:40', label: '1교시 국어' }], ttCustom: true, ttSys: 'y28' });
  one('#exd-tt').listeners.change({ target: { value: '06:10', dataset: { ti: '0', tf: 'time' } } }); // 이 화면의 0번은 06:30 일어나기
  assert.deepEqual(get('ex.dday').tt, [{ time: '06:00', label: '스트레칭' }, { time: '06:10', label: '일어나기' }, { time: '08:40', label: '1교시 국어' }]);
});
await test('목표 화면: 1.5·2.5점이 있는 과목의 소수 목표(47.5점)도 저장되는 칸', async () => {
  const { readFileSync } = await import('node:fs'), src = readFileSync(new URL('../public/js/views/goals.js', import.meta.url), 'utf8');
  assert.match(src, /name="t:\$\{esc\(s\)\}" type="number" min="0" max="\$\{top\(s\)\}" step="any"/); // step이 없으면 47.5를 적은 순간 저장 단추가 막혀요
});
console.log(`FX EXAM OK (${pass})`);
process.exit(0);
