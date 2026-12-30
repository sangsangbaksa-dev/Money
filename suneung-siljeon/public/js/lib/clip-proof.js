// 번호를 찾았어도 사람의 확인 전에는 담지 않는다. 미리보기 주소와 실제 편집 목록의 주소는 별개다.
const active = new WeakMap();
const number = n => Number.isInteger(n) && n > 0 && n <= 9999;

function element(tag, name, text) {
  const node = document.createElement(tag);
  node.className = name;
  if (text != null) node.textContent = text;
  return node;
}

function button(name, text, id) {
  const control = element('button', name, text);
  control.type = 'button';
  if (id) control.id = id;
  return control;
}

function instructions(count, skipped, limited) {
  const intro = element('div', 'cp-intro');
  const heading = element('h3', '', '예상 범위 확인 · ' + count + '문제');
  heading.tabIndex = -1;
  intro.append(heading, element('p', '',
    '번호와 지문, 그림, 보기가 모두 보이는지 확인하세요. 이름이나 정답이 보이거나 잘린 문제는 원문에서 직접 골라 주세요.'));
  if (limited) intro.append(element('p', 'cp-limits',
    '33쪽 이상인 PDF에서는 쪽수가 지정되지 않은 문제를 현재 쪽에서만 찾습니다.'));
  if (skipped.length) intro.append(element('p', 'cp-skipped',
    '직접 선택할 문제 · ' + skipped.map(n => n + '번').join(', ')));
  return intro;
}

export function showProposals(host, { batch, skipped = [], limited }, { accept, back }) {
  const numbers = new Set();
  if (!Array.isArray(batch) || !batch.length || batch.length > 25 || !Array.isArray(skipped)) throw Error();
  for (const item of batch) {
    if (!number(item?.number) || numbers.has(item.number) || !Number.isInteger(item.page) || item.page < 1) throw Error();
    numbers.add(item.number);
  }
  for (const n of skipped) {
    if (!number(n) || numbers.has(n)) throw Error();
    numbers.add(n);
  }
  active.get(host)?.();
  const panel = element('div', 'cp-main');
  const list = element('ul', 'cp-list');
  const controls = element('div', 'cp-actions');
  const cancel = button('', '돌아가기', 'clip-proof-back');
  const add = button('clip-primary', '', 'clip-proof-add');
  const intro = instructions(batch.length, skipped, limited);
  add.setAttribute('aria-live', 'polite');
  add.setAttribute('aria-atomic', 'true');
  controls.append(cancel, add);
  panel.append(intro, list, controls);

  const events = new AbortController(), options = { signal:events.signal };
  const urls = new Set(), entries = [];
  let closed = false;
  const live = () => !closed && panel.isConnected && panel.parentNode === host && !host.hidden;
  function release(url) {
    if (urls.delete(url)) URL.revokeObjectURL(url);
  }
  function cleanup() {
    if (closed) return;
    closed = true;
    events.abort();
    for (const url of urls) release(url);
    panel.remove();
    if (active.get(host) === cleanup) active.delete(host);
  }

  const selected = () => entries.filter(e => e.ready && e.checkbox.checked && !e.checkbox.disabled);
  function refresh() {
    const count = selected().length;
    add.textContent = '확인한 ' + count + '문제 담기';
    add.disabled = !count;
  }
  function present(proposal) {
    const { number:n, page, image } = proposal;
    const row = element('li', 'cp-row');
    const meta = element('div', 'cp-meta');
    meta.append(element('b', '', n + '번'), element('span', '', page + '쪽'));
    const zoom = button('cp-zoom', '확대');
    const region = element('div', 'cp-window');
    region.id = 'clip-proof-area-' + n;
    zoom.setAttribute('aria-controls', region.id);
    zoom.setAttribute('aria-label', n + '번 확대');
    zoom.setAttribute('aria-expanded', 'false');
    const label = element('label', 'cp-check');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = n;
    checkbox.autocomplete = 'off';
    checkbox.setAttribute('aria-label', n + '번 범위 확인');
    checkbox.disabled = zoom.disabled = true;
    const entry = { proposal, checkbox, ready:false };
    entries.push(entry);
    label.append(checkbox, '확인');
    row.append(meta, zoom, region, label);
    list.append(row);

    const img = new Image();
    img.alt = n + '번 예상 범위';
    const url = URL.createObjectURL(image.blob);
    urls.add(url);
    function failed() {
      entry.ready = checkbox.checked = false;
      checkbox.disabled = zoom.disabled = true;
      release(url);
      const note = element('p', 'cp-error', '그림을 열지 못했습니다. 원문에서 직접 골라 주세요.');
      note.setAttribute('role', 'alert');
      region.replaceWith(note);
      refresh();
    }
    img.addEventListener('error', failed, options);
    img.addEventListener('load', () => {
      if (img.naturalWidth !== image.width || img.naturalHeight !== image.height) return failed();
      entry.ready = true;
      checkbox.disabled = zoom.disabled = false;
    }, options);
    img.src = url;
    region.append(img);
    zoom.addEventListener('click', event => {
      if (!entry.ready || !live()) return;
      const wide = region.classList.toggle('cp-wide');
      zoom.textContent = wide ? '축소' : '확대';
      zoom.setAttribute('aria-label', n + '번 ' + zoom.textContent);
      zoom.setAttribute('aria-expanded', String(wide));
      region.scrollLeft = region.scrollTop = 0;
      if (wide) {
        region.tabIndex = 0;
        region.setAttribute('role', 'region');
        region.setAttribute('aria-label', n + '번 확대 화면');
        if (!event.detail) {
          region.focus({ preventScroll:true });
          region.scrollIntoView({ block:'nearest', inline:'nearest' });
        }
      } else {
        region.removeAttribute('tabindex');
        region.removeAttribute('role');
        region.removeAttribute('aria-label');
      }
    }, options);
  }

  try {
    for (const item of batch) present(item);
    list.addEventListener('change', refresh, options);
    cancel.addEventListener('click', () => { if (live()) back(); }, options);
    add.addEventListener('click', () => {
      if (!live()) return;
      const group = selected().map(e => e.proposal);
      if (group.length) accept(group);
    }, options);
    refresh();
    host.replaceChildren(panel);
    active.set(host, cleanup);
    intro.firstChild.focus({ preventScroll:true });
    return cleanup;
  } catch (error) {
    cleanup();
    throw error;
  }
}
