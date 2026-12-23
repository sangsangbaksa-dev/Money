import { go } from '../core/router.js';
import { S, setSys } from '../core/state.js';
import { ask } from '../core/ui.js';
import { esc } from '../core/util.js';
import { naesinSpec, subjectSpec } from '../domain/data.js';
import { ownRun, saveRun, startOwner } from './draft.js';
import { customSpec } from './scan.js';

// ───────── 보던 시험·채점 안 한 답안 되살리기 ─────────
// 시험 중이면 6시간, 다 풀고 채점만 남은 답안은 14일 동안 남겨 둬요(정답표를 나중에 찾는 경우가 많아서)
const LIVE_MS = 6 * 3600e3, KEEP_MS = 14 * 864e5;
export const hasNext = r => !!r && Array.isArray(r.queue) && r.queue.slice(r.i).some(x => x && !x.brk);
export const ungraded = r => (r?.done || []).filter(s => !s.saved);

// 새로고침 전에 남겨 둔 시험을 되살려요. JSON에 빠지는 배점 함수(defaultPts)는 다시 붙이고,
// 꺼져 있던 시간은 화면 이탈로 세지 않아요. 볼 것도 채점할 것도 없으면 null
export function restoreRun(x) {
  const r = x?.run, age = Date.now() - x?.at;
  if (!ownRun(r) || !Array.isArray(r?.queue) || !Number.isInteger(r.i) || r.i < 0 || r.i > r.queue.length || !(age < KEEP_MS)) return null;
  // 끝까지 본 교시만 채점합니다. 쉬는 시간에 그만두면 보지 않은 교시가 뒤에 남아 있습니다.
  const completed = r.queue.slice(0, r.i).filter(q => q && !q.brk);
  r.done = completed.slice(0, r.done?.length ?? completed.length);
  if (!(age < LIVE_MS)) r.i = r.queue.length;
  if (!hasNext(r) && !ungraded(r).length) return null;
  const c = r.cfg || {}; setSys(c.sys);
  for (const q of r.queue) if (q && !q.brk) {
    const fresh = q.ce ? customSpec(q.ce) : q.key === 'naesin' ? naesinSpec({ q: c.nq, min: c.nmin, subject: c.nsub }) : subjectSpec(S.SYSK, q.key, q.spec?.mathLayout || c.mathLayout);
    if (!fresh) return null;
    q.spec = { ...fresh, ...q.spec, defaultPts: fresh.defaultPts };
  }
  if (r.queue[r.i]) r.queue[r.i].awayAt = null;
  r.owner ??= startOwner();
  r.speaking = false; // JSON으로 끊긴 같은 교시 연결을 다시 이어요
  return r;
}

// 시험 탭 맨 위 카드: 보던 시험으로 돌아가기 / 채점 이어서 하기
export function resumeCard() {
  const r = S.run;
  if (hasNext(r)) { const c = r.queue[r.i];
    return `<div class="card resumerun"><p><b>보던 시험이 있습니다</b><small>${esc(c.brk || c.title)} · 시험 시간은 계속 흐르고 있습니다</small></p><button class="btn pri" id="resume">시험으로 돌아가기</button></div>`; }
  const u = ungraded(r); if (!u.length) return '';
  return `<div class="card resumerun"><p><b>채점하지 않은 답안이 있습니다</b><small>${u.map(s => esc(s.title)).join(' · ')} · 정답을 입력하면 기록에 저장됩니다</small></p><div class="resumeact"><button class="btn" id="dropun">버리기</button><button class="btn pri" id="resume">이어서 채점</button></div></div>`;
}
export function bindResume(redraw) {
  document.getElementById('resume')?.addEventListener('click', () => { if (!S.run) return redraw(); setSys(S.run.cfg.sys); go(hasNext(S.run) ? 'exam' : 'score'); });
  document.getElementById('dropun')?.addEventListener('click', async () => { if (await ask('채점하지 않은 답안을 버리시겠습니까? 되돌릴 수 없습니다.', '버리기')) { S.run = null; saveRun(true); redraw(); } });
}
