// 반 성적표의 "다음 수업 계획" 카드. 문항 순서·시간·숙제는 domain/academy-lesson.js가 숫자로 정하고, AI는 짚을 말만 보태요.
// academy-crowd.js가 성적표 화면에 붙여요
import { icon, toast, printElementOnly, printInProgress } from '../core/ui.js';
import { $, app, CIRCLED, esc } from '../core/util.js';
import { askAI } from '../services/ai.js';
import { EASY, LESSON_MINS, lessonPayload, lessonPlan, lessonText, qList, withMemo } from '../domain/academy-lesson.js';

let mins = 50; // 고른 수업 시간. 이 화면을 여는 동안만 기억해요
const tableHtml = P => `${P.open ? `<p>${esc(P.open)}</p>` : ''}
  <table class="actable aclest"><thead><tr><th>순서</th><th>문항</th><th>정답률</th><th>많이 고른 오답</th><th>시간</th><th>짚을 점</th></tr></thead><tbody>
  ${P.items.map((o, i) => `<tr><td>${i + 1}</td><td><b>${o.q}번</b>${o.type ? `<br><small class="muted">${esc(o.type)}</small>` : ''}</td><td>${o.rate}%</td><td>${o.pick ? `${CIRCLED[o.pick] || o.pick} <small class="muted">${o.share}%</small>` : '-'}</td><td>${o.min}분</td><td>${esc(o.say)}</td></tr>`).join('')}
  <tr><td></td><td colspan="3">마무리와 질문</td><td>${P.close}분</td><td></td></tr></tbody></table>`;
const restHtml = P => `<ul class="accrowd">${[
  P.home.length && `<b>숙제로 넘길 문항</b> ${qList(P.home)}${P.homeSay ? `<br><small class="muted">${esc(P.homeSay)}</small>` : ''}`,
  P.solo.length && `<b>틀린 학생만 볼 문항</b> ${qList(P.solo)} <small class="muted">정답률 ${EASY}% 이상</small>`,
  P.check.length && `<b>수업 전에 정답을 확인할 문항</b> ${qList(P.check)}`,
].filter(Boolean).map(t => `<li>${t}</li>`).join('')}</ul>`;
const bodyHtml = P => (P.items.length ? tableHtml(P) : `<p class="muted">정답률 ${EASY}% 미만인 문항이 없습니다. 틀린 학생만 따로 확인하면 됩니다.</p>`) + restHtml(P)
  + (P.ai ? '<p class="muted small">짚을 점은 AI가 문항 유형과 정답률만 보고 쓴 메모입니다. 수업 전에 확인해 주세요.</p>' : '');

export function lessonHtml(x, S) {
  if (!S?.got?.length || !(x.answers || []).some(v => +v)) return '';
  const P = lessonPlan(x, S, mins);
  return `<div class="card" id="acles"><div class="ch"><h3>다음 수업 계획</h3><select id="aclesm" aria-label="수업 시간">${LESSON_MINS.map(m => `<option value="${m}" ${m === mins ? 'selected' : ''}>${m}분</option>`).join('')}</select></div>
    <p class="muted small">정답률이 낮은 문항부터 넣고 같은 유형은 이어서 배치했습니다.${P.n < 5 ? ` 응시가 ${P.n}명이라 정답률은 참고만 하세요.` : ''}</p>
    <div id="aclesb">${bodyHtml(P)}</div>
    <div class="row"><button class="btn" id="aclesai" ${P.items.length ? '' : 'hidden'}>${icon('spark')} AI 메모 추가</button><button class="btn" id="aclescp">복사</button><button class="btn" id="aclespr">${icon('print')} 인쇄</button></div></div>`;
}

export function wireLesson(ctx, x, S) {
  const card = $('#acles'); if (!card) return;
  let P = lessonPlan(x, S, mins);
  const paint = () => { $('#aclesb', card).innerHTML = bodyHtml(P); $('#aclesai', card).hidden = !P.items.length || !!P.ai; };
  $('#aclesm', card).onchange = e => { mins = +e.target.value; P = lessonPlan(x, S, mins); paint(); };
  $('#aclesai', card).onclick = async e => {
    const at = P, j = await askAI('lesson', lessonPayload(P, x, ctx.cls?.grade || ''), e.currentTarget);
    if (!j?.items?.length || !card.isConnected || at !== P) return; // 기다리는 동안 화면을 옮겼거나 수업 시간을 바꿨으면 붙이지 않아요
    P = withMemo(P, j); paint();
  };
  $('#aclescp', card).onclick = async () => { try { await navigator.clipboard.writeText(lessonText(P, x.title)); toast('수업 계획을 복사했습니다.'); } catch { toast('복사하지 못했습니다.'); } };
  $('#aclespr', card).onclick = () => {
    if (printInProgress()) return toast('인쇄 미리보기를 닫은 뒤 다시 시도해 주세요.');
    const d = document.createElement('div');
    d.className = 'card acone';
    d.innerHTML = `<div class="aconeh"><div><small>${esc([ctx.org?.name, ctx.cls?.name].filter(Boolean).join(' · '))}</small><h2>다음 수업 계획 (${P.min}분)</h2><p>${esc(x.title)}, 응시 ${P.n}명</p></div></div>${bodyHtml(P)}`;
    app.append(d); if (!printElementOnly(d, 'acprinting', 'acpr', 50, () => d.remove())) d.remove();
  };
}
