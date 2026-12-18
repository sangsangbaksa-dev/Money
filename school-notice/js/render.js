// 결과 화면 HTML을 만드는 순수 함수예요 (브라우저와 node 테스트 둘 다에서 써요)
import { T } from './i18n.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const won = n => n.toLocaleString('ko-KR') + '원';
const ICON = { supply: '🎒', submit: '📄', reply: '✉️', pay: '💳' };

// 날짜를 "4/16 (금)" 처럼 짧게. 요일은 한국어로 같이 보여 줘요(통신문과 맞춰 보기 쉽게)
export function shortDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const w = '일월화수목금토'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${d} (${w})`;
}

// 두 언어로 쓰는 라벨: 모국어 굵게 + 한국어 작게 (학교 선생님과 이야기할 때 같이 보도록)
const lab = (t, k) => `${esc(t[k])}${t !== T.ko ? ` <small>${esc(T.ko[k])}</small>` : ''}`;

export function renderResult(out) {
  const t = T[out.lang] || T.en;
  const rows = out.todos.map(x => {
    const money = x.kind === 'pay' ? ` <b class="amt">${esc(won(x.amount))}${x.per === 'month' ? ' / ' + esc(t.perMonth) : ''}</b>` : '';
    return `<li class="todo ${esc(x.kind)}"><span class="when">${x.date ? esc(shortDate(x.date)) : esc(t.noDate)}</span>`
      + `<span class="what"><span class="tag">${ICON[x.kind] || ''} ${esc(t[x.kind])}</span> ${esc(x.text)}${money}`
      + `${x.ko && x.ko !== x.text ? `<small class="ko">${esc(x.ko)}</small>` : ''}${x.how ? `<small class="how">${esc(x.how)}</small>` : ''}</span></li>`;
  }).join('');
  const reply = out.reply.needed
    ? `<p class="reply yes">✉️ ${esc(t.replyYes)}${out.reply.date ? ` · <b>${esc(shortDate(out.reply.date))}</b>` : ''}<small>${esc(T.ko.replyYes)}</small></p>`
    : `<p class="reply no">${esc(t.replyNo)}<small>${esc(T.ko.replyNo)}</small></p>`;
  const total = out.costs.length ? `<p class="total">${lab(t, 'total')}: <b>${esc(won(out.total))}</b></p>` : '';
  const unsure = out.unsure.length ? `<details class="unsure" open><summary>${lab(t, 'unsure')}</summary><ul>${out.unsure.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : '';
  return `<p class="check" role="note">⚠️ ${esc(t.check)}<small>${esc(T.ko.check)}</small></p>
<h2>${esc(out.title)}${out.titleKo ? `<small>${esc(out.titleKo)}</small>` : ''}</h2>
<p class="summary">${esc(out.summary)}</p>
${reply}
<h3>${lab(t, 'todo')}</h3>
${rows ? `<ol class="todos">${rows}</ol>` : `<p>${esc(t.none)}</p>`}
${total}
${unsure}
<details class="full"><summary>${lab(t, 'translation')}</summary><div class="tr">${esc(out.translation).replace(/\n/g, '<br>')}</div></details>`;
}
