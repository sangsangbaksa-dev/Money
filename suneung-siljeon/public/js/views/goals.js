import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { ask, head, toast } from '../core/ui.js';
import { accountGuard } from '../lib/account-task.js';
import { $, app, dayDiff, esc } from '../core/util.js';
import { goalsData, recs, statRecs } from '../domain/model.js';
import { goalRecs, goalScope, maxOf } from '../widgets/stats.js';
import { latestComparable } from '../lib/exam-record.js';

// ───────── 목표와 D-day ─────────
// 처음 여는 학생의 날짜 칸은 홈의 D-day와 같은 2028 수능일로 채워 둬요(home.js의 SUNEUNG28과 같은 값). 저장한 적이 있으면 비운 날짜도 그대로 둬요
const SUNEUNG28 = { label: '2028 수능', date: '2027-11-18' };
export function goals() {
  const g = goalsData(), dday = store.get('goals', null)?.dday || dayDiff(SUNEUNG28.date) < 0 ? g.dday : SUNEUNG28;
  const mx = Object.create(null), last = Object.create(null), best = Object.create(null),history=recs();
  const by = Object.create(null); for (const r of statRecs()) { if (+r.max > 0) mx[r.subject] = Math.max(mx[r.subject] || 0, +r.max); if (Number.isFinite(+r.score)) (by[r.subject] ||= []).push(r); }
  // 만점이 다른 시험(한국사 50점·내신 100점)이 섞이면 목표와 만점이 같은 것만 보여 줘요
  const scope = goalScope(g.dday, store.get('cfg', {}));
  for (const s in by) { const g0 = g.targets[s], l = g0 > 0 ? goalRecs(s, by[s], g0, scope) : latestComparable(by[s]); if (l.length) { const u = l.length < by[s].length ? `/${maxOf(l[0])}` : ''; last[s] = +l.at(-1).score + u; best[s] = Math.max(...l.map(r => +r.score)) + u; } }
  // 20점짜리 쪽지시험 기록만 있어도 수능 만점까지 목표를 받아요. 막으면 D-day까지 저장이 안 돼요
  for (const s in mx) if (mx[s] < 50) delete mx[s];
  for (const s of ['한국사', '통합사회', '통합과학']) mx[s] ||= 50;
  const top = s => (+g.targets[s] > (mx[s] || 100) ? Math.max(100, +g.targets[s]) : mx[s] || 100);
  const subs = [...new Set(['국어', '수학', '영어', '한국사', ...(store.get('cfg', {})?.sys === 'y27' ? [] : ['통합사회', '통합과학']), ...history.map(r => r.subject).filter(s => typeof s === 'string' && s)])];
  app.innerHTML = head('목표와 D-day') + `
  <form class="card form" id="gf">
    <h3>D-day</h3>
    <div class="row"><label>이름 <input name="label" value="${esc(dday.label)}" maxlength="16" placeholder="수능"></label>
    <label>날짜 <input name="date" type="date" value="${esc(dday.date)}"></label></div>
    <p class="muted">시험 날짜는 공식 발표를 확인해서 넣어 주세요.</p>
    <h3>과목별 목표 점수</h3>
    <div class="tgrid">${subs.map(s => `<label>${esc(s)} <input name="t:${esc(s)}" type="number" min="0" max="${top(s)}" step="any" inputmode="decimal" value="${esc(g.targets[s])}" placeholder="-">${s in last ? `<small class="gnow">최근 ${last[s]} · 최고 ${best[s]}</small>` : history.some(r=>r.subject===s)?'<small class="muted gmissing">비교할 확인된 성적 없음</small>':''}</label>`).join('')}</div>
    <button class="btn pri big" type="submit">저장</button>
  </form>`;
  const form = $('#gf'), ownerCurrent = accountGuard();
  const sameDday = (a, b) => a.label === b.label && a.date === b.date;
  const hadDday = !!store.get('goals', null)?.dday;
  const live = () => {
    if (!form.isConnected) return false;
    if (!ownerCurrent()) { toast('계정이 바뀌었습니다. 목표 화면을 다시 열어 주세요.'); return false; }
    return true;
  };
  let saving = false;
  form.onsubmit = async e => {
    e.preventDefault();
    if (saving || !live()) return;
    saving = true;
    try {
      const fd = new FormData(form), changes = new Map(); let fixed = false;
      for (const [k, v] of fd) if (k.startsWith('t:')) {
        const sub = k.slice(2), n = v === '' ? undefined : +v;
        const c = n === undefined ? undefined : Number.isFinite(n) ? Math.min(top(sub), Math.max(0, n)) : n;
        if (c !== n) fixed = true;
        if (c !== g.targets[sub]) changes.set(sub, c);
      }
      const desired = { label: String(fd.get('label') || '').trim() || '목표일', date: fd.get('date') || '' };
      const editDday = !sameDday(dday, desired);
      let current = goalsData();
      const currentDday = () => !!store.get('goals', null)?.dday;
      // The older form only writes fields actually edited by the student.
      // A competing edit to the same target (or the date/name pair) needs confirmation.
      const conflict = [...changes].filter(([sub, v]) => current.targets[sub] !== g.targets[sub] && current.targets[sub] !== v).map(([sub]) => sub);
      if (editDday && !sameDday(current.dday, g.dday) && !sameDday(current.dday, desired)) conflict.push('D-day');
      if (conflict.length) {
        const snapshot = current;
        if (!await ask('다른 화면에서 ' + conflict.join('·') + ' 설정을 바꿨습니다. 이 화면에서 입력한 값으로 바꾸시겠습니까?', '내 입력 저장')) return;
        if (!live()) return;
        current = goalsData();
        if ([...changes].some(([sub]) => current.targets[sub] !== snapshot.targets[sub]) || (editDday && !sameDday(current.dday, snapshot.dday))) {
          toast('확인하는 동안 목표가 다시 바뀌었습니다. 내용을 확인하고 다시 저장해 주세요.'); return;
        }
        if (JSON.stringify([...new FormData(form)]) !== JSON.stringify([...fd])) {
          toast('입력 내용이 바뀌었습니다. 다시 저장해 주세요.'); return;
        }
      }
      const targets = Object.assign(Object.create(null), current.targets);
      for (const [sub, v] of changes) {
        if (v === undefined) delete targets[sub]; else targets[sub] = v;
      }
      const nextDday = editDday || !hadDday && !currentDday() ? desired : current.dday;
      if (!live()) return;
      if (!store.set('goals', { dday: nextDday, targets }, { durable: true })) {
        toast('목표를 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 저장해 주세요.'); return;
      }
      toast(fixed ? '만점을 넘거나 0보다 작은 목표는 범위에 맞게 조정해 저장했습니다.' : '저장했습니다.'); go('home');
    } finally { saving = false; }
  };
}
