import { app, dayText, esc, today } from '../core/util.js';
import { askDiscard, pageTitle, toast } from '../core/ui.js';
import { accountGuard } from '../lib/account-task.js';
import { dueToday, needsRetry, SPACING, bookPapers, paperQuestionLabel } from '../lib/workbook.js';
import { repeatMisses, setRepeat, updateQuestion, workbookData } from '../domain/workbook.js';
import { keepWorkbookFocus } from './workbook-focus.js';
import { addToWorkbook } from './workbook-add.js';
import { addExamPDF } from './workbook-paper.js';
import { closeOriginal } from './workbook-original.js';
import { delPaper } from '../lib/paper.js';
import { solveWorkbook } from './workbook-solve.js';
import { retestWorkbook } from './workbook-retest.js';
import { showReturns } from './workbook-return.js';

function status(q) {
  if (needsRetry(q)) return `오답 ${q.misses}회`;
  if (!q.tries) return '새 문제';
  if (!q.due) return '복습 완료';
  return dueToday(q,today()) ? '오늘 복습' : dayText(q.due)+' 복습';
}

function row(q) {
  return `<li data-id="${q.id}">
    <button type="button" class="wb-open">
      <small>${q.parentId?'변형 · ':''}${esc([q.paper?paperQuestionLabel(q):q.subject,q.concept].filter(Boolean).join(' · '))}</small>
      <span>${esc(q.prompt)}</span>
      <b class="${needsRetry(q)?'wb-red':''}">${esc(status(q))}</b>
    </button>
    <details class="wb-history">
      <summary>기록${q.tries?' '+q.tries+'회':''}</summary>
      ${q.tries ? `<p>${q.tries}번 중 ${q.tries-q.misses}번 정답 · ${q.misses}번 오답</p>` : '<p>처음 풀면 여기에 기록이 남습니다.</p>'}
      ${q.memo ? `<p>내 메모 · ${esc(q.memo)}</p>` : ''}
      ${q.corrections?.length?`<p>${esc(dayText(q.corrections.at(-1).day))} 정답 수정 · 이전 채점 기록은 유지했습니다.</p>`:''}
      <ol>${q.history.slice(-5).reverse().map(h=>`<li>${esc(dayText(h.day))} · ${h.ok?'정답':'오답'} · 내 답 ${esc(h.mine)}</li>`).join('')}</ol>
      <button type="button" data-delete class="link">이 문제 삭제</button>
    </details></li>`;
}

