// 누적 성적표에서 이미 불러온 채점 기록만 대조합니다. 예시 반에서도 같은 화면을 씁니다.
import { $, esc } from '../core/util.js';
import { icon, printElementOnly } from '../core/ui.js';
import { nameLabels } from '../domain/academy.js';
import { gradeBook } from '../domain/academy-book.js';
import { followupPairs, compareFollowup } from '../lib/academy-followup.js';
import { checkMark, heldSeats, printCopies, slipsHtml } from './academy-slips.js';
import { wireOriginal } from './academy-original.js';

const number = seat => String(seat).padStart(2, '0');
const questions = row => row.wrong.length ? row.wrong.join(', ') + '번' : '모두 정답';

// 같은 날 이름이 같은 시험도 고를 수 있도록 성적표 순서로 구분합니다.
function examDates(exams) {
  return new Map(exams.map(exam => {
    const sameDay = exams.filter(x => x.exam_date === exam.exam_date && x.subject?.trim() === exam.subject?.trim());
    return [exam, exam.exam_date.slice(2).replaceAll('-', '.') + (sameDay.length > 1 ? ` (${sameDay.indexOf(exam) + 1})` : '')];
  }));
}

export function followupHtml() {
  return `<details id="acfollow" class="card"><summary>두 시험 비교 <span class="muted small">반복 오답과 보강 확인표</span></summary>
    <div class="acform acf-pick">
      <label>기준 시험<select id="acf-first"></select></label>
      <label>다음 시험<select id="acf-next"></select></label>
    </div>
    <div id="aco-tabs" role="group" aria-label="비교 기준" hidden>
      <button type="button" id="aco-type" aria-pressed="true">같은 유형</button>
      <button type="button" id="aco-original" aria-pressed="false">같은 문항</button>
    </div>
    <div id="acf-result"></div><div id="aco-box" hidden></div></details>`;
}

function breakdown(group, names, hold) {
  return `<table class="actable acf-table" aria-label="${esc(group.tag)} 학생별 정답 수와 오답 번호">
    <thead><tr><th scope="col">학생</th><th scope="col">기준</th><th scope="col">다음</th><th scope="col">다음 시험 오답</th></tr></thead>
    <tbody>${group.rows.map(r => `<tr>
      <th scope="row"><small>${number(r.seat)}</small> ${esc(names[r.seat - 1])}${r.again ? `<strong>${hold.has(r.seat) ? '보류' : '반복'}</strong>` : ''}</th>
      <td>${r.firstRight}/${group.firstTotal}</td><td>${r.nextRight}/${group.nextTotal}</td><td>${questions(r)}</td>
    </tr>`).join('')}</tbody></table>`;
}

function groupHtml(g) {
  return `<details class="acf-group"><summary>${esc(g.tag)} <span class="muted small">${g.rows.length}명 비교</span>
    <span class="acf-count">반복 오답 ${g.repeat}명${g.cleared ? ` · 이전에 틀린 ${g.cleared}명은 이번에 모두 정답` : ''}</span></summary>
    <div></div></details>`;
}

// 예시 반은 성적표가 #acdemo 아래에 있어요. 이름이 없는 인쇄물만 #app 바로 아래에 잠시 둡니다.
function printSheet(className, html) {
  const sheet = document.createElement('section');
  sheet.className = className;
  sheet.innerHTML = html;
  $('#app').append(sheet);
  const remove = () => sheet.remove();
  if (!printElementOnly(sheet, 'acprinting', 'acpr', 50, remove)) remove();
}

function printFollowup(first, next, copies, dates, mark) {
  printSheet('acf-sheet', `<h2>다음 수업 보강 확인표</h2>
    <p>같은 유형 · ${esc(copies.subject)} · ${esc(dates.get(first))} → ${esc(dates.get(next))} · ${copies.count}명</p>
    <p><b class="acf-mark">대조 ${esc(mark)}</b> · 두 시험 비교 화면의 기호와 학생 번호를 맞춰 주세요.</p>
    ${copies.withheld ? `<p>학생 구분이 필요한 ${copies.withheld}명은 배부를 보류했습니다.</p>` : ''}
    <table class="actable"><thead><tr><th>유형</th><th>학생 번호</th><th>다음 시험 오답</th><th>다시 풀기</th><th>확인</th></tr></thead>
      <tbody>${copies.groups.map(g => g.rows.map(r =>
        `<tr><th scope="row">${esc(g.tag)}</th><td>${r.seat}</td><td>${questions(r)}</td><td>□</td><td>□</td></tr>`
      ).join('') + (g.skipped ? `<tr><th scope="row">${esc(g.tag)}</th><td colspan="4">배부 보류 ${g.skipped}명</td></tr>` : '')).join('')}</tbody></table>`);
}

async function wirePrinting(box, st, first, next, copies, dates) {
  const key = $('.acf-mark', box), sheet = $('#acf-print', box), slips = $('#acf-slips', box);
  let mark;
  try { mark = await checkMark(st, first, next, dates, copies); }
  catch { key.textContent = '대조 기호를 만들 수 없어 인쇄를 보류했습니다. 보안 연결에서 다시 열어 주세요.'; return; }
  // 시험을 빠르게 바꾸면 이전 계산이 뒤늦게 끝날 수 있습니다.
  if (!box.contains(key)) return;
  key.textContent = '대조 ' + mark;
  sheet.onclick = () => printFollowup(first, next, copies, dates, mark);
  sheet.disabled = false;
  if (slips) {
    slips.onclick = () => printSheet('acf-slips', slipsHtml(copies, dates.get(next), mark));
    slips.disabled = false;
  }
}

