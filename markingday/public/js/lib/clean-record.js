// 백업 파일에서 읽은 시험 기록 하나를 믿을 수 있는 모양으로 바꿔요.
// 파일은 그대로 믿지 않아요: 아는 칸만 받고, 숫자·글자로 바꾸고, 길이를 잘라요. 새 칸을 기록에 더하면 여기에도 더해요
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const num = v => (v !== '' && v != null && typeof v !== 'object' && Number.isFinite(+v) ? +v : 0);
const pos = (v, max = 36000) => Math.min(max, Math.max(0, num(v)));
const S = (v, n = 60) => (v == null || typeof v === 'object' ? '' : String(v)).slice(0, n);
export const isKey = v => (typeof v === 'string' || typeof v === 'number') && String(v) !== '';
const isQ = q => isKey(q) && Number.isInteger(+q) && +q >= 1 && +q <= 200;
const rows = (v, n, ok, f) => (Array.isArray(v) ? v.filter(x => isObj(x) && ok(x)).slice(0, n).map(f) : []);
const text = v => typeof v === 'string' && v.trim();

export function cleanRecord(r) {
  const o = {
    id: S(r.id, 40), date: r.date, type: r.type === 'naesin' ? 'naesin' : 'suneung', title: S(r.title, 40), subject: S(r.subject || '기타', 30), choice: isKey(r.choice) ? S(r.choice, 30) : null,
    score: num(r.score), max: num(r.max) || 100, right: num(r.right), total: Math.min(200, Math.max(0, Math.round(num(r.total)))), grade: Math.round(num(r.grade)) || null, used: num(r.used), edits: num(r.edits),
    wrong: rows(r.wrong, 200, w => isQ(w.q), w => ({ q: +w.q, a: S(w.a, 12) || '-', k: S(w.k, 12) || '?', ...(w.s != null ? { s: !!w.s } : {}) })),
    pace: Array.isArray(r.pace) ? rows(r.pace, 20, () => true, p => ({ s: num(p.s), e: num(p.e), sec: p.sec == null ? null : num(p.sec) })) : null,
  };
  if (o.type === 'suneung' && ['y27', 'y28'].includes(r.sys)) o.sys = r.sys; // 수능 체제. 같은 체제끼리만 점수를 비교해요
  const put = (k, v) => { if (Array.isArray(v) ? v.length : v) o[k] = v; };
  if (text(r.memo)) o.memo = S(r.memo.trim(), 120);
  for (const k of ['memoAt', 'editAt']) put(k, Math.max(0, num(r[k])));
  if (text(r.coach)) o.coach = S(r.coach, 2000);
  if (isObj(r.qt)) { const qt = Object.entries(r.qt).filter(([q, v]) => isQ(q) && isKey(v) && Number.isFinite(+v)).slice(0, 200).map(([q, v]) => [q, Math.round(pos(v))]); if (qt.length) o.qt = Object.fromEntries(qt); }
  // 결과 화면의 체크·옮겨 적기·시간 분석에 쓰는 칸
  put('short', Array.isArray(r.short) ? [...new Set(r.short.filter(isQ).map(Number))].slice(0, 200) : []);
  put('flag', Array.isArray(r.flag) ? [...new Set(r.flag.filter(isQ).map(Number))].slice(0, 200) : []);
  put('cp', rows(r.cp, 40, c => isQ(c.q), c => ({ q: +c.q, min: pos(c.min, 600), ok: !!c.ok })));
  put('laps', rows(r.laps, 100, () => true, l => ({ t: pos(l.t), ...(isQ(l.q) ? { q: +l.q } : {}) })));
  put('slow', rows(r.slow, 5, x => isQ(x.q), x => ({ q: +x.q, sec: pos(x.sec), ok: !!x.ok })));
  if (isObj(r.away) && num(r.away.n) > 0) o.away = { n: Math.round(pos(r.away.n, 9999)), sec: pos(r.away.sec) };
  put('events', Math.round(pos(r.events, 999)));
  if (num(r.reserve) > 0) o.reserve = pos(r.reserve, 600);
  put('limit', pos(r.limit));
  if (Array.isArray(r.mis)) {
    o.transfer = r.transfer == null ? null : pos(r.transfer);
    o.mis = rows(r.mis, 200, m => isQ(m.q), m => ({ q: +m.q, s: S(m.s, 12) || '-', o: S(m.o, 12) || '-', lost: pos(m.lost, 200) }));
  }
  return o;
}
