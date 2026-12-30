import { subjectSpec } from '../js/domain/data.js';
import { comparePaper, paperDraft, paperText } from './clock-mark.js';

const mounted = new WeakMap();

function add(parent, tag, value, id) {
  const node = document.createElement(tag);
  if (id) node.id = 'cc-' + id;
  if (value != null) node.textContent = value;
  parent.append(node);
  return node;
}

function button(parent, name, title) {
  const node = add(parent, 'button', title, name);
  node.type = 'button';
  return node;
}

function input(parent, name, title, math) {
  const line = add(parent, 'div');
  line.className = 'cc-heading';
  const label = add(line, 'label', title);
  label.htmlFor = 'cc-' + name;
  const field = add(parent, 'textarea', null, name);
  field.rows = math ? 3 : 2;
  field.autocomplete = 'off';
  field.autocapitalize = 'off';
  field.spellcheck = false;
  field.setAttribute('autocorrect', 'off');
  field.inputMode = math ? 'text' : 'numeric';
  field.setAttribute('aria-describedby', name === 'mine' ? 'cc-guide cc-blank' : 'cc-guide');
  field.setAttribute('aria-errormessage', 'cc-error');
  return field;
}

function display(host, { rows, wrong }) {
  const missed = new Set(wrong);
  const review = rows.filter(row => missed.has(row.number));
  const blanks = review.filter(row => row.answer === '').length;
  host.replaceChildren();
  const summary = add(host, 'div', null, 'summary');
  add(summary, 'strong', rows.length + '문항 중 ' + (rows.length - review.length) + '문항 정답');
  add(summary, 'span', review.length ? '오답 ' + (review.length - blanks) + '개 · 빈칸 ' + blanks + '개' : '모두 맞혔습니다.');
  if (!review.length) return;

  const box = add(host, 'div', null, 'review');
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', '오답과 빈칸');
  if (review.length > 4) box.tabIndex = 0;
  const table = add(box, 'table');
  add(table, 'caption', '틀리거나 비워 둔 문항').className = 'vh';
  const header = table.createTHead().insertRow();
  for (const label of ['번호', '내 답', '정답']) add(header, 'th', label).scope = 'col';
  const body = table.createTBody();
  for (const { number, answer, correct } of review) {
    const row = body.insertRow();
    add(row, 'th', number).scope = 'row';
    add(row, 'td', answer === '' ? '빈칸' : answer);
    add(row, 'td', correct);
  }
}

