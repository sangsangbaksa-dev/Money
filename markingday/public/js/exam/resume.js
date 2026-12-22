import { go } from '../core/router.js';
import { S, SUBJ, setSys } from '../core/state.js';
import { ask } from '../core/ui.js';
import { esc } from '../core/util.js';
import { naesinSpec } from '../domain/data.js';
import { customSpec } from './scan.js';

// ───────── 보던 시험·채점 안 한 답안 되살리기 ─────────
// 시험 중이면 6시간, 다 풀고 채점만 남은 답안은 14일 동안 남겨 둬요(정답표를 나중에 찾는 경우가 많아서)
const LIVE_MS = 6 * 3600e3, KEEP_MS = 14 * 864e5;
export const hasNext = r => !!r && Array.isArray(r.queue) && r.queue.slice(r.i).some(x => x && !x.brk);
export const ungraded = r => (r?.done || []).filter(s => !s.saved);

// 이 기기에 남길 내용. 볼 교시도 채점할 답안도 없으면 null이라서 지워져요
let lastSave = 0;
export function saveRun(force) {
  const now = Date.now(); if (!force && now - lastSave < 2000) return; lastSave = now;
  const r = S.run, keep = !!r && (hasNext(r) || ungraded(r).length > 0);
  try { localStorage.setItem('md.examRun', JSON.stringify(keep ? { at: now, run: { ...r, speaking: false } } : null)); } catch {}
}
// 새로고침 전에 남겨 둔 시험을 되살려요. JSON에 빠지는 배점 함수(defaultPts)는 다시 붙이고,
// 꺼져 있던 시간은 화면 이탈로 세지 않아요. 볼 것도 채점할 것도 없으면 null
export function restoreRun(x) {
  const r = x?.run, age = Date.now() - x?.at;
  if (!r || !Array.isArray(r.queue) || !(age < KEEP_MS)) return null;
  const c = r.cfg || {}; setSys(c.sys);
  for (const q of r.queue) if (q && !q.brk) {
    const fresh = q.ce ? customSpec(q.ce) : q.key === 'naesin' ? naesinSpec({ q: c.nq, min: c.nmin, subject: c.nsub }) : SUBJ()[q.key];
    if (!fresh) return null;
    q.spec = { ...fresh, ...q.spec, defaultPts: fresh.defaultPts };
  }
  // 끝까지 본 교시만 채점해요(쉬는 시간에 그만두면 보지 않은 교시가 뒤에 남아 있어요). JSON으로 끊긴 연결도 다시 이어요
  r.done = r.queue.slice(0, r.i).filter(q => q && !q.brk && q.used != null); r.speaking = false;
  if (!(age < LIVE_MS)) r.i = r.queue.length;
  if (!hasNext(r) && !ungraded(r).length) return null;
  if (r.queue[r.i]) r.queue[r.i].awayAt = null;
  return r;
}
// 앱을 켤 때 부르는 함수: 되살린 시험이 있으면 S.run에 넣고 안내 문구를 돌려줘요
export function resumeRun() {
  let x = null; try { x = JSON.parse(localStorage.getItem('md.examRun')); } catch {}
  if (!x) return '';
  let r = null; try { r = S.run ? null : restoreRun(x); } catch {}
  if (!r) { if (!S.run) try { localStorage.setItem('md.examRun', 'null'); } catch {} return ''; }
  S.run = r;
  return hasNext(r) ? '보던 시험이 있습니다. 시험 탭에서 이어서 볼 수 있습니다.' : '채점하지 않은 답안이 있습니다. 시험 탭에서 이어서 채점할 수 있습니다.';
}

// 시험 화면에서 새로고침됐으면(휴대폰 메모리 부족 등) 시계가 계속 가니까 바로 그 화면으로 돌아가요.
// 돌아가자마자 또 꺼지는 일이 되풀이되지 않게 30초 안에 두 번은 하지 않아요
export function backToExam() {
  if (!hasNext(S.run)) return false;
  try { const last = +sessionStorage.getItem('md.backAt') || 0; if (Date.now() - last < 30000) return false; sessionStorage.setItem('md.backAt', String(Date.now())); } catch { return false; }
  setSys(S.run.cfg.sys);
  try { go('exam'); return true; } catch (e) { console.warn('resume', e); go('setup'); return false; }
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
// 새 시험을 시작하면 앞의 답안이 덮여요. 남은 게 있으면 먼저 물어봐요
export async function canStart() {
  const r = S.run; if (!r) return true;
  if (hasNext(r)) return ask('보던 시험이 있습니다. 새로 시작하면 보던 시험의 답안은 사라집니다. 새 시험을 시작하시겠습니까?', '새로 시작');
  return !ungraded(r).length || ask('채점하지 않은 답안이 있습니다. 새로 시작하면 그 답안은 사라집니다. 새 시험을 시작하시겠습니까?', '새로 시작');
}
