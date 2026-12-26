import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { head, toast } from '../core/ui.js';
import { $, app, dayDiff, esc } from '../core/util.js';
import { goalsData, recs } from '../domain/model.js';
import { goalRecs, goalScope, maxOf } from '../widgets/stats.js';
import { latestComparable } from '../lib/exam-record.js';

// ───────── 목표와 D-day ─────────
// 처음 여는 학생의 날짜 칸은 홈의 D-day와 같은 2028 수능일로 채워 둬요(home.js의 SUNEUNG28과 같은 값). 저장한 적이 있으면 비운 날짜도 그대로 둬요
const SUNEUNG28 = { label: '2028 수능', date: '2027-11-18' };
export function goals() {
  const g = goalsData(), dday = store.get('goals', null)?.dday || dayDiff(SUNEUNG28.date) < 0 ? g.dday : SUNEUNG28;
  const mx = Object.create(null), last = Object.create(null), best = Object.create(null);
  const by = Object.create(null); for (const r of recs()) { if (+r.max > 0) mx[r.subject] = Math.max(mx[r.subject] || 0, +r.max); if (Number.isFinite(+r.score)) (by[r.subject] ||= []).push(r); }
  // 만점이 다른 시험(한국사 50점·내신 100점)이 섞이면 목표와 만점이 같은 것만 보여 줘요
  const scope = goalScope(g.dday, store.get('cfg', {}));
  for (const s in by) { const g0 = g.targets[s], l = g0 > 0 ? goalRecs(s, by[s], g0, scope) : latestComparable(by[s]); if (l.length) { const u = l.length < by[s].length ? `/${maxOf(l[0])}` : ''; last[s] = +l.at(-1).score + u; best[s] = Math.max(...l.map(r => +r.score)) + u; } }
  // 20점짜리 쪽지시험 기록만 있어도 수능 만점까지 목표를 받아요. 막으면 D-day까지 저장이 안 돼요
  for (const s in mx) if (mx[s] < 50) delete mx[s];
  for (const s of ['한국사', '통합사회', '통합과학']) mx[s] ||= 50;
  const top = s => (+g.targets[s] > (mx[s] || 100) ? Math.max(100, +g.targets[s]) : mx[s] || 100);
  const subs = [...new Set(['국어', '수학', '영어', '한국사', ...(store.get('cfg', {})?.sys === 'y27' ? [] : ['통합사회', '통합과학']), ...recs().map(r => r.subject).filter(s => typeof s === 'string' && s)])];
  app.innerHTML = head('목표와 D-day') + `
  <form class="card form" id="gf">
    <h3>D-day</h3>
    <div class="row"><label>이름 <input name="label" value="${esc(dday.label)}" maxlength="16" placeholder="수능"></label>
    <label>날짜 <input name="date" type="date" value="${esc(dday.date)}"></label></div>
    <p class="muted">시험 날짜는 공식 발표를 확인해서 넣어 주세요.</p>
    <h3>과목별 목표 점수</h3>
    <p class="muted">목표가 수능이면 선택한 시험 체제의 기록을 비교합니다. 동일 시험 유형의 최근·최고 점수만 보여 드립니다.</p>
    <div class="tgrid">${subs.map(s => `<label>${esc(s)} <input name="t:${esc(s)}" type="number" min="0" max="${top(s)}" step="any" inputmode="decimal" value="${esc(g.targets[s])}" placeholder="-">${s in last ? `<small class="gnow">최근 ${last[s]} · 최고 ${best[s]}</small>` : ''}</label>`).join('')}</div>
    <button class="btn pri big" type="submit">저장</button>
  </form>`;
  $('#gf').onsubmit = e => {
    e.preventDefault(); const fd = new FormData(e.target), t = Object.create(null), old = goalsData().targets || {}; let fixed = false;
    for (const k in old) if (!fd.has('t:' + k)) t[k] = old[k];
    for (const [k, v] of fd) if (k.startsWith('t:') && v !== '') { const n = +v, c = Number.isFinite(n) ? Math.min(top(k.slice(2)), Math.max(0, n)) : n; if (c !== n) fixed = true; t[k.slice(2)] = c; }
    store.set('goals', { dday: { label: String(fd.get('label') || '').trim() || '목표일', date: fd.get('date') || '' }, targets: t });
    toast(fixed ? '만점을 넘거나 0보다 작은 목표는 범위에 맞게 조정해 저장했습니다.' : '저장했습니다.'); go('home');
  };
}
