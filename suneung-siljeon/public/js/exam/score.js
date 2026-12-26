import { go, onNavigate } from '../core/router.js';
import { roll } from '../core/motion.js';
import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { ask, head, toast } from '../core/ui.js';
import { $, $$, addDays, app, circ, esc, fmt, rich, today, ymd } from '../core/util.js';
import { bindBulk } from './score-input.js';
import { foldAnswer, foldNumeric, normAns, sameAns, previousExam, validMark, shortRecord, gradeDraftIssue, pointCents, pointsTotal, validPoints } from '../lib/exam-record.js';
export { normAns, sameAns, markingByQuestion, replayFor, sameExam } from '../lib/exam-record.js';
import { goalsData, isObj, isDay, num, recs, setGrade, setMemo, setNote, wrongItems } from '../domain/model.js';
import { AI_LIMIT, PLUS_AI, aiBtn, aiLeft, askAI, canTrial, capHits, plusState } from '../services/ai.js';
import { gradeOf, gradeDetail, gradeText, maxOf, renderCutEditor, renderTagPicker, targetMax } from '../widgets/stats.js';
import { shortVal } from './omr.js';
import { candidateChoiceIssue } from './candidate.js';
import { startRun } from './session.js';
import { hasNext } from './resume.js';
import { bindDraftWarning, canStart, draftAtRisk, draftWarningMarkup, isCurrent, newRecordId, saveRun } from './draft.js';
import { bindCoach, coachCard } from './coach.js';
import { bindReflect } from './reflect.js';
import { shareCard } from '../lib/sharecard.js';
import { accountGuard } from '../lib/account-task.js';

