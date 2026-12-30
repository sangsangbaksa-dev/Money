import { planClinic } from './clinic-plan.js';

const mounted = new WeakMap();

function add(parent, tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function minutes(parent, name, label, options, value) {
  const field = add(parent, 'label', label);
  const select = add(field, 'select');
  select.setAttribute('data-clinic-' + name, '');
  select.autocomplete = 'off';
  for (const n of options) add(select, 'option', n + '분').value = String(n);
  select.value = String(value);
  return select;
}

function table(parent, title, info, labels) {
  const group = add(parent, 'div');
  const line = add(group, 'div', null, 'clinic-heading');
  add(line, 'strong', title);
  add(line, 'span', info);
  const box = add(group, 'div', null, 'clinic-scroll');
  box.tabIndex = 0;
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', title);
  const node = add(box, 'table');
  node.setAttribute('aria-label', title);
  const tr = node.createTHead().insertRow();
  for (const text of labels) add(tr, 'th', text).scope = 'col';
  return node.createTBody();
}

function display(parent, { per, steps, practice, count, taught, students, reached }) {
  const covered = add(parent, 'div', null, 'clinic-totals');
  const n = value => value.toLocaleString('ko-KR');
  const total = add(covered, 'strong');
  add(total, 'span', '학생별 오답 합계 ' + n(count) + '건');
  add(total, 'span', '수업 ' + n(taught) + '건 · 개별 연습 ' + n(count - taught) + '건');
  const group = reached === students ? students + '명 모두' : students + '명 중 ' + reached + '명';
  add(covered, 'span', steps.length
    ? group + '의 오답을 한 문항 이상 수업에서 다룹니다.'
    : '한 문제를 설명할 시간이 부족해 모두 개별 연습으로 남겼습니다.');

  const lists = add(parent, 'div', null, 'clinic-lists');
  if (steps.length) {
    const body = table(lists, '수업 순서', steps.length + '문항 · ' + steps.length * per + '분',
      ['시간', '원문', '배부 번호']);
    steps.forEach(({ number, seats }, i) => {
      const row = body.insertRow();
      row.dataset.clinicNumber = String(number);
      add(add(row, 'td'), 'span', i * per + '~' + (i + 1) * per + '분');
      const question = add(row, 'th');
      question.scope = 'row';
      add(question, 'span', number + '번');
      add(row, 'td', seats.join(', '));
    });
  }
  if (practice.length) {
    const body = table(lists, '개별 연습', practice.length + '명 · 수업에서 다루지 않는 문제',
      ['배부 번호', '원문 번호']);
    for (const { seat, numbers } of practice) {
      const row = body.insertRow();
      row.dataset.clinicSeat = String(seat);
      const student = add(row, 'th');
      student.scope = 'row';
      add(student, 'span', seat);
      add(row, 'td', numbers.join(', '));
    }
  } else add(parent, 'p', '수업에서 모든 문항을 다룰 수 있어 개별 연습은 없습니다.');
}

// 현재 화면에서 열린 계획만 출력할 수 있다. 시간을 다시 선택하거나 닫으면 이전 계획은 만료된다.
export function mountClinic(host, personal, { current, onPrint, onPractice, onSave }) {
  mounted.get(host)?.();
  const panel = document.createElement('details');
  panel.className = 'clinic';
  add(panel, 'summary', '보강 순서 짜기');
  const content = add(panel, 'div', null, 'clinic-content');
  content.hidden = true;
  const controls = add(content, 'div', null, 'clinic-settings');
  const total = minutes(controls, 'time', '보강 시간', [5,10,15,20,30,40,50,60], 10);
  const per = minutes(controls, 'per', '한 문제 설명 시간', [2,3,5,10], 5);
  add(content, 'p', '아직 오답을 다루지 못한 학생이 많은 문항부터, 동률이면 다시 틀린 인원이 많은 순, 그다음은 원문 번호순으로 제안합니다. 비워 둔 답도 오답으로 셉니다.');
  const status = add(content, 'p', null, 'clinic-status');
  status.setAttribute('role', 'status');
  const output = add(content, 'div');
  const actions = add(content, 'div', null, 'clinic-actions');
  const stale = '자료가 달라졌습니다. 복습 결과를 다시 확인한 뒤 보강 순서를 열어 주세요.';
  let active;
  function clear(message = '') {
    active = null;
    output.replaceChildren();
    for (const button of actions.children) button.onclick = null;
    actions.replaceChildren();
    status.textContent = message;
  }
  function attached() {
    return panel.parentNode === host && panel.isConnected && mounted.get(host) === destroy;
  }
  function stillCurrent(plan) {
    return active === plan && attached() && panel.open &&
      +total.value === plan.minutes && +per.value === plan.per && current();
  }
  function action(plan, name, text, handler) {
    if (!handler) return;
    const button = add(actions, 'button', text);
    button.type = 'button';
    button.setAttribute('data-clinic-' + name, '');
    const valid = () => stillCurrent(plan);
    button.onclick = async () => {
      if (active !== plan || !attached() || !panel.open || button.disabled) return;
      if (!valid()) return clear(stale);
      status.textContent = '';
      try {
        const job = handler(plan, valid);
        if (job?.then) {
          button.disabled = true;
          await job;
        }
      } catch {
        if (valid()) status.textContent = '작업을 마치지 못했습니다. 잠시 후 다시 시도해 주세요.';
      } finally {
        if (active === plan) button.disabled = false;
      }
    };
  }
  function refresh() {
    clear();
    content.hidden = !panel.open;
    if (!attached() || !panel.open) return;
    if (!current()) return clear(stale);
    let plan;
    try { plan = planClinic(personal, +total.value, +per.value); }
    catch { return clear('배부 번호와 다시 틀린 원문 번호를 확인해 주세요.'); }
    if (!plan.students) return clear('다시 틀린 문제가 없습니다.');
    active = plan;
    display(output, plan);
    action(plan, 'print', '보강 순서표 인쇄', onPrint);
    if (plan.practice.length) {
      action(plan, 'slips', '개별 연습 쪽지 인쇄', onPractice);
      action(plan, 'save', '개별 연습 배부표 저장', onSave);
    }
  }
  function destroy() {
    if (mounted.get(host) !== destroy) return;
    mounted.delete(host);
    panel.ontoggle = controls.onchange = null;
    clear();
    panel.remove();
    personal = null;
  }
  mounted.set(host, destroy);
  panel.ontoggle = controls.onchange = refresh;
  host.replaceChildren(panel);
  return { destroy };
}
