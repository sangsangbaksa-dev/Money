import { SUBJ } from '../core/state.js';
import { head, icon, toast } from '../core/ui.js';
import { $, $$, app } from '../core/util.js';
import { naesinSpec } from '../domain/data.js';
import { renderOMR } from '../exam/omr.js';

// ───────── 인쇄용 OMR ─────────
export function print() {
  const items = [['kor', '국어'], ['math', '수학 · 단답형 포함'], ['eng', '영어'], ['hist', '한국사'], ['tam1', '탐구'], ['n25', '내신 25문항'], ['n30', '내신 30문항']];
  app.innerHTML = head('인쇄용 OMR 답안지') + `<div class="card"><p class="muted">고르면 빈 답안지로 인쇄 창이 열립니다. 인쇄 창에서 PDF로 저장할 수도 있습니다. 종이로 푼 뒤 시험 설정에서 "종이에 풀기"를 고르면 채점할 수 있습니다.</p>
  <div class="plist">${items.map(([k, n]) => `<button class="qa" data-pk="${k}">${icon('print')}<b>${n}</b><span>A4 가로</span></button>`).join('')}</div></div><div id="printsheet"></div>`;
  $$('[data-pk]').forEach(b => b.onclick = () => {
    const k = b.dataset.pk, nq = k[0] === 'n' ? +k.slice(1) : 0;
    const spec = nq ? naesinSpec({ q: nq, subject: '내신' }) : SUBJ()[k];
    renderOMR($('#printsheet'), { key: k, spec, marks: {}, edits: 0, title: k === 'tam1' ? '탐구' : spec.name, choice: k === 'tam1' ? '' : null }, nq ? 'naesin' : 'suneung');
    document.body.classList.add('printing');
    const done = () => document.body.classList.remove('printing');
    window.addEventListener?.('afterprint', done, { once: true });
    try { window.print(); } catch { toast('이 화면에서는 인쇄가 막혀 있습니다'); done(); }
    // iOS Safari는 print()가 바로 돌아와요. 1.5초 뒤에 지우면 인쇄 미리보기가 앱 화면으로 바뀌어서 afterprint를 기다려요
    if (!('onafterprint' in window)) setTimeout(done, 4000);
  });
}
