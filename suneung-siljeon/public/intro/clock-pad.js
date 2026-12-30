// 적용할 때까지 원래 입력과 채점 결과는 그대로 두고 번호별 사본만 편집한다.
function add(parent, tag, id, text) {
  const el = document.createElement(tag);
  if (id) el.id = 'cp-' + id;
  if (tag === 'button') el.type = 'button';
  if (text) el.textContent = text;
  parent.append(el);
  return el;
}

export function openAnswerPad({ spec, field, answers, numbers, current, apply, trigger }) {
  if (!current() || document.getElementById('cp-dialog')) return () => {};
  const mine = field === 'mine', short = new Set(spec.short || []);
  const order = numbers === undefined ? Array.from({ length:spec.q }, (_, i) => i+1) : numbers.slice();
  const original = answers.slice(), draft = original.slice(), count = order.length, size = 15;
  const valid = (value, n) => typeof value === 'string' && ((mine && value === '') ||
    (short.has(n) ? /^(0|[1-9]\d{0,2})$/ : /^[1-5]$/).test(value));
  if ((!mine && field !== 'key') || !Array.isArray(order) || !Array.isArray(answers) ||
      !count || count !== original.length || new Set(order).size !== count ||
      [...order].some((n,i) => !Number.isInteger(n) || n < 1 || n > spec.q ||
        (draft[i] !== null && !valid(draft[i],n)))) throw new Error('답안과 문항 번호를 확인하세요.');

  const dialog = add(document.body, 'dialog', 'dialog');
  dialog.setAttribute('aria-labelledby','cp-title');
  dialog.setAttribute('aria-describedby','cp-progress');
  const head = add(dialog, 'div', 'head');
  const info = add(head, 'div');
  add(info, 'h2', 'title', spec.name + (mine ? ' 내 답안' : ' 정답표'));
  const progress = add(info, 'p', 'progress');
  const close = add(head, 'button', 'close', '닫기');
  const pages = add(dialog, 'div', 'pages');
  pages.hidden = count <= size;
  pages.setAttribute('role','group');
  pages.setAttribute('aria-label','문항 구간');
  const grid = add(dialog, 'div', 'numbers');
  grid.setAttribute('role','group');
  grid.setAttribute('aria-label','문항별 입력 내용');
  for (const columns of [2,3,5]) grid.style.setProperty('--cp-rows-' + columns,String(Math.ceil(Math.min(count,size) / columns)));
  const line = add(dialog, 'div', 'line');
  const question = add(line, 'strong', 'question');
  question.setAttribute('aria-live','polite');
  question.setAttribute('aria-atomic','true');
  const status = add(line, 'p', 'status');
  status.setAttribute('role','status');
  const entry = add(dialog, 'div', 'entry');
  const choices = add(entry, 'div', 'choices');
  choices.setAttribute('role','group');
  choices.setAttribute('aria-labelledby','cp-question');
  const numeric = add(entry, 'div', 'numeric');
  const input = add(numeric, 'input', 'short');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.autocomplete = 'off';
  input.placeholder = '0~999';
  input.setAttribute('aria-labelledby','cp-question');
  input.setAttribute('aria-describedby','cp-status');
  const enter = add(numeric, 'button', 'enter', '확정');
  const actions = add(dialog, 'div', 'actions');
  const blank = mine ? add(actions, 'button', 'blank', '빈칸') : null;
  const submit = add(actions, 'button', 'apply', mine ? '답안 적용' : '정답표 적용');

  let disposed = false, watch, active = Math.max(0, draft.indexOf(null));
  const isShort = () => short.has(order[active]);
  const pending = () => isShort() && input.value !== (draft[active] ?? '');
  const complete = () => !pending() && !draft.includes(null);
  function dispose() {
    if (disposed) return;
    disposed = true;
    clearInterval(watch);
    for (const event of events) window.removeEventListener(event, dispose);
    dialog.close();
    dialog.remove();
    input.value = '';
    if (trigger?.isConnected) trigger.focus({ preventScroll:true });
  }
  function live() {
    if (disposed) return false;
    if (dialog.open && dialog.isConnected && current()) return true;
    dispose();
    return false;
  }
  function cancel() {
    if (!live()) return;
    const changed = pending() || draft.some((value,i) => original[i] !== value);
    if (!changed || window.confirm('바꾼 답을 적용하지 않고 닫을까요?')) dispose();
  }
  function tell(message, error = false) {
    status.textContent = message;
    status.classList.toggle('error', error);
  }
  function draw() {
    const number = order[active], page = Math.floor(active / size), typed = isShort();
    const done = draft.filter(value => value !== null).length;
    progress.textContent = done + ' / ' + count + ' 입력' +
      (mine ? ' · 빈칸 ' + draft.filter(value => value === '').length : '');
    for (const [i, button] of tabs.entries()) button.setAttribute('aria-pressed',String(page === i));
    for (const [i, button] of cells.entries()) {
      button.hidden = Math.floor(i / size) !== page;
      if (i === active) button.setAttribute('aria-current','true');
      else button.removeAttribute('aria-current');
      button.tabIndex = i === active ? 0 : -1;
      const value = draft[i], answer = value === '' ? '빈칸' : value;
      button.lastChild.textContent = answer ?? '·';
      button.classList.toggle('empty', value === null);
      button.classList.toggle('blank', value === '');
      button.setAttribute('aria-label', order[i] + '번, ' + (answer ?? '미입력'));
    }
    question.textContent = number + '번 ' + (typed ? '단답형' : '객관식');
    numeric.hidden = !typed;
    choices.hidden = typed;
    input.value = typed ? draft[active] ?? '' : '';
    input.removeAttribute('aria-invalid');
    for (const button of choices.children) button.setAttribute('aria-pressed',String(draft[active] === button.value));
    blank?.setAttribute('aria-pressed',String(draft[active] === ''));
    submit.disabled = !complete();
    tell('');
  }

  function focusShort() {
    input.focus({ preventScroll:true });
    input.select();
  }
  function move(index) {
    if (!live()) return;
    if (pending()) {
      tell('확정해 주세요.', true);
      focusShort();
      return;
    }
    active = index;
    draw();
    if (isShort()) focusShort();
    else cells[active].focus({ preventScroll:true });
  }
  function save(value) {
    if (!live() || !valid(value,order[active])) return;
    // 구간을 넘기면 이전 번호가 숨겨지면서 브라우저가 초점을 잃는다.
    const moveFocus = isShort() || document.activeElement === cells[active];
    draft[active] = value;
    for (let step = 1; step < count; step++) {
      const next = (active + step) % count;
      if (draft[next] === null) { active = next; break; }
    }
    draw();
    if (isShort()) focusShort();
    else if (moveFocus) cells[active].focus({ preventScroll:true });
    if (complete()) tell('입력 완료');
  }
  const tabs = Array.from({length:Math.ceil(count / size)}, (_,i) => {
    const start = i * size, end = Math.min(start + size,count);
    const text = order[start] + (end === start + 1 ? '' : '~' + order[end-1]);
    const button = add(pages, 'button', null, text);
    button.value = String(i+1);
    button.onclick = () => {
      const first = draft.indexOf(null,start);
      move(first >= start && first < end ? first : start);
    };
    return button;
  });
  const cells = order.map((n,i) => {
    const button = add(grid, 'button');
    button.value = String(n);
    add(button, 'span', null, n + '번');
    add(button, 'b');
    button.onclick = () => move(i);
    return button;
  });
  for (let i = 1; i <= 5; i++) {
    const button = add(choices, 'button', null, String(i));
    button.value = String(i);
    button.onclick = () => { if (!isShort()) save(button.value); };
  }
  if (blank) blank.onclick = () => save('');
  function check() {
    const good = /^\d{1,3}$/.test(input.value);
    input.setAttribute('aria-invalid',String(!good));
    tell(good ? '확정해 주세요.' : '0~999만 입력', !good);
    submit.disabled = !complete();
    return good;
  }
  input.oninput = () => { if (live()) check(); };
  enter.onclick = () => {
    if (!live() || !isShort()) return;
    if (check()) save(String(Number(input.value)));
    else focusShort();
  };
  dialog.onkeydown = event => {
    const key = event.key;
    if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (event.target === input) {
      if (key === 'Enter') { event.preventDefault(); if (!event.repeat) enter.click(); }
      return;
    }
    if (!isShort() && /^[1-5]$/.test(key)) {
      event.preventDefault();
      if (!event.repeat) save(key);
    } else if (key.startsWith('Arrow')) {
      const width = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const step = { ArrowLeft:-1, ArrowRight:1, ArrowUp:-width, ArrowDown:width }[key];
      if (!step) return;
      event.preventDefault();
      move(Math.max(0,Math.min(count - 1,active + step)));
    }
  };
  submit.onclick = () => {
    if (!live() || !complete()) return;
    if (apply(draft.slice()) === true) dispose();
    else if (live()) tell('확인해 주세요.', true);
  };
  close.onclick = cancel;
  dialog.oncancel = event => { event.preventDefault(); cancel(); };
  dialog.onclose = dispose;
  const events = ['pagehide','popstate','hashchange'];
  draw();
  cells[active].autofocus = true;
  try { dialog.showModal(); }
  catch (error) { dispose(); throw error; }
  if (isShort()) focusShort();
  watch = setInterval(live, 500);
  for (const event of events) window.addEventListener(event, dispose);
  return dispose;
}
