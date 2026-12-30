import { toast } from '../core/ui.js';
import { dayText } from '../core/util.js';
import { currentWrongItem } from '../domain/model.js';
import { reviewOriginal, timedPaperMember } from '../lib/timed-paper.js';
import { loadPaper, TIMED_PAPER_SLOT } from '../lib/paper.js';
import { originalViewer, closeOriginal } from './workbook-original.js';

function sameQuestion(item) {
  const now=currentWrongItem(item.rec.id,item.id);
  return now?.rec.type==='suneung' && now.rec.examAt===item.rec.examAt &&
    now.rec.subject===item.rec.subject && now.q===item.q && now.a===item.a && now.k===item.k &&
    now.short===item.short ? now : null;
}
function currentItem(item) {
  const now=sameQuestion(item);
  return now?.status==='open' && now.due===item.due && now.tries===item.tries ? now : null;
}

const fields=(item,self)=>{
  if (self) return '<span>정답이 없는 문항입니다. 직접 표시해 주세요.</span>'+
    '<button type="button" data-np-select="0" aria-pressed="false">또 틀림</button>'+
    '<button type="button" data-np-select="1" aria-pressed="false">다시 맞힘</button>';
  if (item.short || !/^[1-5]$/.test(String(item.k))) {
    return '<input type="text" inputmode="numeric" autocomplete="off" placeholder="답 입력" aria-label="단답형 답">';
  }
  return [1,2,3,4,5].map(n=>'<button type="button" aria-pressed="false" data-np-select="'+n+'">'+n+'</button>').join('');
};

