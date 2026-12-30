// 학생용에는 두 번호만 넣습니다. 정답이 있는 교사용 대조표를 복사하지 않습니다.
import { app } from '../core/util.js';
import { printInProgress, printPageOnly } from '../core/ui.js';

export function wireNumberSheet(button, numbers, current) {
  const live = () => button.isConnected && current();
  const valid = numbers.length > 0 && numbers.length <= 100 && numbers.every((q, i) =>
    Number.isInteger(q) && q > (numbers[i - 1] || 0) && q <= 100);
  if (!valid) { button.disabled = true; return; }
  const columns = Math.ceil(numbers.length / 25);
  const perColumn = Math.ceil(numbers.length / columns);
  const table = start => `<table>
    <thead><tr><th scope="col">재시험</th><th scope="col">원문</th></tr></thead><tbody>
    ${numbers.slice(start, start + perColumn).map((q, i) =>
      `<tr><th scope="row">${start + i + 1}</th><td>${q}</td></tr>`).join('')}
    </tbody></table>`;
  button.onclick = () => {
    if (!live() || printInProgress()) return;
    const paper = document.createElement('section');
    paper.className = 'acrd-paper acpr';
    paper.innerHTML = `<h2>재시험 문항 번호표</h2>
      <p>원문 번호로 문제를 찾고, 답안지에는 재시험 번호에 맞춰 표시하세요.</p>
      <div>${Array.from({ length: columns }, (_, i) => table(i * perColumn)).join('')}</div>`;
    app.append(paper);
    const remove = () => paper.remove();
    if (!printPageOnly('acprinting', remove, 50, () => paper.isConnected && live())) remove();
  };
}
