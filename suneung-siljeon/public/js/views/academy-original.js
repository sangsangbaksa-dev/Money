// 유형 비교와 별개로 교사가 직접 확인한 두 시험의 같은 원문만 대조합니다.
import { $, esc } from '../core/util.js';
import { mendExam, nameLabels } from '../domain/academy.js';
import { watchSubmissions } from '../domain/academy-personal.js';
import { compareOriginal, originalKey, originalMap, originalPairError } from '../lib/academy-original.js';
import { heldSeats, printMark } from './academy-slips.js';
import { wireOriginalPrint } from './academy-original-print.js';
import { wireOriginalClip } from './academy-original-clip.js';

let session = 0;
for (const event of ['md-user', 'md-wipe']) globalThis.addEventListener?.(event, () => {
  session++;
  $('#aco-box')?.replaceChildren();
  $('#aco-save')?.remove();
});

// 재시험의 고유 번호까지 확정된 뒤에만 교사용 대조 줄을 냅니다. 학생용 번호표는 바꾸지 않습니다.
export function addOriginalReference(box, first, next, picked, current) {
  const numbers = picked.map(p => p.q).join(', ');
  const { pairs } = originalMap(first, next, numbers);
  if (!pairs) return;
  const section = document.createElement('details'), epoch = session;
  section.id = 'aco-save';
  section.innerHTML = `<summary>다음 수업에서 같은 문항 비교하기</summary>
    <p>원문 번호 · ${numbers}</p>
    <p class="small muted">이 화면을 나가기 전에 아래 한 줄을 보관하세요. 채점 후 누적 성적표에서 두 시험을 고르고 ‘같은 문항’에 붙여 넣으면 됩니다.</p>
    <div class="acform"></div>`;
  box.append(section);
  section.ontoggle = async () => {
    if (!section.open) return;
    section.ontoggle = null;
    const wrap = $('div', section);
    let mark;
    try { mark = await printMark(originalKey(first, next, pairs)); }
    catch { wrap.textContent = '대조 기호를 만들 수 없습니다. 위의 원문 번호를 따로 보관해 주세요.'; return; }
    if (!current() || !section.isConnected || epoch !== session) return;
    wrap.innerHTML = `<label>교사용 대조 한 줄<textarea readonly rows="2" id="aco-line"></textarea></label>
      <button type="button" class="btn" id="aco-copy">대조 한 줄 복사</button><span aria-live="polite" class="small"></span>`;
    const input = $('#aco-line', wrap), note = $('span', wrap);
    input.value = `M1 ${mark} ${numbers}`;
    $('#aco-copy', wrap).onclick = async () => {
      if (!current() || epoch !== session || !section.isConnected) return;
      try { await navigator.clipboard.writeText(input.value); note.textContent = '복사했습니다. 수업 메모에 붙여 넣어 보관하세요.'; }
      catch { input.focus(); input.select(); note.textContent = '선택한 줄을 직접 복사해 주세요.'; }
    };
  };
}

const outcomes = [['repeat', '다시 틀림'], ['fixed', '이번에 맞힘'], ['newMiss', '이번에 틀림'],
  ['kept', '두 번 다 맞힘'], ['missing', '확인 불가']];

function studentsHtml(rows, st, held, names) {
  return rows.map(row => {
    const student = st[row.seat - 1], id = String(row.seat).padStart(2, '0');
    const who = held.has(row.seat) ? '이름 확인 필요' : names[student.id];
    const [kind, label] = outcomes.find(([key]) => row[key].length);
    const count = `${label} ${row[kind].length}문항`;
    return `<details class="aco-person"><summary>${id} ${esc(who)} · ${count}${row.missing.length ? ` · 확인 불가 ${row.missing.length}문항` : ''}</summary>
      <div></div></details>`;
  }).join('');
}

