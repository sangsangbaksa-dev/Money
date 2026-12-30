// 마지막으로 본 재시험이 학생마다 달라서 문항 번호와 함께 시험 날짜를 표시합니다.
import { $, esc, pad } from '../core/util.js';
import { icon, printPageOnly } from '../core/ui.js';
import { byExam } from '../domain/academy.js';
import { printMark, printCopies, slipsHtml } from './academy-slips.js';

// 같은 날 같은 과목은 선택하지 않은 시험까지 포함해 구분합니다. 선택을 바꿔도 번호가 유지됩니다.
export function retestDates(exams) {
  const days = new Map(), dates = new Map();
  const unique = new Map(exams.map(x => [x.id, x]));
  for (const exam of [...unique.values()].sort(byExam)) {
    const day = exam.exam_date + ':' + String(exam.subject || '').trim();
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(exam);
  }
  for (const group of days.values()) group.forEach((x, i) =>
    dates.set(x.id, x.exam_date + (group.length > 1 ? ` (${i + 1})` : '')));
  return dates;
}

const date = value => value.slice(2).replaceAll('-', '.');

function assignment(first, rows, dates, st, held) {
  const groups = new Map(), exams = new Map();
  for (const row of rows) {
    if (!row.repeat || row.reason || !dates.has(row.examId)) continue;
    if (!held.has(row.seat)) exams.set(pad(row.seat), row.examId);
    for (const type of row.types) {
      if (!type.again) continue;
      if (!groups.has(type.tag)) groups.set(type.tag, { tag: type.tag, repeat: true, rows: [] });
      groups.get(type.tag).rows.push({ seat: row.seat, wrong: type.wrong, again: true });
    }
  }
  const copies = printCopies({ groups: groups.values() }, first.subject, st.map(s => s.name), held);
  const when = number => date(dates.get(exams.get(number)));
  const pending = rows.filter(r => r.options.length > 1 && !r.exam).length;
  const skipped = rows.filter(r => r.reason).length - pending;
  const identity = ['retests', first.org_id, first.class_id, first.id, st.map(s => s.id),
    date(dates.get(first.id)), [...exams].map(([number, id]) => [number, id, when(number)]),
    copies.subject, copies.count, copies.withheld, copies.slips, pending, skipped];
  return { copies, when, identity, pending, skipped };
}

function preview(kind, html, live) {
  if (!live()) return;
  const sheet = document.createElement('section');
  sheet.className = `acf-${kind} acpr`;
  sheet.innerHTML = html;
  $('#app').append(sheet);
  const remove = () => sheet.remove();
  if (!printPageOnly('acprinting', remove, 50, () => sheet.isConnected && live())) remove();
}

function checklist(copies, base, when, mark, note) {
  return `<h2>재시험 보강 확인표</h2>
    <p>${esc(copies.subject)} · 본시험 ${esc(base)} · 배부 ${copies.count}명</p>
    <p>화면의 대조 기호와 학생 번호를 확인한 뒤 나눠 주세요.${note ? ` ${esc(note)}` : ''}</p>
    <table class="actable"><thead><tr><th>재시험<br><small class="acf-mark">대조 ${esc(mark)}</small></th><th>학생 번호</th><th>유형과 오답 번호</th><th>확인</th></tr></thead>
    <tbody>${copies.slips.map(s => s.lines.map(({ tag, line }) =>
      `<tr><th scope="row">${esc(when(s.seat))}</th><td>${s.seat}</td><td>${esc(tag)} · ${line}번</td><td>□</td></tr>`
    ).join('')).join('')}</tbody></table>`;
}

export async function wireRetestPrint({ box, st, held, first, rows, dates, current }) {
  const { copies, when, identity, pending, skipped } = assignment(first, rows, dates, st, held);
  const note = [pending && `재시험 선택 대기 ${pending}명`, copies.withheld && `학생 구분이 어려워 배부 보류 ${copies.withheld}명`,
    skipped && `비교 제외 ${skipped}명`].filter(Boolean).join(' · ');
  if (!copies.count) {
    box.innerHTML = `<p class="muted small">배부할 복습표가 없습니다. ${esc(note)}</p>`;
    return;
  }
  box.innerHTML = `<div class="acf-actions">
    <button class="btn" type="button" id="acmany-print" aria-label="재시험 보강 확인표 인쇄" disabled>${icon('print')}<span>보강 확인표<span class="acf-word"> 인쇄</span></span></button>
    <button class="btn" type="button" id="acmany-slips" aria-label="재시험 학생별 복습표 인쇄" disabled>${icon('print')}<span>학생별 복습표<span class="acf-word"> 인쇄</span></span></button>
    </div><p class="muted small acf-hint"><b class="acf-mark">대조 기호 준비 중</b> · 학생 ${copies.count}명 · 복습표 ${copies.slips.length}개
    <br>대조 기호와 학생 번호를 맞춰 나눠 주세요.${note ? `<br>${esc(note)}` : ''}
    ${rows.some(r => dates.get(r.examId)?.includes('(')) ? '<br>날짜 뒤 괄호 안 숫자로 같은 날 본 시험을 구분합니다.' : ''}
    ${copies.changed ? '<br>일부 과목명이나 유형명을 줄이거나 바꿨습니다.' : ''}</p>`;
  const key = $('.acf-mark', box), sheet = $('#acmany-print', box), slips = $('#acmany-slips', box);
  const live = () => key.isConnected && current();
  let mark;
  try { mark = await printMark(identity); }
  catch { key.textContent = '대조 기호를 만들 수 없어 인쇄를 보류했습니다.'; return; }
  if (!live()) return;
  key.textContent = '대조 ' + mark;
  sheet.onclick = () => preview('sheet', checklist(copies, date(dates.get(first.id)), when, mark, note), live);
  slips.onclick = () => preview('slips', copies.slips.map(s =>
    slipsHtml({ subject: copies.subject, slips: [s] }, when(s.seat), mark)).join(''), live);
  sheet.disabled = slips.disabled = false;
}
