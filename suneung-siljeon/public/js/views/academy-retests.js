// 개인별로 다른 시험지를 쓴 반도 한 본시험을 기준으로 비교합니다. 기존 성적표의 8회 범위는 그대로 둡니다.
import { $, $$, esc, pad } from '../core/util.js';
import { mapLimit } from '../core/pool.js';
import { byExam, nameLabels } from '../domain/academy.js';
import { canCompare, compareFollowup } from '../lib/academy-followup.js';
import { validDay } from '../lib/calendar-day.js';
import { heldSeats } from './academy-slips.js';
import { retestDates, wireRetestPrint } from './academy-retest-print.js';

const latest = (a, b) => byExam(b, a);
const owns = (object, key) => !!object && Object.hasOwn(object, key);
const belongs = (s, x) => (!s.class_id || s.class_id === x.class_id) && (!s.org_id || s.org_id === x.org_id);
const badRecords = Symbol('badRecords');
function examLabels(exams, dates = retestDates(exams)) {
  return new Map(exams.map(x => [x.id, [dates.get(x.id), x.subject, x.title].filter(Boolean).join(' · ')]));
}

// 날짜가 가장 늦은 응시 한 건만 씁니다. 같은 날이면 이름·생성 시각으로 순서를 추정하지 않습니다.
// 최근 답안이 불완전해도 이전 회차를 대신 집계하지 않습니다.
export function compareRetests(st, first, exams, results, picks = new Map(), labels = examLabels(exams)) {
  const tests = [...new Map(exams.filter(x => canCompare(first, x)).map(x => [x.id, x])).values()].sort(latest);
  const rows = [], ids = new Set(), selected = new Map();
  st.forEach((s, i) => {
    if (!s?.id || !belongs(s, first) || ids.has(s.id)) return;
    ids.add(s.id);
    const attempts = tests.filter(x => owns(results[x.id], s.id));
    const row = { seat: i + 1, attempts: attempts.length, options: [], types: [], repeat: false };
    rows.push(row);
    if (!attempts.length) { row.reason = '재시험 기록 없음'; return; }
    if (!owns(results[first.id], s.id)) { row.reason = '본시험 기록 없음'; return; }
    const recent = attempts.filter(x => x.exam_date === attempts[0].exam_date);
    row.options = recent.map(x => labels.get(x.id));
    const choice = row.options.length === 1 ? 0 : picks.get(row.seat);
    const exam = recent[choice];
    if (!exam) { row.reason = '같은 날 본 시험 선택 필요'; return; }
    row.exam = row.options[choice];
    row.examId = exam.id;
    if (!selected.has(exam)) selected.set(exam, []);
    selected.get(exam).push(row);
  });

  for (const [exam, people] of selected) {
    const roster = people.map(row => st[row.seat - 1]);
    const { groups } = compareFollowup(roster, results, first, exam);
    for (const g of groups) {
      for (const { seat, ...r } of g.rows) {
        const row = people[seat - 1];
        row.types.push({ ...r, tag: g.tag, firstTotal: g.firstTotal, nextTotal: g.nextTotal });
        if (r.again) row.repeat = true;
      }
    }
    for (const row of people) {
      if (!groups.length) row.reason = '공통 유형과 정답 확인 필요';
      else if (!row.types.length) row.reason = '문항별 답안 확인 필요';
      else row.skipped = groups.length - row.types.length;
    }
  }
  const compared = rows.filter(r => r.types.length);
  return { rows, compared: compared.length, repeat: compared.filter(r => r.repeat).length };
}

