// 레인 14: 주간 리포트(views/feat/weekly.js) 날짜 경계·합계 확인. node suneung-siljeon/scripts/test-lane-14.mjs
import assert from 'node:assert/strict';
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const { register } = await import(new URL('../public/js/views/feat/weekly.js', import.meta.url));

function run(todayStr, totals, data = {}, plus = true) {
  const api = { store: { get: (k, d) => (k in data ? data[k] : d) }, app: {}, esc: s => String(s), head: t => t, today: () => todayStr, addDays, isObj, isDay,
    md: s => `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`, addIcon() {}, addView() {}, addTool() {}, isPlus: () => plus, recs: () => [], dayTotals: () => totals };
  register(api); return api.weeklyParts();
}
// 2026-12-23은 수요일 → 이번 주 12-21(월)~12-27(일), 지난주 12-14~12-20
let p = run('2026-12-23', { '2026-12-21': 1200, '2026-12-22': 300, '2026-12-14': 3600, '2026-12-15': 3600, '2026-12-18': 36000 });
assert.equal(p.a, '2026-12-21'); assert.equal(p.b, '2026-12-27');
assert.match(p.summary, /1일 동안 25분/, '10분 미만인 날은 공부한 날이 아님: ' + p.summary);
assert.match(p.summary, /지난주 같은 요일까지보다 1시간 35분 덜/, p.summary); // 지난주 월~수 = 120분
assert.match(p.next, /같은 요일까지보다 1시간 35분 적습니다/, '제안도 같은 기간끼리 비교');
// 월요일 아침, 지난주 같은 요일(월)에 기록이 없으면 '되찾기' 제안이 나오지 않아요
p = run('2026-12-21', { '2026-12-16': 36000 }, { reflect: { '2026-12-21': {}, '2026-12-22': {}, '2026-12-23': {} } });
assert.doesNotMatch(p.next, /공부 시간 되찾기/, '월요일엔 지난주 전체와 견주지 않음');
assert.match(p.next, /하루 돌아보기 4일/, '돌아본 날이 3일이면 4일 목표에 못 미쳐 제안이 나와요');
// 일요일이면 지난주 전체와 비교
p = run('2026-12-27', { '2026-12-27': 600, '2026-12-14': 1200 });
assert.equal(p.a, '2026-12-21'); assert.match(p.summary, /지난주보다 10분 덜/, p.summary);
p = run('2026-12-27', {}, { reflect: { '2026-12-21': {}, '2026-12-22': {}, '2026-12-23': {}, '2026-12-24': {} } });
assert.doesNotMatch(p.next, /하루 돌아보기 4일/, '4일 채우면 제안 없음');
assert.match(p.table, /지난주는 월요일부터 일요일까지/, '표 안내가 지난주 칸 기준을 밝혀요');
// 해 넘김: 2027-01-01(금) → 월요일 2026-12-28
p = run('2027-01-01', {}); assert.equal(p.a, '2026-12-28'); assert.equal(p.b, '2027-01-03');
// 공부 시간 없이 다른 기록만 있을 때 '0분 공부했습니다'라고 쓰지 않아요
p = run('2026-12-23', {}, { blank: [{ d: '2026-12-22', topic: 'x', score: 80 }] });
assert.doesNotMatch(p.summary, /0분 공부/); assert.match(p.summary, /백지 1장/);
// 빈 기록·깨진 저장값
p = run('2026-12-23', { bad: 'x' }, { psets: 'oops', syllabus: null, reflect: [], blank: {} }, false);
assert.match(p.summary, /기록이 아직 없습니다/);
console.log('test-lane-14 ok');
