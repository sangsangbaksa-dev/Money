// 교사용 명단은 받지 않는다. 일부라도 잘못 연결된 번호가 있으면 공통 시험지만 제공한다.
function verify(rows, groups) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 5000) return [];
  const order = new Map([...groups.keys()].map((n, i) => [n, i]));
  const seats = new Set(), output = [];
  for (const row of rows) {
    if (!row || Object.keys(row).length !== 2
      || !Object.hasOwn(row, 'seat') || !Object.hasOwn(row, 'numbers')) return [];
    const { seat, numbers } = row;
    if (!Number.isInteger(seat) || seat < 1 || seat > 5000 || seats.has(seat)
      || !Array.isArray(numbers) || !numbers.length || numbers.length > groups.size) return [];
    let last = -1;
    for (const n of numbers) {
      if (!order.has(n) || order.get(n) <= last) return [];
      last = order.get(n);
    }
    seats.add(seat);
    output.push({ seat, numbers:numbers.slice() });
  }
  return output;
}

function field(box, id, label, items) {
  const wrap = document.createElement('label'), select = document.createElement('select');
  select.id = 'clip-' + id;
  select.autocomplete = 'off';
  for (const [value, text] of items) select.add(new Option(text, value));
  wrap.append(label, select);
  box.append(wrap);
  return select;
}

// 현재 묶음 외에는 그림을 배치하지 않는다. 배부 번호가 실제로 연속한다고 가정하지 않는다.
export function printSettings(view, groups, personal, changed, example) {
  const rows = verify(personal, groups), batch = 10;
  const box = document.createElement('fieldset');
  box.className = 'clip-print-settings';
  box.setAttribute('aria-label', '인쇄 설정');
  const kind = rows.length ? field(box, 'kind', '인쇄물',
    [['common', '공통 재시험지'], ['personal', '개인 복습지']]) : null;
  const margin = field(box, 'margin', '여백', [['normal', '기본'], ['compact', '좁게']]);
  view.prepend(box);

  let scope, range, recipients;
  if (kind) {
    scope = field(box, 'scope', '출력 단위', [['one', '한 명씩'], ['batch', '10명씩 묶기']]);
    range = field(box, 'range', '배부 번호', []);
    recipients = document.createElement('p');
    recipients.id = 'clip-recipients';
    box.append(recipients);
  }
  const single = () => scope.value === 'one';
  const individual = () => kind?.value === 'personal';
  function fill() {
    const active = individual();
    scope.parentElement.hidden = !active || rows.length === 1;
    range.parentElement.hidden = recipients.hidden = !active;
    range.replaceChildren();
    recipients.textContent = '';
    if (!active) return;
    range.parentElement.firstChild.textContent = single() ? '배부 번호' : '출력할 묶음';
    const options = document.createDocumentFragment();
    for (let i = 0; i < rows.length; i += single() ? 1 : batch) {
      const { seat, numbers } = rows[i];
      options.append(single() ? new Option(seat + '번 · ' + numbers.length + '문제', seat)
        : new Option('묶음 ' + (1 + i / batch) + ' · ' + Math.min(batch, rows.length - i) + '명', 1 + i / batch));
    }
    range.append(options);
  }
  function key() {
    return [kind?.value, margin.value, scope?.value, range?.value].join('/');
  }
  function apply() {
    const compact = margin.value === 'compact';
    if (!individual()) return changed({ compact });
    const i = range.selectedIndex;
    const selected = single() ? rows.slice(i, i + 1) : rows.slice(i * batch, (i + 1) * batch);
    recipients.replaceChildren();
    if (!single()) {
      const seats = document.createElement('strong');
      seats.textContent = '배부 번호 ' + selected.map(r => r.seat).join(', ');
      recipients.append(seats);
    }
    recipients.append('틀린 문제만 모았습니다. 채점할 때는 공통 재시험지를 사용하세요.');
    changed({ compact, selected });
  }
  // 예시 반에서 개인 복습지 미리보기를 직접 누른 경우에만 시작할 때 묶음을 펼칩니다.
  if (kind && example) {
    kind.value = 'personal';
    scope.value = 'batch';
    margin.value = 'compact';
  }
  if (kind) fill();
  box.onchange = event => {
    if (event.target === scope || event.target === kind) {
      if (event.target === kind) scope.value = 'one';
      fill();
    }
    apply();
  };
  const reduce = document.createElement('button');
  reduce.id = 'clip-reduce';
  reduce.type = 'button';
  reduce.className = 'clip-link';
  reduce.hidden = true;
  box.append(reduce);
  reduce.onclick = () => {
    if (reduce.hidden || margin.value !== 'normal') return;
    margin.value = 'compact';
    margin.focus({ preventScroll: true });
    apply();
  };
  return { box, key, apply, saving(count) {
    reduce.hidden = !(count > 0);
    reduce.textContent = count > 0 ? '여백을 좁혀 ' + count + '쪽 줄이기' : '';
  } };
}
