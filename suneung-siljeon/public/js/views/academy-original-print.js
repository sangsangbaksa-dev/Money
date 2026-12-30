// 교사용 인쇄에는 학생 번호와 두 문제지의 문항 번호만 남깁니다.
import { $, app, esc } from '../core/util.js';
import { icon, printPageOnly, printInProgress } from '../core/ui.js';
import { printMark } from './academy-slips.js';

const perPage = 30, perLine = 8;
const seatNo = n => String(n).padStart(2, '0');

function makePages(rows) {
  const pages = [];
  let page = [];
  for (const { seat, repeat } of rows) {
    const lines = [];
    for (let i = 0; i < repeat.length; i += perLine) {
      const group = repeat.slice(i, i + perLine);
      lines.push([seatNo(seat), group.map(p => p.q).join(', '), group.map(p => p.no).join(', ')]);
    }
    // 한 학생의 목록은 다음 장으로 넘겨도 중간에 나누지 않습니다.
    if (page.length + lines.length > perPage) { pages.push(page); page = []; }
    page.push(...lines);
  }
  if (page.length) pages.push(page);
  return pages;
}

function printSheet(lines, heading, mark, numbering, live) {
  if (printInProgress() || !live()) return;
  const node = document.createElement('section');
  node.className = 'acpr aco-paper';
  node.innerHTML = `<h2>다시 틀린 문항 · 보강 명단</h2>
    <p>${esc(heading)} · ${numbering} · 대조 ${esc(mark)}</p>
    <p>화면과 대조 기호, 학생 번호를 맞춰 주세요. 같은 줄의 번호는 왼쪽부터 차례로 짝이 됩니다.</p>
    <table><thead><tr><th>학생 번호</th><th>원문 번호</th><th>재시험 번호</th><th>확인</th></tr></thead>
    <tbody>${lines.map(([seat, before, after]) => `<tr><th scope="row">${seat}</th><td>${before}</td><td>${after}</td><td>□</td></tr>`).join('')}</tbody></table>`;
  app.append(node);
  const remove = () => node.remove();
  if (!printPageOnly('acprinting', remove, 50, () => node.isConnected && live())) remove();
}

export async function wireOriginalPrint(box, { st, first, next, dates, pairs, rows, current }) {
  if (!rows.length) return;
  const pages = makePages(rows);
  const heading = `기준 ${dates.get(first)} → 재시험 ${dates.get(next)}`;
  let mark;
  try {
    mark = await printMark(['원문 보강', first.org_id, first.class_id, first.id, next.id, heading,
      pairs.map(p => p.q), st.map(s => s.id), pages]);
  } catch {
    if (box.isConnected && current()) box.textContent = '대조 기호를 만들 수 없어 인쇄를 보류했습니다.';
    return;
  }
  if (!box.isConnected || !current()) return;
  box.innerHTML = `<p class="small">대조 기호 <b>${esc(mark)}</b> · 이름, 정답과 점수는 인쇄하지 않습니다.</p>
    ${pages.length > 1 ? `<label>인쇄할 한 장<select id="aco-page">${pages.map((page, i) =>
      `<option value="${i}">${i + 1}/${pages.length}장 · 학생 ${page[0][0]}~${page.at(-1)[0]}번</option>`).join('')}</select></label>` : ''}
    <button type="button" class="btn" id="aco-print">${icon('print')} 보강 명단 인쇄</button>`;
  const button = $('#aco-print', box), select = $('#aco-page', box);
  const index = () => select ? select.selectedIndex : 0;
  button.onclick = () => {
    const i = index();
    if (pages[i]) printSheet(pages[i], heading, mark, `${i + 1}/${pages.length}장`, () =>
      button.isConnected && index() === i && current());
  };
}
