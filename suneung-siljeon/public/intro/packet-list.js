// 배부표에는 모든 학생을 남기고, 인쇄할 때는 선택한 문항을 틀린 학생만 넘긴다.
const limit = 25;
const ascending = (a, b) => a - b;

function add(parent, tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

export function showPacketList(host, { rows, stats }, changed) {
  const root = document.createElement('div');
  root.className = 'pk-review';
  host.replaceChildren(root);

  const students = rows.map(({ seat, numbers }) => ({ seat, numbers:[...numbers].sort(ascending) }))
    .sort((a, b) => a.seat - b.seat);
  const items = [...stats].sort((a, b) => a.number - b.number);
  const counts = new Map();
  for (const { numbers } of students) {
    for (const n of numbers) counts.set(n, (counts.get(n) || 0) + 1);
  }
  // 명단과 집계가 서로 다른 상태에서는 일부 학생만 조용히 인쇄되지 않도록 한다.
  const badRow = students.some(({ seat, numbers }, i) => !Number.isInteger(seat) || students[i - 1]?.seat === seat ||
    new Set(numbers).size !== numbers.length);
  const badCount = counts.size !== items.length || items.some(({ number, count }, i) =>
    !Number.isInteger(number) || items[i - 1]?.number === number || counts.get(number) !== count);
  if (!students.length || badRow || badCount) {
    add(root, 'p', '배부 번호와 오답 번호를 다시 확인해 주세요.');
    changed({ questions:[], personal:[] });
    return;
  }

  const manual = items.length > limit;
  const head = add(root, 'div', '', 'pk-picks');
  const status = add(head, 'p');
  status.setAttribute('role', 'status');
  const tally = add(status, 'strong');
  const summary = add(status, 'span');
  const toggle = add(head, 'button');
  toggle.type = 'button';
  toggle.hidden = !items.length;
  const guide = add(root, 'p', '', 'pk-guide');
  guide.hidden = !manual;
  const group = add(root, 'fieldset');
  group.hidden = !items.length;
  add(group, 'legend', '문항별 오답 인원');
  const choices = add(group, 'div', '', 'pk-checks');
  const inputs = items.map(({ number, count }) => {
    const label = add(choices, 'label');
    const input = add(label, 'input');
    input.type = 'checkbox';
    input.autocomplete = 'off';
    input.value = String(number);
    input.checked = !manual;
    input.setAttribute('aria-label', number + '번 오답 ' + count + '명');
    add(label, 'b', number + '번');
    add(label, 'span', count + '명');
    return input;
  });

  const box = add(root, 'div', '', 'pk-seats');
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', '배부 명단');
  const table = add(box, 'table');
  add(table, 'caption', '학생별 배부 문항', 'vh');
  const headers = table.createTHead().insertRow();
  add(headers, 'th', '배부 번호').scope = 'col';
  add(headers, 'th', '다시 풀 원문 번호').scope = 'col';
  const body = table.createTBody();
  const cells = students.map(({ seat }) => {
    const tr = body.insertRow();
    add(tr, 'th', String(seat)).scope = 'row';
    return tr.insertCell();
  });

  function update() {
    const selected = new Set(inputs.filter(x => x.checked).map(x => Number(x.value)));
    const size = selected.size;
    for (const input of inputs) input.disabled = !input.checked && size >= limit;
    toggle.textContent = !manual && size < items.length ? '전체 선택' : '전체 해제';
    toggle.disabled = manual && !size;
    tally.textContent = items.length ? items.length + '문항 중 ' + size + '문항 선택' : students.length + '명 모두 정답';
    if (manual) guide.textContent = size === limit ? '바꾸려면 먼저 한 문항을 해제하세요.'
      : '배부할 문항을 25개까지 고르세요.';

    const personal = [];
    let total = 0;
    students.forEach(({ seat, numbers }, i) => {
      const picked = numbers.filter(n => selected.has(n));
      if (picked.length) {
        personal.push({ seat, numbers:picked });
        total += picked.length;
      }
      cells[i].classList.toggle('pk-none', !picked.length);
      cells[i].textContent = picked.length ? picked.join(', ') : numbers.length ? '선택한 문항 없음' : '모두 정답';
    });
    const recipients = students.length === personal.length ? students.length + '명 모두' : students.length + '명 중 ' + personal.length + '명';
    if (total) summary.textContent = recipients + '에게 총 ' + total.toLocaleString('ko-KR') + '문제 배부';
    else if (items.length) summary.textContent = students.length + '명 중 배부 대상 없음';
    else summary.textContent = '다시 풀 문제가 없습니다.';
    box.tabIndex = box.scrollHeight > box.clientHeight ? 0 : -1;
    changed({ questions:[...selected].map(number => ({ number })), personal });
  }

  choices.onchange = event => {
    if (root.parentNode !== host || !inputs.includes(event.target)) return;
    if (event.target.checked && inputs.filter(x => x.checked).length > limit) {
      event.target.checked = false;
      return;
    }
    update();
  };
  toggle.onclick = () => {
    if (root.parentNode !== host) return;
    const all = !manual && inputs.some(x => !x.checked);
    for (const input of inputs) input.checked = all;
    update();
  };
  update();
}