export function workbook() {
  const active=accountGuard();
  let kind='all',subject='',pdf='';
  const page=()=>{
    if (!active()) return null;
    closeOriginal();
    app.innerHTML=pageTitle('내 문제집')+'<div class="wb-shell"></div>';
    const host=app.querySelector('.wb-shell');
    keepWorkbookFocus(host);
    return host;
  };
  const solve=ids=>{
    const host=page();
    if (host) solveWorkbook(host,ids,list);
  };
  const add=empty=>{
    const host=page();
    if (host) addExamPDF(host,{done:solve,back:list,empty,single:()=>{
      addToWorkbook(host,{done:solve,back:()=>add(empty),empty:false});
    }});
  };
  function list() {
    if(!active())return;
    const {items,due,wrong,invalid}=workbookData();
    if(!items.length&&!invalid){kind='all';subject=pdf='';return add(true);}
    const host=page();
    if (invalid) {
      host.innerHTML='<p role="alert">문제집을 읽지 못했습니다. 기록을 덮어쓰지 않았습니다. 데이터 관리에서 백업을 확인해 주세요.</p>';
      return;
    }
    const find=key=>host.querySelector(key);
    const subjects=[...new Set(items.map(q=>q.subject))];
    const source=new Map(items.filter(q=>q.paper).map(q=>[q.id,q.paper]));
    const papers=bookPapers(items);
    const paperOf=q=>q.paper||source.get(q.parentId);
    if(!subjects.includes(subject))subject='';
    if(!papers.has(pdf))pdf='';
    const filters=[['all','전체',items],['wrong','오답',wrong],['due','오늘',due],['variant','변형',items.filter(q=>q.parentId)]];
    host.innerHTML=`<section class="wb-today">
      <div><h2></h2><p></p></div>
      <div class="wb-buttons">
        ${due.length?'<button class="btn pri" data-start>오늘 연습 시작</button>':''}
        <button class="btn ${due.length?'':'pri'}" data-new>문제지 추가</button>
        <button class="link" type="button" data-retest>재시험지 만들기</button>
      </div>
    </section>
    <div data-workbook-return hidden></div>
    <label class="wb-repeat">
      <input type="checkbox" ${repeatMisses()?'checked':''}>
      <span><strong>틀린 문제는 맞힐 때까지 반복</strong>
      <small>끄면 오답을 다음 연습으로 넘깁니다. 맞힌 문제는 ${SPACING.join('일, ')}일 간격으로 복습합니다.</small></span>
    </label>
    <div class="wb-views">
      <div role="group" class="wb-filter" aria-label="문제 목록">
        ${filters.map(([key,name,set])=>`<button data-filter="${key}" type="button" aria-pressed="${key==='all'}">${name} ${set.length}</button>`).join('')}
      </div>
      <select aria-label="문제지" data-paper-filter ${papers.size?'':'hidden'}>
        <option value="">모든 문제지</option>
        ${[...papers].map(([id,p])=>`<option value="${id}">${esc(p.title)}</option>`).join('')}
      </select>
      <select aria-label="과목" ${subjects.length<2?'hidden':''}><option value="">모든 과목</option>${subjects.map(s=>`<option>${esc(s)}</option>`).join('')}</select>
    </div>
    <div class="wb-group" hidden></div>
    <ul class="wb-list"></ul>`;
    const controls=find('.wb-filter'),select=find('select[aria-label=과목]'),paper=find('[data-paper-filter]'),ul=find('.wb-list'),group=find('.wb-group');
    select.value=subject;paper.value=pdf;
    const draw=()=>{
      const matches=q=>(!subject||q.subject===subject)&&(!pdf||paperOf(q)?.id===pdf);
      const selected=filters.find(([key])=>key===kind)[2].filter(matches);
      const scope=items.filter(matches),pending=due.filter(matches),missed=wrong.filter(matches);
      const next=scope.map(q=>q.due).filter(day=>day && day>today()).sort()[0];
      find('.wb-today h2').textContent=pending.length?`오늘 풀 문제 ${pending.length}개`:next?`다음 복습은 ${dayText(next)}입니다.`:'오늘 예정된 문제가 없습니다.';
      find('.wb-today p').textContent=missed.length?`틀린 ${missed.length}문제부터 시작합니다.`:pending.length?'새 문제와 복습일이 된 문제를 차례로 풉니다.':'목록에서 원하는 문제를 골라 풀 수 있습니다.';
      const start=find('[data-start]');
      if(start){start.hidden=!pending.length;start.onclick=()=>solve(pending.map(q=>q.id));}
      find('[data-new]').classList.toggle('pri',!pending.length);
      if(pdf&&kind==='all'){
        const multi=papers.get(pdf).subjects.size>1;
        selected.sort((a,b)=>(multi?paperOf(a).page-paperOf(b).page:0)||paperOf(a).n-paperOf(b).n||Number(!!a.parentId)-Number(!!b.parentId));
      }
      showReturns(find('[data-workbook-return]'),scope,solve);
      const retest=find('[data-retest]');
      retest.hidden=!selected.length&&!pending.length&&!missed.length&&!scope.some(q=>q.misses>=2);
      retest.onclick=()=>{
        const target=page();
        if(target)retestWorkbook(target,{active,kind,items:scope,selected,pending,missed,back:()=>{
          list();
          app.querySelector('[data-retest]')?.focus();
        }});
      };
      for(const [key,name,set] of filters){
        const b=controls.querySelector('[data-filter="'+key+'"]');
        b.setAttribute('aria-pressed',String(key===kind));
        b.textContent=name+' '+set.filter(matches).length;
      }
      find('.wb-views').toggleAttribute('data-pinned',!!subject||!!pdf||kind!=='all');
      group.hidden=!selected.length || (kind==='all'&&!select.value&&!pdf);
      group.innerHTML=group.hidden?'':`<button class="link">이 목록 ${selected.length}문제 풀기</button>`;
      if(!group.hidden)group.firstElementChild.onclick=()=>solve(selected.map(q=>q.id));
      ul.innerHTML=selected.length?selected.map(row).join(''):`<li class="wb-empty">${kind==='wrong'?'다시 풀 오답이 없습니다.':kind==='variant'?'틀린 문제에서 변형 문제를 만들 수 있습니다.':'이 조건에 해당하는 문제가 없습니다.'}</li>`;
    };
    find('[data-new]').onclick=()=>add(false);
    find('.wb-repeat input').onchange=e=>{
      if (!setRepeat(e.target.checked)) {e.target.checked=repeatMisses();toast('설정을 저장하지 못했습니다.');}
    };
    controls.onclick=e=>{
      const b=e.target.closest('[data-filter]');
      if (b) {kind=b.dataset.filter;draw();}
    };
    select.onchange=()=>{subject=select.value;draw();};
    paper.onchange=()=>{pdf=paper.value;draw();};
    ul.onclick=async e=>{
      const id=e.target.closest('[data-id]')?.dataset.id;
      const item=items.find(q=>q.id===id);
      if(!item||!active())return;
      if(e.target.closest('.wb-open'))return solve([id]);
      if (e.target.closest('[data-delete]') && await askDiscard('이 문제와 풀이 기록을 지울까요? 다른 문제와 시험 기록은 남습니다.','삭제','취소')&&host.isConnected&&active()){
        const result=await updateQuestion(item,null);
        if (!host.isConnected||!active())return;
        if (result.error)toast(result.error);
        else {
          if(item.paper){
            const unused=()=>{
              const data=workbookData();
              return active()&&!data.invalid&&!data.items.some(q=>q.paper?.id===item.paper.id);
            };
            if(unused())await delPaper(item.paper.id,unused).catch(()=>toast('원본 정리를 마치지 못했습니다.'));
          }
          if(host.isConnected&&active())list();
        }
      }
    };
    draw();
  }
  list();
}