function report(box, ctx, pairs, current) {
  const { st, first, next, results } = ctx;
  const rows = compareOriginal(st, results, first, next, pairs), held = heldSeats(st);
  const compared = rows.filter(r => r.missing.length < pairs.length);
  const repeat = compared.filter(r => r.repeat.length), safe = repeat.filter(r => !held.has(r.seat));
  const rest = compared.filter(r => !r.repeat.length), excluded = rows.length - compared.length;
  const withheld = repeat.length - safe.length, names = nameLabels(st);
  box.innerHTML = `<div class="aco-results"><h3>같은 문항을 다시 틀린 학생 ${repeat.length}명</h3>
    <p class="small muted">${compared.length}명 비교${excluded ? ` · 두 시험의 답안을 대조할 수 없는 ${excluded}명 제외` : ''}. 제출한 빈칸은 오답입니다. 답안이 남지 않은 문항은 확인 불가로 표시합니다.</p>
    ${withheld ? `<p class="small danger">이름으로 구분하기 어려운 ${withheld}명은 인쇄 명단에서 제외했습니다.</p>` : ''}
    <div class="aco-output acform"></div>
    ${compared.length ? '<p class="small muted">학생별로 펼쳐 원문 번호와 재시험 번호를 확인하세요.</p>' : ''}
    ${studentsHtml(repeat, st, held, names)}
    ${rest.length ? `<details><summary>다른 학생 ${rest.length}명</summary>${studentsHtml(rest, st, held, names)}</details>` : ''}</div>`;
  const people = [...repeat, ...rest];
  box.querySelectorAll('.aco-person').forEach((el, i) => {
    el.ontoggle = () => {
      const body = $('div', el);
      if (!current() || !el.open || body.childElementCount) return;
      body.innerHTML = '<p class="muted small">원문 번호 → 재시험 번호</p>' + outcomes.map(([key, label]) => {
        const list = people[i][key];
        return list.length ? `<p data-outcome="${key}"><b>${label}</b> · ${list.map(p => `${p.q} → ${p.no}`).join(', ')}</p>` : '';
      }).join('');
    };
  });
  if (safe.length) {
    const anchor = $('.aco-output', box), options = { ...ctx, pairs, rows: safe, current };
    wireOriginalPrint(anchor, { ...options, current: () => current() && ctx.fresh() });
    wireOriginalClip({ ...options, anchor });
  }
}

const mapHtml = pairs => `<div class="aco-window" tabindex="0" role="region" aria-label="번호 대조표">
  <table class="actable aco-map"><thead><tr><th>재시험</th><th>원문</th><th>정답</th><th>배점</th><th>유형</th></tr></thead>
  <tbody>${pairs.map(p => `<tr><th scope="row">${p.no}</th><td>${p.q}</td><td>${p.answer}</td><td>${p.points}</td><td>${esc(p.tag || '미지정')}</td></tr>`).join('')}</tbody></table></div>`;

