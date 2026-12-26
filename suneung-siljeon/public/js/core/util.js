
// ───────── 기본 도구 ─────────
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const app = $('#app');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad = n => String(n).padStart(2, '0');
export const fmt = s => { s = Math.max(0, Math.ceil(s)); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
export const hm = s => { const m = Math.round(s / 60); return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`; };
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd();
// 화면에 적는 날짜는 두 가지만 써요. 'YYYY-MM-DD'를 받아 "12월 21일", 해가 다르거나 해가 필요한 곳은 "2026. 12. 21."
export const shortDay = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); return m ? `${+m[2]}월 ${+m[3]}일` : String(s ?? ''); };
export const longDay = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); return m ? `${m[1]}. ${+m[2]}. ${+m[3]}.` : String(s ?? ''); };
export const dayText = s => (String(s ?? '').slice(0, 4) === today().slice(0, 4) ? shortDay(s) : longDay(s));
export const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
export const dayDiff = s => { const [y, m, d] = s.split('-').map(Number); const t = new Date(); return Math.round((new Date(y, m - 1, d) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5); };
export const CIRCLED = ['', '①', '②', '③', '④', '⑤'];
export const circ = (v, short = false) => (!short && /^[1-5]$/.test(String(v)) ? CIRCLED[v] : esc(v));
export const richQ = t => { const [a, ...b] = String(t || '').split(/\n-{3,}\n/); return rich(a) + (b.length ? `<details class="sol"><summary>정답과 풀이 보기</summary>${rich(b.join('\n'))}</details>` : ''); };
export const rich = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
