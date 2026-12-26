import {validDay} from '../lib/calendar-day.js';
import { ID_DIGITS, inspectCandidate } from './candidate.js';
import { validInkStroke } from '../lib/paper.js';
import { go } from '../core/router.js';
import { normAns } from '../lib/exam-record.js';
import { S, setSys } from '../core/state.js';
import { ask, toast } from '../core/ui.js';
import { store } from '../core/store.js';
import { esc } from '../core/util.js';
import { naesinSpec, subjectSpec } from '../domain/data.js';
import { isCurrent, ownRun, saveRun, startOwner, hasDraftProblem, canExportDraftProblem, exportDraftProblem } from './draft.js';
import { customSpec } from './scan.js';
import { accountGuard } from '../lib/account-task.js';

// ───────── 보던 시험·채점 안 한 답안 되살리기 ─────────
// 진행 중인 시간표는 6시간, 시작한 시험의 채점할 답안은 학생이 직접 저장하거나 버릴 때까지 남겨 둬요.
// 오래전에 저장한 일정은 채점으로만 복원하며 새 교시를 자동 시작하지 않습니다.
const LIVE_MS = 6 * 3600e3, KEEP_MS = 14 * 864e5;
export const hasNext = r => !!r && Array.isArray(r.queue) && r.queue.slice(r.i).some(x => x && !x.brk);
export const ungraded = r => (r?.done || []).filter(s => !s.saved);

