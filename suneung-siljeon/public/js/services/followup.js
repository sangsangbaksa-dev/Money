import { toast } from '../core/ui.js';
import { $, esc, rich } from '../core/util.js';
import { accountGuard } from '../lib/account-task.js';
import { aiLeft, aiOff, askAI, leftNote } from './ai.js';

// ───────── 이어 묻기: 실전쌤 답 아래에 한 줄 묻기 칸을 붙여요 ─────────
// 쓰는 법(어느 화면에서나 한 줄): followBox($('#askout'), { subject, topic: 처음 질문, prev: 받은 답 })
// 같은 칸에 다시 부르면 새 답의 묻기 칸으로 바꿔요. prev가 비면 칸만 치워요.
// 서버(api/_kinds.js)에는 처음 질문·앞의 답·최근 주고받은 두 번만 보내요. 사진과 이름은 보내지 않아요
export const FOLLOW_MAX = 300;
// 서버가 받는 길이에 맞춰 줄여요. 긴 답은 앞에서부터 남기고, 사진 풀이의 연습 문제(=== 아래)는 빼요
export const followPayload = (c, q, log = []) => ({
  subject: String(c.subject || '').slice(0, 20), topic: String(c.topic || '').slice(0, 400), prev: String(c.prev || '').split(/\n={2,}\n/)[0].slice(0, 2400), q: String(q).slice(0, FOLLOW_MAX),
  ...(log.length ? { hist: log.slice(-2).map(x => ({ q: x.q.slice(0, 200), a: x.a.slice(0, 700) })) } : {}),
});
const leftText = () => { if (aiOff()) return leftNote(); const n = aiLeft(); return n ? `오늘 ${n}번 남음. 이어 묻기도 횟수에 포함됩니다` : '오늘 횟수를 모두 사용했습니다'; };
let seq = 0;

// onAnswer(q, a): 답을 받을 때마다 불러요(오답노트에 같이 저장하는 등)
export function followBox(host, c, onAnswer) {
  if (!host) return null;
  const old = host.nextElementSibling; if (old?.classList?.contains('aifollow')) old.remove();
  if (!String(c?.prev || '').trim()) return null;
  const box = document.createElement('div'), id = 'aifq' + ++seq, log = [], guard = accountGuard();
  box.className = 'aifollow';
  box.innerHTML = `<div class="aiflog" role="log" aria-live="polite"></div>
    <form><label class="vh" for="${id}">이어서 물을 내용</label><input id="${id}" name="fq" maxlength="${FOLLOW_MAX}" autocomplete="off" enterkeyhint="send" placeholder="예: 2)번 단계를 더 자세히 알려 주세요"><button class="btn ai">이어 묻기</button></form>
    <small class="muted">${leftText()}</small>`;
  host.after(box);
  const form = $('form', box), inp = $('input', box), btn = $('button', box), note = $('small', box);
  form.onsubmit = async e => {
    e.preventDefault(); if (btn.disabled) return;
    const q = inp.value.trim(); if (q.length < 2) { toast('이어서 물을 내용을 입력해 주세요.'); return inp.focus(); }
    const j = await askAI('follow', followPayload(c, q, log), btn);
    if (!guard() || !box.isConnected) return; // 기다리는 동안 화면이 바뀌었거나 계정이 바뀌었으면 그리지 않아요
    note.textContent = leftText(); if (!j?.text) return;
    log.push({ q, a: j.text });
    $('.aiflog', box).insertAdjacentHTML('beforeend', `<div class="aifqa"><p><b>${esc(q)}</b></p><div class="aiout">${rich(j.text)}</div></div>`);
    if (inp.value.trim() === q) inp.value = ''; // 기다리는 동안 새로 적은 글은 남겨요
    onAnswer?.(q, j.text);
  };
  return box;
}
