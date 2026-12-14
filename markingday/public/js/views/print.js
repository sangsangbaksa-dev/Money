import { SUBJ } from '../core/state.js';
import { head, icon, toast } from '../core/ui.js';
import { $, $$, app } from '../core/util.js';
import { naesinSpec } from '../domain/data.js';
import { renderOMR } from '../exam/omr.js';

// ───────── 인쇄용 OMR ─────────
export function print() {
  const items = [['kor', '국어'], ['math', '수학 · 단답형 포함'], ['eng', '영어'], ['hist', '한국사'], ['tam1', '탐구'], ['n25', '내신 25문항'], ['n30', '내신 30문항']];
  app.innerHTML = head('인쇄용 OMR 답안지') + `<div class="card"><p class="muted">고르면 빈 답안지로 인쇄 창이 열려요. 인쇄 창에서 PDF로 저장할 수도 있어요. 종이로 푼 뒤 시험 설정에서 "종이에 풀기"를 고르면 채점할 수 있어요.</p>
  <div class="plist">${items.map(([k, n]) => `<button class="qa" data-pk="${k}">${icon('print')}<b>${n}</b><span>A4 가로</span></button>`).join('')}</div></div><div id="printsheet"></div>`;
  $$('[data-pk]').forEach(b => b.onclick = () => {
    const k = b.dataset.pk, nq = k[0] === 'n' ? +k.slice(1) : 0;
    const spec = nq ? naesinSpec({ q: nq, subject: '내신' }) : SUBJ()[k];
    renderOMR($('#printsheet'), { key: k, spec, marks: {}, edits: 0, title: k === 'tam1' ? '탐구' : spec.name, choice: k === 'tam1' ? '' : null }, nq ? 'naesin' : 'suneung');
    document.body.classList.add('printing');
    try { window.print(); } catch { toast('이 화면에서는 인쇄가 막혀 있어요'); }
    setTimeout(() => document.body.classList.remove('printing'), 1500);
  });
}
