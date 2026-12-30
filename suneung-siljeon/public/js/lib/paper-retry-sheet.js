// 학생이 가지고 있는 종이 시험지와 함께 씁니다. 과목과 원문 번호 외에 채점 자료는 받지 않습니다.
import { SUBJECTS28 } from '../domain/data.js';

const invalid = () => new Error('과목과 다시 풀 문항 번호를 확인해 주세요.');

function column(numbers) {
  return `<table>
    <colgroup><col><col><col><col></colgroup>
    <thead><tr><th>원문</th><th>두 번째 답</th><th>확인</th><th>헷갈린 이유</th></tr></thead>
    <tbody>${numbers.map(n => `<tr><th scope="row" data-retry-number="${n}">${n}번</th>
      <td></td><td><i></i></td><td></td></tr>`).join('')}</tbody>
  </table>`;
}

export function renderRetrySheet(host, subject, numbers) {
  if (host?.id !== 'paper-retry-sheet') throw invalid();
  host.replaceChildren();
  const spec = Object.values(SUBJECTS28).find(s => s.name === subject?.name && s.q === subject.q);
  if (!spec || !Array.isArray(numbers) || !numbers.length || numbers.length > Math.min(spec.q, 45) ||
      Reflect.ownKeys(numbers).length !== numbers.length + 1) throw invalid();
  const selected = [];
  for (let i = 0; i < numbers.length; i++) {
    const n = numbers[i];
    if (!Object.hasOwn(numbers, i) || !Number.isInteger(n) || n <= (selected.at(-1) ?? 0) || n > spec.q) throw invalid();
    selected.push(n);
  }
  // 23행까지 한 단, 그 이상은 왼쪽부터 두 단에 나눕니다. 남는 높이는 풀이 공간으로 둡니다.
  const count = selected.length, rows = count > 23 ? Math.ceil(count / 2) : count;
  const height = rows <= 8 ? 17 : rows <= 12 ? 14 : rows <= 16 ? 12 : rows <= 19 ? 11 : 9.6;
  const lines = Math.floor((210 - rows * height) / 10);
  host.style.setProperty('--retry-row', height + 'mm');
  host.innerHTML = `<div class="retry-heading">
      <div><strong></strong><span>${count}문항</span></div>
      <div class="retry-date">복습일<i></i>월<i></i>일</div>
    </div>
    <p>문제지에서 원문 번호를 찾아 다시 풀고, 맞힌 문제는 확인 칸에 표시하세요.</p>
    <div class="retry-tables">${column(selected.slice(0, rows))}${rows < count ? column(selected.slice(rows)) : ''}</div>
    ${lines >= 2 ? `<div class="retry-notes"><strong>풀이 메모</strong>${'<i></i>'.repeat(lines)}</div>` : ''}`;
  host.querySelector('.retry-heading strong').textContent = spec.name + ' 오답 연습표';
}