export function wireOriginal(box, { st, results, first: a, next: b, dates, selected }) {
  const first = mendExam(a), next = mendExam(b), problem = originalPairError(first, next);
  if (problem) { box.innerHTML = `<p>${problem}</p>`; return; }
  const ctx = { st, results, first, next, dates: new Map([[first, dates.get(a)], [next, dates.get(b)]]) };
  box.innerHTML = `<div class="acform"><label>원문 번호 ${next.n}개
    <small class="muted">재시험 1번부터 원문 번호를 차례로 적거나 교사용 대조 한 줄을 붙여 넣으세요.</small>
    <textarea id="aco-source" rows="2" autocomplete="off" spellcheck="false" placeholder="번호 사이에 쉼표나 공백"></textarea></label>
    ${+next.n > 1 ? `<label class="aco-confirm aco-order"><input type="checkbox" autocomplete="off" id="aco-reordered">
      <span>문항 순서를 바꿔 출제했습니다.<small class="muted" id="aco-order-note" hidden></small></span></label>` : ''}
    <div class="aco-actions"><button type="button" id="aco-check" class="btn">번호 대조</button>
      <button type="button" id="aco-clear" class="link">지우기</button></div></div>
    <div id="aco-status" aria-live="polite" class="small"></div>
    <div id="aco-review"></div><div id="aco-report"></div>`;
  const input = $('#aco-source', box), review = $('#aco-review', box), output = $('#aco-report', box);
  const status = $('#aco-status', box), check = $('#aco-check', box), clear = $('#aco-clear', box);
  const order = $('#aco-reordered', box), hint = $('#aco-order-note', box);
  const epoch = session;
  let turn = 0;
  const reset = () => {
    turn++;
    review.replaceChildren(); output.replaceChildren();
    status.textContent = '';
    check.disabled = !input.value.trim();
    clear.hidden = !input.value;
    if (order) {
      order.disabled = /^\s*M1/i.test(input.value);
      if (order.disabled) order.checked = false;
      hint.hidden = !order.checked && !order.disabled;
      hint.textContent = order.disabled ? '교사용 대조 한 줄은 저장한 순서대로 확인합니다.' :
        '문제와 보기의 내용, 보기 순서는 그대로여야 합니다.';
    }
  };
  input.oninput = reset;
  if (order) order.onchange = reset;
  clear.onclick = () => { input.value = ''; if (order) order.checked = false; reset(); input.focus(); };
  reset();
  check.onclick = async () => {
    reset();
    const run = turn, raw = input.value, reordered = !!order?.checked;
    const live = () => run === turn && session === epoch && input.isConnected && selected() &&
      raw === input.value && reordered === !!order?.checked;
    const { error, pairs, mark } = originalMap(first, next, raw, { reordered });
    if (error) { status.textContent = error; return; }
    // 번호를 대조한 뒤 답안·시험 설정·동명이인 구별 기준이 바뀌면 예전 배부 번호를 쓰지 않습니다.
    const examKey = () => JSON.stringify([a, b].map(x => [x.id, x.org_id, x.class_id, x.subject, x.title,
      x.exam_date, x.n, x.choices, x.answers, x.points, x.tags]));
    const key = examKey(), contacts = st.map(s => s.parent_contact);
    const before = watchSubmissions(st, results[first.id]), after = watchSubmissions(st, results[next.id]);
    const fresh = () => key === examKey() && contacts.every((v, i) => v === st[i]?.parent_contact) &&
      before(results[first.id]) && after(results[next.id]);
    const verified = () => {
      if (!live()) return false;
      if (fresh()) return true;
      reset();
      status.textContent = '시험이나 답안이 바뀌었습니다. 성적표를 다시 열어 대조해 주세요.';
      return false;
    };
    if (mark) {
      let expected;
      try { expected = await printMark(originalKey(first, next, pairs)); }
      catch { if (live()) status.textContent = '대조 기호를 확인할 수 없습니다. 보안 연결에서 다시 열어 주세요.'; return; }
      if (!live()) return;
      if (mark !== expected) { status.textContent = '대조 기호가 다릅니다. 두 시험과 보관한 한 줄을 다시 확인해 주세요.'; return; }
    }
    if (!verified()) return;
    const sameDay = first.exam_date === next.exam_date;
    const label = mark ? '대조 기호 일치' : reordered ? '입력한 순서로 직접 대조' : '번호표 직접 대조';
    review.innerHTML = `<p><b>${label}</b> · ${pairs.length}문항</p>
      <p class="small muted">정답과 배점, 유형이 같아도 다른 문제일 수 있습니다. 두 시험지에서 원문을 확인해 주세요.</p>
      ${mapHtml(pairs)}
      <label class="aco-confirm"><input type="checkbox" id="aco-confirm">
        ${sameDay ? '같은 날 치른 두 시험의 순서를 확인했습니다. ' : ''}두 시험의 문제와 보기가 같고, 보기 순서도 같습니다.</label>`;
    const confirm = $('#aco-confirm', review);
    confirm.onchange = () => {
      output.replaceChildren();
      if (!verified()) return;
      if (confirm.checked) report(output, { ...ctx, fresh }, pairs, () => live() && confirm.isConnected && confirm.checked);
    };
  };
}
