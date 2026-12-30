import { ClipError } from './clip-document.js';
import { clipTransfer, collect } from './clip-transfer.js';

// 직접 선택한 내용과 위치표는 유지하고, 사용자가 확인한 새 번호만 뒤에 보탭니다.
export function clipActions(el, basket, context) {
  const { book, begin, complete, available, valid, finder, page, pages, show, reviewing } = context;
  const { run, received } = clipTransfer(el, basket, context);
  const fixed = pages.size > 0, input = el('numbers'), start = el('many'), host = el('proof');
  let destroy, requested = [];
  function dispose() {
    destroy?.();
    destroy = null;
    requested = [];
    host.replaceChildren();
  }
  const notice = (text, error = false) => {
    const status = el('many-status');
    status.toggleAttribute('data-error', error);
    status.textContent = text;
    if (text) status.scrollIntoView({ block:'nearest' });
  };
  function back() {
    if (!reviewing()) return;
    dispose();
    show('edit');
    start.focus();
  }
  function accept(batch) {
    if (!reviewing() || !batch.length) return;
    try { basket.append(batch); }
    catch {
      el('note').textContent = '선택한 문제를 담지 못했습니다. 조금 줄여서 다시 시도해 주세요.';
      el('note').hidden = false;
      return;
    }
    const remaining = requested.filter(n => !batch.some(row => row.number === n));
    dispose();
    show('edit');
    if (input) input.value = remaining.join(', ');
    received();
    const more = remaining.length ? ' 담지 않은 번호는 입력란에 남겨 뒀습니다.' : '';
    notice(batch.length + '문제를 담았습니다.' + more);
    if (remaining.length) input.focus({ preventScroll:true });
    else if (basket.ready()) el('review').focus();
  }
  async function lookup() {
    if (!available() || !book()) return;
    notice('');
    const job = begin('문제 번호와 인쇄할 범위를 찾고 있습니다.');
    try {
      let questions;
      if (fixed) questions = basket.missing().map(number => ({ number, page:pages.get(number) }));
      else {
        const { parseClipNumbers } = await import('./clip-numbers.js');
        if (!valid(job)) return;
        const numbers = parseClipNumbers(input.value);
        const used = new Set(basket.positions().map(r => r.number));
        const conflicts = numbers.filter(n => used.has(n));
        if (conflicts.length) throw new ClipError('이미 담은 ' + conflicts.join(', ') + '번을 빼고 입력해 주세요.');
        questions = numbers.map(number => ({ number }));
      }
      if (!questions.length) return;
      const { rows, skipped, limited } = await finder.many(questions, page(), job) || {};
      if (!valid(job)) return;
      if (!rows?.length) throw new ClipError((limited ? '현재 쪽에서 ' : '') +
        '문제 범위를 구분하기 어렵습니다. 원문에서 직접 선택해 주세요.');
      const plan = basket.plan(rows);
      const { showProposals } = await import('./clip-proof.js');
      if (!valid(job)) return;
      const batch = await collect(book(), plan, job, valid);
      if (!batch || !valid(job)) return;
      if (input) requested = questions.map(q => q.number);
      show('proof');
      try { destroy = showProposals(host, { batch, skipped, limited }, { accept, back }); }
      catch (err) { dispose(); show('edit'); throw err; }
    } catch (err) {
      if (valid(job)) notice(err instanceof ClipError ? err.message : '여러 번호를 찾지 못했습니다. 한 문제씩 골라 주세요.', true);
    } finally { complete(job); }
  }
  start.onclick = lookup;
  if (input) {
    input.oninput = () => notice('');
    input.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing && (e.ctrlKey || e.metaKey)) { e.preventDefault(); lookup(); }
    };
  }
  return { dispose, back, run };
}
