// node scripts/test-studytime.mjs
// 공부 시간 계산: 자정 넘김·일시정지·25분 집중 상한·저장할 때 두 배로 세지 않기, 할 일 가져오기
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), key: i => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, serviceWorker: null }, configurable: true });
// 화면은 필요 없어요. 어떤 요소를 찾아도 아무 일도 하지 않는 가짜를 돌려줘요
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'isConnected' ? false : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : k in t ? t[k] : el()), set: (t, k, v) => { t[k] = v; return true; }, apply: () => el() });
globalThis.document = { title: '마킹데이', body: { dataset: { view: 'home' }, classList: el(), append() {} }, documentElement: el(), querySelector: () => el(), querySelectorAll: () => [], getElementById: () => el(), createElement: () => el(), addEventListener() {}, visibilityState: 'visible' };
globalThis.window = globalThis; globalThis.location = { hash: '', href: 'http://localhost/', origin: 'http://localhost', search: '' }; globalThis.history = { replaceState() {} };
globalThis.addEventListener = () => {}; globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
const RealDate = Date; let now = 0;
globalThis.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } };
const at = (s) => (now = new RealDate(s.replace(' ', 'T') + ':00').getTime());
const set = (k, v) => mem.set('md.' + k, JSON.stringify(v)), get = k => JSON.parse(mem.get('md.' + k) ?? 'null');
const M = await import('../public/js/domain/model.js'), study = await import('../public/js/views/study.js'), { status } = await import('../public/js/views/challenge.js');
let n = 0; const t = (name, fn) => { mem.clear(); fn(); n++; console.log('  ok  ', name); };
const start = (s, more = {}) => { at(s); set('studyRun', { subject: '수학', start: now, t0: now, acc: 0, paused: false, focus: false, ...more }); };
// 화면의 일시정지·이어서 단추가 하는 일과 같아요
const pause = s => { at(s); const x = get('studyRun'); x.days = M.runDays(x); x.acc = M.runningSec(); x.paused = true; set('studyRun', x); };
const resume = s => { at(s); const x = get('studyRun'); x.days = M.runDays(x); x.paused = false; x.start = now; set('studyRun', x); };
const saved = () => Object.fromEntries(get('study').map(x => [x.date, x.sec]));

t('자정을 넘기면 실행 중에도 날짜별로 나눔', () => {
  start('2026-12-22 22:30'); at('2026-12-23 00:20');
  const m = M.dayTotals(3); assert.equal(m['2026-12-22'], 5400); assert.equal(m['2026-12-23'], 1200); assert.equal(M.runningSec(), 6600); assert.equal(M.studyToday(), 1200);
});
t('밤에 멈추고 다음 날 이어서 공부하면 실제로 공부한 날에 기록', () => {
  start('2026-12-22 22:00'); pause('2026-12-22 22:30'); resume('2026-12-23 09:00'); at('2026-12-23 11:00');
  study.saveStudy(); assert.deepEqual(saved(), { '2026-12-22': 1800, '2026-12-23': 7200 }); assert.equal(get('studyRun'), null);
});
t('25분 집중은 켜 둔 채 잊어도 처음 25분만', () => {
  start('2026-12-22 20:00', { focus: true }); at('2026-12-23 08:00');
  assert.equal(M.runningSec(), 1500); assert.equal(M.studyToday(), 0); assert.equal(M.dayTotals(3)['2026-12-22'], 1500);
  study.saveStudy(true); assert.deepEqual(saved(), { '2026-12-22': 1500 });
});
t('25분 집중이 자정을 걸치면 앞날부터 25분', () => { start('2026-12-22 23:50', { focus: true }); at('2026-12-23 07:00'); assert.deepEqual(M.runDays(), { '2026-12-22': 600, '2026-12-23': 900 }); });
t('예전 버전에서 시작한 타이머(days 없음)도 이어짐', () => {
  at('2026-12-23 10:00'); set('studyRun', { subject: '국어', start: now, t0: new RealDate('2026-12-23T08:00:00').getTime(), acc: 1800, paused: false }); at('2026-12-23 10:30');
  assert.equal(M.runningSec(), 3600); set('studyRun', { acc: 600, paused: true }); assert.equal(M.runningSec(), 600); set('studyRun', 'x'); assert.equal(M.runningSec(), 0);
});
t('저장하는 순간 시간이 두 배로 잡혀 챌린지가 끝나지 않음', () => {
  at('2026-12-23 09:00'); set('st.chal', { id: 'c', start: '2026-12-23', days: 1, min: 60 }); start('2026-12-23 10:00'); at('2026-12-23 10:35');
  study.saveStudy(); assert.ok(get('st.chal'), '35분인데 1시간 챌린지가 완주됨'); assert.equal((get('st.badges') || []).length, 0); assert.equal(status().todaySec, 2100);
});
t('할 일은 마지막으로 적은 날 것만 권함', () => {
  at('2026-12-23 09:00'); const T = (t, done) => ({ t, done });
  set('todos', { '2026-12-21': [T('수학', false)], '2026-12-22': [T('수학', true)] }); assert.deepEqual(M.carryTodos(), { day: '', items: [] });
  set('todos', { '2026-12-21': [T('수학', false), T('영어', false)], '2026-12-22': [T('수학', true)] }); assert.deepEqual(M.carryTodos(), { day: '', items: [] });
  set('todos', { '2026-12-20': [T('국어', false)], '2026-12-21': [T('수학', false), T('영어', true)] }); assert.deepEqual(M.carryTodos(), { day: '2026-12-21', items: [T('수학', false)] });
  set('todos', { '2026-12-20': [T('국어', false)], '2026-12-21': [T('수학', false)], '2026-12-23': [T('수학', false)] }); assert.equal(M.carryTodos().items.length, 0); // 가져온 뒤 그 앞 날짜 것을 또 권하지 않음
  set('todos', { '2026-12-15': [T('옛일', false)] }); assert.equal(M.carryTodos().items.length, 0);
  set('todos', { '2026-12-22': [T('국어', false)], '2026-12-23': [T('국어', false)] }); assert.equal(M.carryTodos().items.length, 0);
});
t('자정이 지난 화면에서 고치면 보이던 날의 목록이 바뀜', () => {
  at('2026-12-23 00:10'); set('todos', { '2026-12-22': [{ t: '수학', done: false }] }); const l = M.todayTodos('2026-12-22'); l[0].done = true; M.setTodayTodos(l, '2026-12-22');
  assert.equal(get('todos')['2026-12-22'][0].done, true); assert.equal(get('todos')['2026-12-23'], undefined);
});
t('타이머는 하나만: 다른 것이 돌면 안내', () => {
  at('2026-12-23 10:00'); assert.equal(M.otherTimer('study'), '');
  set('st.pomoRun', { phase: 'focus', start: now, dur: 1500, paused: false }); assert.match(M.otherTimer('study'), /뽀모도로/); assert.match(M.otherTimer('noise'), /뽀모도로/); assert.equal(M.otherTimer('pomo'), '');
  set('st.pomoRun', { phase: 'break', start: now, dur: 300, paused: false }); assert.equal(M.otherTimer('study'), '');
  set('st.pomoRun', null); set('focus', { start: now, end: now + 6e5 }); assert.match(M.otherTimer('pomo'), /시험장 소리/); at('2026-12-23 11:00'); assert.equal(M.otherTimer('pomo'), '');
  start('2026-12-23 12:00'); assert.match(M.otherTimer('pomo'), /공부 탭/); pause('2026-12-23 12:10'); assert.equal(M.otherTimer('pomo'), '');
});
console.log(`STUDYTIME OK (${n})`); process.exit(0);