function display(box, st, results, first, next, dates) {
  const report = compareFollowup(st, results, first, next);
  const { groups, compared, repeat } = report;
  const notice = first.exam_date === next.exam_date ? '<p class="muted small">두 시험의 날짜가 같습니다. 기준 시험과 다음 시험의 순서를 확인하세요.</p>' : '';
  if (!compared) {
    box.innerHTML = notice + `<p role="status">${!groups.length
      ? '비교할 유형이 없습니다. 두 시험의 시험 수정 화면에서 유형명과 정답을 확인해 주세요.'
      : '두 시험에 공통으로 답안이 남아 있는 학생이 없습니다. 같은 학생의 문항별 답안을 확인해 주세요.'}</p>`;
    return;
  }
  const summary = repeat ? `${compared}명 중 <b>${repeat}명</b>이 같은 유형을 다시 틀렸습니다.` : `비교한 ${compared}명에게 반복 오답이 없습니다.`;
  const hold = heldSeats(st);
  const copies = repeat ? printCopies(report, next.subject, st.map(s => s.name), hold) : null;
  box.innerHTML = notice + `<div class="acf-summary"><p role="status">${summary}</p>
    ${copies ? `<div class="acf-actions">
      <button class="btn" type="button" id="acf-print" aria-label="보강 확인표 인쇄" disabled>${icon('print')}<span>보강 확인표<span class="acf-word"> 인쇄</span></span></button>
      ${copies.count ? `<button class="btn" type="button" id="acf-slips" aria-label="학생별 복습표 인쇄" disabled>${icon('print')}<span>학생별 복습표<span class="acf-word"> 인쇄</span></span></button>` : ''}
    </div>` : ''}</div>
    ${copies ? `<p class="acf-hint muted small"><b class="acf-mark">대조 기호 준비 중</b>${copies.count ? ` · 학생 ${copies.count}명 · 복습표 ${copies.slips.length}개
      <br>학생 번호에 맞춰 나눠 주세요. 대조 기호가 다르면 확인표와 복습표를 함께 다시 인쇄하세요.` : ''}${copies.changed ? '<br>일부 과목명이나 유형명을 줄이거나 바꿨습니다. 인쇄 전에 미리보기를 확인하세요.' : ''}</p>
      ${copies.withheld ? `<p class="acf-hold small">동명이인 ${copies.withheld}명은 배부를 보류했습니다. 명단에서 학년이나 연락처 끝 네 자리로 구분해 주세요.</p>` : ''}` : ''}
    <details class="acf-help muted small"><summary>비교 기준${st.length > compared ? ` · 답안이 부족한 ${st.length - compared}명 제외` : ''}</summary>
      <p>두 시험에서 유형명이 같고 정답이 있는 문항을 비교합니다. 학생별로 두 시험에 답안이 남아 있는 유형만 셉니다. 빈칸으로 제출한 문항은 오답입니다.</p>
      <p>표에는 정답 수와 전체 문항 수를 표시합니다. 여러 유형을 다시 틀린 학생도 전체 인원에는 한 번만 셉니다.</p></details>
    ${groups.map(g => g.rows.length ? groupHtml(g) : `<p class="muted small">${esc(g.tag)} · 두 시험을 비교할 답안이 없습니다.</p>`).join('')}`;
  if (copies) wirePrinting(box, st, first, next, copies, dates);
  const names = nameLabels(st), labels = st.map(s => names[s.id]);
  const withRows = groups.filter(g => g.rows.length);
  box.querySelectorAll('.acf-group').forEach((el, i) => {
    el.ontoggle = () => {
      const body = $('div', el);
      if (el.open && !body.firstChild) body.innerHTML = breakdown(withRows[i], labels, hold);
    };
    if (i === 0) el.open = true;
  });
}

export function wireFollowup(st, data, exams) {
  const panel = $('#acfollow');
  if (!panel) return;
  const sorted = exams || gradeBook(st, data.exams, data.results).exams;
  const pairs = followupPairs(sorted);
  if (!pairs.length) {
    $('.acf-pick', panel).remove();
    $('#acf-result', panel).innerHTML = '<p class="muted">최근 채점한 시험 8개 중 같은 과목의 시험이 두 개 있어야 합니다. 시험 설정에서 과목명이 같은지 확인해 주세요.</p>';
    return;
  }
  const first = $('#acf-first', panel), next = $('#acf-next', panel);
  const type = $('#aco-type', panel), original = $('#aco-original', panel);
  const types = $('#acf-result', panel), same = $('#aco-box', panel);
  $('#aco-tabs', panel).hidden = false;
  const mode = on => {
    if (types.hidden === on) return;
    types.hidden = on; same.hidden = !on;
    type.setAttribute('aria-pressed', String(!on));
    original.setAttribute('aria-pressed', String(on));
    next.onchange();
  };
  type.onclick = () => mode(false);
  original.onclick = () => mode(true);
  const dates = examDates(sorted.filter(x => pairs.some(p => p.first === x || p.next === x)));
  const option = (exam, i) => `<option value="${i}">${esc(dates.get(exam))} ${esc(exam.subject)} · ${esc(exam.title)}</option>`;
  const options = [...new Set(pairs.map(p => p.first))];
  first.innerHTML = options.map(option).join('');
  first.onchange = () => {
    const selected = options[first.selectedIndex];
    const later = pairs.filter(p => p.first === selected).map(p => p.next);
    next.innerHTML = later.map(option).join('');
    next.onchange = () => {
      types.replaceChildren(); same.replaceChildren();
      const second = later[next.selectedIndex];
      if (!types.hidden) return display(types, st, data.results, selected, second, dates);
      wireOriginal(same, { st, results: data.results, first: selected, next: second, dates,
        selected: () => !same.hidden && options[first.selectedIndex] === selected && later[next.selectedIndex] === second });
    };
    next.onchange();
  };
  first.onchange();
}
