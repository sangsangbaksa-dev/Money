// 한 문항만 바꾼다. 채점과 다음 문항으로 이동하는 시점은 학습 화면에서 정한다.
const tables = new WeakMap();

function add(parent, tag, id, text) {
  const node = document.createElement(tag);
  if (id) node.id = 'sq-' + id;
  if (text != null) node.textContent = text;
  if (tag === 'button') node.type = 'button';
  parent.append(node);
  return node;
}

function dataTable(parent, rows, number) {
  const frame = add(parent, 'div', 'scroll');
  const table = add(frame, 'table');
  table.setAttribute('aria-label', number + '번 자료');
  const head = table.createTHead(), body = table.createTBody();
  for (const [i, row] of rows.entries()) {
    const line = (i === 0 ? head : body).insertRow();
    for (const [j, value] of row.entries()) {
      if (!i || !j) add(line, 'th', null, value).scope = i ? 'row' : 'col';
      else add(line, 'td', null, value);
    }
  }
  const hint = add(parent, 'p', 'hint', '표는 좌우로 넘겨 보세요.');
  hint.hidden = true;
  function measure() {
    const scroll = frame.scrollWidth > frame.clientWidth + 1;
    hint.hidden = !scroll;
    if (scroll) {
      frame.tabIndex = 0;
      frame.setAttribute('role','region');
      frame.setAttribute('aria-label','표 가로 스크롤');
      frame.setAttribute('aria-describedby',hint.id);
    } else {
      for (const name of ['tabindex','role','aria-label','aria-describedby']) frame.removeAttribute(name);
    }
  }
  return () => {
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(table);
    return observer;
  };
}

export function showQuestion(host, {item, number, answer, choose}) {
  const content = document.createDocumentFragment();
  if (item.topic) add(content, 'p', 'topic', item.topic);
  const title = add(content, 'h2', 'title', number + '번 ' + item.stem);
  title.tabIndex = -1;
  if (item.passage) add(content, 'p', 'passage', item.passage);
  const observe = item.table ? dataTable(content, item.table, number) : null;
  const group = add(content, 'div', 'choices');
  group.setAttribute('role','group');
  group.setAttribute('aria-label', number + '번 선택지');
  if (item.choices.every(text => text.length <= 3)) group.className = 'sq-short';
  const buttons = item.choices.map((text,i) => {
    const button = add(group, 'button');
    button.value = String(i + 1);
    button.setAttribute('aria-label', button.value + '번 ' + text);
    add(button,'span',null,button.value).setAttribute('aria-hidden','true');
    add(button,'span',null,text);
    button.onclick = () => select(button.value,button);
    return button;
  });
  const clear = add(content, 'button', 'clear', '답 지우기');
  clear.onclick = () => select('',clear);

  function mark() {
    for (const button of buttons) button.setAttribute('aria-pressed',String(button.value === answer));
    clear.setAttribute('aria-disabled',String(!answer));
  }
  function select(value, target) {
    if (!host.contains(group)) return;
    target.focus({preventScroll:true});
    if (answer === value) return;
    answer = value;
    mark();
    choose(value);
  }
  group.onkeydown = event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const i = buttons.indexOf(event.target);
    const to = {ArrowLeft:i-1, ArrowUp:i-1, ArrowRight:i+1, ArrowDown:i+1, Home:0, End:buttons.length-1}[event.key];
    if (i < 0 || !Number.isInteger(to)) return;
    event.preventDefault();
    buttons[Math.max(0,Math.min(to,buttons.length-1))].focus();
  };
  mark();
  tables.get(host)?.disconnect();
  tables.delete(host);
  host.replaceChildren(content);
  if (observe) tables.set(host,observe());
}
