import { publicPage } from './public-page.js';
import { mountClinic } from '../js/lib/clinic-panel.js';
import { renderClinicSheet } from '../js/lib/clinic-sheet.js';
import { openPrint, printSheet } from './print-help.js';
import { printSlips, clearSlips } from './packet-print.js';
import { parsePackets } from './packet-input.js';
import { readReturnFile, compareReturn, saveReturnFile } from '../js/lib/packet-return.js';
import { mountReturnGrade } from './return-grade-view.js';
import { showReturnReport } from './return-report.js';

const el = id => document.getElementById('rf-' + id);
const clinicHost = document.getElementById('clinic');
const file = el('file'), input = el('input'), match = el('match');
const example = () => [{seat:1,numbers:[8,18]}, {seat:2,numbers:[8,13]}, {seat:3,numbers:[18]}];
const modes = el('mode').querySelectorAll('input');
const grading = () => modes[1].checked;
let clinic, grade, original, sample = false, choosing = false, report, pending, stop, printing = false;
const check = publicPage(() => !!(original || choosing || pending || printing || document.getElementById('clip-sheet')));

function clearResult() {
  clinic?.destroy();
  clinic = null;
  clearSlips();
  pending = report = null;
  stop?.();
  stop = null;
  el('file-error').hidden = true;
  el('file-error').textContent = '';
  el('report').replaceChildren();
  el('all').textContent = '';
  el('print-help').hidden = true;
  el('results').hidden = true;
  el('work').hidden = false;
  el('error').textContent = el('status').textContent = '';
  input.removeAttribute('aria-invalid');
}
function reset() {
  grade?.destroy();
  grade = null;
  modes[0].checked = true;
  el('grade').hidden = true;
  el('wrong').hidden = false;
  sample = printing = choosing = false;
  original = null;
  clearResult();
  match.checked = false;
  file.value = input.value = '';
  el('start').hidden = el('blank').hidden = false;
  el('form').hidden = el('origin').hidden = true;
  el('title').textContent = '지난 수업 배부표';
  el('side').textContent = '입력 예시';
  el('seats').replaceChildren();
  el('tally').textContent = '';
  el('open').disabled = el('plan-demo').disabled = el('example').disabled = false;
}
function start(rows, demo) {
  original = rows;
  choosing = false;
  sample = demo;
  clearResult();
  el('start').hidden = el('blank').hidden = true;
  el('form').hidden = el('origin').hidden = false;
  el('title').textContent = sample ? '영어 복습 예시' : '이번 수업에서 확인한 결과';
  el('side').textContent = sample ? '영어 예시 배부표' : '불러온 배부표';
  const total = rows.reduce((n,row) => n + row.numbers.length, 0);
  el('tally').textContent = rows.length + '명에게 총 ' + total + '문제 배부';
  for (const { seat, numbers } of rows) {
    const row = el('seats').insertRow(), head = document.createElement('th');
    head.scope = 'row';
    head.textContent = seat;
    row.append(head);
    row.insertCell().textContent = numbers.join(', ');
  }
  el('consent').hidden = !!sample;
  input.value = sample === 'clinic' ? '1    8 13\n2    8 13\n3    8 13\n4    18\n5    18\n6    -'
    : sample ? '1    18\n2    -' : '';
  if (sample) compare(sample === 'clinic');
  else input.focus();
}
el('mode').onchange = () => {
  clearResult();
  el('grade').hidden = !grading();
  el('wrong').hidden = grading();
  if (grading() && original && !grade) {
    grade = mountReturnGrade(el('grade'), original, { example:sample, changed:clearResult });
  }
};
el('open').onclick = () => {
  if (pending || original) return;
  choosing = true;
  file.click();
};
el('switch').onclick = () => {
  if (!ready()) return;
  el('file-error').hidden = true;
  choosing = report;
  file.click();
};
file.oncancel = () => { choosing = false; check(); };
file.onchange = async () => {
  const source = choosing && file.files?.[0];
  const prior = choosing === true ? null : choosing;
  choosing = false;
  file.value = '';
  if (!source || pending || (prior ? prior !== report || !ready() : original)) return;
  const task = pending = {};
  if (!prior) el('example').disabled = el('plan-demo').disabled = el('open').disabled = true;
  el('error').textContent = '';
  try {
    const rows = await readReturnFile(source);
    if (task !== pending) return;
    if (prior) {
      pending = null;
      if (prior !== report || !ready()) return;
      if (!sample && !confirm('입력한 결과를 지우고 새 배부표(' + rows.length + '명)를 열까요?')) return;
      if (prior !== report || !ready()) return;
      reset();
    }
    start(rows, false);
  } catch {
    if (task !== pending) return;
    pending = null;
    el('example').disabled = el('plan-demo').disabled = el('open').disabled = false;
    const error = el(prior ? 'file-error' : 'error');
    error.hidden = false;
    error.textContent = '배부표를 읽을 수 없습니다. 수능실전에서 저장한 배부표 파일(.json)을 다시 골라 주세요.';
    el(prior ? 'switch' : 'open').focus();
  }
};

