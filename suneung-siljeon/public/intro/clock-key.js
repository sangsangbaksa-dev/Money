import { openKeyPdf } from './clock-key-pdf.js';

function add(parent, tag, id, text) {
  const el = document.createElement(tag);
  if (id) el.id = 'ck-' + id;
  if (text) el.textContent = text;
  if (tag === 'button') el.type = 'button';
  parent.append(el);
  return el;
}

export function openClockKey({ spec, other, replacing, current, apply, trigger }) {
  if (!current() || document.getElementById('ck-dialog')) return () => {};
  const dialog = add(document.body, 'dialog', 'dialog');
  dialog.setAttribute('aria-labelledby','ck-title ck-course');
  dialog.setAttribute('aria-describedby','ck-guide');
  const head = add(dialog, 'div', 'head');
  const titles = add(head, 'div');
  add(titles, 'p', 'course', spec.name + ' · ' + spec.q + '문항');
  add(titles, 'h2', 'title', '정답표 PDF');
  const close = add(head, 'button', 'close', '닫기');
  add(dialog, 'p', 'guide', '정답이 모두 한 쪽에 있는 PDF를 고르세요. 글자를 선택할 수 있는 파일만 이 기기에서 읽습니다.');
  const file = add(dialog, 'input', 'file');
  file.type = 'file';
  file.accept = '.pdf,application/pdf';
  file.hidden = true;
  const pick = add(dialog, 'button', 'pick', 'PDF 선택');
  pick.autofocus = true;

  const pages = add(dialog, 'div', 'pages');
  const label = add(pages, 'label', 'label');
  label.htmlFor = 'ck-page';
  const page = add(pages, 'input', 'page');
  page.type = 'text';
  page.inputMode = 'numeric';
  page.autocomplete = 'off';
  page.setAttribute('aria-describedby','ck-status');
  const read = add(pages, 'button', 'read', '정답 읽기');
  const status = add(dialog, 'p', 'status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic','true');
  const preview = add(dialog, 'div', 'preview');
  preview.tabIndex = -1;
  preview.setAttribute('role','region');
  preview.setAttribute('aria-labelledby','ck-summary');
  const controls = add(dialog, 'div', 'controls');
  if (replacing) add(controls, 'p', 'replace', '기존 정답표만 교체합니다. 내 답안은 그대로 두고 다시 채점할 수 있습니다.');
  const check = add(controls, 'label');
  const confirm = add(check, 'input', 'confirm');
  confirm.type = 'checkbox';
  confirm.autocomplete = 'off';
  check.append('원본과 대조해 확인했습니다.');
  const actions = add(controls, 'div', 'actions');
  const cancel = add(actions, 'button', 'cancel', '취소');
  const submit = add(actions, 'button', 'apply', '정답표 적용');
  add(controls, 'p', 'edit', '적용한 뒤 정답표에서 수정할 수 있습니다.');

  let doc, count, request, timer, result, watch, disposed = false;
  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle('error', error);
  }
  function clear() {
    clearTimeout(timer);
    request = result = null;
    read.disabled = false;
    page.removeAttribute('aria-invalid');
    preview.hidden = controls.hidden = true;
    preview.replaceChildren();
    confirm.checked = false;
    submit.disabled = true;
    message('');
  }
  function closeDocument() {
    const source = doc;
    doc = null;
    source?.destroy();
  }
  function release() {
    clear();
    count = 0;
    pages.hidden = true;
    page.value = '';
    pick.textContent = 'PDF 선택';
    closeDocument();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    clearInterval(watch);
    window.removeEventListener('pagehide', dispose);
    window.removeEventListener('popstate', dispose);
    window.removeEventListener('hashchange', dispose);
    release();
    file.value = '';
    dialog.close();
    dialog.remove();
    if (trigger?.isConnected) trigger.focus({ preventScroll:true });
  }
  function live() {
    if (disposed) return false;
    if (dialog.open && dialog.isConnected && current()) return true;
    dispose();
    return false;
  }
  function expire() {
    release();
    message('45초 안에 읽지 못했습니다. PDF를 다시 선택해 주세요.', true);
    pick.focus();
  }
  function begin() {
    clear();
    const job = request = {};
    timer = setTimeout(() => { if (live() && request === job) expire(); }, 45000);
    return job;
  }
  function fail(error, job) {
    if (!live() || job !== request) return;
    if (count > 1) clear();
    else release();
    message(error?.name === 'ClockKeyError' ? error.message :
      '정답표를 읽지 못했습니다. PDF를 다시 선택하거나 정답을 직접 입력하세요.', true);
    (count > 1 ? page : pick).focus();
  }

  async function scan(number, job) {
    message(number + '쪽의 정답을 읽고 있습니다.');
    read.disabled = true;
    try {
      const { answers, subject, form } = await doc.read(number, spec, other);
      if (!live() || job !== request) return;
      if (page.value !== String(number)) return clear();
      // 한 쪽이면 대조에 필요한 숫자만 남기고 PDF와 작업 스레드는 바로 닫는다.
      if (count === 1) closeDocument();
      if (!Array.isArray(answers) || answers.length !== spec.q || (subject && subject !== spec.name) ||
          (form && !['홀수형','짝수형'].includes(form)) || [...answers].some((value,i) =>
            typeof value !== 'string' || !(spec.short?.includes(i+1) ? /^\d{1,3}$/ : /^[1-5]$/).test(value))) {
        throw new Error();
      }
      clear();
      result = { number, answers:answers.slice() };
      const meta = ['원본 ' + number + '쪽', subject || '과목 미표기', form || '문형 미표기'];
      add(preview, 'h3', 'summary', meta.join(' · '));
      const list = add(preview, 'ol', 'answers');
      list.setAttribute('aria-label', '문항별 정답');
      list.setAttribute('role', 'list');
      for (const [index, value] of result.answers.entries()) {
        const item = add(list, 'li');
        add(item, 'span', null, index + 1 + '번');
        add(item, 'b', null, value);
      }
      preview.hidden = controls.hidden = false;
      preview.focus();
    } catch (error) { fail(error, job); }
  }
  pick.onclick = () => { if (live()) file.click(); };
  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!live() || !selected) return;
    release();
    const job = begin();
    pick.textContent = '다른 PDF 선택';
    message('PDF를 열고 있습니다.');
    try {
      doc = openKeyPdf(selected);
      const total = await doc.pages;
      if (!live() || job !== request) return;
      if (!Number.isSafeInteger(total) || total < 1) throw new Error();
      count = total;
      page.value = '1';
      if (total === 1) return scan(1, job);
      clear();
      pages.hidden = false;
      label.textContent = '정답표 쪽 번호 (총 ' + total + '쪽)';
      page.focus();
      page.select();
    } catch (error) { fail(error, job); }
  };
  page.oninput = () => { if (live()) clear(); };
  page.onchange = () => { if (live() && result && !readyPage()) clear(); };
  page.onkeydown = event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    read.click();
  };
  read.onclick = () => {
    if (!live() || pages.hidden) return;
    const number = Number(page.value);
    if (!/^[0-9]+$/.test(page.value) || number < 1 || number > count) {
      clear();
      page.setAttribute('aria-invalid','true');
      message('1부터 ' + count + '까지 쪽 번호를 입력하세요.', true);
      page.focus();
      return;
    }
    page.value = String(number);
    scan(number, begin());
  };
  function readyPage() {
    return result && page.value === String(result.number);
  }
  function ready() {
    return live() && readyPage() && confirm.checked;
  }
  confirm.onchange = () => { submit.disabled = !ready(); };
  submit.onclick = () => {
    if (!ready()) return;
    submit.disabled = true;
    if (apply(result.answers.slice()) === true) return dispose();
    if (live()) {
      release();
      message('정답표가 바뀌어 적용하지 못했습니다. PDF를 다시 선택해 주세요.', true);
      pick.focus();
    }
  };
  close.onclick = cancel.onclick = dispose;
  dialog.oncancel = event => { event.preventDefault(); dispose(); };
  dialog.onclose = dispose;
  release();
  try { dialog.showModal(); }
  catch (error) { dispose(); throw error; }
  watch = setInterval(live, 500);
  window.addEventListener('pagehide', dispose);
  window.addEventListener('popstate', dispose);
  window.addEventListener('hashchange', dispose);
  return dispose;
}