// ───────── 채점 ─────────
// 같은 #score 주소에서 교시와 결과만 바뀌는 경우도 제목과 초점을 함께 옮긴다.
function focusGradeTitle(rec = null) {
  const h = $('#app .head h1'); if (!h) return;
  const title = h.textContent.trim(); document.title = `${title} · 수능실전`;
  if (rec) h.setAttribute('aria-label', `${title} ${rec.score}/${rec.max}점`);
  h.tabIndex = -1; h.focus({ preventScroll: true });
}
export function myAnswer(sess, q) {
  if ((sess.spec.short || []).includes(q)) return shortVal(sess, q);
  const m = sess.marks[q] || [];
  if (m.length !== 1) return m.length ? '중복' : null;
  const n = m[0]; return Number.isInteger(n) && n >= 1 && n <= (sess.spec.nch?.[q] === 4 ? 4 : 5) ? String(n) : '오류';
}
export function score() {
  // A stale #score URL must never grade earlier periods while another period is live.
  if (hasNext(S.run)) return go(isCurrent() ? 'exam' : 'setup');
  if (!S.run || !S.run.done.length) return go('records');
  const sess = S.run.done.find(s => !s.saved);
  if (!sess) { S.run = null; return go('records'); }
  const spec = sess.spec, short = spec.short || [], paper = S.run.cfg.omr === 'paper';
  const choiceIssue=!paper&&S.run.mode==='suneung'?candidateChoiceIssue(sess):null;
  const completedPaper = paper && S.run.i >= S.run.queue.length ? S.run.done.filter(s => !s.saved) : [];
  const skipAll = completedPaper.length > 1 && completedPaper.every(s => !s.ce);
  const suffix = spec.mathLayout === 'sample28' ? 'sample28' : sess.key === 'lang2' ? (S.run.cfg.sys || S.SYSK) + (sess.choice ? '.' + sess.choice : '') : sess.choice || (sess.key === 'naesin' ? sess.title : '');
  const keyId = sess.cid ? `key.custom.${sess.cid}` : `key.${sess.key}.${suffix}`, saved = sess.ce ? { key: sess.ce.key, pts: sess.ce.pts } : null;
  // 같은 과목에서 지난번에 넣은 정답. 다른 시험일 수 있어서 저절로 채우지 않고, 눌렀을 때만 불러와요
  let old = sess.ce ? null : store.get(keyId, null);
  // 예전 5교시 정답은 2027까지 30문항, 2028부터 20문항입니다. 같은 체제에서만 불러옵니다.
  if (sess.key === 'lang2' && !sess.choice && !old) {
    const was = store.get('key.lang2.', null);
    if (Math.max(Object.keys(was?.pts || {}).length, Object.keys(was?.key || {}).length) === spec.q) old = was;
  }
  if (!isObj(old) || !isObj(old.key) || !Object.values(old.key).some(Boolean)) old = null;
  const day = isDay(sess.examDay)?sess.examDay:sess.t0?ymd(new Date(sess.t0)):today(); // 실제 응시 날짜를 보존해 시간대 변경에도 유지
  sess.examDay=day;
  app.innerHTML = head(`채점 · ${esc(sess.title)}${sess.key === 'lang2' && sess.choice ? ' · ' + esc(sess.choice) : ''}`, 'home') + `
  ${draftWarningMarkup()}
  ${sess.tapeRecoveryWarning ? '<div class="card" role="status"><b>수정테이프 복원 확인 필요</b><p class="muted">일부 수정 상태를 되살리지 못해 기존 마킹으로 채점합니다.</p></div>' : ''}
  ${sess.identityIncomplete?.length ? `<div class="card" role="status"><b>시험 종료 시 필수 기재 사항 확인 필요</b><p class="muted">${sess.identityIncomplete.map(esc).join(' · ')}. 시간이 끝났으므로 답안지를 수정하지 않고 연습 채점만 진행합니다.</p></div>` : ''}
  ${paper || choiceIssue ? `<section class="card paper-grade-exit" aria-label="채점 종료 선택"><p>${choiceIssue?esc(choiceIssue.text)+' · 과목 정보가 일치하지 않습니다. 점수 기록 없이 종료하거나 채점을 미룰 수 있습니다.':'시계·방송으로만 시험을 봤다면 채점을 미루거나, 이 과목은 점수 기록 없이 끝낼 수 있습니다.'}</p><div class="row"><button type="button" class="btn" id="grade-later">나중에 채점</button><button type="button" class="btn" id="grade-skip">이 과목 채점 건너뛰기</button>${skipAll ? `<button type="button" class="btn" id="grade-skip-all">남은 ${completedPaper.length}과목 채점 건너뛰기</button>` : ''}</div></section>` : ''}
  <div class="card form">
    <p class="muted">정답을 한 줄로 입력하거나 정답표를 그대로 복사해 붙여 넣으세요.${short.length ? ' 단답형은 띄어쓰기로 구분합니다.' : ''}${spec.mathLayout === 'sample28' ? ' 2028 공개 예시 배열(22~30번 단답형)로 채점합니다.' : ''} 아래 표에서 하나씩 고를 수도 있습니다.${paper ? ' 내 답도 같은 방식으로 입력합니다.' : ''}</p>
    <label>정답 한 번에 입력 <input id="paste" maxlength="8000" autocomplete="off" placeholder="${short.length ? '예: 13524 13524 13524 12 3 24' : '예: 13524 12345'}"></label>
    <div class="keyline"><small class="muted" id="keymsg" role="status">${sess.gradeDraft ? '입력하던 내용을 불러왔습니다' : ''}</small>${old && !sess.gradeDraft ? `<button type="button" class="btn sm" id="oldkey">지난번 ${esc(sess.title)} 정답 불러오기</button>` : ''}<button type="button" class="btn sm" id="keyclear">정답·배점 초기화</button></div>
    ${paper ? `<label>내 답 한 번에 입력 <input id="mine" maxlength="8000" autocomplete="off" aria-describedby="mine-hint" placeholder="예: 12-45"></label><small class="muted" id="mine-hint">풀지 못한 문항은 - 로 남기세요. 단답형 답은 띄어 씁니다.</small><div class="keyline"><small class="muted" id="minemsg" role="status"></small><button type="button" class="btn sm" id="mineclear">내 답 지우기</button></div>` : ''}
    <button type="button" class="skipsub" id="skipgrade">채점 버튼으로 건너뛰기</button>
    ${!sess.ce ? '<p class="muted" id="point-note">기본 배점은 연습용입니다. 정확한 점수를 위해 정답표의 실제 배점을 붙여 넣거나 아래 배점을 확인하세요.</p>' : ''}
    <div class="keytbl" id="kt"></div>
    <p class="sum" id="sum" role="status"></p>
    <div class="row"><label>시험 이름 <input id="ttl" value="${esc(day)} ${esc(sess.title)}${sess.key === 'lang2' && sess.choice ? ' ' + esc(sess.choice) : ''}" maxlength="30"></label>
    <label>등급 (선택) <input id="grade" type="number" min="1" max="9" placeholder="1~9" inputmode="numeric"></label></div>
    <button class="btn pri big" id="grade-btn">채점하고 저장</button>
  </div>`;
  bindDraftWarning();
  const kt = $('#kt'), key = {}, pts = {}, mine = {}, draft = sess.gradeDraft;
  const bulkWarnings = Object.fromEntries(Object.entries(isObj(draft?.bulkWarnings) ? draft.bulkWarnings : {}).filter(([k,v]) => (k === 'key' || (paper && k === 'mine')) && typeof v === 'string' && v.length <= 500));
  if (bulkWarnings.key) { $('#keymsg').textContent = bulkWarnings.key; $('#keymsg').classList.add('bulk-warning'); }
  if (bulkWarnings.mine) { $('#minemsg').textContent = bulkWarnings.mine; $('#minemsg').classList.add('bulk-warning'); }
  let damaged = false;
  const scalar = v => typeof v === 'string' || typeof v === 'number';
  // 손상된 정답·배점을 빈 칸이나 숫자로 오인해 채점하지 않도록 표시합니다.
  const gradeValue = (v, convert) => {
    if (scalar(v)) { if (v === '확인 필요') damaged = true; return convert(v); }
    damaged = true; return '확인 필요';
  };
  for (let q = 1; q <= spec.q; q++) {
    key[q] = gradeValue(draft?.key?.[q] ?? saved?.key?.[q] ?? '', foldAnswer);
    pts[q] = gradeValue(draft?.pts?.[q] ?? saved?.pts?.[q] ?? spec.defaultPts(q), foldNumeric);
    mine[q] = gradeValue(paper ? draft?.mine?.[q] ?? '' : myAnswer(sess, q) ?? '', foldAnswer);
  }
  // 점수로 확정하기 전까지는 현재 기기의 시험 임시 저장본에만 둡니다.
  const fields = ['ttl', 'grade', 'paste', ...(paper ? ['mine'] : [])];
  for (const id of fields) if (draft?.fields?.[id] != null) {
    const v = draft.fields[id];
    if (scalar(v)) $('#' + id).value = v; else damaged = true;
  }
  const recoveryRows = () => {
    const fields = [['정답',key], ['배점',pts], ...(paper ? [['내 답',mine]] : [])];
    const broken = fields.map(([label, values]) => {
      const qs = Object.keys(values).filter(q => values[q] === '확인 필요');
      return qs.length ? label + ' ' + qs.join(', ') + '번' : '';
    }).filter(Boolean).join(' · ');
    return broken;
  };
  const recoveryText = () => '일부 저장된 채점 입력이 손상되었습니다. 정상 입력은 유지했습니다. ' + (recoveryRows() ? recoveryRows() + ' 확인 필요.' : '시험 이름과 등급을 확인해 주세요.');
  let repairRowsPending = !!recoveryRows();
  if (damaged) $('#keymsg').textContent = recoveryText();
  let resetKey, resetMine;
  const remember = () => {
    if (sess.saved || !S.run?.done.includes(sess) || !kt.isConnected) return false;
    sess.gradeDraft = { key, pts, mine, bulkSeen: { key: resetKey?.snapshot(), mine: resetMine?.snapshot() }, bulkWarnings: { ...bulkWarnings }, fields: Object.fromEntries(fields.map(id => [id, $('#' + id).value])) };
    return saveRun(true);
  };
  $('.card.form').addEventListener('input', remember);
  const totalPoints = () => pointsTotal(pts, spec.q);
  const sum = () => {
    const t = totalPoints(), n = Object.values(key).filter(Boolean).length, invalid = Object.values(pts).some(v => !validPoints(v));
    $('#sum').textContent = `정답 ${n}/${spec.q}문항 입력 · 배점 합계 ${t}점 · 기준 만점 ${spec.max}점${invalid ? ' · 배점 확인 필요' : ''}`;
    $('#sum').classList.toggle('bad', invalid || t <= 0 || t !== spec.max);
    // 손상 입력을 한 칸씩 고치면 남은 문제만 안내합니다. 다른 붙여넣기 안내는 덮지 않습니다.
    const status = $('#keymsg');
    if (repairRowsPending && status.textContent.startsWith('일부 저장된 채점 입력이 손상되었습니다.')) {
      repairRowsPending = !!recoveryRows();
      status.textContent = repairRowsPending ? recoveryText() : '손상된 채점 입력을 모두 확인했습니다.';
    }
  };
  const draw = () => {
    kt.innerHTML = `<div class="kh"><span>번호</span><span>정답</span><span>배점</span><span>내 답</span></div>` +
      [...Array(spec.q)].map((_, k) => { const q = k + 1, isS = short.includes(q);
        return `<div class="kr"><span class="n">${q}</span>${isS ? `<input data-k="${q}" value="${esc(key[q])}" inputmode="numeric" class="ki" aria-label="${q}번 정답">` :
          `<span class="kb">${(spec.nch?.[q] === 4 ? [1,2,3,4] : [1,2,3,4,5]).map(v => `<button type="button" class="b s ${+key[q] === v ? 'on' : ''}" data-k="${q}" data-v="${v}" aria-pressed="${+key[q] === v}" aria-label="${v} · ${q}번 정답" tabindex="${+key[q] === v || (v === 1 && !(spec.nch?.[q] === 4 ? [1,2,3,4] : [1,2,3,4,5]).includes(+key[q])) ? 0 : -1}">${v}</button>`).join('')}</span>`}
          <input data-p="${q}" value="${esc(pts[q])}" inputmode="decimal" class="kp" aria-label="${q}번 배점">
          ${paper ? `<input data-m="${q}" value="${esc(mine[q])}" inputmode="numeric" class="ki" aria-label="${q}번 내 답">` : `<span class="mine">${circ(mine[q], isS) || '·'}</span>`}</div>`; }).join('');
    sum();
  };
  kt.onclick = e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    key[b.dataset.k] = b.dataset.v;
    // 한 문항을 선택할 때 전체 표를 다시 그리지 않습니다. Tab·마우스 위치와
    // 다른 문항의 입력 상태를 유지하고 선택한 칸에서 다음 입력으로 이동합니다.
    $$('button.b', b.parentElement).forEach(x => {
      const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); x.tabIndex = on ? 0 : -1;
    });
    sum(); remember(); b.focus({ preventScroll: true });
  };
  // 정답 칸은 문항마다 Tab 한 번, 칸 사이는 ←→로 옮겨요
  kt.addEventListener('keydown', e => {
    const bs = e.target.matches?.('.kb .b') ? $$('.b', e.target.parentNode) : null; if (!bs) return;
    const at = bs.indexOf(e.target), to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : -1;
    if (to < 0 || to >= bs.length) return;
    e.preventDefault(); bs.forEach((b, i) => b.tabIndex = i === to ? 0 : -1); bs[to].focus();
  });
  // 입력칸에서 Ctrl+Enter를 누르면 바로 채점해요
  $('.card.form').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches('input')) { e.preventDefault(); e.target.dispatchEvent(new Event('change')); $('#grade-btn').click(); } });
  const individual = e => {
    const t = e.target;
    if (!t.matches('input[data-k],input[data-p],input[data-m]')) return;
    const v = t.dataset.p ? foldNumeric(t.value) : foldAnswer(t.value);
    if (!e.isComposing && v !== t.value) {
      const start = t.selectionStart, end = t.selectionEnd; t.value = v;
      if (start != null && end != null) t.setSelectionRange(start, end);
    }
    if (t.dataset.k) key[t.dataset.k] = v.trim(); if (t.dataset.p) pts[t.dataset.p] = v; if (t.dataset.m) mine[t.dataset.m] = v.trim(); sum();
  };
  kt.oninput = individual;
  kt.addEventListener('compositionend', e => { individual(e); remember(); });
  const msg = $('#keymsg'), args = { pts, spec, msg, draw, remember };
  const warn = k => text => {
    if (text) bulkWarnings[k] = text; else delete bulkWarnings[k];
    $(k === 'key' ? '#keymsg' : '#minemsg')?.classList.toggle('bulk-warning', !!text);
  };
  resetKey = bindBulk({ ...args, input: $('#paste'), target: key, includePoints: true, setWarning: warn('key'), restoredSeen: draft?.bulkSeen?.key });
  resetMine = paper ? bindBulk({ ...args, input: $('#mine'), target: mine, msg: $('#minemsg'), includePoints: false, setWarning: warn('mine'), restoredSeen: draft?.bulkSeen?.mine }) : null;
  const keyEdited = () => Object.values(key).some(Boolean) || Object.entries(pts).some(([q,v])=>+v!==spec.defaultPts(+q)) || !!$('#paste').value.trim() || !!bulkWarnings.key;
  const mineEdited = () => Object.values(mine).some(Boolean) || !!$('#mine')?.value.trim() || !!bulkWarnings.mine;
  const gradeStamp = () => JSON.stringify({key,pts,mine,bulkWarnings,fields:fields.map(id=>$('#'+id).value)});
  function gradeEditGuard(){
    const run=S.run,stamp=gradeStamp();
    return ()=>{
      if(!kt.isConnected||sess.saved||S.run!==run||!run?.done.includes(sess)||!isCurrent()||gradeStamp()!==stamp){
        if(kt.isConnected)toast('채점 입력이 변경되었습니다. 현재 답안을 다시 확인해 주세요.');
        return false;
      }
      return true;
    };
  }
  $('#keyclear').onclick = async () => {
    const allowed=gradeEditGuard();
    if (keyEdited()&&!await ask('입력한 정답을 지우고 배점을 기본값으로 되돌리시겠습니까? 내 답은 남습니다.','초기화')||!allowed()) return;
    for (let q = 1; q <= spec.q; q++) { key[q] = ''; pts[q] = spec.defaultPts(q); }
    resetKey(); msg.textContent = '정답과 배점을 초기화했습니다. 내 답은 유지했습니다.'; draw(); remember(); $('#paste').focus();
  };
  $('#mineclear')?.addEventListener('click', async () => {
    const allowed=gradeEditGuard();
    if (mineEdited()&&!await ask('입력한 내 답을 지우시겠습니까? 정답과 배점은 남습니다.','지우기')||!allowed()) return;
    for (let q = 1; q <= spec.q; q++) mine[q] = '';
    resetMine(); $('#minemsg').textContent = '내 답을 비웠습니다.'; draw(); remember(); $('#mine').focus();
  });
  $('#oldkey')?.addEventListener('click', async e => {
    const button=e.currentTarget,allowed=gradeEditGuard();
    if(keyEdited()&&!await ask('이번 시험에 입력한 정답과 일부 배점이 지난번 시험 자료로 바뀝니다. 내 답은 남습니다. 지난번 정답을 불러오시겠습니까?','불러오기')||!allowed()||!button.isConnected)return;
    damaged = false;
    for (let q = 1; q <= spec.q; q++) { key[q] = gradeValue(old.key[q] ?? '', foldAnswer); pts[q] = gradeValue(old.pts?.[q] ?? pts[q], foldNumeric); }
    repairRowsPending = !!recoveryRows();
    resetKey(); button.remove(); $('#keymsg').textContent = damaged ? recoveryText() : '지난번 정답을 불러왔습니다. 같은 시험인지 확인하세요'; draw(); remember(); $('#paste').focus({ preventScroll: true });
  });
  draw();
  $('#skipgrade').onclick = () => $('#grade-btn').focus();
  let grading = false;
  $('#grade-later')?.addEventListener('click', () => {
    if (grading || sess.saved || !isCurrent()) return;
    if (remember() && !draftAtRisk()) go('home');
    else toast('채점 입력을 임시 저장하지 못했습니다. 저장 공간을 확인해 주세요.');
  });
  const skipPaper = async all => {
    if (grading || sess.saved || !isCurrent()) return;
    const run = S.run, targets = all && skipAll ? completedPaper : [sess];
    if (all && !skipAll) return;
    grading = true;
    try {
      const message = all
        ? `남은 ${targets.length}과목 채점을 모두 건너뛰시겠습니까? 이 과목들의 채점 입력은 지워지고 점수는 저장되지 않습니다. 이미 저장한 기록은 유지됩니다.`
        : `${sess.title} 채점을 건너뛰시겠습니까? 이 과목의 채점 입력은 지워지고 점수는 저장되지 않습니다. 다른 과목의 답안과 기록은 남습니다.`;
      if (!await ask(message, '건너뛰기', '계속 채점')) return;
      if (!kt.isConnected || S.run !== run || !isCurrent() || targets.some(s => s.saved || !run.done.includes(s))) return;
      const drafts = targets.map(s => [s, s.gradeDraft]);
      for (const [s] of drafts) { s.saved = true; delete s.gradeDraft; }
      if (!saveRun(true)) {
        for (const [s, draft] of drafts) { s.saved = false; if (draft) s.gradeDraft = draft; }
        saveRun(true); // 복원된 최신 입력도 여전히 저장 불가이면 위험 안내를 유지합니다.
        toast('채점 상태를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); return;
      }
      if (run.done.some(s => !s.saved)) { score(); focusGradeTitle(); window.scrollTo(0, 0); }
      else { S.run = null; go('home'); }
    } finally { grading = false; }
  };
  $('#grade-skip')?.addEventListener('click', () => skipPaper(false));
  $('#grade-skip-all')?.addEventListener('click', () => skipPaper(true));
  $('#grade-btn').onclick = async () => {
    if (grading || sess.saved) return;
    if(choiceIssue&&!spec.choices?.includes(sess.choice)){toast('설정한 선택과목을 확인할 수 없어 점수를 저장하지 않습니다. 채점을 건너뛰어 주세요.');return;}
    const issue = gradeDraftIssue({ key, mine, pts }, spec, paper);
    if (issue) {
      const { q, field } = issue;
      toast(`${q}번 ${field === 'p' ? '배점은 0 이상의 숫자로(소수 둘째 자리까지)' : short.includes(q) ? '단답형은 0~999의 정수로' : '답은 보기 번호로'} 입력해 주세요.`);
      $(`#kt [data-${field}="${q}"]`)?.focus(); return;
    }
    const gradeField = $('#grade'), grade = gradeField.value.trim();
    if (gradeField.validity.badInput || grade && !/^[1-9]$/.test(grade)) { toast('등급은 1~9의 정수로 입력하거나 비워 두세요.'); gradeField.focus(); return; }
    const max = totalPoints();
    if (max <= 0) { toast('배점 합계가 0점입니다. 배점을 확인하세요.'); $('#kt [data-p]')?.focus(); return; }
    grading = true;
    try {
      if(choiceIssue&&!await ask(`설정한 과목(${sess.choice||'미확인'})으로 실제로 풀었는지 확인해 주세요. 이 과목으로만 연습 채점합니다. 선택과목이 다르면 채점하지 않고 끝내세요.`,'설정 과목으로 채점','돌아가기'))return;
      const warned = [bulkWarnings.key && '정답', bulkWarnings.mine && '내 답'].filter(Boolean);
      if (warned.length && !await ask(`붙여넣기 경고가 남아 있습니다: ${warned.join(' · ')}. 아래 표의 답안과 배점이 정확한지 확인하셨습니까?`, '확인하고 채점', '표 확인')) {
        $(bulkWarnings.key ? '#paste' : '#mine')?.focus(); return;
      }
      if (max !== spec.max && !await ask(`입력한 배점 합계가 기준 만점(${spec.max}점)과 다릅니다. ${max}점 만점으로 저장하시겠습니까?`, `${max}점 만점`, '배점 수정')) return;
      const empty = Array.from({ length: spec.q }, (_, i) => i + 1).filter(q => !key[q]);
      if (empty.length && !await ask(`정답이 비어 있는 문항이 있습니다(${empty.slice(0, 5).join(', ')}번${empty.length > 5 ? ` 외 ${empty.length - 5}개` : ''}). 빈 문항을 오답으로 처리하시겠습니까?`, '그대로 채점')) return;
      // 종이에 푼 시험은 내 답을 따로 적어요. 잊고 누르면 0점 기록이 평균에 섞여요
      if (paper && !Object.values(mine).some(Boolean) && !await ask('내 답이 비어 있습니다. 이대로 채점하면 0점으로 저장됩니다.', '그대로 채점', '내 답 입력')) { $('#mine')?.focus(); return; }
    } finally { grading = false; }
    if (!kt.isConnected || !S.run?.done.includes(sess) || !isCurrent()) return;
    // 이전 버전에서 이어 온 답안에도 저장 전에 안정적인 ID를 남깁니다.
    // 성적 저장 직후 브라우저가 닫혀도 같은 기록을 두 번 추가하지 않습니다.
    if (typeof sess.recordId !== 'string' || !sess.recordId) {
      sess.recordId = newRecordId();
      if (!saveRun(true)) { delete sess.recordId; toast('임시 답안을 저장하지 못했습니다. 탭을 열어 두고 저장 공간을 확보한 뒤 다시 채점하세요.'); return; }
    }
    const existing = recs().find(r => r.id === sess.recordId);
    if (existing) { sess.saved = true; delete sess.gradeDraft; saveRun(true); resultView(existing, true); focusGradeTitle(existing); window.scrollTo(0, 0); return; }
    store.set(keyId, { key, pts });
    let got = 0, right = 0; const wrong = [];
    for (let q = 1; q <= spec.q; q++) {
      const a = normAns(mine[q]), k = normAns(key[q]);
      if (validMark(a, spec, q) && validMark(k, spec, q) && sameAns(a, k)) { got += pointCents(pts[q]); right++; } else wrong.push({ q, a: a || '-', k: k || '?', s: short.includes(q) });
    }
    const rec = { id: sess.recordId, date: day, ...(Number.isSafeInteger(sess.t0)&&sess.t0>0?{examAt:sess.t0}:{}), type: S.run.mode, title: $('#ttl').value.trim() || sess.title,
      subject: sess.title, choice: sess.choice, score: got / 100, max, right, total: spec.q, wrong,
      grade: +grade || null, used: Math.round(sess.used || 0), edits: sess.edits, pace: pace(sess.tm, spec.q) };
    if (rec.type === 'suneung') rec.sys = S.run.cfg?.sys === 'y27' ? 'y27' : 'y28';
    if (spec.mathLayout === 'sample28') rec.mathLayout = spec.mathLayout;
    const flag = Object.keys(sess.flag || {}).map(Number).filter(q => q >= 1 && q <= spec.q).sort((a, b) => a - b);
    if (flag.length) rec.flag = flag;
    const cp = (sess.cps || []).filter(c => 'ok' in c).map(({ q, min, ok }) => ({ q, min, ok }));
    if (cp.length) rec.cp = cp;
    if (sess.laps?.length) rec.laps = sess.laps.map(({ t, q }) => ({ t, q }));
    if (sess.away?.n) rec.away = { n: sess.away.n, sec: sess.away.sec };
    if (sess.events) rec.events = sess.events;
    const slow = slowest(sess.tf, new Set(wrong.map(w => w.q)));
    if (slow) rec.slow = slow;
    const qt = qtimes(sess.tf).filter(([q]) => q <= spec.q);
    if (qt.length) rec.qt = Object.fromEntries(qt.map(([q, s]) => [q, Math.round(s)]));
    rec.limit = spec.min * 60; if (sess.reserve) rec.reserve = sess.reserve; // 제한 시간(초)은 늘 남겨요. 리포트의 '시간이 빠듯했던 시험'이 이걸 봐요
    if (sess.tr) { // 시험지 답과 OMR 답이 다른 문항 · 시험지 답이 정답이었으면 옮겨 적다 놓친 점수
      rec.transfer = sess.transfer ?? null; rec.mis = [];
      for (let q = 1; q <= spec.q; q++) { const s = normAns(sess.strip?.[q] ?? ''), o = normAns(mine[q]);
        if ((s || o) && s !== o && !sameAns(s, o)) rec.mis.push({ q, s: s || '-', o: o || '-', lost: sameAns(s, key[q]) ? pointCents(pts[q]) / 100 : 0, ...(short.includes(q) ? { short: true } : {}) }); }
    }
    if (!store.set('records', [...recs(), rec], { durable: true })) {
      remember();
      toast('기록을 저장하지 못했습니다. 이 탭을 열어 두고 저장 공간을 확보한 뒤 다시 채점하세요.');
      return;
    }
    sess.saved = true; delete sess.gradeDraft; saveRun(true); resultView(rec, true); focusGradeTitle(rec); window.scrollTo(0, 0);
  };
  // 시험지로 만든 OMR은 정답·배점이 이미 저장돼 있어서 바로 자동 채점해요
  if (sess.ce && !paper) $('#grade-btn').click();
}
// 10문항씩 마지막 마킹 시각으로 구간별 걸린 시간을 어림해요
export function pace(tm, total) {
  if (!tm || Object.keys(tm).length < 3) return null;
  const out = []; let prev = 0;
  for (let s = 1; s <= total; s += 10) {
    const e = Math.min(total, s + 9), ts = Object.entries(tm).filter(([q]) => +q >= s && +q <= e).map(([, t]) => t);
    if (!ts.length) { out.push({ s, e, sec: null }); continue; }
    const end = Math.max(...ts); out.push({ s, e, sec: Math.max(0, end - prev) }); prev = Math.max(prev, end);
  }
  return out;
}
// 문항마다 처음 마킹한 시각의 간격 = 그 문항에 쓴 시간 (어림) · 가장 오래 걸린 5문항
export function qtimes(tf) {
  const ts = Object.entries(tf || {}).map(([q, t]) => [+q, +t]).filter(([q, t]) => q >= 1 && Number.isFinite(t)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return ts.map(([q, t], i) => [q, Math.max(0, t - (i ? ts[i - 1][1] : 0))]);
}
export function slowest(tf, wq) {
  const ts = qtimes(tf);
  if (ts.length < 5) return null;
  return ts.map(([q, sec]) => ({ q, sec, ok: !wq.has(q) })).sort((a, b) => b.sec - a.sec || a.q - b.q).slice(0, 5);
}
const mmss = s => { s = Math.round(s); return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`; };
// 문항별 시간 띠(칸이 진할수록 오래 걸림)와 시간 함정(오래 붙잡고 틀린 문항) · 옛 기록엔 그리지 않아요
export function qtView(rec) {
  const e = isObj(rec.qt) ? Object.entries(rec.qt).map(([q, v]) => [+q, num(v)]).filter(([q]) => q >= 1).sort((a, b) => a[0] - b[0]) : [];
  if (!e.length) return '';
  const wq = new Set(rec.wrong.map(w => w.q)), sv = e.map(x => x[1]).sort((a, b) => a - b), n = sv.length;
  const med = n % 2 ? sv[(n - 1) / 2] : (sv[n / 2 - 1] + sv[n / 2]) / 2, mx = Math.max(1, ...sv);
  const trap = e.filter(([q, s]) => wq.has(q) && med > 0 && s >= med * 1.5).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 5);
  return `<div class="xbox qtres"><p class="xh">문항별 시간</p><div class="qtgrid">${e.map(([q, s]) => `<span class="qtcell${wq.has(q) ? ' miss' : ''}" style="--a:${(s / mx).toFixed(2)}" title="${q}번 · ${mmss(s)}">${q}</span>`).join('')}</div><small>진한 칸일수록 오래 걸렸고, 빨간 테두리는 틀린 문항</small></div>
  <div class="xbox qttrap"><p class="xh">시간 함정</p>${trap.length ? trap.map(([q, s]) => `<p><b>${q}</b>번 · ${mmss(s)} <small>(평균의 ${(s / med).toFixed(1)}배)</small></p>`).join('') + '<small>오래 붙잡고도 틀린 문항입니다. 다음에는 표시해 두고 넘어가세요</small>' : '<p>오래 붙잡고 틀린 문항이 없습니다</p>'}</div>`;
}
// 헷갈림 체크 · OMR 옮겨 적기 · 구간 목표 결과
export function examExtras(rec, part) {
  let h = '', t = '';
  const wq = new Set(rec.wrong.map(w => w.q)), L = a => a.map(q => `<b>${q}</b>번`).join(' · ');
  if (Array.isArray(rec.flag) && rec.flag.length) {
    const bad = rec.flag.filter(q => wq.has(q)), good = rec.flag.filter(q => !wq.has(q));
    h += `<div class="xbox flagres"><p class="xh">☆ 체크한 문항 ${rec.flag.length}개 중 ${good.length}개 맞음</p>${bad.length ? `<p>헷갈려서 틀린 문항 · ${L(bad)}</p>` : ''}${good.length ? `<p>찍어서 맞은 문항 · ${L(good)}<small>맞았어도 풀이를 다시 확인하세요</small></p>` : ''}</div>`;
  }
  if (Array.isArray(rec.mis)) {
    const lost = Math.round(rec.mis.reduce((a, m) => a + (+m.lost || 0), 0) * 100) / 100;
    const short = m => shortRecord(rec, m.q, rec.wrong.find(w => +w.q === +m.q)?.s ?? (m.short === true ? true : undefined));
    h += `<div class="xbox transres"><p class="xh">OMR 옮겨 적기 ${rec.transfer != null ? fmt(rec.transfer) : '하지 않음'}</p>${rec.mis.length ? `<p class="xwarn">옮겨 적다 틀린 문항 ${rec.mis.length}개${lost ? ` · 놓친 점수 ${lost}점` : ''}</p><div class="wrong">${rec.mis.map(m => `<span><b>${m.q}</b>번 · 시험지 ${circ(m.s, short(m))} → OMR ${m.o === '-' ? '빈칸' : circ(m.o, short(m))}</span>`).join('')}</div>` : '<p>시험지 답을 OMR에 모두 그대로 옮겼습니다</p>'}</div>`;
  }
  if (Array.isArray(rec.slow) && rec.slow.length) {
    const sl = rec.slow.filter(x => isObj(x) && Number.isFinite(+x.q)), mx = Math.max(1, ...sl.map(x => num(x.sec))), bad = sl.filter(x => !x.ok).length;
    t += `<div class="xbox slowres"><p class="xh">오래 걸린 문항 ${sl.length}개${bad ? ` · 그중 ${bad}개 틀림` : ''}</p>${sl.map(x => `<div class="goalrow${x.ok ? '' : ' miss'}"><span><b>${x.q}</b>번${x.ok ? '' : ' <small>틀림</small>'}</span><div class="meter"><i style="width:${Math.round((num(x.sec) / mx) * 100)}%"></i></div><b>${fmt(num(x.sec))}</b></div>`).join('')}<small>직전 마킹부터 이 문항을 처음 마킹할 때까지 어림한 시간입니다. 오래 붙잡은 문항은 넘기는 연습을 하세요</small></div>`;
  }
  if (Array.isArray(rec.laps) && rec.laps.length) {
    const used = num(rec.used), pts = [...rec.laps, ...(used > (rec.laps.at(-1)?.t || 0) ? [{ t: used, end: 1 }] : [])];
    const segs = pts.map((l, i) => ({ d: Math.max(0, num(l.t) - num(pts[i - 1]?.t)), q: l.q, end: l.end })), mx = Math.max(1, ...segs.map(x => x.d));
    t += `<div class="xbox lapres"><p class="xh">랩 ${rec.laps.length}개</p>${segs.map((x, i) => `<div class="goalrow"><span>${x.end ? '마지막' : `랩 ${i + 1}`}${x.q ? ` <small>~${esc(x.q)}번</small>` : ''}</span><div class="meter"><i style="width:${Math.round((x.d / mx) * 100)}%"></i></div><b>${fmt(x.d)}</b></div>`).join('')}</div>`;
  }
  const fx = [];
  if (isObj(rec.away) && rec.away.n) fx.push(`<p class="xwarn">화면 이탈 ${rec.away.n}번 · 모두 ${fmt(rec.away.sec)}</p><small>화면이 꺼졌거나 다른 화면을 본 시간을 합산한 값입니다. 실제 풀이를 멈춘 시간과는 다를 수 있습니다.</small>`);
  if (rec.events) fx.push(`<p>돌발 상황 ${rec.events}번</p>`);
  if (rec.reserve) { const left = Math.max(0, num(rec.limit) - num(rec.used)); fx.push(`<p>검토 ${rec.reserve}분 목표 · 남긴 시간 ${fmt(left)} ${left >= rec.reserve * 60 ? '<span class="pill up">지킴</span>' : '<span class="pill down">부족</span>'}</p>`); }
  if (fx.length) t += `<div class="xbox focusres"><p class="xh">집중 · 시간 관리</p>${fx.join('')}</div>`;
  if (Array.isArray(rec.cp) && rec.cp.length) t += `<div class="xbox cpres"><p class="xh">구간 목표 ${rec.cp.length}개 중 ${rec.cp.filter(c => c.ok).length}개 지킴</p><div class="pills">${rec.cp.map(c => `<span class="pill ${c.ok ? 'up' : 'down'}">${c.q}번 ${c.min}분 ${c.ok ? '통과' : '늦음'}</span>`).join('')}</div></div>`;
  return part === 'mark' ? h : part === 'time' ? t : h + t;
}
// 결과 화면의 접는 묶음 · 내용이 없으면 그리지 않아요
export const fold = (cls, title, note, body, open) => body ? `<details class="rfold ${cls}"${open ? ' open' : ''}><summary><b>${title}</b>${note ? `<small>${note}</small>` : ''}</summary><div class="rfoldb">${body}</div></details>` : '';
// 결과 화면 플러스 안내: 무료 사용자가 틀린 문항이 있고, 오늘 실전쌤 한도에 닿았거나 세 번째 시험부터. 닫으면 7일 동안 숨겨요
const PLUS_HIDE = 'resPlusHide', PLUS_HIDE_MS = 7 * 864e5;
function plusNudge(rec) {
  if (plusState() !== 'free' || !rec.wrong.length || Date.now() - (num(store.get(PLUS_HIDE, 0)) || 0) < PLUS_HIDE_MS) return '';
  const capped = capHits().today > 0 || !aiLeft(), n = recs().length;
  if (!capped && n < 3) return '';
  const why = capped ? `오늘 무료 실전쌤 ${AI_LIMIT}번을 모두 사용했습니다. 플러스는 하루 ${PLUS_AI}번까지 질문할 수 있습니다.` : `시험 기록이 ${n}번 쌓였습니다. 플러스는 실전쌤을 하루 ${PLUS_AI}번까지 사용해 오답을 그날 모두 정리할 수 있습니다.`;
  return `<div class="rplus" id="rplus"><b>틀린 ${rec.wrong.length}문항, 실전쌤 해설로 바로 정리</b><p>${why}</p><div class="rplusact"><button class="btn" data-go="plus" data-plusk="ai">${canTrial() ? '플러스 7일 무료로 보기' : '플러스 보기'}</button><button class="btn" id="rplusx">닫기</button></div></div>`;
}
const unitOf = id => { const n = store.get('notes', {}); return String((isObj(n) && isObj(n[id]) && n[id].unit) || ''); };
// 같은 과목에서 전에 적은 단원 (입력할 때 고를 수 있게)
const pastUnits = subject => [...new Set(wrongItems().filter(w => w.rec.subject === subject && w.unit).map(w => w.unit))].slice(0, 40);
let clearMemoStatusWatch=()=>{};
onNavigate(()=>clearMemoStatusWatch());
// 답안지 순서대로 맞은 문항은 동그라미, 틀린 문항은 빗금. 새로 채점했을 때만 한 번 그려져요(css/exam.css)
function markSheet(rec, fresh) {
  const n = Math.min(200, num(rec.total)), miss = new Set(rec.wrong.map(w => +w.q));
  if (!n) return '';
  const step = Math.min(40, 800 / n), nums = [...miss].sort((a, b) => a - b);
  return `<div class="marksheet${fresh ? ' play' : ''}" role="img" aria-label="${n}문항 중 ${num(rec.right)}문항 정답${nums.length ? `, 틀린 번호 ${esc(nums.join(', '))}` : ''}">${Array.from({ length: n }, (_, i) =>
    `<span class="${miss.has(i + 1) ? 'x' : 'o'}" style="--d:${Math.round(i * step)}ms" aria-hidden="true">${i + 1}<svg viewBox="0 0 36 36"><path pathLength="1" d="${miss.has(i + 1) ? 'M30 4 6 32' : 'M20 4C29 5 33 11 32 19S26 32 17 32 4 26 4 18 9 3 22 5'}"/></svg></span>`).join('')}</div>`;
}
export function resultView(rec, fresh = false) {
  clearMemoStatusWatch();
  const more = S.run && S.run.done.some(s => !s.saved), goal = goalsData().targets[rec.subject], same = recs().filter(r => r.subject === rec.subject);
  const tgt = targetMax(rec.subject, same, goal) === maxOf(rec) ? goal : null; // 만점이 다른 목표·지난 점수와는 견주지 않아요
  const again = !more && S.run && (S.run.mode === 'naesin' || S.run.cfg?.scope === 'one') ? S.run : null; // 한 과목·내신 시험만: 같은 설정으로 바로 다시
  const prev = previousExam(same, rec);
  const diff = prev ? Math.round((rec.score - prev.score) * 100) / 100 : null;
  app.innerHTML = head(`채점 결과 · ${esc(rec.subject)}`, 'records') + `
  <div class="card result">
    <p class="muted">${esc(rec.title)}</p>
    <div class="scorebig${String(rec.score).length > 4 ? ' long' : ''}${fresh ? ' play' : ''}"><strong>${rec.score}</strong><span>/ ${rec.max}점</span></div>
    <div class="pills">${diff !== null ? `<span class="pill ${diff >= 0 ? 'up' : 'down'}">지난번보다 ${diff >= 0 ? '+' : ''}${diff}점</span>` : ''}${tgt ? `<span class="pill">목표 ${tgt}점${rec.score >= tgt ? ' 달성' : `까지 ${Math.round((tgt - rec.score) * 100) / 100}점`}</span>` : ''}${gradeText(rec) ? `<span class="pill">${gradeText(rec)}</span>` : ''}</div>
    ${gradeDetail(rec).kind === 'absolute' ? '<p class="muted" id="absolute-grade-note">교육부 2028 공개 절대평가 기준으로 환산한 연습 등급입니다. 실제 시험의 정답·배점을 확인하세요.</p>' : ''}
    ${markSheet(rec, fresh)}
    ${(() => { const again = prev && prev.total === rec.total ? rec.wrong.filter(w => prev.wrong.some(p => +p.q === +w.q)).map(w => w.q) : []; return again.length ? `<p class="rerr"><b>지난번에도 틀린 번호 ${again.length}개</b> · ${again.join(', ')}번</p>` : ''; })()}
    <p class="rsum">${rec.right} / ${rec.total} 문항 맞음 · 걸린 시간 ${fmt(rec.used)}${rec.wrong.length ? ` · 틀린 ${rec.wrong.length}문항` : ''}</p>
    ${rec.wrong.length ? `<p class="muted">틀린 ${rec.wrong.length}문항을 오답노트에 담았습니다. ${addDays(rec.date, 1) > today() ? '첫 복습일은 내일입니다.' : '오늘 복습할 문항에 들어 있습니다.'}</p><div class="wrong">${rec.wrong.map(w => `<span><b>${w.q}</b>번 · 내 답 <i class="cn">${circ(w.a, shortRecord(rec, w.q, w.s))}</i> → 정답 <i class="cn">${circ(w.k, shortRecord(rec, w.q, w.s))}</i></span>`).join('')}</div>
    <details class="whyres"${rec.wrong.length <= 6 ? ' open' : ''}><summary>틀린 이유·단원 바로 적기 <small>기억날 때 적어 두면 오답노트와 약한 단원 분석에 반영됩니다</small></summary>${rec.wrong.map(w => `<div class="whyrow"><b>${w.q}번</b><div><div data-why="${esc(`${rec.id}:${w.q}`)}"></div><input class="whyunit" data-unit="${esc(`${rec.id}:${w.q}`)}" list="whyunits" maxlength="30" placeholder="단원 (예: 수열)" aria-label="${w.q}번 단원" value="${esc(unitOf(`${rec.id}:${w.q}`))}"></div></div>`).join('')}<datalist id="whyunits">${pastUnits(rec.subject).map(u => `<option value="${esc(u)}">`).join('')}</datalist></details>` : '<p class="perfect">만점</p>'}
    ${plusNudge(rec)}
    ${fold('rf-time', '시간 분석', [isObj(rec.qt) && '문항별 시간', rec.slow?.length && '오래 걸린 문항', rec.laps?.length && '랩', rec.pace && '구간별 시간', rec.away?.n && `이탈 ${rec.away.n}번`, rec.cp?.length && '구간 목표'].filter(Boolean).join(' · '), examExtras(rec, 'time') + qtView(rec) + `${rec.pace ? `<div class="pace"><b>구간별 걸린 시간 (마킹 기준 어림)</b>${rec.pace.map(p => `<div class="goalrow"><span>${p.s}~${p.e}번</span><div class="meter"><i style="width:${p.sec ? Math.min(100, (p.sec / Math.max(...rec.pace.map(x => x.sec || 0))) * 100) : 0}%"></i></div><b>${p.sec == null ? '-' : fmt(p.sec)}</b></div>`).join('')}</div>` : ''}`)}
    ${fold('rf-mark', '체크 · 옮겨 적기 점검', [Array.isArray(rec.flag) && rec.flag.length && `☆ ${rec.flag.length}개`, Array.isArray(rec.mis) && (rec.mis.length ? `옮겨 적기 실수 ${rec.mis.length}개` : '옮겨 적기 실수 없음')].filter(Boolean).join(' · '), examExtras(rec, 'mark'))}
    ${coachCard(rec)}
    <details class="rfold rf-cut"><summary><b>등급컷</b><small>${gradeOf(rec) ? `${gradeText(rec)} · 컷 고치기` : '컷을 입력하면 등급을 확인할 수 있습니다'}</small></summary><div class="rfoldb"><div id="cutbox"></div></div></details>
    <label class="rmemo">시험 기록 메모 <input id="rmemo" maxlength="120" placeholder="컨디션, 실수 원인 (예: 잠 부족 · 18번 계산 실수)" value="${esc(rec.memo || '')}"><small class="muted" id="rmemost" aria-live="polite">${rec.memo ? '저장됨' : '분석의 시험 기록에 함께 표시됩니다'}</small></label>
    <div class="airow center">${aiBtn('aireview', '실전쌤 시험 총평')}${rec.wrong.length ? aiBtn('aireflect', '실전쌤 복기 질문') : ''}</div><div class="aiout" id="revout" hidden></div><div class="aiout reflect" id="rflout" hidden></div>
    <div class="row"><button class="btn" id="sharecard">결과 카드 저장·공유</button>${rec.wrong.length ? `<button class="btn" data-go="notes" id="tonotes">이 시험 오답 정리</button>` : ''}${again ? '<button class="btn" id="again">같은 설정으로 다시</button>' : ''}<button class="btn pri" id="next">${more ? '다음 과목 채점' : '분석 보기'}</button></div>
  </div>`;
  if (fresh) roll($('.scorebig strong'), 80);
  $('#rplusx')?.addEventListener('click', () => { store.set(PLUS_HIDE, Date.now()); $('#rplus')?.remove(); });
  $('#tonotes')?.addEventListener('click', () => store.set('noteF', { st: 'open', s: '전체', u: '전체', r: rec.id })); // 방금 본 시험 오답만 펼쳐 보여요(복습일은 내일이라 '오늘 복습'엔 안 보여서)
  $('#again')?.addEventListener('click', async e => {
    if (!isCurrent()) {
      go('setup');
      toast('다른 탭에서 시작한 시험이 있습니다. 이어서 보거나 새로 시작하세요.');
      return;
    }
    if (await canStart(e.currentTarget)) startRun(again.mode, { ...again.cfg, omr: again.cfg.omr === 'transfer' ? 'digital' : again.cfg.omr });
  });
  $('#next').onclick = () => {
    if (!isCurrent()) return go('setup');
    if (hasNext(S.run)) return go('exam');
    if (more || S.run?.done.some(s => !s.saved)) { score(); focusGradeTitle(); window.scrollTo(0, 0); }
    else { S.run = null; store.set('recPick', rec.subject); go('records'); }
  }; // 분석은 방금 본 과목으로 열어요
  $('#sharecard').onclick = async e => { const b = e.currentTarget; b.disabled = true;
    let r = 'fail';
    try { r = await shareCard({ subject: rec.subject, title: rec.title, choice: rec.choice, score: rec.score, max: rec.max, right: rec.right, total: rec.total, used: rec.used, date: rec.date }); } catch {} finally { b.disabled = false; }
    if (r === 'saved') toast('결과 카드가 저장되었습니다.'); else if (r === 'shared') toast('결과 카드를 전송했습니다.'); else if (r === 'fail') toast('카드를 만들 수 없습니다.'); };
  {
    const m=$('#rmemo'),st=$('#rmemost'),current=accountGuard();
    let expected={memo:rec.memo||'',memoAt:num(rec.memoAt)};
    const save=()=>{
      if(!current()||!m.isConnected||!st.isConnected)return;
      const v=m.value.trim().slice(0,120),result=setMemo(rec.id,v,expected);
      let message;
      if(result.status==='missing')message='시험 기록이 삭제되었습니다. 입력한 메모를 복사해 보관해 주세요.';
      else if(result.status==='stale')message='다른 화면에서 메모가 바뀌었습니다. 현재 입력을 복사해 기록을 다시 확인해 주세요.';
      else{
        expected={memo:result.memo,memoAt:result.memoAt};rec.memo=result.memo;rec.memoAt=result.memoAt;
        message=result.status==='pending'?'기기 저장 대기 중 · 이 탭을 닫지 마세요.':v?'저장됨':'메모를 삭제했습니다';
      }
      if(st.textContent!==message)st.textContent=message;
    };
    // A 120-character note is small; save immediately, not in an account-
    // blind timer that can outlive the result view or a sign-in change.
    m.oninput=save;m.onchange=save;m.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();save();m.blur();}};
    const onSaved=()=>{if(current()&&m.isConnected&&st.textContent.startsWith('기기 저장 대기'))save();};
    globalThis.addEventListener('md-local-saved',onSaved);
    clearMemoStatusWatch=()=>{globalThis.removeEventListener('md-local-saved',onSaved);clearMemoStatusWatch=()=>{};};
  }
  $$('[data-why]', app).forEach(el => renderTagPicker(el, el.dataset.why));
  $$('[data-unit]', app).forEach(el => (el.onchange = () => setNote(el.dataset.unit, { unit: el.value.trim().slice(0, 30) })));
  renderCutEditor($('#cutbox'), rec, g => { setGrade(rec.id, g); rec.grade = g; resultView(rec); const d = $('.rf-cut'); if (d) { d.open = true; d.querySelector('summary')?.focus({ preventScroll: true }); } });
  bindCoach(rec);
  bindReflect($('#aireflect'), $('#rflout'), rec);
  const reviewOut = $('#revout');
  $('#aireview').onclick = async e => {
    const limit = num(rec.limit) || (S.run?.done.find(s => s.title === rec.subject)?.spec.min || 0) * 60;
    const j = await askAI('review', { subject: rec.subject, choice: rec.choice || '', score: rec.score, max: rec.max, right: rec.right, total: rec.total, used: fmt(rec.used), limit: limit ? fmt(limit) : '', edits: rec.edits || 0, wrong: rec.wrong.slice(0, 30).map(w => `${w.q}번(내 답 ${w.a}, 정답 ${w.k})`), prev: prev ? `${prev.score}/${prev.max}` : '', target: tgt || '', pace: (rec.pace || []).map(p => `${p.s}~${p.e}번 ${p.sec == null ? '-' : fmt(p.sec)}`) }, e.currentTarget);
    // 다음 과목·다른 결과 화면에 이전 시험의 늦은 총평을 잘못 띄우지 않습니다.
    if (j?.text && reviewOut?.isConnected) { reviewOut.hidden = false; reviewOut.innerHTML = rich(j.text); }
  };
}
