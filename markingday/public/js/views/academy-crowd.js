// 반 성적표의 "오답이 한 답에 몰린 문항" 카드.
// 여러 학생이 같은 오답을 골랐다면 같은 오해일 가능성이 커요. 시험지 문항 글이 이 기기에 있으면
// AI가 왜 그 답에 끌렸을지, 수업에서 짚을 말, 오해를 가려낼 확인 문항 1개를 만들어 줘요.
import { toast } from '../core/ui.js';
import { $, $$, CIRCLED, esc } from '../core/util.js';
import { askAI } from '../services/ai.js';
import { wrongCrowd } from '../domain/academy.js';
import { qtexts } from './academy-types.js';

const SHOW = 5, NAMES = 6;
// 서버는 8자 넘는 문항 글만 받아요
const hasText = (texts, q) => String(texts[q - 1] || '').trim().length >= 8;
const names = c => c.who.slice(0, NAMES).map(s => esc(s.name)).join(', ') + (c.who.length > NAMES ? ` 외 ${c.who.length - NAMES}명` : '');

export function crowdHtml(x, S) {
  const C = wrongCrowd(x, S.got).slice(0, SHOW);
  if (!C.length) return '';
  const texts = qtexts(x.id);
  return `<div class="card"><h3>오답이 한 답에 몰린 문항 <small class="muted">같은 오해일 수 있어요</small></h3>
    <ul class="accrowd">${C.map(c => `<li><b>${c.q}번</b> ${c.n}명 중 ${c.k}명(${c.share}%)이 같은 오답을 골랐어요. 고른 답 ${CIRCLED[c.pick] || c.pick} · 정답 ${CIRCLED[c.ans] || c.ans}<br><small class="muted">${names(c)}</small>
      ${hasText(texts, c.q) ? `<div><button class="btn sm" data-mr="${c.q}">왜 이 답을 골랐을까</button></div><div class="acmr" id="acmr${c.q}" hidden></div>` : ''}</li>`).join('')}</ul>
    <p class="muted small">수업에서 그 답을 고른 까닭부터 물어보면 어디서 헷갈렸는지 빨리 찾을 수 있어요.${C.some(c => !hasText(texts, c.q)) ? ' 유형 분석 탭에서 시험지 파일을 넣으면 이 기기에서 AI가 오해 까닭과 확인 문항도 만들어 줘요.' : ''}</p></div>`;
}

export function wireCrowd(ctx, x, S) {
  const C = wrongCrowd(x, S.got), texts = qtexts(x.id);
  $$('[data-mr]').forEach(b => b.onclick = async () => {
    const c = C.find(o => o.q === +b.dataset.mr), host = $('#acmr' + b.dataset.mr);
    if (!c || !host) return;
    const j = await askAI('misread', { subject: x.subject, grade: ctx.cls?.grade || '', type: (x.tags || [])[c.q - 1] || '', q: texts[c.q - 1], right: c.ans, pick: c.pick, k: c.k, n: c.n }, b);
    if (!j?.text || !host.isConnected) return;
    const [main, ans = ''] = j.text.replace(/\*\*|^#+\s*/gm, '').split(/\n\s*-{3,}\s*\n/);
    host.innerHTML = `<div class="acrtq">${esc(main.trim())}</div>${ans.trim() ? `<details><summary>확인 문항 정답</summary><div class="acrtq">${esc(ans.trim())}</div></details>` : ''}<p class="muted small">AI의 추측이에요. 수업 전에 선생님이 한 번 확인해 주세요.</p>`;
    host.hidden = false;
    toast('오해 풀이를 만들었어요');
  });
}