// 한 번 연 원본은 계속 씁니다. 목록의 메모·해설·이전 답안과 시험 중 필기는 가져오지 않습니다.
export function bindNoteSeries(list,{items,proof,live,check,redraw,closeCard,pageSource,bindPageEditor}) {
  const section=document.createElement('section');
  section.className='np-series';
  section.setAttribute('aria-label','문제지로 오답 복습');
  section.innerHTML='<div class="np-launch"><span></span><button type="button" class="link" data-np-start></button></div>';
  const get=s=>section.querySelector(s), start=get('[data-np-start]');
  const title=dayText(items[0].rec.date)+' '+proof.subject;
  get('.np-launch span').textContent=title+' 문제지';
  start.textContent='오답 '+items.length+'문항 이어 풀기';
  list.prepend(section);

  let viewer,host,body,head,progress,stage,release,sourceProof,attempt,revision=0;
  const queue=items.map(w=>({...w})), results=[];
  const matches=p=>p && p.recordId===proof.recordId && p.subject===proof.subject &&
    p.examAt===proof.examAt && p.id===proof.id && p.pages===proof.pages;
  const active=()=>live() && section.isConnected && !viewer?.signal.aborted;
  function exit(message) {
    if (!active()) return;
    redraw();
    const anchor=document.querySelector('.nlist .note, .nlist .note-next');
    if (anchor) { anchor.tabIndex=-1; anchor.focus({preventScroll:true}); anchor.scrollIntoView({block:'nearest'}); }
    else document.querySelector('[data-st].on')?.focus();
    if (message) toast(message);
  }
  const stale=()=>exit('복습 기록이나 문제지가 바뀌었습니다. 목록에서 다시 확인해 주세요.');
  function focus() {
    head.focus({preventScroll:true});
    section.scrollIntoView({block:'start'});
  }

  start.onclick=async()=>{
    if (!active() || start.disabled) return;
    if (list.querySelector('.note.solved')) return toast('맞힌 문항을 정리한 뒤 다시 열어 주세요.');
    start.disabled=true;
    closeCard();
    start.textContent='문제지를 확인하고 있습니다.';
    try {
      const rec=await reviewOriginal(matches,active,false);
      if (!active()) return;
      if (!rec) return stale();
      sourceProof=rec.review; attempt=rec.attempt;
      list.classList.add('np-revising');
      section.innerHTML='<header><h2 tabindex="-1"></h2><span></span>'+
        '<button type="button" class="link" data-np-end>목록으로</button></header>'+
        '<div class="note-paper"></div><div class="np-session"></div>';
      get('[data-np-end]').onclick=()=>exit();
      head=get('h2'); progress=get('header span');
      host=get('.note-paper'); body=get('.np-session');
      viewer=originalViewer(host,active);
      stage=get('.wp-scroll');
      await show(rec);
    } catch { exit('문제지를 열 수 없습니다. 다시 시도해 주세요.'); }
  };

  function finish() {
    host.hidden=true;
    head.textContent='복습 결과'; progress.textContent=title;
    const correct=results.filter(r=>r===true).length, wrong=results.filter(r=>r===false).length;
    const skipped=results.length-correct-wrong;
    body.innerHTML='<p class="np-summary" role="status"></p><p class="np-detail"></p>';
    get('.np-summary').textContent='맞힘 '+correct+' · 틀림 '+wrong+' · 건너뜀 '+skipped;
    get('.np-detail').textContent=skipped ? '건너뛴 문항은 복습 기록을 바꾸지 않았습니다.' :
      '다음 복습일은 오답노트에서 확인할 수 있습니다.';
    focus();
  }
  async function show(rec) {
    if (!active()) return;
    release?.();
    const item=queue[results.length];
    if (!item) return finish();
    if (!currentItem(item)) return stale();
    const n=item.q, index=results.length, self=String(item.k)==='?';
    const turn=++revision;
    const here=()=>active() && turn===revision && results.length===index;
    head.textContent=proof.subject+' '+n+'번';
    progress.textContent=(index+1)+' / '+queue.length;
    body.innerHTML='<form autocomplete="off"><fieldset disabled><legend class="vh">답 선택</legend>'+
      '<div class="np-entry">'+fields(item,self)+'</div>'+
      '<div class="np-actions"><button type="button" class="link" data-np-skip>건너뛰기</button>'+
      '<button type="submit" class="btn pri" data-np-submit disabled>확인</button></div></fieldset></form>'+
      '<div class="np-result" hidden><p role="status" tabindex="-1"></p>'+
      '<button type="button" class="link" data-np-undo>되돌리기</button>'+
      '<button type="button" class="btn pri" data-np-next>다음 문항</button></div>';
    const form=get('form'), input=get('input'), submit=get('[data-np-submit]'), result=get('.np-result');
    const home=get('[data-page-home]'), source=pageSource(sourceProof,n);
    // 위치를 지정하지 않은 문항은 매번 첫 쪽으로 돌아가지 않습니다.
    const target=(source.label || rec) ? source.page : viewer.current;
    const ready=()=>!stage.hasAttribute('aria-busy') && !!stage.querySelector('canvas');
    const canEdit=timedPaperMember() && sourceProof.pages>1;
    const clear=canEdit && bindPageEditor(host,viewer,sourceProof,item,source,here);
    if (!canEdit) {
      home.textContent=source.home;
      home.onclick=()=>viewer.show(source.page);
    }
    let pick='', busy=true, graded=false;
    const answer=()=>input ? input.value.trim() : pick;
    function paint() {
      if (!here()) return;
      submit.disabled=busy || graded || !answer() || !ready();
      if (!canEdit) home.hidden=viewer.current===source.page;
    }
    const watch=new MutationObserver(paint);
    watch.observe(stage,{attributes:true,attributeFilter:['aria-busy'],childList:true});
    release=()=>{ watch.disconnect(); if (clear) clear(); };
    for (const b of form.querySelectorAll('[data-np-select]')) b.onclick=()=>{
      if (!here() || busy || graded) return;
      pick=b.dataset.npSelect;
      for (const btn of form.querySelectorAll('[data-np-select]')) btn.setAttribute('aria-pressed',String(btn===b));
      paint();
    };
    if (input) input.oninput=paint;

    function advance(outcome) {
      if (!here() || busy) return;
      results.push(outcome);
      show().catch(()=>exit('문제지를 다시 열어 주세요.'));
    }
    get('[data-np-skip]').onclick=e=>{ if (!graded && e.detail<2) advance(null); };
    let outcome;
    const next=get('[data-np-next]');
    if (index+1===queue.length) next.textContent='결과 보기';
    next.onclick=e=>{ if (graded && e.detail<2) advance(outcome); };

    form.onsubmit=async e=>{
      e.preventDefault();
      if (!here() || busy || graded || !ready() || !answer()) return;
      const value=answer();
      busy=true;
      form.querySelector('fieldset').disabled=true;
      try {
        // 비동기 확인을 마친 다음에 문항을 다시 읽습니다. 다른 탭의 새 회차를 채점하지 않습니다.
        const current=await loadPaper(TIMED_PAPER_SLOT);
        if (!here()) return;
        const fresh=currentItem(item);
        if (!fresh || !matches(current?.review) || current.attempt!==attempt ||
            current.mockId!==proof.id || current.pages!==proof.pages || current.subject!==proof.subject) return stale();
        const reopen=()=>{ if (here()) show().catch(()=>exit('문제지를 다시 열어 주세요.')); };
        const {ok,message,step}=check(fresh,value,self,reopen,undo=>{
          const born=performance.now();
          get('[data-np-undo]').onclick=ev=>{
            if (!here() || !graded || busy || (ev.detail && performance.now()-born<400)) return;
            if (!sameQuestion(item)) return stale();
            undo();
          };
        });
        graded=true;
        outcome=ok;
        if (step.done && clear) clear();
        form.hidden=true;
        const text=result.querySelector('p');
        text.innerHTML=message;
        text.className='res '+(ok?'ok':'no');
        result.hidden=false;
        text.focus({preventScroll:true});
        result.scrollIntoView({block:'nearest'});
      } catch { exit('기록을 확인할 수 없습니다. 오답노트에서 확인해 주세요.'); }
      finally { busy=false; }
    };
    if (rec) await viewer.open(rec,target);
    else if (viewer.current!==target || !ready()) await viewer.show(target);
    if (here()) {
      busy=false;
      form.querySelector('fieldset').disabled=false;
      paint();
      focus();
    }
  }

  return ()=>{
    release?.();
    if (viewer && !viewer.signal.aborted) closeOriginal();
    section.remove();
    list.classList.remove('np-revising');
  };
}
