// 번호 대조를 마친 두 시험에서 실제로 다시 틀린 원문만 개인 복습지에 담습니다.
import { wireAcademyClinic } from './academy-clinic.js';
import { printInProgress } from '../core/ui.js';
import { personalReview } from '../domain/academy-personal.js';
import { wireAcademyReturn } from './academy-return.js';

const maxQuestions = 25;

// 공통 재시험과 같은 제출·소속 검사를 두 번 적용합니다. 25문제를 넘겨도 뒤 문항까지 검사합니다.
function missed(exam, st, records, numbers) {
  const bySeat = new Map(), demo = exam.org_id === 'demo-o' && exam.class_id === 'demo-c';
  numbers.sort((a, b) => a - b);
  for (let i = 0; i < numbers.length; i += maxQuestions) {
    const group = personalReview(exam, st, records, numbers.slice(i, i + maxQuestions), demo);
    for (const row of group.personal) {
      if (!bySeat.has(row.seat)) bySeat.set(row.seat, new Set());
      for (const n of row.numbers) bySeat.get(row.seat).add(n);
    }
  }
  return bySeat;
}

function recipients({ first, next, pairs, st, rows, results }) {
  const before = missed(first, st, results[first.id], pairs.map(p => p.q));
  const after = missed(next, st, results[next.id], pairs.map(p => p.no));
  const reference = new Map(pairs.map(p => [p.no, p.q]));
  return rows.flatMap(({ seat, repeat, missing }) => {
    if (!repeat.length || missing.length || !repeat.every(p => reference.get(p.no) === p.q &&
        before.get(seat)?.has(p.q) && after.get(seat)?.has(p.no))) return [];
    return [{ seat, wrong: new Set(repeat.map(p => p.q)) }];
  });
}

