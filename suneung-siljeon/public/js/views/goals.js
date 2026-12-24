import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { head, toast } from '../core/ui.js';
import { $, app, esc } from '../core/util.js';
import { goalsData, recs } from '../domain/model.js';

// ───────── 목표와 D-day ─────────
export function goals() {
  const g = goalsData();
  const mx = {}, last = {}, best = {};
  for (const r of recs()) { if (+r.max > 0) mx[r.subject] = Math.max(mx[r.subject] || 0, +r.max); if (Number.isFinite(+r.score)) { last[r.subject] = +r.score; best[r.subject] = Math.max(best[r.subject] ?? -1, +r.score); } }
  if (!mx['한국사']) mx['한국사'] = 50;
  const subs = [...new Set(['국어', '수학', '영어', '한국사', ...recs().map(r => r.subject).filter(s => typeof s === 'string' && s)])];
  app.innerHTML = head('목표와 D-day') + `
  <form class="card form" id="gf">
    <h3>D-day</h3>
    <div class="row"><label>이름 <input name="label" value="${esc(g.dday.label)}" maxlength="16" placeholder="수능"></label>
    <label>날짜 <input name="date" type="date" value="${esc(g.dday.date)}"></label></div>
    <p class="muted">시험 날짜는 공식 발표를 확인해서 넣어 주세요.</p>
    <h3>과목별 목표 점수</h3>
    <div class="tgrid">${subs.map(s => `<label>${esc(s)} <input name="t:${esc(s)}" type="number" min="0" max="${mx[s] || 100}" inputmode="numeric" value="${esc(g.targets[s])}" placeholder="-">${s in last ? `<small class="gnow">최근 ${last[s]} · 최고 ${best[s]}</small>` : ''}</label>`).join('')}</div>
    <button class="btn pri big" type="submit">저장</button>
  </form>`;
  $('#gf').onsubmit = e => {
    e.preventDefault(); const fd = new FormData(e.target), t = {}, old = goalsData().targets || {}; let fixed = false;
    for (const k in old) if (!fd.has('t:' + k)) t[k] = old[k];
    for (const [k, v] of fd) if (k.startsWith('t:') && v !== '') { const n = +v, c = Number.isFinite(n) ? Math.min(mx[k.slice(2)] || 100, Math.max(0, n)) : n; if (c !== n) fixed = true; t[k.slice(2)] = c; }
    store.set('goals', { dday: { label: String(fd.get('label') || '').trim() || '목표일', date: fd.get('date') || '' }, targets: t });
    toast(fixed ? '만점을 넘거나 0보다 작은 목표는 범위에 맞게 조정해 저장했습니다.' : '저장했습니다.'); go('home');
  };
}