// 재오답 전체를 출력하는 기존 도구는 그대로 둡니다. 개별 연습은 해설에 들어가지 않은 문항만 담습니다.
function addClinic(data) {
  if (!data.personal.length || !clinicHost) return;
  const help = el('print-help'), status = el('status');
  const active = () => data === report && !el('results').hidden;
  clinic = mountClinic(clinicHost, data.personal, {
    current:active, example:!!sample,
    onPrint(plan, valid) {
      if (!ready() || !valid()) return;
      status.textContent = '';
      try { printSheet('clinic-sheet', 'clinic-print', host => renderClinicSheet(host, plan), help); }
      catch { status.textContent = '보강 순서표를 만들지 못했습니다. 복습 결과를 다시 확인해 주세요.'; }
    },
    onPaper(plan, valid, group) {
      return editPaper(group.personal, valid);
    },
    onPractice(plan, valid, group) {
      if (!ready() || !valid() || !group.personal.length) return;
      status.textContent = '';
      try { printSlips(group.personal, help); }
      catch { status.textContent = '개별 연습 쪽지를 만들지 못했습니다. 복습 결과를 다시 확인해 주세요.'; }
    },
    onSave(plan, valid, group, batch) {
      if (!ready() || !valid() || !group.personal.length) return;
      return saveNext(group.personal, valid, '개별 연습 배부표를 저장했습니다. 다음 수업에서 이 파일을 여세요.', batch);
    },
  });
}