function showRetests(box, st, first, selected, results, labels, dates, current) {
  const names = nameLabels(st), held = heldSeats(st), picks = new Map();
  const student = row => pad(row.seat) + ' ' + esc(names[st[row.seat - 1].id]) + (held.has(row.seat) ? ' · 동명이인 확인' : '');
  const choices = row => `<label>${student(row)}<select data-acmany-choice="${row.seat}">
    <option value="">재시험을 선택하세요</option>${row.options.map((x, i) =>
      `<option value="${i}"${row.exam === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
  const detail = row => `<li><div><b>${student(row)}</b>
    <div class="muted small">${esc(row.exam)}${row.attempts > 1 ? ` · ${row.attempts}회 중 1회 반영` : ''}</div></div>
    <div>${row.types.map(t => `<div>${esc(t.tag)} · ${t.firstRight}/${t.firstTotal} → ${t.nextRight}/${t.nextTotal}${t.again
      ? ` <strong>다시 틀림 · ${t.wrong.join(', ')}번</strong>` : ''}</div>`).join('')}
    ${row.skipped ? `<small>답안이 불완전한 공통 유형 ${row.skipped}개 제외</small>` : ''}</div></li>`;
  const list = rows => `<ul class="acmany-list">${rows.map(detail).join('')}</ul>`;
  const paint = () => {
    if (!current()) { box.replaceChildren(); return; }
    const { rows, compared, repeat } = compareRetests(st, first, selected, results, picks, labels);
    const tied = rows.filter(r => r.options.length > 1), excluded = rows.filter(r => r.reason);
    const again = rows.filter(r => r.repeat), rest = rows.filter(r => !r.reason && !r.repeat);
    const totals = new Map();
    for (const row of again) for (const t of row.types) if (t.again) totals.set(t.tag, (totals.get(t.tag) || 0) + 1);
    const counts = [...totals].sort((a, b) => b[1] - a[1]).map(([tag, n]) => `${esc(tag)} ${n}명`).join(' · ');
    const empty = selected.filter(x => !st.some(s => owns(results[x.id], s.id)));
    box.innerHTML = `<p role="status"><b>${compared ? `비교 ${compared}명 · 반복 오답 ${repeat}명` : '비교할 답안이 없습니다.'}</b>
      ${excluded.length ? ` · 제외 ${excluded.length}명` : ''}</p>
      ${empty.length ? `<p class="muted small">현재 명단의 채점 기록이 없는 시험 · ${empty.map(x => esc(x.title)).join(', ')}</p>` : ''}
      ${tied.length ? `<div class="acmany-ties acform"><p>같은 날 여러 시험을 본 학생은 마지막으로 본 시험을 선택해 주세요. 선택 전까지 집계에서 제외합니다.</p>${tied.map(choices).join('')}</div>` : ''}
      ${again.length ? '<div id="acmany-output"></div>' : ''}
      ${compared ? '<p class="muted small">이름 앞 숫자는 학생 번호입니다. 유형별 정답 수는 본시험 → 재시험 순서로 표시합니다.</p>' : ''}
      ${again.length ? `<h3>보강할 유형</h3><p>${counts}</p>${list(again)}` : ''}
      ${rest.length ? `<details><summary>비교한 유형에서 반복 오답이 없는 학생 ${rest.length}명</summary>${list(rest)}</details>` : ''}
      ${excluded.length ? `<details${compared ? '' : ' open'}><summary>비교에서 제외한 학생 ${excluded.length}명</summary>
        <ul class="acmany-list">${excluded.map(row => `<li><span>${student(row)}</span><span>${row.reason}${row.exam ? ` · ${esc(row.exam)}` : ''}</span></li>`).join('')}</ul></details>` : ''}`;
    if (again.length) wireRetestPrint({ box: $('#acmany-output', box), st, held, first, rows, dates, current });
    for (const input of $$('[data-acmany-choice]', box)) input.onchange = () => {
      const seat = +input.dataset.acmanyChoice;
      if (input.value === '') picks.delete(seat); else picks.set(seat, +input.value);
      paint();
      $('select[data-acmany-choice="' + seat + '"]', box)?.focus({ preventScroll: true });
    };
  };
  paint();
}

// 최근 성적표에 없는 선택 회차만 읽습니다. 일부 조회가 실패한 상태로 인원을 확정하지 않습니다.
async function loadSelected(exams, loaded, read, live) {
  const results = Object.create(null);
  await mapLimit(exams, 4, async x => {
    if (!live()) return;
    if (owns(loaded, x.id)) { results[x.id] = loaded[x.id]; return; }
    const records = await read(x.id);
    if (!live()) return;
    if (!Array.isArray(records)) throw badRecords;
    const rows = Object.create(null);
    for (const row of records) {
      if (!row?.roster_id || owns(rows, row.roster_id) || (row.exam_id && row.exam_id !== x.id)) throw badRecords;
      rows[row.roster_id] = row;
    }
    results[x.id] = rows;
  });
  return results;
}

export function mountRetests({ root, st, org, cls, exams, loaded, read, current }) {
  if (!root || !st.length || !org?.id || !cls?.id || (cls.org_id && cls.org_id !== org.id)) return;
  const all = exams.filter(x => x?.id && x.org_id === org.id && x.class_id === cls.id &&
    typeof x.subject === 'string' && x.subject.trim() && validDay(x.exam_date)).sort(latest);
  if (all.length < 3) return;
  const bases = all.filter(first => all.some(next => canCompare(first, next)));
  if (!bases.length) return;
  const dates = retestDates(all), labels = examLabels(all, dates);
  const panel = document.createElement('details');
  panel.className = 'card';
  panel.id = 'acmany';
  panel.innerHTML = `<summary>여러 재시험 모아 보기</summary>
    <p class="small muted">본시험과 같은 과목의 재시험을 골라 주세요. 여러 번 응시한 학생은 가장 최근 시험 한 번만 반영합니다.</p>
    <div class="acform"><label>본시험<select id="acmany-base"><option value="">본시험을 선택하세요</option>
      ${bases.map((x, i) => `<option value="${i}">${esc(labels.get(x.id))}</option>`).join('')}</select></label></div>
    <div id="acmany-pick"></div><div id="acmany-report"></div>`;
  root.append(panel);
  const base = $('#acmany-base', panel), pick = $('#acmany-pick', panel), report = $('#acmany-report', panel);
  let version = 0;
  base.onchange = () => {
    version++;
    pick.replaceChildren();
    report.replaceChildren();
    if (base.value === '') return;
    const first = bases[+base.value];
    const tests = all.filter(x => canCompare(first, x));
    pick.innerHTML = `<div class="acmany-head"><b>재시험 ${tests.length}개</b><button type="button" class="link" id="acmany-all">전체 선택</button></div>
      <div class="acmany-checks">${tests.map((x, i) => `<label><input type="checkbox" value="${i}"><span>${esc(labels.get(x.id))}</span></label>`).join('')}</div>
      <label class="acmany-same" hidden><input type="checkbox" id="acmany-day">같은 날 선택한 시험은 본시험이 끝난 뒤에 치렀습니다.</label>
      <button type="button" class="btn" id="acmany-go" disabled>재시험을 선택하세요</button>`;
    const inputs = $$('.acmany-checks input', pick), day = $('#acmany-day', pick);
    const action = $('#acmany-go', pick), toggle = $('#acmany-all', pick);
    const checked = () => inputs.filter(el => el.checked).map(el => tests[+el.value]);
    const update = event => {
      version++;
      report.replaceChildren();
      const chosen = checked(), sameDay = chosen.some(x => x.exam_date === first.exam_date);
      if (event?.target !== day) day.checked = false;
      day.closest('label').hidden = !sameDay;
      action.disabled = !chosen.length || (sameDay && !day.checked);
      action.textContent = chosen.length ? `재시험 ${chosen.length}개 비교하기` : '재시험을 선택하세요';
      toggle.textContent = chosen.length === tests.length ? '선택 해제' : '전체 선택';
    };
    pick.onchange = update;
    toggle.onclick = () => {
      const all = checked().length !== tests.length;
      for (const el of inputs) el.checked = all;
      update();
    };
    action.onclick = async () => {
      if (action.disabled || !current()) return;
      const seq = ++version, live = () => version === seq && action.isConnected && current();
      const chosen = checked();
      action.disabled = true;
      report.innerHTML = '<p role="status">선택한 시험의 채점 기록을 확인하고 있습니다.</p>';
      try {
        const results = await loadSelected([first, ...chosen], loaded, read, live);
        if (live()) showRetests(report, st, first, chosen, results, labels, dates, current);
      } catch (error) {
        if (live()) report.innerHTML = `<p role="alert">시험 결과를 모두 확인하지 못했습니다. ${error === badRecords
          ? '선택한 시험의 학생별 채점 기록이 중복되거나 잘못 연결됐는지 확인해 주세요.' : '선택한 시험은 그대로입니다. 다시 시도해 주세요.'}</p>`;
      } finally {
        if (live()) { action.disabled = false; version++; }
      }
    };
  };
}
