import { $, $$, circ, esc } from '../core/util.js';
import { normAns, sameAns, validMark } from '../lib/exam-record.js';

// 답안 검토와 채점에서 빈칸·중복·단답형을 같은 기준으로 읽습니다.
export function shortVal(sess, q) {
  let s = '';
  for (let k = 0; k < 3; k++) { const m = sess.marks[`${q}_${k}`] || []; if (m.length > 1) return '중복'; if (m.length) { if (!Number.isInteger(m[0]) || m[0] < 0 || m[0] > 9) return '오류'; s += m[0]; } else if (s) return '오류'; }
  return s === '' ? null : String(+s);
}
export function myAnswer(sess, q) {
  if ((sess.spec.short || []).includes(q)) return shortVal(sess, q);
  const m = sess.marks[q] || [];
  if (m.length !== 1) return m.length ? '중복' : null;
  const n = m[0]; return Number.isInteger(n) && n >= 1 && n <= (sess.spec.nch?.[q] === 4 ? 4 : 5) ? String(n) : '오류';
}

export function inspectSheet(sess) {
  return Array.from({ length: sess.spec.q }, (_, i) => {
    const q = i + 1, short = !!sess.spec.short?.includes(q);
    const answer = myAnswer(sess, q), paper = sess.tr && normAns(sess.strip?.[q]);
    const issue = answer == null ? '빈칸' : ['오류', '중복'].includes(answer) ? answer : '';
    // 시험지에만 답이 있으면 기존 빈칸 안내에서 처리합니다. 정답표는 참조하지 않습니다.
    const different = !issue && !!paper && validMark(paper, sess.spec, q) && !sameAns(paper, answer);
    return { q, short, answer, paper, issue, different };
  });
}

export function differences(rows) {
  const list = rows.filter(r => r.different);
  if (!list.length) return '';
  return `<div class="pre comparisons"><p>시험지와 다른 답 <b>${list.length}개</b></p>
    <div class="prej">${list.map(({ q, paper, answer, short }) => `<button type="button" class="prejb" data-j="${q}">${q}번 · 시험지 ${circ(paper, short)} → OMR ${circ(answer, short)}</button>`).join('')}</div></div>`;
}

// 검토 창은 답란으로 이동만 합니다. 제출은 시험 화면에서만 할 수 있습니다.
export function reviewSheet(sess, trigger, jump) {
  const rows = inspectSheet(sess), n = rows.length;
  const blank = rows.filter(r => !r.answer).length, invalid = rows.filter(r => r.answer && r.issue).length;
  const pending = rows.filter(r => r.issue || r.different).length;
  const d = document.createElement('div');
  d.className = 'dlg';
  d.innerHTML = `<div class="dlgbox sheet-review" role="dialog" aria-modal="true" aria-labelledby="review-title" aria-describedby="review-note">
    <div class="review-head"><h3 id="review-title">답안 검토</h3><button class="btn" type="button" data-close>닫기</button></div>
    <p id="review-note">문항을 누르면 답란으로 이동합니다. 검토 중에도 시험 시간은 계속 흐릅니다.</p>
    <div class="review-count"><b>마킹 ${n - blank - invalid} / ${n}</b><span>빈칸 ${blank}</span>${invalid ? `<span>오류 ${invalid}</span>` : ''}</div>
    <progress value="${n - blank - invalid}" max="${n}" aria-label="마킹한 문항"></progress>
    ${pending && pending < n ? `<button type="button" class="review-filter" aria-pressed="false">확인할 문항만 보기 · ${pending}개</button>` : ''}
    <div class="review-grid">${rows.map(({ q, answer, short, issue, different, paper }) => {
      const label = issue || circ(answer, short);
      return `<button type="button" data-j="${q}" class="${issue ? 'missing' : different ? 'different' : 'marked'}"
        aria-label="${q}번, ${issue || '답 ' + esc(answer)}${different ? ', 시험지 답 ' + esc(paper) : ''}">
        <span>${q}번</span><b>${label}</b>${different ? `<small>시험지 ${circ(paper, short)}</small>` : ''}</button>`;
    }).join('')}</div></div>`;
  const filter = $('.review-filter', d);
  if (filter) filter.onclick = () => {
    const only = filter.getAttribute('aria-pressed') !== 'true';
    filter.setAttribute('aria-pressed', String(only));
    $$('.marked', d).forEach(b => { b.hidden = only; });
    $('.review-grid', d).scrollTop = 0;
  };
  const previous = document.activeElement === document.body ? trigger : document.activeElement;
  d.cancel = () => previous?.focus({ preventScroll: true });
  d.onclick = e => {
    const b = e.target.closest('[data-j]');
    if (b) { d.remove(); jump(+b.dataset.j); }
    else if (e.target.closest('[data-close]')) { d.remove(); d.cancel(); }
  };
  document.body.append(d);
  $('[data-close]', d).focus({ preventScroll: true });
}