function compare(showPlan = false) {
  if (!original || pending) return;
  clearResult();
  if (!sample && !match.checked) {
    el('error').textContent = '불러온 배부표가 이번에 확인할 복습지와 맞는지 먼저 확인하세요.';
    match.focus();
    return;
  }
  let data;
  try {
    const rows = grading() ? grade.rows() : parsePackets({ mode:'wrong', text:input.value }).rows;
    data = compareReturn(original, rows);
  } catch (error) {
    el('error').textContent = error.message;
    if (!grading()) {
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    }
    return;
  }
  report = data;
  el('work').hidden = true;
  el('results').hidden = false;
  el('again').hidden = !data.personal.length;
  el('all').textContent = data.personal.length ? data.personal.length + '명 · 원문 ' +
    data.questions.filter(q => q.wrong).length + '문항 · 수업에서 설명할 문제도 포함합니다.' : '';
  el('save').disabled = el('paper').disabled = false;
  el('heading').textContent = sample ? '영어 예시 복습 확인표' : '복습 확인표';
  el('paper').textContent = sample ? '전체 복습지 미리보기' : '전체 복습지 만들기';
  showReturnReport(el('report'), data);
  addClinic(data);
  if (showPlan === true) return;
  el('heading').focus({preventScroll:true});
  el('heading').scrollIntoView({block:'nearest'});
}
const ready = () => !!report && !pending && !printing && !document.getElementById('clip-sheet');
el('paper').onclick = () => {
  if (report) return editPaper(report.personal, () => true);
};
async function editPaper(personal, valid) {
  if (!ready() || !personal.length || !valid()) return;
  const run = report, active = () => run === report && valid();
  pending = run;
  el('paper').disabled = true;
  el('status').textContent = '복습지를 준비하고 있습니다.';
  try {
    let close;
    if (sample) {
      const { openPacketExample } = await import('../js/lib/clip-example.js');
      if (active()) close = await openPacketExample(personal, active, true);
    } else {
      const { openClipSheet } = await import('../js/lib/clip-sheet.js');
      const questions = [...new Set(personal.flatMap(row => row.numbers))]
        .sort((a,b) => a-b).map(number => ({number}));
      if (active()) close = openClipSheet({mode:'class', questions, personal, personalFirst:true, current:active});
    }
    if (!active()) return close?.();
    if (!close) throw Error();
    stop = close;
    el('status').textContent = '';
  } catch {
    if (active()) el('status').textContent = '복습지를 열지 못했습니다. 연결을 확인하고 다시 시도해 주세요.';
  } finally {
    if (pending === run) {
      pending = null;
      el('paper').disabled = false;
      if (!active()) el('status').textContent = '';
    }
  }
}
async function saveNext(personal, valid, message, batch) {
  const prior = report, job = pending = {};
  const current = () => prior === report && pending === job && valid() && !printing && !document.getElementById('clip-sheet');
  el('save').disabled = true;
  el('status').textContent = '';
  try {
    const sent = await saveReturnFile(personal, current, batch);
    if (current()) el('status').textContent = sent ? message : '배부표를 저장하지 못했습니다. 다시 시도해 주세요.';
  } catch {
    if (current()) el('status').textContent = '배부표를 저장하지 못했습니다. 다시 시도해 주세요.';
  } finally {
    if (job === pending) { pending = null; el('save').disabled = false; }
  }
}
el('save').onclick = () => {
  if (!ready() || !report.personal.length) return;
  return saveNext(report.personal, () => true, '다운로드한 배부표를 다음 수업 때 이 화면에서 여세요.');
};
input.oninput = match.onchange = clearResult;
el('check').onclick = () => compare();
el('example').onclick = () => { if (!pending && !original) start(example(), true); };
function demoLesson() {
  if (pending || original || choosing) return;
  const sets = [[8,13],[8,13],[8,13],[18],[18],[13],[18]];
  start(sets.map((numbers,i) => ({ seat:i + 1, numbers })), 'clinic');
  const planner = clinicHost.querySelector('details');
  if (!planner) return;
  const summary = planner.querySelector('summary');
  summary.textContent = '고2 영어 · 보강 수업 예시';
  // 접힌 동안의 높이로 이동하면 표가 열린 뒤에도 앞 내용이 반 화면을 차지합니다.
  planner.addEventListener('toggle', () => {
    if (!planner.isConnected || !planner.open) return;
    if (location.hash !== '#clinic') summary.focus({ preventScroll:true });
    planner.scrollIntoView({ block:'start', behavior:'instant' });
  }, {once:true});
  planner.open = true;
}
el('plan-demo').onclick = demoLesson;
el('slips').onclick = () => {
  if (!ready() || !report.personal.length) return;
  el('status').textContent = '';
  try { printSlips(report.personal, el('print-help')); }
  catch { el('status').textContent = '답안 쪽지를 만들지 못했습니다. 입력한 결과를 다시 확인해 주세요.'; }
};
el('print').onclick = () => { if (ready()) openPrint(el('print-help')); };
el('edit').onclick = () => {
  clearResult();
  (grading() ? modes[1] : input).focus();
};
el('reset').onclick = () => {
  if ((input.value || grade?.dirty()) && !sample && !confirm('입력한 결과를 지우고 다른 배부표를 열까요?')) return;
  reset();
  el('open').focus();
  check();
};
window.addEventListener('beforeprint', () => { printing = true; });
window.addEventListener('afterprint', () => { printing = false; });
for (const name of ['pagehide', 'md-user', 'md-wipe']) window.addEventListener(name, reset);
// 다른 화면을 거치지 않고 같은 탭에서 예시 주소를 열어도 입력한 답안은 덮어쓰지 않는다.
function openLessonLink() {
  if (location.hash === '#clinic' && !original) demoLesson();
}
window.addEventListener('hashchange', openLessonLink);
window.addEventListener('pageshow', e => { if (e.persisted) { reset(); openLessonLink(); } });
window.addEventListener('focus', check);
reset();
openLessonLink();