export function clockCompare(host, subject, { changed, current }) {
  const empty = { dirty:() => false, destroy() {} };
  if (!current()) return empty;
  mounted.get(host)?.();
  const root = document.createElement('div');
  const math = !!subject.short?.length;
  let layout, valid = false;
  if (math) {
    add(root, 'label', '시험지의 단답형 문항 번호').htmlFor = 'cc-layout';
    layout = add(root, 'select', null, 'layout');
    layout.autocomplete = 'off';
    add(layout, 'option', '22~30번').value = 'sample28';
    add(layout, 'option', '16~22·29~30번').value = 'alternate';
    layout.value = subject.short.includes(16) ? 'alternate' : 'sample28';
  }
  const title = subject.name + ' ' + subject.q + '문항';
  add(root, 'p', math ? title + '을 한 문항씩 띄어 쓰세요. 단답형은 0도 답으로 셉니다.'
    : title + '을 1번부터 차례로 적으세요. 5개씩 띄어 써도 됩니다.', 'guide');
  const key = input(root, 'key', '정답표', math);
  const pick = button(key.previousElementSibling, 'import', 'PDF에서 가져오기');
  pick.className = 'text';
  pick.setAttribute('aria-haspopup','dialog');
  const note = add(root, 'p', '', 'source');
  note.setAttribute('role','status');
  const mine = input(root, 'mine', '내 답안', math);
  add(root, 'p', math ? '비운 문항은 ‘-’로 표시하세요.' : '비운 문항은 0이나 ‘-’로 표시하세요.', 'blank');
  const error = add(root, 'p', null, 'error');
  error.setAttribute('role', 'alert');
  const actions = add(root, 'div', null, 'actions');
  const check = button(actions, 'check', '채점하기');
  check.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
  const reset = button(actions, 'reset', '입력 지우기');
  reset.className = 'text';
  const result = add(root, 'div', null, 'result');
  result.hidden = true;

  function live() { return root.parentNode === host && current(); }
  function paper(other = false) {
    if (!math) return other ? undefined : subject;
    const sample = other ? layout.value !== 'sample28' : layout.value === 'sample28';
    return subjectSpec('y28', 'math', sample ? 'sample28' : undefined);
  }
  function entryButton(field, id, label) {
    const entry = button(field.previousElementSibling, id, '번호별 입력');
    entry.className = 'text';
    entry.setAttribute('aria-haspopup','dialog');
    entry.setAttribute('aria-label', label + ' 번호별 입력');
    return entry;
  }
  const keyPad = entryButton(key, 'key-pad', '정답표');
  const myPad = entryButton(mine, 'mine-pad', '내 답안');
  let importing;
  function stopPicker() {
    const job = importing;
    importing = null;
    job?.trigger.removeAttribute('aria-busy');
    job?.close?.();
  }

  async function openPicker(trigger, field, pdf = false) {
    if (importing || !live() || host.hidden || document.querySelector('dialog[open]')) return;
    const target = field === 'key' ? key : mine;
    const before = key.value, draft = mine.value, type = layout?.value;
    const spec = paper(), panel = host.closest('details');
    let initial;
    if (!pdf) {
      try { initial = paperDraft(spec, field, target.value); }
      catch (failure) {
        clearError();
        error.textContent = failure.message;
        target.setAttribute('aria-invalid', 'true');
        target.focus();
        return;
      }
    }
    const job = importing = { trigger };
    const active = () => importing === job && live() && !host.hidden && (!panel || panel.open) &&
      layout?.value === type && key.value === before && mine.value === draft;
    function apply(answers) {
      if (!active()) return false;
      let text;
      try { text = paperText(spec, field, answers); }
      catch { return false; }
      // 채점한 답을 그대로 확인했다면 기존 채점 결과와 복습 대상을 유지한다.
      if (!pdf && initial.every((value,i) => value === answers[i])) return true;
      target.value = text;
      invalidate();
      if (pdf) note.textContent = spec.q + '문항의 정답을 가져왔습니다.';
      return true;
    }
    clearError();
    note.textContent = '';
    trigger.setAttribute('aria-busy','true');
    try {
      const open = pdf ? (await import('./clock-key.js')).openClockKey : (await import('./clock-pad.js')).openAnswerPad;
      if (!active() || document.querySelector('dialog[open]')) return;
      const options = pdf ? { other:paper(true), replacing:!!before } : { field, answers:initial.slice() };
      job.close = open({ spec, ...options, current:active, apply, trigger });
      const dialog = document.getElementById(pdf ? 'ck-dialog' : 'cp-dialog');
      if (!dialog) { stopPicker(); return; }
      dialog.addEventListener('close', () => { if (importing === job) importing = null; }, { once:true });
    } catch {
      if (active()) error.textContent = (pdf ? '정답표를' : '번호별 입력을') + ' 열 수 없습니다. 다시 시도하거나 직접 입력하세요.';
    } finally {
      if (importing === job) {
        trigger.removeAttribute('aria-busy');
        if (!job.close) importing = null;
      }
    }
  }
  pick.onclick = () => openPicker(pick, 'key', true);
  keyPad.onclick = () => openPicker(keyPad, 'key');
  myPad.onclick = () => openPicker(myPad, 'mine');
  function dirty() { return live() && !!(key.value || mine.value); }
  function clearError() {
    key.removeAttribute('aria-invalid');
    mine.removeAttribute('aria-invalid');
    error.textContent = '';
  }
  function invalidate() {
    if (!live()) return;
    clearError();
    reset.disabled = !dirty();
    if (!valid) return;
    valid = false;
    result.replaceChildren();
    result.hidden = true;
    check.textContent = '채점하기';
    changed(null);
  }
  function grade() {
    if (!live()) return;
    clearError();
    stopPicker();
    const spec = paper();
    let comparison;
    try { comparison = comparePaper(spec, key.value, mine.value); }
    catch (failure) {
      invalidate();
      if (!live()) return;
      const field = failure.field === 'key' ? key : mine;
      error.textContent = failure.message;
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      return;
    }
    display(result, comparison);
    valid = true;
    result.hidden = false;
    check.textContent = '다시 채점';
    const summary = result.firstElementChild;
    summary.tabIndex = -1;
    changed(comparison);
    if (live() && valid) summary.focus();
  }
  function edit() {
    stopPicker();
    note.textContent = '';
    invalidate();
  }
  root.oninput = edit;
  if (layout) layout.onchange = edit;
  root.onkeydown = event => {
    if (!live() || event.isComposing || event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) ||
        (event.target !== key && event.target !== mine)) return;
    event.preventDefault();
    grade();
  };
  check.onclick = grade;
  reset.disabled = true;
  reset.onclick = () => {
    if (!dirty() || !confirm('정답표와 내 답안을 모두 지울까요?') || !live()) return;
    key.value = mine.value = '';
    edit();
    if (live()) key.focus();
  };
  function destroy() {
    if (mounted.get(host) !== destroy) return;
    const clear = valid && live();
    mounted.delete(host);
    valid = false;
    stopPicker();
    root.oninput = root.onkeydown = check.onclick = reset.onclick = pick.onclick = keyPad.onclick = myPad.onclick = null;
    if (layout) layout.onchange = null;
    key.value = mine.value = error.textContent = '';
    result.replaceChildren();
    root.replaceChildren();
    root.remove();
    if (clear) changed(null);
  }
  mounted.set(host, destroy);
  host.replaceChildren(root);
  return { dirty, destroy, stopPicker };
}
