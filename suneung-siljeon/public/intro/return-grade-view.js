import { orderedItems, gradeReturn, parseReturnPaste } from './return-grade.js';

const mounted = new WeakMap();

function add(parent, tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

// 한 줄씩 옮겨 적을 때 원문 번호와 답의 위치를 나란히 보여 준다.
function entry(parent, numbers, seat) {
  const label = add(parent, 'label', '', seat ? 'rg-student' : 'rg-key');
  const title = add(label, 'span', '', 'rg-item');
  add(title, 'b', seat ? '배부 번호 ' + seat : '정답');
  const order = add(title, 'span', '원문 ', 'rg-order');
  numbers.forEach((n, index) => {
    if (index) order.append(', ');
    add(order, 'span', n);
  });
  const field = add(label, 'input');
  field.type = 'text';
  field.inputMode = 'numeric';
  field.enterKeyHint = 'next';
  field.autocomplete = 'off';
  field.spellcheck = false;
  field.setAttribute('aria-describedby', seat ? 'rg-answer-help' : 'rg-key-help');
  field.setAttribute('aria-errormessage', 'rf-error');
  if (seat) {
    field.dataset.seat = String(seat);
    if (numbers.length > 8) label.classList.add('rg-long');
  } else field.id = 'rg-key';
  return field;
}

export function mountReturnGrade(host, personal, { example, changed }) {
  mounted.get(host)?.();
  const items = orderedItems(personal);
  const root = document.createElement('div');
  const instructions = add(root, 'p', '원문 번호가 작은 순서대로 정답을 1~5로 이어 적으세요.');
  instructions.id = 'rg-key-help';
  const key = entry(root, items);
  const heading = add(root, 'div', '', 'rg-head');
  add(heading, 'b', '학생별 답안');
  const count = add(heading, 'span');
  const help = add(root, 'p', '각자 받은 문제 순서대로 적으세요. 답이 없으면 0, 아직 확인하지 않았다면 한 줄을 비워 두세요.');
  help.id = 'rg-answer-help';
  const list = add(root, 'div', '', 'rg-list');
  const inputs = new Map(personal.map(({ seat, numbers }) => [seat, entry(list, numbers, seat)]));
  const fields = [key, ...inputs.values()];
  fields.at(-1).enterKeyHint = 'done';
  if (example) {
    key.value = '121';
    if (example === 'clinic') {
      // 8·13번을 함께 틀린 세 명, 18번을 틀린 두 명, 모두 정답 한 명, 미확인 한 명.
      for (const [i, value] of ['21','21','21','2','2','2'].entries()) inputs.get(i + 1).value = value;
    } else {
      inputs.get(1).value = '12';
      inputs.get(2).value = '12';
    }
  }

  const bulk = add(root, 'details');
  bulk.id = 'rg-bulk';
  add(bulk, 'summary', '여러 명의 답안 붙여넣기');
  const guide = add(bulk, 'p', '한 줄에 한 명씩 배부 번호와 답안을 띄어 쓰세요. 붙여넣지 않은 학생의 답안은 그대로 남습니다.');
  guide.id = 'rg-paste-help';
  const paste = add(bulk, 'textarea');
  paste.id = 'rg-paste';
  paste.rows = 3;
  paste.autocomplete = 'off';
  paste.spellcheck = false;
  paste.setAttribute('aria-label', '배부 번호와 답안');
  paste.setAttribute('aria-describedby', 'rg-paste-help');
  paste.placeholder = '1    12\n2    1 2';
  const apply = add(bulk, 'button', '답안 반영');
  apply.id = 'rg-apply';
  apply.type = 'button';
  const state = add(root, 'p');
  state.id = 'rg-state';
  state.setAttribute('role', 'status');
  const current = () => root.parentNode === host;
  // 구분자가 있으면 빈칸과 답의 위치를 추측하지 않는다. 실제 채점은 gradeReturn에서만 한다.
  let mark;
  const events = new AbortController();
  function indicate({ target, type }) {
    mark?.classList.remove('rg-current');
    mark = null;
    if (type === 'focusout' || !fields.includes(target) || !/^[0-9０-９]*$/.test(target.value)) return;
    const order = target.closest('label').querySelector('.rg-order');
    mark = order.children[target.selectionStart];
    mark?.classList.add('rg-current');
  }
  for (const type of ['input', 'focusin', 'focusout', 'keyup', 'click', 'selectionchange']) {
    root.addEventListener(type, indicate, { signal:events.signal });
  }
  function refresh() {
    const total = fields.slice(1).filter(input => input.value.trim()).length;
    count.textContent = personal.length + '명 중 ' + total + '명 입력';
    apply.disabled = !paste.value;
  }
  function clearFeedback() {
    state.textContent = '';
    root.querySelector('[aria-invalid]')?.removeAttribute('aria-invalid');
  }
  function focusInvalid(field) {
    if (field === paste) bulk.open = true;
    field.setAttribute('aria-invalid', 'true');
    field.focus();
  }
  function notify() {
    if (!current()) return;
    clearFeedback();
    refresh();
    changed();
  }
  root.oninput = notify;
  root.onkeydown = event => {
    if (!current() || event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
    const index = fields.indexOf(event.target);
    if (index === -1) return;
    event.preventDefault();
    const next = fields[index + (event.shiftKey ? -1 : 1)];
    if (next) next.focus();
    else if (!event.shiftKey) event.target.blur();
  };
  root.onpaste = event => {
    if (!current() || !fields.includes(event.target)) return;
    // 한 줄 입력란은 줄바꿈을 없애므로 여러 행이 한 학생의 답으로 합쳐지지 않게 한다.
    const value = event.clipboardData?.getData('text/plain') || '';
    if (!/[\r\n]/.test(value.replace(/\r?\n$/, ''))) return;
    event.preventDefault();
    state.textContent = event.target === key ? '정답을 한 줄로 붙여넣어 주세요.' : '여러 줄은 아래 ‘여러 명의 답안 붙여넣기’에서 입력하세요.';
  };
  apply.onclick = () => {
    if (!current()) return;
    clearFeedback();
    let entries;
    try { entries = parseReturnPaste(personal, paste.value); }
    catch (error) {
      state.textContent = error.message;
      focusInvalid(paste);
      return;
    }
    const conflicts = entries.filter(({ seat, answer }) => {
      const previous = inputs.get(seat).value;
      return previous && previous !== answer;
    });
    if (conflicts.length && !confirm('이미 입력한 ' + conflicts.length + '명의 답안을 새 답안으로 바꿀까요?')) return;
    if (!current()) return;
    for (const { seat, answer } of entries) inputs.get(seat).value = answer;
    paste.value = '';
    notify();
    if (!current()) return;
    state.textContent = entries.length + '명의 답안을 반영했습니다.';
    bulk.open = false;
    bulk.querySelector('summary').focus();
  };
  function rows() {
    if (!current()) throw Error('배부표를 다시 열어 주세요.');
    clearFeedback();
    if (paste.value) {
      focusInvalid(paste);
      throw Error('붙여넣은 답안을 반영하거나 붙여넣기 칸을 비워 주세요.');
    }
    const entries = [...inputs].map(([seat, input]) => ({ seat, answer:input.value }));
    try { return gradeReturn(personal, key.value, entries); }
    catch (error) {
      focusInvalid(error.key ? key : inputs.get(error.seat) || fields[1]);
      throw error;
    }
  }
  function destroy() {
    if (mounted.get(host) !== destroy) return;
    mounted.delete(host);
    events.abort();
    mark = null;
    root.oninput = root.onkeydown = root.onpaste = apply.onclick = null;
    for (const input of fields) {
      input.value = '';
      delete input.dataset.seat;
      input.closest('label')?.replaceChildren();
    }
    paste.value = state.textContent = count.textContent = '';
    fields.length = 0;
    inputs.clear();
    personal = changed = null;
    root.replaceChildren();
    root.remove();
  }
  refresh();
  mounted.set(host, destroy);
  host.replaceChildren(root);
  return { rows, dirty:() => current() && (!!paste.value || fields.some(input => input.value)), destroy };
}
