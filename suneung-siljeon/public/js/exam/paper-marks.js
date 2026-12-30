import { S } from '../core/state.js';
import { $, CIRCLED, app } from '../core/util.js';
import { accountGuard } from '../lib/account-task.js';
import { draftAtRisk, isCurrent, saveRun } from './draft.js';
import { jumpTo, markPaperBubble } from './omr.js';
import { timedPaperMember } from '../lib/timed-paper.js';

// 휴대폰 시험지에서는 현재 문항만 표시합니다. 선택과 수정은 원래 OMR에서 한 번만 처리합니다.
export function bindPaperMarks(pv,sess,showAnswers) {
  const run=S.run, owner=accountGuard(), phone=matchMedia('(max-width:719px)');
  const count=sess.spec.q, short=q=>sess.spec.short?.includes(q);
  const valid=q=>Number.isSafeInteger(q) && q>=1 && q<=count;
  const bar=document.createElement('div');
  bar.className='paper-marks';
  bar.hidden=true;
  bar.setAttribute('role','group');
  bar.setAttribute('aria-label','시험지에서 OMR 마킹');
  bar.innerHTML=`<label class="pm-number"><span></span><small aria-hidden="true"></small>
    <select aria-label="마킹할 문항 번호"></select></label>
    ${[1,2,3,4,5].map(v=>`<button type="button" data-pm="${v}"><span>${v}</span></button>`).join('')}
    <button type="button" class="pm-short" hidden>단답형 답안지 열기</button>
    <span class="pm-wait" hidden></span><span role="status" class="vh"></span>`;
  const number=$('.pm-number span',bar), last=$('small',bar), select=$('select',bar);
  const choices=[...bar.querySelectorAll('[data-pm]')], open=$('.pm-short',bar);
  const wait=$('.pm-wait',bar), status=$('[role=status]',bar);
  const numbers=Array.from({length:count},(_,i)=>i+1);
  for (const n of numbers) select.add(new Option(n+'번',String(n)));
  pv.after(bar);
  let q=valid(sess.paperQ) ? sess.paperQ : numbers.find(n=>!short(n)&&!sess.marks[n]?.length)||1;
  let previous=0, drawn='', pressed;
  const nowOpen=()=>{
    const now=Date.now();
    return S.run===run && S.curSess===sess && run.queue[run.i]===sess && !run.done.includes(sess) &&
      sess.timedPdf && !sess.tr && sess.pane==='paper' && app.dataset.pane==='paper' &&
      phone.matches && bar.isConnected && owner() && now>=sess.t0 && now<sess.t0+sess.spec.min*60000;
  };
  const allowed=()=>nowOpen() && !bar.hidden && !document.body.classList.contains('locked') &&
    !document.querySelector('.dlg') && isCurrent();
  const mark=n=>CIRCLED[sess.marks[n]?.[0]]||'';

  function describe() {
    for (const n of numbers) {
      const value=short(n)?'단답형':sess.tapes?.[n]?'수정 중':mark(n);
      const text=n+'번'+(value?' · '+value:'');
      const option=select.options[n-1];
      if (option.textContent!==text) option.textContent=text;
    }
  }
  function paint() {
    if (!nowOpen()) {
      if (!bar.hidden) bar.hidden=true;
      drawn='';
      return;
    }
    const tape=sess.tapes?.[q], secs=tape?Math.max(1,Math.ceil((tape.at-Date.now())/1000)):0;
    const key=[q,mark(q),secs,previous,mark(previous)].join(':');
    if (key===drawn) return;
    drawn=key;
    describe();
    select.value=String(q);
    number.textContent=q+'번';
    last.textContent=previous && mark(previous)?previous+'번 '+mark(previous):'';
    const numeric=!!short(q);
    for (const b of choices) {
      const v=+b.dataset.pm;
      b.hidden=numeric || !!tape || (sess.spec.nch?.[q]===4 && v===5);
      b.setAttribute('aria-label',q+'번 문항 답 '+v);
      b.setAttribute('aria-pressed',String(!!sess.marks[q]?.includes(v)));
    }
    open.hidden=!numeric;
    open.setAttribute('aria-label',q+'번 단답형 답안지 열기');
    wait.hidden=!tape;
    wait.textContent=tape?'수정테이프 사용 중 · '+secs+'초':'';
    bar.hidden=false;
  }

  select.onfocus=describe;
  select.onchange=()=>{
    const n=Number(select.value);
    if (!allowed() || !valid(n)) { select.value=String(q); return; }
    previous=0;
    sess.paperQ=q=n;
    saveRun(true);
    paint();
  };
  open.onclick=()=>{
    if (!allowed() || !short(q)) return;
    showAnswers();
    jumpTo(q);
  };
  bar.onpointerdown=e=>{ pressed={target:e.target.closest('[data-pm]'),q}; };
  bar.onpointercancel=()=>{ pressed=null; };
  bar.onclick=e=>{
    const pick=e.target.closest('[data-pm]'), start=pressed;
    pressed=null;
    if (!pick || pick.hidden || !allowed() || short(q) || sess.tapes?.[q] ||
        (e.detail && start && (start.q!==q || start.target!==pick))) return;
    const v=+pick.dataset.pm, cell=$(`#omr .r button.b[data-q="${q}"][data-v="${v}"]`);
    if (!cell || cell.disabled || cell.closest('.taping')) return;
    // 첫 마킹만 다음 문항으로 이어 갑니다. 수정·해제 중에는 같은 번호를 유지합니다.
    const advance=!sess.marks[q]?.length && q<count;
    sess.paperQ=advance?q+1:q;
    let page=null;
    try {
      if (!sess.pdfInTab && run.owner && run.owner===timedPaperMember()) page=S.paperView?.visiblePage?.();
    } catch {} // 쪽을 확인하지 못해도 OMR 입력은 유지합니다.
    markPaperBubble(cell,page);
    if (!nowOpen()) return;
    previous=0;
    if (advance && sess.marks[q]?.includes(v) && !draftAtRisk()) {
      previous=q;
      q++;
    } else sess.paperQ=q;
    status.textContent=sess.tapes?.[q]?q+'번 수정 중':previous?
      previous+'번 '+mark(previous)+' 마킹. 다음 문항 '+q+'번':q+'번 '+(mark(q)||'마킹 해제');
    paint();
  };
  paint();
  return paint;
}
