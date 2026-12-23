import { pointCents, pointsTotal, validPoints } from './exam-record.js';

// 직접 만든 시험의 배점을 0.01점 단위로 계산합니다. 빈 배점만 채우고 확인한 값은 바꾸지 않습니다.
export function customPoints(rows) {
  const known = rows.filter(r => validPoints(r.points));
  const average = known.length ? Math.round(known.reduce((s,r) => s + pointCents(r.points), 0) / known.length) : 0;
  const base = rows.length ? Math.floor(10000 / rows.length) : 0, rest = rows.length ? 10000 % rows.length : 0;
  return Object.fromEntries(rows.map((r,i) => [r.n, (validPoints(r.points) ? pointCents(r.points) : known.length ? average : base + (i < rest ? 1 : 0)) / 100]));
}
const numeric = v => ['string','number'].includes(typeof v) && Number.isFinite(+v) ? +v : 0;
export function customSpec(ce) {
  const q = Math.min(100, Math.max(1, Math.round(numeric(ce.q)) || 1));
  const pts = customPoints(Array.from({length:q}, (_, i) => ({n:i+1, points:ce.pts?.[i+1]})));
  const short = [...new Set((Array.isArray(ce.short) ? ce.short : []).map(numeric).filter(n => Number.isInteger(n) && n >= 1 && n <= q))];
  const nch = Object.fromEntries(Object.entries(ce.nch || {}).filter(([n,v]) => Number.isInteger(+n) && +n>=1 && +n<=q && numeric(v)===4).map(([n]) => [n,4]));
  return { name: typeof ce.name === 'string' && ce.name || '내 시험지', q, min: Math.min(300, Math.max(5, Math.round(numeric(ce.min)) || 50)), max: pointsTotal(pts,q) || 100, naesin:true, custom:true,
    short, nch, defaultPts:n => pts[n] || 0 };
}
