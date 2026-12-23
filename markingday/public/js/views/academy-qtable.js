// 시험 만들기의 "엑셀 문항표 붙여 넣기": 번호·정답·배점·유형·내용을 한 번에 칸에 채워요. 저장은 선생님이 직접
import { $ } from '../core/util.js';
import { toast } from '../core/ui.js';
import { tagsText } from '../domain/academy.js';
import { parseQTable, qtableFill } from '../domain/academy-qtable.js';

export const qtableHtml = () => `<details class="acpaste" id="acqt"><summary>엑셀 문항표 붙여 넣기</summary>
  <p class="muted small" id="acqthelp">학원 시험지의 문항표를 엑셀에서 복사해 붙여 넣으세요. 한 줄에 한 문항이며, 칸 순서는 번호·정답·배점·유형·문항 내용입니다. 머리줄(번호, 정답 …)이 있으면 칸 순서가 달라도 됩니다. 배점·유형·내용은 비워도 됩니다.</p>
  <textarea id="acqttx" rows="5" placeholder="번호&#9;정답&#9;배점&#9;유형&#9;문항 내용&#10;1&#9;3&#9;4&#9;이차함수&#9;꼭짓점의 좌표를 구하시오&#10;2&#9;5&#9;4&#9;도형의 넓이" aria-label="붙여 넣을 문항표" aria-describedby="acqthelp"></textarea>
  <p class="muted small" id="acqtpv" role="status" aria-live="polite"></p>
  <button type="button" class="btn" id="acqtgo" disabled>시험 칸에 채우기</button></details>`;

const summary = (t, f, k) => {
  if (!t.rows.length) return `문항을 찾지 못했습니다. 첫 칸이 문항 번호인지 확인해 주세요.`;
  const parts = [`${f.n}문항`, `정답 ${f.n - f.missing}개`];
  if (f.points) parts.push('배점 있음'); if (f.tags) parts.push(`유형 ${new Set(f.tags.filter(Boolean)).size}개`); if (f.texts) parts.push(`문항 내용 ${f.texts.filter(Boolean).length}개`);
  const warn = [];
  if (f.missing) warn.push(`정답이 비었거나 1~${k} 밖인 문항 ${f.missing}개`);
  if (t.bad.length) warn.push(`읽지 못한 줄 ${t.bad.length}개(${t.bad.slice(0, 5).join(', ')}번째 줄)`);
  return parts.join(' · ') + (warn.length ? `. 확인 필요: ${warn.join(', ')}` : '');
};

// onTexts: 문항 내용이 있으면 저장할 때 같이 보관하도록 넘겨요(PDF로 읽은 것과 같은 자리)
export function wireQTable(form, onTexts) {
  const tx = $('#acqttx', form), pv = $('#acqtpv', form), go = $('#acqtgo', form);
  if (!tx) return;
  const read = () => { const k = +form.elements.k.value, t = parseQTable(tx.value, k); return { k, t, f: qtableFill(t) }; };
  tx.oninput = () => {
    if (!tx.value.trim()) { pv.textContent = ''; go.disabled = true; return; }
    const { k, t, f } = read(); pv.textContent = summary(t, f, k); go.disabled = !t.rows.length;
  };
  go.onclick = () => {
    const { f } = read(); if (!f.n) return;
    const E = form.elements;
    E.n.value = f.n; E.a.value = f.answers.join('');
    if (f.points) E.p.value = f.points.join(',');
    if (f.tags) E.tg.value = tagsText(f.tags);
    if (f.texts) onTexts(f.texts);
    E.a.dispatchEvent(new Event('input', { bubbles: true }));
    $('#acqt', form).open = false;
    toast(`${f.n}문항을 칸에 채웠습니다. 내용을 확인한 뒤 저장해 주세요.`);
  };
}