// 새로고침 전에 남겨 둔 시험을 되살려요. JSON에 빠지는 배점 함수(defaultPts)는 다시 붙이고,
// 꺼져 있던 시간은 화면 이탈로 세지 않아요. 볼 것도 채점할 것도 없으면 null
const stamp = v => typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
const validStamp = v => Number.isFinite(v) && v >= 0 && v <= 8640000000000000;
const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
function cleanTapes(q, spec) {
  if (q.tapes == null) return;
  const clean = {}, source = object(q.tapes) ? Object.entries(q.tapes) : [];
  let damaged = !object(q.tapes);
  for (const [k, t] of source) {
    const m = k.match(/^([1-9]\d*)(?:_([0-2]))?$/), n = Number(m?.[1]), digit = m?.[2] != null;
    const at = stamp(t?.at), v = typeof t?.value === 'string' && /^\d$/.test(t.value) ? Number(t.value) : t?.value;
    const oldErase = !digit && v === 0 && t?.erase !== false, erase = (t?.erase === true && v === null) || oldErase, hi = digit ? 9 : spec.nch?.[n] === 4 ? 4 : 5;
    if (!object(t) || !m || n > spec.q || (spec.short || []).includes(n) !== digit || !validStamp(at) ||
      !validStamp(q.t0) || at < q.t0 || at > q.t0 + spec.min * 60000 + 6000 ||
      (t.erase === true && !erase) || (!erase && (!Number.isInteger(v) || v < (digit ? 0 : 1) || v > hi))) { damaged = true; continue; }
    clean[k] = { at, value: erase ? null : v, erase };
  }
  if (Object.keys(clean).length) q.tapes = clean; else delete q.tapes;
  if (damaged) q.tapeRecoveryWarning = true;
}
// 읽을 수 없는 획은 원래 로컬 값으로 남기되 다른 정상 획이나 답안을 막지 않습니다.
function inspectInk(q) {
  if (q.ink == null) return;
  let damaged = false;
  if (!object(q.ink) && !Array.isArray(q.ink)) {
    q.inkRecovery = { ...(object(q.inkRecovery) ? q.inkRecovery : {}), source: q.ink };
    q.ink = {}; damaged = true;
  } else {
    // 옛 배열 형태도 페이지별 배열로 그대로 옮길 수 있습니다.
    q.ink = Object.fromEntries(Object.entries(q.ink));
    for (const [page, strokes] of Object.entries(q.ink)) {
      if (!Array.isArray(strokes)) {
        q.inkRecovery = { ...(object(q.inkRecovery) ? q.inkRecovery : {}), ['page:' + page]: strokes };
        q.ink[page] = []; damaged = true;
      } else if (strokes.some(s => !validInkStroke(s))) damaged = true;
    }
  }
  if (damaged && !q.inkRecoveryNotified) q.inkRecoveryWarning = true;
}
const hasExamWork = q => q && (
  q.tx != null || (q.marks != null && (!object(q.marks) || Object.entries(q.marks).some(([k, m]) => /^\d+(?:_[0-2])?$/.test(k) && (!Array.isArray(m) || m.length)))) ||
  Object.values(q.strip || {}).some(v => v != null && v !== '') ||
  (q.ink != null && (!object(q.ink) && !Array.isArray(q.ink) || Object.values(q.ink).some(strokes => !Array.isArray(strokes) || strokes.length))) ||
  (Array.isArray(q.laps) && q.laps.length) || Number(q.edits) > 0 || Number(q.events) > 0 ||
  (object(q.tapes) && Object.keys(q.tapes).length) || (object(q.tm) && Object.keys(q.tm).length)
);
export function restoreRun(x, onInvalid = () => {}) {
  const r = x?.run, at = stamp(x?.at), age = validStamp(at) ? Date.now() - at : Infinity;
  const invalid = () => { onInvalid(); return null; };
  if (!ownRun(r)) return null;
  if (!validStamp(at)) return invalid();
  if (!Array.isArray(r?.queue) || r.queue.some(q => !object(q)) || !Number.isInteger(r.i) || r.i < 0 || r.i > r.queue.length) return invalid();
  if (!r.cfg || typeof r.cfg !== 'object' || Array.isArray(r.cfg) || !['suneung','naesin'].includes(r.mode)) return invalid();
  if (r.done != null && !Array.isArray(r.done)) return invalid();
  // 끝까지 본 교시만 채점합니다. 쉬는 시간에 그만두면 보지 않은 교시가 뒤에 남아 있습니다.
  const completed = r.queue.slice(0, r.i).filter(q => q && !q.brk);
  r.done = completed.slice(0, r.done?.length ?? completed.length);
  // 기록 저장은 성공했는데 임시 답안 정리만 실패한 경우가 있습니다.
  // 같은 교시 ID가 기록(또는 삭제 목록)에 있으면 다시 채점하지 않습니다.
  const rows = store.get('records', []), deleted = store.get('deleted', []);
  const committed = new Set([...(Array.isArray(rows) ? rows.map(v => v?.id) : []), ...(Array.isArray(deleted) ? deleted : [])]);
  for (const q of r.done) if (typeof q.recordId === 'string' && q.recordId && committed.has(q.recordId)) { q.saved = true; delete q.gradeDraft; }
  // 시각을 정해 둔 시간표는 6시간 넘게 닫아 두어도 아직 끝나지 않은 교시가 있으면 그 교시부터 이어 봅니다.
  // 이미 지난 교시는 시험 화면이 건너뜁니다.
  const upcoming = age < KEEP_MS && r.queue.slice(r.i).some(q => !q.brk && !q.saved && validStamp(stamp(q.at)) && stamp(q.at) + Number(q.spec?.min) * 60000 > Date.now());
  if (!(age < LIVE_MS) && !upcoming) {
    const q = r.queue[r.i], start = stamp(q?.t0);
    // 오래 닫아 둔 시험은 남은 교시를 새로 시작하지 않되, 이미 시작한 교시의
    // 답안(종이 포함)은 시간을 끝낸 상태로 채점 화면에 넘길 수 있습니다.
    if (q && !q.brk && !q.saved && (validStamp(start) && start <= at || q.t0 != null && !validStamp(start) || hasExamWork(q))) {
      q.expiredForGrade = true;
      r.queue = r.queue.slice(0, r.i + 1);
    } else r.i = r.queue.length;
  }
  if (!hasNext(r) && !ungraded(r).length) return null;
  const c = r.cfg; c.sys = setSys(c.sys);
  for (const q of r.queue.filter(Boolean)) {
    if (q.brk) {
      if (!Number.isFinite(q.min) || q.min < 0 || q.min > 300) return invalid();
      if (q.end != null) { q.end = stamp(q.end); if (!validStamp(q.end)) return invalid(); }
      continue;
    }
    if(q.examDay!=null&&!validDay(q.examDay))delete q.examDay;
    if (!q.saved) for (const k of ['t0','at','tx']) if (q[k] != null) {
      q[k] = stamp(q[k]); if (!validStamp(q[k])) return invalid();
    }
    const fresh = q.ce ? customSpec(q.ce) : q.key === 'naesin' ? naesinSpec({ q: c.nq, min: c.nmin, subject: c.nsub }) : subjectSpec(S.SYSK, q.key, q.spec?.mathLayout || c.mathLayout);
    if (!fresh) return invalid();
    const spec = { ...fresh, ...q.spec, defaultPts: fresh.defaultPts };
    // 손상된 임시 저장값은 실행시키지 않아 다른 화면까지 멈추는 일을 막습니다.
    if (!Number.isInteger(spec.q) || spec.q < 1 || spec.q > 100 || !Number.isFinite(spec.min) || spec.min <= 0 || spec.min > 300
      || (spec.short != null && (!Array.isArray(spec.short) || spec.short.some(n => !Number.isInteger(n) || n < 1 || n > spec.q)))
      || (spec.choices != null && !Array.isArray(spec.choices))) return invalid();
    q.marks ??= {};
    if (typeof q.marks !== 'object' || Array.isArray(q.marks) || Object.values(q.marks).some(m => !Array.isArray(m))) return invalid();
    // 옛 임시 저장본이나 복원 자료에는 숫자가 글자로 들어 있을 수 있습니다.
    // 화면과 실제 채점값이 달라지지 않도록 한 자리의 명확한 숫자만 정상 마킹 숫자로 맞춥니다.
    // 서로 다른 중복 마킹과 해석할 수 없는 원래 값은 수정할 수 있도록 유지합니다.
    q.marks = Object.fromEntries(Object.entries(q.marks).map(([k, m]) => [k, [...new Set(m.map(v => {
      const n = typeof v === 'string' ? normAns(v) : '';
      return /^[0-9]$/.test(n) ? +n : v;
    }))]]));
    if (Array.isArray(spec.short)) spec.short = [...new Set(spec.short)];
    // 답안지뿐 아니라 시험지 필기·랩·답안 수정 흔적만 있는 시험도 새 시간이 시작되어서는 안 됩니다.
    if (q === r.queue[r.i] && !q.saved &&
      (q.t0 == null && hasExamWork(q) || q.expiredForGrade && (!validStamp(q.t0) || q.t0 > at))) return invalid();
    q.spec = spec;
    // 예전 답안지에서 칠한 숫자 가운데 지금 답안지에 인쇄돼 있지 않은 것(단답형 백의 자리 0, 수험번호 일부)은 보이지 않아 고칠 수 없어요
    if (r.mode === 'suneung' && q === r.queue[r.i] && !q.saved) for (const [k, m] of Object.entries(q.marks)) {
      const id = /^id([0-7])$/.exec(k), ok = v => (id ? ID_DIGITS[+id[1]].includes(v) : v !== 0);
      if ((id || /^\d+_0$/.test(k)) && !m.every(ok)) q.marks[k] = m.filter(ok);
    }
    inspectCandidate(q);
    cleanTapes(q, spec);
    inspectInk(q);
  }
  const active = r.queue[r.i];
  if (active) {
    active.awayAt = null;
    // 이전 배포에서는 성명이 이 기기의 공통 설정에만 저장됐습니다.
    // 기존 진행 답안에 한해서 가져오고, 새 시험·직접 지운 성명은 채우지 않습니다.
    if (!active.brk && !active.recordId && active.name == null && r.cfg.omr !== 'paper') {
      const legacyName = store.get('name', '');
      if (typeof legacyName === 'string' && legacyName.trim()) active.name = legacyName.slice(0, 10);
    }
  }
  r.owner ??= startOwner();
  r.speaking = false; // JSON으로 끊긴 같은 교시 연결을 다시 이어요
  return r;
}

