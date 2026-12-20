// 채점 칸의 "엑셀에서 답 붙여 넣기": 붙여 넣은 표를 읽어 학생 칸에 채워요. 저장은 선생님이 "모두 저장"으로
import { $, $$, esc } from '../core/util.js';
import { toast } from '../core/ui.js';
import { parsePasted, planFill, pasteSummary } from '../domain/academy-paste.js';

export const pasteHtml = x => `<details class="acpaste"><summary>엑셀에서 답 붙여 넣기</summary>
  <p class="muted small" id="acpastehelp">엑셀에서 이름과 답 칸을 같이 골라 복사한 뒤 여기에 붙여 넣어요. 한 줄에 한 학생, 이름 다음에 답을 한 칸에 이어서(13245) 써도 되고 문항마다 한 칸씩 써도 돼요. 안 칠한 문항은 빈칸이나 0, -로 둬요.</p>
  <textarea id="acpastetx" rows="5" placeholder="김민준&#9;13245…&#10;이서연&#9;1&#9;3&#9;2…" aria-label="붙여 넣을 답 (${esc(String(x.n))}문항)" aria-describedby="acpastehelp"></textarea>
  <p class="muted small" id="acpastepv" role="status" aria-live="polite" tabindex="-1"></p>
  <button type="button" class="btn" id="acpastego" disabled>칸에 채우기</button></details>`;

// rows: 채점 줄(.acgr, data-sid). 채운 줄은 기존 oninput이 점수를 바로 다시 계산해요
export function wirePaste(x, st) {
  const tx = $('#acpastetx'), pv = $('#acpastepv'), go = $('#acpastego');
  if (!tx) return;
  const cur = () => Object.fromEntries($$('.acgr').map(r => [r.dataset.sid, $('input', r).value]));
  const read = () => { const p = parsePasted(tx.value, st, x.n, x.choices); return { p, plan: planFill(p, cur(), x.n, x.choices) }; };
  const show = () => {
    if (!tx.value.trim()) { pv.textContent = ''; go.disabled = true; return; }
    const { p, plan } = read(); pv.textContent = pasteSummary(p, plan); go.disabled = !plan.fill.length;
  };
  tx.oninput = show;
  go.onclick = () => {
    const { plan } = read(); // 미리보기 뒤에 칸을 고쳤을 수 있어서 누를 때 다시 견줘요
    for (const f of plan.fill) {
      const row = $$('.acgr').find(r => r.dataset.sid === f.sid), inp = row && $('input', row);
      if (!inp) continue;
      inp.value = f.value; inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
    show(); if (pv.textContent) pv.focus();
    toast(plan.fill.length ? `${plan.fill.length}명 칸에 채웠어요. 확인하고 "입력한 것 모두 저장"을 눌러 주세요` : '채울 학생이 없어요');
  };
}
