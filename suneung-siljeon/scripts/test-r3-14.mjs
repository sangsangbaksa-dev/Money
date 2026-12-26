// 3차 레인 14: 주간 비교 표의 접근성(표 이름, 변화 방향 글자, 잠긴 칸 안내, 버튼 이름). node suneung-siljeon/scripts/test-r3-14.mjs
import assert from 'node:assert/strict';
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { register } = await import(new URL('../public/js/views/feat/weekly.js', import.meta.url));
function run(todayStr, totals, data = {}, plus = true, recs = []) {
  const api = { store: { get: (k, d) => (k in data ? data[k] : d) }, app: {}, esc, head: t => t, today: () => todayStr, addDays, isObj, isDay,
    md: s => s, addIcon() {}, addView() {}, addTool() {}, isPlus: () => plus, recs: () => recs, dayTotals: () => totals };
  register(api); return api.weeklyParts();
}
// 첫 주(지난주 기록 없음): 변화 칸은 '늘었습니다'를 글자로도 알려요
let p = run('2026-12-23', { '2026-12-21': 1800 });
assert.match(p.table, /<caption class="wk-sr">/, '표 이름');
assert.match(p.table, /\+30분<span class="wk-sr"> 늘었습니다<\/span>/, p.table);
assert.doesNotMatch(p.table, /NaN|undefined/);
// 줄어든 칸
p = run('2026-12-27', { '2026-12-14': 7200 });
assert.match(p.table, /−2시간<span class="wk-sr"> 줄었습니다/);
// 몇 달 쉬고 돌아온 경우: 두 주 모두 비어 있어도 '같습니다'만, 깨진 글자 없음
p = run('2026-12-23', { '2026-09-01': 3600 });
assert.match(p.summary, /기록이 아직 없습니다/); assert.doesNotMatch(p.table + p.next, /NaN|undefined|Infinity/);
assert.match(p.table, /두 주 모두 기록이 없습니다/); assert.doesNotMatch(p.table, /<table/);
// 무료: 흐린 칸은 화면낭독기에 '플러스에서 보입니다'로 읽혀요
p = run('2026-12-23', { '2026-12-21': 1800 }, {}, false);
assert.match(p.table, /aria-hidden="true">00시간 00분<\/span><span class="wk-sr">플러스에서 보입니다/);
// 제안 버튼은 '열기'만이 아니라 무엇을 여는지 이름이 있어요. 과목 이름은 이스케이프
const recs = [{ date: '2026-12-22', subject: '수"학<', score: 40, max: 100 }, { date: '2026-12-22', subject: '국어', score: 90, max: 100 }];
p = run('2026-12-23', {}, {}, true, recs);
assert.match(p.next, /aria-label="수&quot;학&lt; 먼저 열기"/, p.next);
console.log('test-r3-14 ok');
