// 예시 반의 3주차 8번만 바꾼다. 실제 학원 명단, 사진, 계정 저장소와 연결하지 않는다.
import { $, CIRCLED, esc } from '../core/util.js';
import { grade } from '../lib/academy.js';
import { previewGrades } from '../domain/academy-impact.js';

const question = 8;
const answerOf = x => x.answers[question - 1];
function corrected(x, answer) {
  const answers = x.answers.slice();
  answers[question - 1] = answer;
  return { ...x, answers };
}

// 사진에서 확인한 학생의 답을 먼저 반영하고, 원래 예시 답안은 건드리지 않는다.
// 응시 기록이 없는 학생을 빈 답안으로 만들어 채점하지 않는다.
export function demoGrades(data, photos, answer) {
  if (!photos && !answer) return data;
  const [latest, ...earlier] = data.exams;
  const exam = answer ? corrected(latest, answer) : latest;
  const results = { ...data.results[latest.id], ...photos };
  for (const [id, row] of Object.entries(results)) {
    results[id] = { ...row, ...grade(exam, row.answers) };
  }
  return { ...data, exams:[exam, ...earlier], results:{ ...data.results, [latest.id]:results } };
}

function openRetest(root) {
  const draft = $('#acrd', root);
  if (!draft) return;
  const source = $('#acrd-source', draft);
  const focus = () => {
    if (!draft.isConnected || !draft.open) return;
    // 직접 누른 뒤에만 3주차로 돌아간다. 문항 선택이나 인쇄는 선생님에게 맡긴다.
    if (source && source.selectedIndex !== 0) {
      source.selectedIndex = 0;
      source.dispatchEvent(new Event('change', { bubbles:true }));
    }
    const item = $('#acrd-list input[value="' + question + '"]', draft);
    const target = item || source || $('summary', draft);
    target.focus({ preventScroll:true });
    target.scrollIntoView({ block:'center' });
  };
  if (draft.open) focus();
  else {
    draft.addEventListener('toggle', focus, { once:true });
    draft.open = true;
  }
}

export function mountDemoKey({ root, original, data, size, open, previous, apply }) {
  const exam = data.exams[0], rows = Object.values(data.results[exam.id]);
  const first = answerOf(original), current = answerOf(exam);
  const card = document.createElement('details');
  card.id = 'acdemo-key';
  card.className = 'card';
  card.innerHTML = `<summary>3주차 정답표${current !== first ? ' · 8번 ' + CIRCLED[current] + ' 적용' : ' 수정하기'}</summary>
    <p class="muted small">예시 답안 ${rows.length}장 · 기록이 없는 ${size - rows.length}명 제외</p>
    <fieldset>
      <legend>8번 정답 <span>${esc(exam.tags[question - 1])} · ${exam.points[question - 1]}점</span></legend>
      <div class="acdemo-choices">${Array.from({ length:exam.choices }, (_, i) => i + 1).map(n =>
        `<label><input type="radio" name="demo-key" value="${n}" ${current === n ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
    </fieldset>
    <div id="acdemo-impact" role="status" aria-atomic="true"></div>
    <div class="acdemo-actions">
      <button type="button" class="btn pri" id="acdemo-apply">다시 채점하기</button>
      <button type="button" class="btn pri" id="acdemo-retake">3주차 재시험 확인</button>
      <button type="button" class="link" id="acdemo-reset">원래 정답으로</button>
    </div>
    <p class="muted small">학생이 고른 답은 그대로 두고 정답만 바꿉니다. 예시 반을 나가면 처음 상태로 돌아갑니다.</p>`;
  const impactBox = $('#acdemo-impact', card), save = $('#acdemo-apply', card);
  const reset = $('#acdemo-reset', card), retake = $('#acdemo-retake', card);
  const selected = () => Number($('input:checked', card)?.value);
  const valid = key => Number.isInteger(key) && key >= 1 && key <= exam.choices;
  const render = () => {
    const value = selected(), pending = value !== current;
    save.hidden = !pending && previous != null;
    save.disabled = !pending || !valid(value);
    reset.hidden = !pending && current === first;
    retake.hidden = pending || previous == null;
    if (!valid(value)) { impactBox.textContent = '정답을 다시 골라 주세요.'; return; }
    // 여러 번 고쳐도 적용 직전 미리보기와 같은 두 정답을 비교한다.
    const before = pending ? current : previous;
    if (before == null) {
      const oldWrong = rows.filter(r => r.wrong.includes(question)).length;
      impactBox.innerHTML = `<b>현재 정답 ${CIRCLED[first]} · 오답 ${oldWrong}명</b><p>②를 골라 점수가 어떻게 달라지는지 확인해 보세요.</p>`;
    } else {
      const { changes, up, down, count } = previewGrades(corrected(exam, before), corrected(exam, value), rows);
      const oldWrong = count - changes[0].from, newWrong = count - changes[0].to;
      impactBox.innerHTML = `<b>${pending ? '변경 전후 미리보기' : '다시 채점한 결과'} · ${CIRCLED[before]} → ${CIRCLED[value]}</b>
        <p>오답 ${oldWrong}명 → ${newWrong}명</p><p>점수 상승 ${up}명 · 하락 ${down}명 · 그대로 ${rows.length - up - down}명</p>`;
    }
  };
  card.onchange = render;
  save.onclick = () => {
    const value = selected();
    if (card.isConnected && valid(value) && value !== current) apply(value === first ? null : value, current);
  };
  reset.onclick = () => {
    if (!card.isConnected) return;
    if (current !== first) return apply(null);
    $('input[value="' + first + '"]', card).checked = true;
    render();
    $('input:checked', card).focus();
  };
  retake.onclick = () => {
    if (card.isConnected && selected() === current && previous != null) openRetest(root);
  };
  render();
  if (open) {
    root.prepend(card);
    card.open = true;
    $('input:checked', card).focus({ preventScroll:true });
  } else $('#acbk', root).after(card);
}