// 이어 할 일이 무엇인지 알려 줘요. 시험 탭 카드와 홈이 같이 써요
// kind: exam(시험 중) · break(쉬는 시간) · over(교시 시간 끝남) · score(채점 전)
export function resumeState(r = S.run) {
  if (hasNext(r)) {
    const c = r.queue[r.i], ended = !c.brk && validStamp(c.t0) && Date.now() >= c.t0 + c.spec.min * 60000;
    const continues = ended && r.queue.slice(r.i + 1).some(q => q && !q.brk);
    const detail = continues ? '다음 교시의 시간표를 이어서 확인합니다' : ended ? '남은 답안을 채점할 수 있습니다' : '시험 시간은 계속 흐르고 있습니다';
    return { kind: ended ? 'over' : c.brk ? 'break' : 'exam', title: ended ? '이번 교시의 시험 시간이 끝났습니다' : '보던 시험이 있습니다',
      detail: `${c.brk || c.title} · ${detail}`, btn: continues ? '시험 계속하기' : ended ? '채점 이어가기' : '시험으로 돌아가기' };
  }
  const u = ungraded(r);
  return u.length ? { kind: 'score', title: '채점하지 않은 답안이 있습니다', detail: `${u.map(s => s.title).join(' · ')} · 정답을 입력하면 기록에 저장됩니다`, btn: '이어서 채점' } : null;
}
// 시험 탭 맨 위 카드: 보던 시험으로 돌아가기 / 채점 이어서 하기
export function resumeCard() {
  if (hasDraftProblem()) return `<div class="card resumerun" role="status"><p><b>이전 임시 답안을 복원하지 못했습니다</b><small>원본을 이 기기에 보관했습니다. 새 시험을 시작하면 교체됩니다.${canExportDraftProblem() ? ' 원본에는 성명·수험번호가 포함될 수 있으니 개인적으로 보관하세요.' : ''}</small></p>${canExportDraftProblem() ? '<button type="button" class="btn" id="draft-export">임시 답안 원본 저장</button>' : ''}</div>`;
  const st = resumeState(); if (!st) return '';
  const go = `<button type="button" class="btn pri" id="resume">${st.btn}</button>`;
  return `<div class="card resumerun"><p><b>${st.title}</b><small>${esc(st.detail)}</small></p>${st.kind === 'score' ? `<div class="resumeact"><button type="button" class="btn" id="dropun">버리기</button>${go}</div>` : go}</div>`;
}
export function bindResume(redraw) {
  document.getElementById('draft-export')?.addEventListener('click', () => exportDraftProblem());
  const shown = S.run, account = accountGuard();
  const current = button => button.isConnected && account() && shown === S.run && isCurrent();
  const changed = button => {
    if (button.isConnected && account()) redraw();
    toast('시험 답안이 변경되었습니다. 보존된 답안을 다시 확인해 주세요.');
  };
  document.getElementById('resume')?.addEventListener('click', e => {
    if (!shown || !current(e.currentTarget)) return changed(e.currentTarget);
    setSys(shown.cfg.sys); go(hasNext(shown) ? 'exam' : 'score');
  });
  document.getElementById('dropun')?.addEventListener('click', async e => {
    const button = e.currentTarget;
    if (!shown || !current(button)) return changed(button);
    if (!await ask('채점하지 않은 답안을 버리시겠습니까? 되돌릴 수 없습니다.', '버리기')) return;
    if (!current(button)) return changed(button);
    S.run = null;
    if (!saveRun(true)) {
      S.run = shown; saveRun(true);
      toast('답안을 버리지 못했습니다. 다시 시도하기 전까지 기존 답안을 유지합니다.');
    }
    redraw();
  });
}
