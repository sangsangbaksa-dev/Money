import { $, $$ } from '../core/util.js';
import { toast } from '../core/ui.js';
import { cardTextError } from '../domain/cardedit.js';

const composing = new WeakSet();

// 하단 메뉴 위의 오프라인 표시(26px)와 내용 사이에 10px 여백을 둡니다.
export function cardBottom() {
  const nav = $('#tabs')?.getBoundingClientRect().top;
  return (nav || innerHeight) - (nav && document.body.classList.contains('offline') ? 36 : 10);
}

export const fields = form => Object.fromEntries($$('textarea,select', form).map(el => [el.name, el.value]));

export function fillDraft(form, draft) {
  if (!form || !draft) return;
  for (const el of $$('textarea,select', form)) {
    // 다른 기기에서 덱이 삭제된 경우 기본 덱으로 바뀐 채 저장되지 않도록 합니다.
    if (el.name === 'deck' && ![...el.options].some(o => o.value === draft.deck)) {
      const option = new Option('덱 다시 선택', draft.deck); option.disabled = true; el.add(option);
    }
    el.value = draft[el.name];
  }
}

function note(field, message) {
  const id = (field.form.id || 'fcedit') + '-' + field.name + '-error';
  let hint = document.getElementById(id);
  if (!message) {
    hint?.remove();
    field.removeAttribute('aria-invalid'); field.removeAttribute('aria-describedby');
    return;
  }
  if (!hint) {
    hint = document.createElement('small');
    hint.id = id; hint.className = 'fcfield-error'; hint.setAttribute('role', 'alert');
    (field.closest('label') || field).after(hint);
    field.setAttribute('aria-invalid', 'true'); field.setAttribute('aria-describedby', id);
  }
  if (hint.textContent !== message) hint.textContent = message;
  return hint;
}

export function bindCardForm(form, initial = null) {
  for (const field of $$('textarea', form)) {
    const check = () => {
      // 반대쪽이 아직 비었더라도 지금 쓰는 면의 길이는 알려 줍니다.
      const values = fields(form), before = { ...values, [field.name]: initial?.[field.name] };
      const issue = field.value.trim() && cardTextError(values, before);
      note(field, issue?.error);
    };
    field.addEventListener('compositionstart', () => composing.add(form));
    field.addEventListener('compositionend', () => { composing.delete(form); check(); });
    field.oninput = event => { if (!event.isComposing && !composing.has(form)) check(); };
    check();
  }
}

export function cardFormError(form, issue) {
  if (!issue.field) return toast(issue.error);
  const field = form.elements[issue.field];
  const hint = note(field, issue.error);
  field.focus({ preventScroll: true });
  const top = field.getBoundingClientRect().top, limit = cardBottom();
  const bottom = hint.getBoundingClientRect().bottom;
  if (top < 10 || bottom > limit) {
    window.scrollBy({ top: top - Math.max(10, (limit - (bottom - top)) / 2), behavior: 'instant' });
  }
}

export function readCardForm(form) {
  if (composing.has(form)) return;
  const values = fields(form);
  // 편집은 최신 저장본과 대조한 뒤 applyCardEdit에서 변경한 면만 검사합니다.
  const issue = form.id === 'fcadd' && cardTextError(values);
  if (issue) return cardFormError(form, issue);
  return values;
}
