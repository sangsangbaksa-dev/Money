import { publicPage } from './public-page.js';
import { openPrint } from './print-help.js';
import { printSlips, clearSlips } from './packet-print.js';
import { parsePackets } from './packet-input.js';
import { readReturnFile, compareReturn, saveReturnFile } from '../js/lib/packet-return.js';
import { mountReturnGrade } from './return-grade-view.js';
import { showReturnReport } from './return-report.js';

const el = id => document.getElementById('rf-' + id);
const file = el('file'), input = el('input'), match = el('match');
const example = () => [{seat:1,numbers:[8,18]}, {seat:2,numbers:[8,13]}, {seat:3,numbers:[18]}];
const modes = el('mode').querySelectorAll('input');
const grading = () => modes[1].checked;
let grade, original, sample = false, choosing = false, report, pending, stop, printing = false;
const check = publicPage(() => !!(original || choosing || pending || printing || document.getElementById('clip-sheet')));

function clearResult() {
  clearSlips();
  pending = report = null;
  stop?.();
  stop = null;
  el('report').replaceChildren();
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
  el('open').disabled = el('example').disabled = false;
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
  el('consent').hidden = sample;
  input.value = sample ? '1    18\n2    -' : '';
  if (sample) compare();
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
file.oncancel = () => { choosing = false; check(); };
file.onchange = async () => {
  const source = choosing && file.files?.[0];
  choosing = false;
  file.value = '';
  if (!source || original || pending) return;
  const task = pending = {};
  el('example').disabled = el('open').disabled = true;
  el('error').textContent = '';
  try {
    const rows = await readReturnFile(source);
    if (task === pending) start(rows, false);
  } catch {
    if (task !== pending) return;
    pending = null;
    el('example').disabled = el('open').disabled = false;
    el('error').textContent = '배부표를 읽을 수 없습니다. 수능실전에서 저장한 배부표 파일(.json)을 다시 골라 주세요.';
    el('open').focus();
  }
};

function compare() {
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
  el('save').disabled = el('paper').disabled = false;
  el('heading').textContent = sample ? '영어 예시 복습 확인표' : '복습 확인표';
  el('paper').textContent = sample ? '다시 틀린 문제 미리보기' : '다시 틀린 문제로 복습지 만들기';
  showReturnReport(el('report'), data);
  el('heading').focus({preventScroll:true});
  el('heading').scrollIntoView({block:'nearest'});
}
const ready = () => !!report && !pending && !printing && !document.getElementById('clip-sheet');
el('paper').onclick = async () => {
  if (!ready() || !report.personal.length) return;
  const run = report, active = () => run === report;
  pending = run;
  el('paper').disabled = true;
  el('status').textContent = '복습지를 준비하고 있습니다.';
  try {
    const personal = run.personal;
    let close;
    if (sample) {
      const { openPacketExample } = await import('../js/lib/clip-example.js');
      if (active()) close = await openPacketExample(personal, active, true);
    } else {
      const { openClipSheet } = await import('../js/lib/clip-sheet.js');
      const questions = run.questions.filter(q => q.wrong > 0).map(({number}) => ({number}));
      if (active()) close = openClipSheet({mode:'class', questions, personal, personalFirst:true, current:active});
    }
    if (!active()) return close?.();
    if (!close) throw Error();
    stop = close;
    el('status').textContent = '';
  } catch {
    if (active()) el('status').textContent = '복습지를 열지 못했습니다. 연결을 확인하고 다시 시도해 주세요.';
  } finally {
    if (active()) { pending = null; el('paper').disabled = false; }
  }
};
el('save').onclick = async () => {
  if (!ready() || !report.personal.length) return;
  const prior = report, job = pending = {};
  el('save').disabled = true;
  try {
    const sent = await saveReturnFile(prior.personal, () => prior === report && pending === job);
    if (sent && prior === report) el('status').textContent = '다운로드한 배부표를 다음 수업 때 이 화면에서 여세요.';
  } catch {
    if (prior === report) el('status').textContent = '배부표를 저장하지 못했습니다. 다시 시도해 주세요.';
  } finally {
    if (job === pending) { pending = null; el('save').disabled = false; }
  }
};
input.oninput = match.onchange = clearResult;
el('check').onclick = compare;
el('example').onclick = () => { if (!pending && !original) start(example(), true); };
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
window.addEventListener('pageshow', e => { if (e.persisted) reset(); });
window.addEventListener('focus', check);
reset();
