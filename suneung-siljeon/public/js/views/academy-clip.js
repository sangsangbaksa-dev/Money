// 선택한 번호만 넘깁니다. 학원의 시험, 정답과 학생 자료는 PDF 편집기에서 필요하지 않습니다.
import { icon, printInProgress } from '../core/ui.js';

let session = 0;
for (const event of ['md-user', 'md-wipe']) globalThis.addEventListener?.(event, () => { session++; });

export function wireAcademyClip(anchor, numbers, current) {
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
  const hint = '번호표에는 문항 번호만 나옵니다. 문제도 인쇄하려면 시험지 PDF에서 해당 부분을 잘라 주세요.';
  const waiting = 'PDF 편집기를 여는 중입니다.';
  note.textContent = hint;
  let run = 0, loading = false, close;
  const live = () => epoch === session && button.isConnected && !anchor.disabled && current();
  function cancel() {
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
      close = openClipSheet({ mode: 'class', questions: numbers.map(number => ({ number })), current: valid });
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
