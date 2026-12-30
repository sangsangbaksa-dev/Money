// 복습지에 실린 문제만 집계한다. 결과를 받지 않은 학생의 오답과 고친 수는 모두 미확인이다.
function add(parent, tag, value, className) {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function report(parent, name, title, labels) {
  const frame = add(parent, 'div', null, 'rr-scroll rr-' + name);
  frame.setAttribute('role', 'region');
  frame.setAttribute('aria-label', title);
  // 창을 줄이거나 글자를 확대한 뒤에도 키보드로 긴 표를 읽을 수 있게 한다.
  frame.tabIndex = 0;
  const table = add(frame, 'table');
  add(table, 'caption', title);
  const heading = table.createTHead().insertRow();
  for (const text of labels) add(heading, 'th', text).scope = 'col';
  const body = table.createTBody();
  return number => {
    const row = body.insertRow();
    add(row, 'th', number).scope = 'row';
    return row;
  };
}

function questionList(row, numbers) {
  if (numbers.length) add(row, 'td', numbers.join(', '));
  else add(row, 'td', '없음', 'rr-none');
}

export function showReturnReport(host, { students, questions }) {
  const count = students.filter(row => row.wrong !== null).length;
  const sum = key => questions.reduce((n, row) => n + row[key], 0);
  const assigned = sum('assigned'), submitted = sum('submitted'), wrong = sum('wrong');
  const problems = n => n.toLocaleString('ko-KR') + '문제';
  const fragment = document.createDocumentFragment();
  const summary = add(fragment, 'div', null, 'rr-summary');
  const people = add(summary, 'p');
  add(people, 'strong', students.length + '명 중 ' + count + '명 확인');
  add(people, 'span', '미확인 ' + (students.length - count) + '명');
  const work = add(summary, 'p');
  add(work, 'strong', '배부한 ' + problems(assigned) + ' 중 ' + problems(submitted) + ' 확인');
  add(work, 'span', '고침 ' + problems(submitted - wrong) + ' · 다시 틀림 ' + problems(wrong));

  const lists = add(fragment, 'div', null, 'rr-lists');
  const student = report(lists, 'students', '학생별 복습 결과', ['배부 번호', '고친 수', '고친 원문', '다시 틀린 원문']);
  for (const { seat, wrong, fixed } of students) {
    const row = student(seat);
    if (wrong === null || fixed === null) {
      add(row, 'td', '미확인', 'rr-pending').colSpan = 3;
      continue;
    }
    add(row, 'td', fixed.length + '개');
    questionList(row, fixed);
    questionList(row, wrong);
  }
  const question = report(lists, 'questions', '원문별 확인 인원', ['원문 번호', '배부', '확인', '고침', '다시 틀림']);
  for (const { number, assigned, submitted, wrong } of questions) {
    const row = question(number);
    add(row, 'td', assigned + '명');
    add(row, 'td', submitted + '명');
    if (!submitted) {
      add(row, 'td', '미확인', 'rr-pending').colSpan = 2;
      continue;
    }
    add(row, 'td', (submitted - wrong) + '명');
    add(row, 'td', wrong + '명');
  }
  host.replaceChildren(fragment);
}
