// 반 성적표의 점검 카드 세 개(와 그 아래 "다음 수업 계획", academy-lesson.js): "정답을 다시 확인해 볼 문항", "오답이 한 답에 몰린 문항", "끝부분을 몰아 칠했거나 비운 학생".
// 정답 확인: 점수 높은 학생들이 오히려 더 틀린 문항은 정답을 잘못 넣었거나 문항에 오류가 있을 수 있어요.
// 여러 학생이 같은 오답을 골랐다면 같은 오해일 가능성이 커요. 시험지 문항 글이 이 기기에 있으면
// AI가 왜 그 답에 끌렸을지, 수업에서 짚을 말, 오해를 가려낼 확인 문항 1개를 만들어 줘요.
import { icon, toast, printInProgress, printElementOnly } from '../core/ui.js';
import { $, $$, app, CIRCLED, esc } from '../core/util.js';
import { askAI } from '../services/ai.js';
import { keyCheck, rushTail, wrongCrowd } from '../domain/academy.js';
import { textOf } from '../domain/academy-lesson.js';
import { qtexts } from './academy-types.js';
import { lessonHtml, wireLesson } from './academy-lesson.js';

const SHOW = 5, NAMES = 6;
const hasText = (texts, q) => !!textOf(texts, q);
// L: 같은 이름 학생을 구분한 이름표(없으면 이름 그대로)
const nm = (s, L) => esc(L?.[s.id] ?? s.name);
const names = (c, L) => c.who.slice(0, NAMES).map(s => nm(s, L)).join(', ') + (c.who.length > NAMES ? ` 외 ${c.who.length - NAMES}명` : '');

export function keyHtml(x, S) {
  const K = keyCheck(x, S.got).slice(0, SHOW);
  if (!K.length) return '';
  return `<div class="card ackey"><h3>정답을 다시 확인해 볼 문항 <small class="muted">점수 높은 학생의 오답이 더 많음</small></h3>
    <ul class="accrowd">${K.map(c => `<li><b>${c.q}번</b> 입력한 정답 ${CIRCLED[c.ans] || c.ans} · 점수 높은 ${c.m}명 정답률 ${c.hi}%, 점수 낮은 ${c.m}명 ${c.lo}%${c.k ? `<br><small class="muted">점수 높은 학생이 많이 고른 답 ${CIRCLED[c.pick] || c.pick} (${c.m}명 중 ${c.k}명)</small>` : ''}</li>`).join('')}</ul>
    <p class="muted small">정답을 잘못 입력했거나 문항에 혼동하기 쉬운 부분이 있을 수 있습니다. 정답을 수정하면 이미 채점한 학생도 새 정답으로 다시 채점됩니다.</p>
    <button class="btn" id="ackeyedit">정답 고치러 가기</button></div>`;
}
export function rushHtml(x, S, L) {
  const R = rushTail(x, S.got);
  if (!R.length) return '';
  return `<div class="card"><h3>끝부분을 몰아 칠했거나 비운 학생 <small class="muted">시간이 부족했을 가능성</small></h3>
    <ul class="accrowd">${R.slice(0, 10).map(r => `<li><b>${nm(r.s, L)}</b> ${r.from}번부터 ${r.len}문항 ${r.v ? `모두 ${CIRCLED[r.v] || r.v}` : '비움'}</li>`).join('')}</ul>
    ${R.length > 10 ? `<p class="muted small">외 ${R.length - 10}명</p>` : ''}
    <p class="muted small">점수만으로는 알기 어려운 부분입니다. 다음 시험 전에 문항별 시간 배분을 학생과 함께 정해 보세요.</p></div>`;
}
export const wireKey = onEdit => $('#ackeyedit')?.addEventListener('click', onEdit);

export function crowdHtml(x, S, L) {
  const C = wrongCrowd(x, S.got).slice(0, SHOW), lesson = lessonHtml(x, S);
  if (!C.length) return lesson;
  const texts = qtexts(x.id);
  return `<div class="card"><h3>오답이 한 답에 몰린 문항 <small class="muted">같은 오개념일 가능성</small></h3>
    <ul class="accrowd">${C.map(c => `<li><b>${c.q}번</b> ${c.n}명 중 ${c.k}명(${c.share}%)이 같은 오답을 선택했습니다. 고른 답 ${CIRCLED[c.pick] || c.pick} · 정답 ${CIRCLED[c.ans] || c.ans}<br><small class="muted">${names(c, L)}</small>
      ${hasText(texts, c.q) ? `<div><button class="btn sm" data-mr="${c.q}">왜 이 답을 골랐을까</button></div><div class="acmr" id="acmr${c.q}" hidden></div>` : ''}</li>`).join('')}</ul>
    <p class="muted small">수업에서 그 답을 선택한 이유를 먼저 물어보면 어디서 혼동했는지 빠르게 파악할 수 있습니다.${C.some(c => !hasText(texts, c.q)) ? ' 시험 수정에서 시험지 PDF나 사진을 올리면 AI가 오개념의 원인과 확인 문항도 만들 수 있습니다.' : ''}</p></div>${lesson}`;
}

export function wireCrowd(ctx, x, S) {
  wireLesson(ctx, x, S);
  const C = wrongCrowd(x, S.got), texts = qtexts(x.id);
  $$('[data-mr]').forEach(b => b.onclick = async () => {
    const c = C.find(o => o.q === +b.dataset.mr), host = $('#acmr' + b.dataset.mr);
    if (!c || !host) return;
    const j = await askAI('misread', { subject: x.subject, grade: ctx.cls?.grade || '', type: (x.tags || [])[c.q - 1] || '', q: texts[c.q - 1], right: c.ans, pick: c.pick, k: c.k, n: c.n }, b);
    if (!j?.text || !host.isConnected) return;
    const [main, ans = ''] = j.text.replace(/\*\*|^#+\s*/gm, '').split(/\n\s*-{3,}\s*\n/);
    // 학생에게 나눠 줄 것은 "3. 확인 문항" 아래만이라, 그 부분만 따로 인쇄해요(오해 까닭·짚을 말은 선생님용)
    const check = main.split(/^\s*3\.\s*확인 문항\s*:?\s*/m)[1]?.trim();
    host.innerHTML = `<div class="acrtq">${esc(main.trim())}</div>${check ? `<button class="btn sm" data-mrp>${icon('print')} 확인 문항만 인쇄</button>` : ''}${ans.trim() ? `<details><summary>확인 문항 정답</summary><div class="acrtq">${esc(ans.trim())}</div></details>` : ''}<p class="muted small">AI의 추정 결과입니다. 수업 전에 선생님께서 한 번 확인해 주세요.</p>`;
    host.hidden = false;
    $('[data-mrp]', host)?.addEventListener('click', () => {
      if (printInProgress()) return toast('인쇄 미리보기를 닫은 뒤 다시 시도해 주세요.');
      const d = document.createElement('div');
      d.className = 'card acone';
      d.innerHTML = `<div class="aconeh"><div><small>${esc([ctx.org?.name, ctx.cls?.name].filter(Boolean).join(' · '))}</small><h2>확인 문항</h2><p>${esc(x.title)} ${c.q}번 다시 보기</p></div></div><div class="acrtq">${esc(check)}</div><p class="muted small">AI가 만든 문항입니다.</p>`;
      app.append(d); if (!printElementOnly(d, 'acprinting', 'acpr', 50, () => d.remove())) d.remove();
    });
    toast('오개념 풀이가 생성되었습니다.');
  });
}
