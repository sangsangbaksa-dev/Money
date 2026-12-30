import { dayText, esc, today } from '../core/util.js';
import { accountGuard } from '../lib/account-task.js';
import { recentReturns } from '../lib/workbook-return.js';
import { paperQuestionLabel } from '../lib/workbook.js';
import { workbookData } from '../domain/workbook.js';

function line({ item, day, firstRight, wrong }) {
  const source = item.paper ? paperQuestionLabel(item) :
    [item.subject, item.concept || item.prompt].filter(Boolean).join(' · ');
  const result = firstRight ? (wrong ? '처음엔 정답, 이후 오답' : '첫 시도 정답') :
    wrong ? '다시 틀림' : '다시 풀어 정답';
  return `<li><button type="button" data-return-item="${esc(item.id)}">
    <span>${item.parentId ? '변형 · ' : ''}${esc(source)}</span>
    <small${wrong ? ' class="wb-red"' : ''}>${esc(dayText(day))} · ${result}</small>
  </button></li>`;
}

export function showReturns(host, items, solve) {
  const day = today(), { checks, firstRight, retry } = recentReturns(items, day);
  host.replaceChildren();
  host.hidden = !checks.length;
  if (host.hidden) return;
  const active = accountGuard();
  host.innerHTML = `<details class="wb-return">
    <summary>최근 7일 오답 복습 <span>한 번에 맞힌 문제 ${firstRight}/${checks.length}</span></summary>
    <p>틀린 날이 지나고 다시 푼 문제만 모았습니다. 여러 날 풀었다면 마지막 복습일에 처음 쓴 답으로 셉니다.</p>
    ${retry.length ? `<button type="button" class="btn" data-return-retry>다시 틀린 ${retry.length}문제 풀기</button>` : ''}
    <ul>${checks.map(line).join('')}</ul>
    <p role="status"></p>
  </details>`;
  const details = host.querySelector('details');
  const byId = new Map(checks.map(c => [c.item.id, c.item]));
  details.onclick = e => {
    const button = e.target.closest('button');
    if (!button || !details.isConnected || !active()) return;
    const ids = button.hasAttribute('data-return-retry') ? retry : [button.dataset.returnItem];
    const current = workbookData();
    const latest = new Map(current.items.map(q => [q.id, q]));
    if (current.invalid || day !== today() || ids.some(id => !byId.has(id) ||
        JSON.stringify(latest.get(id)) !== JSON.stringify(byId.get(id)))) {
      details.querySelector('[role=status]').textContent = '복습 기록이 달라졌습니다. 문제집을 다시 열어 주세요.';
      return;
    }
    solve(ids);
  };
}
