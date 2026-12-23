import { store } from '../core/store.js';
import { addDays, today, ymd } from '../core/util.js';
import { PHOTO_MAX, cleanPhotoNotes } from './photo.js';

// ───────── 데이터 도우미 ─────────
export const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
export const num = v => (v !== '' && v != null && Number.isFinite(+v) ? +v : 0);
export const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
// 옛 기록·불러온 백업에 빠진 칸이 있어도 화면이 깨지지 않게 기본값을 채워요
export const recs = () => { const R = store.get('records', []); return (Array.isArray(R) ? R : []).filter(isObj).map(r => ({ ...r, subject: r.subject || '기타', date: isDay(r.date) ? r.date : today(), wrong: Array.isArray(r.wrong) ? r.wrong.filter(w => isObj(w) && Number.isFinite(+w.q) && w.q !== '' && w.q !== null) : [], used: num(r.used), score: num(r.score), max: num(r.max) || 100, total: Math.min(200, Math.max(0, Math.round(num(r.total)))), ...(!Array.isArray(r.flag) && isObj(r.conf) ? { flag: Object.keys(r.conf).filter(q => r.conf[q]).map(Number).filter(Number.isFinite) } : {}) })); };
export const goalsData = () => {
  const g = store.get('goals', null), d = isObj(g) && isObj(g.dday) ? g.dday : {}, t = isObj(g) && isObj(g.targets) ? g.targets : {};
  return { dday: { label: String(d.label ?? '수능').slice(0, 16), date: isDay(d.date) ? d.date : '' }, targets: Object.fromEntries(Object.entries(t).filter(([, v]) => v !== '' && v != null && Number.isFinite(+v)).map(([k, v]) => [k, +v])) };
};
export const studyLog = () => { const l = store.get('study', []); return (Array.isArray(l) ? l : []).filter(x => isObj(x) && isDay(x.date) && Number.isFinite(+x.sec)).map(x => ({ ...x, sec: +x.sec })); };
export function wrongItems() {
  const st0 = store.get('notes', {}), st = isObj(st0) ? st0 : {}, out = [];
  for (const r of recs()) for (const w of r.wrong) {
    const id = `${r.id}:${w.q}`, s = isObj(st[id]) ? st[id] : {};
    const short = w.s ?? (r.subject === '수학' && [16, 17, 18, 19, 20, 21, 22, 29, 30].includes(w.q));
    out.push({ id, rec: r, q: w.q, a: w.a, k: w.k, short, status: s.status || 'open', unit: s.unit || '', memo: s.memo || '', tries: num(s.tries), ai: s.ai || '', sim: s.sim || '', tags: s.tags, due: isDay(s.due) ? s.due : addDays(r.date, 1) });
  }
  return out;
}
export function setNote(id, patch) { const st0 = store.get('notes', {}), st = isObj(st0) ? st0 : {}; st[id] = { ...(st[id] || {}), ...patch }; store.set('notes', st); }
// 지금 도는 공부 타이머를 날짜별 초로 나눠요 { '2026-12-23': 1800 }. 자정을 넘기면 그 시각에서 갈라요.
// r.days는 일시정지할 때까지 쌓은 날짜별 초예요. 없는 옛 타이머는 acc를 시작한 날에 넣어요. 25분 집중은 처음 25분까지만 세요
export const FOCUS_SEC = 1500;
export function runDays(r = store.get('studyRun', null), now = Date.now()) {
  if (!isObj(r)) return {};
  const m = {}, add = (k, s) => { if (s > 0) m[k] = (m[k] || 0) + s; }, st = +r.start, t0 = +r.t0;
  if (isObj(r.days)) { for (const k in r.days) if (isDay(k)) add(k, num(r.days[k])); }
  else add(ymd(new Date(t0 > 0 ? t0 : st > 0 ? st : now)), num(r.acc));
  if (!r.paused && st > 0) for (let a = st; a < now;) { const d = new Date(a), k = ymd(d); d.setHours(24, 0, 0, 0); const b = Math.min(now, d.getTime()); add(k, (b - a) / 1000); a = b; }
  if (r.focus) { let left = FOCUS_SEC; for (const k of Object.keys(m).sort()) { m[k] = Math.min(m[k], left); left -= m[k]; if (!m[k]) delete m[k]; } }
  return m;
}
// 타이머 둘을 같이 켜면 같은 시간이 두 번 적혀요. 나(me: study·pomo·noise) 말고 지금 도는 것이 있으면 안내 문구를, 없으면 ''를 돌려줘요
export function otherTimer(me) {
  const s = store.get('studyRun', null), p = store.get('st.pomoRun', null), f = store.get('focus', null), now = Date.now();
  if (me !== 'study' && isObj(s) && !s.paused) return '공부 탭의 타이머가 실행 중입니다. 먼저 저장해 주세요.';
  if (me !== 'pomo' && isObj(p) && p.phase === 'focus' && !p.paused && now < num(p.start) + num(p.dur) * 1000) return '뽀모도로가 실행 중입니다. 먼저 종료해 주세요.';
  if (me !== 'noise' && isObj(f) && now < num(f.end)) return '시험장 소리의 집중 타이머가 실행 중입니다. 먼저 종료해 주세요.';
  return '';
}
export const runningSec = () => Object.values(runDays()).reduce((a, s) => a + s, 0);
// 날짜별 공부 시간(초): 공부 탭 기록 + 뽀모도로 기록(st.pomo) + 지금 도는 타이머. 옛 기록도 빠진 칸을 걸러서 읽어요.
// 스터디방 순위와 공부 인증 챌린지가 같은 숫자를 써요. n일 전까지만 셉니다(오늘 포함).
// ranked: 순위용이면 '직접 추가'(manual) 기록은 빼요. 챌린지는 넣어요. 표시가 없는 옛 기록은 그대로 셉니다.
export function dayTotals(n = 8, { ranked = false } = {}) {
  const t = today(), from = addDays(t, -(n - 1)), m = {};
  const pomo = store.get('st.pomo', []);
  const add = x => { if (isObj(x) && !(ranked && x.manual) && isDay(x.date) && x.date >= from && x.date <= t && Number.isFinite(+x.sec) && +x.sec > 0) m[x.date] = (m[x.date] || 0) + +x.sec; };
  studyLog().forEach(add); (Array.isArray(pomo) ? pomo : []).forEach(add);
  for (const [date, sec] of Object.entries(runDays())) add({ date, sec });
  m[t] = m[t] || 0;
  for (const k in m) m[k] = Math.min(86400, Math.round(m[k]));
  return m;
}
// 오늘 순공(초): dayTotals와 같은 기준이라 홈·공부 탭·챌린지·순위 숫자가 맞아요. 직접 추가도 넣어요.
export function studyToday() { return dayTotals(1)[today()] || 0; }
// 최근 7일(오래된 날부터) 날짜별 순공
export function week() {
  const m = dayTotals(7), out = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const k = ymd(d); out.push({ k, d, sec: m[k] || 0 }); }
  return out;
}
export const todos = () => { const t = store.get('todos', {}); return isObj(t) ? t : {}; };
export const todayTodos = (day = today()) => { const l = todos()[day]; return Array.isArray(l) ? l.filter(isObj) : []; };
export function setTodayTodos(list, day = today()) { const t = todos(); t[day] = list; const keys = Object.keys(t).sort(); while (keys.length > 60) delete t[keys.shift()]; store.set('todos', t); }
// 지난 7일 안에 마지막으로 적은 날의 못 끝낸 일 (오늘 목록에 이미 있는 건 빼요). 그 앞 날짜의 일은 다시 권하지 않아요
export function carryTodos() {
  const t = todos(), now = today(), have = new Set(todayTodos().map(x => x.t));
  for (const d of Object.keys(t).filter(k => k < now && isDay(k) && (new Date(now) - new Date(k)) / 864e5 <= 7).sort().reverse()) {
    const l = (Array.isArray(t[d]) ? t[d] : []).filter(x => isObj(x) && x.t), left = l.filter(x => !x.done && !have.has(x.t));
    if (left.length) return { day: d, items: left.map(x => ({ t: String(x.t).slice(0, 60), done: false, ...(x.min ? { min: x.min } : {}) })) };
    if (l.length) break;
  }
  return { day: '', items: [] };
}
// 같은 과목 최근 기록의 문항별 시간으로 구간 목표 문구 만들기 (예: '10번 18분, 15번 27분')
export function lastPace(subject) {
  const r = recs().filter(x => x.subject === subject && isObj(x.qt) && Object.keys(x.qt).length >= 5).pop();
  if (!r) return '';
  const qs = Object.entries(r.qt).map(([q, s]) => [+q, num(s)]).filter(([q]) => q > 0).sort((a, b) => a[0] - b[0]);
  const n = r.total || qs[qs.length - 1][0], marks = [...new Set([Math.round(n / 2), Math.round(n * 3 / 4)])].filter(q => q > 0 && q < n);
  let acc = 0; const out = [];
  for (const [q, s] of qs) { acc += s; if (marks.includes(q)) out.push(`${q}번 ${Math.max(1, Math.ceil(acc / 60))}분`); }
  return out.join(', ');
}
// 시험 기록 메모 (컨디션·실수 원인) · 빈 글이면 칸을 비워요
export function setMemo(id, v) { const R = store.get('records', []); if (!Array.isArray(R)) return; const r = R.find(x => isObj(x) && String(x.id) === String(id)); if (r) { r.memo = v || undefined; r.memoAt = Date.now(); store.set('records', R); } }
// 백업에서 되살린 기록: 지운 목록에서 빼고, 서버에서 지워졌더라도 다음 동기화 때 다시 올리게 적어 둬요
export function revive(ids) {
  const list = k => { const v = store.get(k, []); return Array.isArray(v) ? v : []; }, s = new Set(ids.map(String));
  if (!s.size) return;
  store.set('deleted', list('deleted').filter(id => !s.has(String(id)))); store.set('revived', [...new Set([...list('revived'), ...s])]);
}
export function setGrade(id, g) { const R = store.get('records', []); if (!Array.isArray(R)) return; const r = R.find(x => isObj(x) && String(x.id) === String(id)); if (r) { r.grade = g || null; r.editAt = Date.now(); store.set('records', R); } }
// 마킹쌤 문제 사진 풀이를 오답노트에 남긴 것 (시험 기록과 따로, 사진 없이 글만)
export const photoNotes = () => cleanPhotoNotes(store.get('photoNotes', []), today());
export function addPhotoNote(n) {
  const id = 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const list = [...photoNotes(), { ...n, id, date: today(), due: addDays(today(), 1), status: 'open', tries: 0 }];
  // 가득 차면 해결한 것부터 오래된 순으로 빼요. 모두 아직 못 푼 문제면 지우지 않고 저장하지 않아요('')
  while (list.length > PHOTO_MAX) { const i = list.findIndex(x => x.status === 'done'); if (i < 0) return ''; list.splice(i, 1); }
  store.set('photoNotes', list); return id;
}
export function setPhotoNote(id, patch) { store.set('photoNotes', photoNotes().map(x => (x.id === id ? { ...x, ...patch } : x))); }
export function delPhotoNote(id) { store.set('photoNotes', photoNotes().filter(x => x.id !== id)); }
