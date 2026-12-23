// 분석 백업과 기록 화면은 같은 범위 검사로 시험 진단값을 읽습니다.
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const seconds = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 36000;
const list = v => Array.isArray(v) ? v : [];
const question = (q, total) => {
  if (typeof q === 'string' && /^\d{1,3}$/.test(q)) q = +q;
  return int(q, 1, total) ? q : null;
};

export function cleanDiagnostics(raw, total, wrong = []) {
  const out = {}, missed = new Set(list(wrong).map(w => question(w?.q, total)));
  const qs = list(raw.flag ?? (raw.conf && typeof raw.conf === 'object' ? Object.keys(raw.conf).filter(q => raw.conf[q]) : []));
  const flags = [...new Set(qs.map(q => question(q, total)).filter(Boolean))].sort((a, b) => a - b);
  if (flags.length) out.flag = flags;
  const seen = new Set(), slow = [];
  for (const row of list(raw.slow)) {
    const q = question(row?.q, total);
    if (!q || !seconds(row.sec) || seen.has(q)) continue;
    seen.add(q); slow.push({ q, sec: row.sec, ok: !missed.has(q) });
  }
  if (slow.length) out.slow = slow.sort((a, b) => b.sec - a.sec || a.q - b.q).slice(0, 5);
  const laps = list(raw.laps).filter(l => seconds(l?.t) && (l.q == null || question(l.q, total))).slice(0, 200)
    .map(l => ({ t: l.t, q: l.q == null ? null : question(l.q, total) }));
  if (laps.length) out.laps = laps;
  const cp = list(raw.cp).filter(c => question(c?.q, total) && typeof c.min === 'number' && Number.isFinite(c.min) && c.min > 0 && c.min <= 600 && typeof c.ok === 'boolean').slice(0, 20)
    .map(c => ({ q: question(c.q, total), min: c.min, ok: c.ok }));
  if (cp.length) out.cp = cp;
  if (int(raw.away?.n, 1, 100000) && seconds(raw.away.sec)) out.away = { n: raw.away.n, sec: raw.away.sec };
  if (int(raw.events, 1, 100000)) out.events = raw.events;
  if (seconds(raw.limit) && raw.limit > 0) {
    out.limit = raw.limit;
    if (int(raw.reserve, 1, 600) && raw.reserve * 60 < raw.limit) out.reserve = raw.reserve;
  }
  return out;
}