export function wireOriginalClip(options) {
  const { anchor, rows, current, fresh } = options;
  const box = document.createElement('section');
  box.className = 'aco-clip-panel';
  anchor.after(box);
  const changed = '명단이나 답안이 달라졌습니다. 성적표를 다시 열어 두 시험을 대조해 주세요.';
  if (!fresh()) { box.textContent = changed; return; }
  const people = recipients(options);
  if (!people.length) {
    box.innerHTML = '<p class="small muted">개인 복습지를 만들려면 학생 명단과 두 시험의 제출 답안을 확인해 주세요.</p>';
    return;
  }
  const union = [...new Set(people.flatMap(r => [...r.wrong]))].sort((a, b) => a - b);
  const limit = union.length > maxQuestions;
  box.innerHTML = `<h4>개인 복습지</h4>
    <p class="small muted">기준 시험 PDF에서 두 번 모두 틀린 문제를 고릅니다. 배부 번호는 보강 명단의 학생 번호와 같습니다.</p>
    ${rows.length > people.length ? `<p class="small muted">명단이나 제출 답안이 불완전한 ${rows.length - people.length}명은 복습지에서 제외했습니다.</p>` : ''}
    ${limit ? `<fieldset><legend>원문 ${union.length}문항 중 최대 ${maxQuestions}개 선택</legend>
      <div>${union.map(q => `<label><input type="checkbox" value="${q}">${q}번</label>`).join('')}</div>
    </fieldset>` : ''}
    <div class="aco-clip-line"><p class="small" id="aco-clip-count" aria-live="polite"></p>
      ${limit ? '<button type="button" class="link" id="aco-clip-clear">선택 해제</button>' : ''}</div>
    <button class="btn" type="button" id="aco-clip" aria-haspopup="dialog" aria-describedby="aco-clip-count">개인 복습지 만들기</button>
    <p class="small" role="status"></p>`;
  const button = box.querySelector('#aco-clip'), status = box.querySelector('[role=status]');
  const count = box.querySelector('#aco-clip-count'), inputs = [...box.querySelectorAll('input')];
  const clear = box.querySelector('#aco-clip-clear');
  const selected = () => limit ? union.filter((q, i) => inputs[i].checked) : union;
  const panel = box.closest('#acfollow');
  let selection, personal, pending = false, cancel;
  const ready = () => box.isConnected && (!panel || panel.open) && current() && fresh();
  const same = () => !limit || inputs.every((el, i) => el.checked === selection.includes(union[i]));
  const host = document.createElement('div');
  const saving = () => host.dataset.clinicSaving === 'true';
  const file = wireAcademyReturn({ host: box, prefix: 'aco', busy: saving,
    current: () => !pending && !button.disabled && same() && ready() });
  function update() {
    cancel?.();
    selection = selected();
    // 재시험 순서와 상관없이 편집기에서 고른 원문 순서를 학생별로도 유지합니다.
    personal = people.map(({ seat, wrong }) => ({ seat, numbers: selection.filter(q => wrong.has(q)) }))
      .filter(r => r.numbers.length);
    button.disabled = !personal.length || selection.length > maxQuestions;
    file.update(button.disabled ? [] : personal);
    count.textContent = selection.length ? `원문 ${selection.length}문항 · ${personal.length}명 배부` : '문항을 선택하세요.';
    if (clear) clear.disabled = !selection.length;
    status.textContent = '';
    for (const el of inputs) el.disabled = !el.checked && selection.length >= maxQuestions;
  }
  if (limit) {
    box.onchange = event => { if (inputs.includes(event.target)) update(); };
    clear.onclick = () => { inputs.forEach(el => { el.checked = false; }); update(); };
  }
  update();
  box.append(host);
  const busy = () => pending || file.isSaving() || printInProgress() || !!document.getElementById('clip-sheet');
  wireAcademyClinic({
    host, current:ready, busy,
    personal:people.map(({ seat, wrong }) => ({ seat, numbers:[...wrong].sort((a,b) => a-b) })),
    openPaper:(group, valid, trigger) => edit(group.personal, group.numbers, valid, trigger),
  });
  button.onclick = () => edit(personal, selection, same, button);

  async function edit(rows, numbers, valid, trigger) {
    if (busy() || saving() || trigger.disabled || !numbers.length || numbers.length > maxQuestions) return;
    if (!ready() || !valid()) { status.textContent = changed; return; }
    file.fold();
    cancel?.();
    const questions = numbers.map(number => ({ number })), token = new AbortController();
    let expired = false;
    const live = () => {
      if (expired || token.signal.aborted) return false;
      expired = !ready() || !valid();
      return !expired;
    };
    if (!live()) return;
    let close;
    const watcher = new MutationObserver(() => { if (!live()) stop(); });
    function stop() {
      if (token.signal.aborted) return;
      token.abort();
      watcher.disconnect();
      close?.();
      cancel = null;
      pending = false;
      trigger.removeAttribute('aria-busy');
      status.textContent = '';
    }
    cancel = stop;
    watcher.observe(document.getElementById('app') || document.body, { childList: true, subtree: true });
    if (panel) watcher.observe(panel, { attributes: true, attributeFilter: ['open'] });
    for (const e of ['hashchange', 'pagehide', 'popstate', 'md-user', 'md-wipe'])
      window.addEventListener(e, stop, { signal: token.signal });
    pending = true;
    trigger.setAttribute('aria-busy', 'true');
    status.textContent = 'PDF 편집기를 여는 중입니다.';
    try {
      const { openClipSheet } = await import('../lib/clip-sheet.js');
      if (!live() || printInProgress() || document.getElementById('clip-sheet')) return stop();
      trigger.focus({ preventScroll: true });
      close = openClipSheet({ mode: 'class', questions, personal: rows, personalFirst: true, current: live });
      document.getElementById('clip-sheet')?.addEventListener('close', stop, { once:true, signal:token.signal });
      pending = false;
      status.textContent = '';
      trigger.removeAttribute('aria-busy');
    } catch {
      if (token.signal.aborted) return;
      stop();
      status.textContent = '편집기를 열지 못했습니다. 다시 시도하거나 보강 명단을 인쇄해 주세요.';
    }
  }
}
