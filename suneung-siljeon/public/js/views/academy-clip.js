// 편집기에 필요한 정보는 원문 문항 번호와 배부 번호뿐입니다. 이름 대조는 교사용 화면에서 끝냅니다.
import { icon, printInProgress } from '../core/ui.js';
import { esc } from '../core/util.js';
import { nameLabels } from '../domain/academy.js';
import { wireAcademyReturn } from './academy-return.js';

let session = 0;
for (const event of ['md-user', 'md-wipe']) globalThis.addEventListener?.(event, () => {
  session++;
  document.getElementById('acrd')?.remove();
});

function distribution(note, { personal, correct, missing, invalid }, st, live) {
  const root = document.createElement('div');
  root.id = 'acrd-personal';
  const excluded = [correct && `선택 문항 모두 정답 ${correct}명`, missing && `미제출 ${missing}명`,
    invalid && `명단·답안 확인 필요 ${invalid}명`].filter(Boolean);
  const explanation = personal.length
    ? '각자 틀린 문제만 인쇄할 수 있습니다. 채점할 때는 공통 재시험지를 쓰세요.'
    : '개인 복습지를 받을 학생이 없습니다. 반 공통 재시험지는 만들 수 있습니다.';
  root.innerHTML = (personal.length ? `<button type="button" id="acrd-distribute" aria-controls="acrd-seats" aria-expanded="false">
    <span>개인 복습지 ${personal.length}명</span><span>배부 번호 대조 ${icon('arrow')}</span></button>` : '') +
    `<p>${explanation}</p>` + (excluded.length ? `<p class="muted">제외 · ${excluded.join(' · ')}</p>` : '');
  note.after(root);
  if (!personal.length) return;
  const toggle = root.firstElementChild, seats = document.createElement('div');
  seats.id = 'acrd-seats';
  root.append(seats);
  const file = wireAcademyReturn({ host: root, prefix: 'acrd', current: live });
  file.update(personal);
  const fold = () => {
    toggle.setAttribute('aria-expanded', 'false');
    seats.replaceChildren();
  };
  toggle.onclick = () => {
    if (seats.childElementCount || !live()) return fold();
    const first = st[personal[0].seat - 1];
    const labels = nameLabels(st.filter(s => s?.id && s.org_id === first.org_id && s.class_id === first.class_id), true);
    seats.innerHTML = `<p class="muted">배부 번호는 명단 순서입니다. 이름은 인쇄되지 않습니다.</p>
      <ul aria-label="개인 복습지 배부 명단">${personal.map(({ seat, numbers }) => `<li>
        <span>배부 ${seat}번</span><b>${esc(labels[st[seat - 1].id])}</b><span>원문 ${numbers.join(', ')}번</span>
      </li>`).join('')}</ul>`;
    toggle.setAttribute('aria-expanded', 'true');
  };
  return () => { fold(); file.fold(); };
}

export function wireAcademyClip(anchor, numbers, current, review, st) {
  const note = anchor.nextElementSibling;
  if (!numbers.length || numbers.length > 100 ||
    !numbers.every((q, i) => Number.isInteger(q) && q > (numbers[i - 1] || 0) && q <= 100)) return;
  if (numbers.length > 25) {
    note.textContent = '학생용 번호표는 그대로 인쇄할 수 있습니다. PDF로 재시험지를 만들려면 25문항 이내로 골라 주세요.';
    return;
  }
  const actions = document.createElement('div'), epoch = session;
  actions.className = 'acrd-print-actions';
  actions.innerHTML = `<button type="button" class="btn" id="acrd-clip" aria-haspopup="dialog" aria-describedby="acrd-clip-note">
    ${icon('notes')} PDF로 재시험지 만들기</button>`;
  const button = actions.firstElementChild;
  anchor.before(actions);
  actions.prepend(anchor);
  note.id = 'acrd-clip-note';
  note.setAttribute('aria-live', 'polite');
  const hint = '문제도 인쇄하려면 시험지 PDF에서 문항 범위를 선택하세요.';
  const waiting = 'PDF 편집기를 여는 중입니다.';
  note.textContent = hint;
  let run = 0, loading = false, close;
  const live = () => epoch === session && button.isConnected && !anchor.disabled && current();
  const fold = review && distribution(note, review, st, () => !loading && live());
  function cancel() {
    fold?.();
    run++;
    loading = false;
    button.disabled = anchor.disabled;
    button.removeAttribute('aria-busy');
    if (note.textContent === waiting) note.textContent = hint;
    const previous = close;
    close = null;
    try { previous?.(); } catch { /* 편집기 정리가 실패해도 초안과 번호표는 계속 사용합니다. */ }
  }
  button.onclick = async () => {
    if (loading || !live() || printInProgress() || document.querySelector('#clip-sheet[open]')) return;
    cancel();
    const attempt = run;
    const valid = () => attempt === run && live();
    loading = true;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    note.textContent = waiting;
    try {
      const { openClipSheet } = await import('../lib/clip-sheet.js');
      if (!valid() || printInProgress()) return;
      button.disabled = false;
      button.focus({ preventScroll: true });
      const options = { mode: 'class', questions: numbers.map(number => ({ number })), current: valid };
      if (review?.personal.length)
        options.personal = review.personal.map(({ seat, numbers }) => ({ seat, numbers: [...numbers] }));
      close = openClipSheet(options);
    } catch {
      if (valid()) note.textContent = 'PDF 편집기를 열지 못했습니다. 다시 시도하거나 학생용 번호표를 인쇄해 주세요.';
    } finally {
      if (attempt === run) {
        loading = false;
        button.disabled = anchor.disabled;
        button.removeAttribute('aria-busy');
        if (note.textContent === waiting) note.textContent = hint;
      }
    }
  };
  return cancel;
}
