import { app, dayText, esc, today } from '../core/util.js';
import { askDiscard, pageTitle, toast } from '../core/ui.js';
import { accountGuard } from '../lib/account-task.js';
import { dueToday, needsRetry, SPACING } from '../lib/workbook.js';
import { repeatMisses, setRepeat, updateQuestion, workbookData } from '../domain/workbook.js';
import { addToWorkbook } from './workbook-add.js';
import { addExamPDF } from './workbook-paper.js';
import { closeOriginal } from './workbook-original.js';
import { delPaper } from '../lib/paper.js';
import { solveWorkbook } from './workbook-solve.js';

function status(q) {
  if (needsRetry(q)) return `오답 ${q.misses}회`;
  if (!q.tries) return '새 문제';
  if (!q.due) return '복습 완료';
  return dueToday(q,today()) ? '오늘 복습' : dayText(q.due)+' 복습';
}

function row(q) {
  return `<li data-id="${q.id}">
    <button type="button" class="wb-open">
      <small>${q.parentId?'변형 · ':''}${esc([q.subject,q.paper?.title,q.paper?q.paper.n+'번':'',q.concept].filter(Boolean).join(' · '))}</small>
      <span>${esc(q.prompt)}</span>
      <b class="${needsRetry(q)?'wb-red':''}">${esc(status(q))}</b>
    </button>
    <details class="wb-history">
      <summary>기록${q.tries?' '+q.tries+'회':''}</summary>
      ${q.tries ? `<p>${q.tries}번 중 ${q.tries-q.misses}번 정답 · ${q.misses}번 오답</p>` : '<p>처음 풀면 여기에 기록이 남습니다.</p>'}
      ${q.memo ? `<p>내 메모 · ${esc(q.memo)}</p>` : ''}
      <ol>${q.history.slice(-5).reverse().map(h=>`<li>${esc(dayText(h.day))} · ${h.ok?'정답':'오답'} · 내 답 ${esc(h.mine)}</li>`).join('')}</ol>
      <button type="button" data-delete class="link">이 문제 삭제</button>
    </details></li>`;
}

export function workbook() {
  const active=accountGuard();
  const page=()=>{
    if (!active()) return null;
    closeOriginal();
    app.innerHTML=pageTitle('내 문제집')+'<div class="wb-shell"></div>';
    return app.querySelector('.wb-shell');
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
    if(!items.length&&!invalid)return add(true);
    const host=page();
    if (invalid) {
      host.innerHTML='<p role="alert">문제집을 읽지 못했습니다. 기록을 덮어쓰지 않았습니다. 데이터 관리에서 백업을 확인해 주세요.</p>';
      return;
    }
    const find=key=>host.querySelector(key);
    const next=items.map(q=>q.due).filter(day=>day && day>today()).sort()[0];
    const intro=due.length ? `오늘 풀 문제 ${due.length}개` : next?`다음 복습은 ${dayText(next)}입니다.`:'예정된 복습을 모두 마쳤습니다.';
    const top=wrong.length?`틀린 ${wrong.length}문제부터 시작합니다.`:due.length?'새 문제와 복습일이 된 문제를 차례로 풉니다.':'목록에서 원하는 문제를 미리 풀 수 있습니다.';
    const subjects=[...new Set(items.map(q=>q.subject))];
    const filters=[['all','전체',items],['wrong','오답',wrong],['due','오늘',due],['variant','변형',items.filter(q=>q.parentId)]];
    host.innerHTML=`<section class="wb-today">
      <div><h2>${esc(intro)}</h2><p>${top}</p></div>
      <div class="wb-buttons">
        ${due.length?'<button class="btn pri" data-start>오늘 연습 시작</button>':''}
        <button class="btn ${due.length?'':'pri'}" data-new>문제지 추가</button>
      </div>
    </section>
    <label class="wb-repeat">
      <input type="checkbox" ${repeatMisses()?'checked':''}>
      <span><strong>틀린 문제는 맞힐 때까지 반복</strong>
      <small>끄면 이번 연습에서만 건너뜁니다. 맞힌 문제는 ${SPACING.join('일, ')}일 간격으로 복습합니다.</small></span>
    </label>
    <div class="wb-views">
      <div role="group" class="wb-filter" aria-label="문제 목록">
        ${filters.map(([key,name,set])=>`<button data-filter="${key}" type="button" aria-pressed="${key==='all'}">${name} ${set.length}</button>`).join('')}
      </div>
      <select aria-label="과목" ${subjects.length<2?'hidden':''}><option value="">모든 과목</option>${subjects.map(s=>`<option>${esc(s)}</option>`).join('')}</select>
    </div>
    <div class="wb-group" hidden></div>
    <ul class="wb-list"></ul>`;
    const controls=find('.wb-filter'),select=find('select'),ul=find('.wb-list'),group=find('.wb-group');
    let kind='all';
    const draw=()=>{
      const selected=filters.find(([key])=>key===kind)[2].filter(q=>!select.value||select.value===q.subject);
      for (const b of controls.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.filter===kind));
      group.hidden=!selected.length || (kind==='all'&&!select.value);
      group.innerHTML=group.hidden?'':`<button class="link">이 목록 ${selected.length}문제 풀기</button>`;
      if(!group.hidden)group.firstElementChild.onclick=()=>solve(selected.map(q=>q.id));
      ul.innerHTML=selected.length?selected.map(row).join(''):`<li class="wb-empty">${kind==='wrong'?'다시 풀 오답이 없습니다.':kind==='variant'?'틀린 문제에서 변형 문제를 만들 수 있습니다.':'이 조건에 해당하는 문제가 없습니다.'}</li>`;
    };
    find('[data-new]').onclick=()=>add(false);
    if (due.length) find('[data-start]').onclick=()=>solve(due.map(q=>q.id));
    find('.wb-repeat input').onchange=e=>{
      if (!setRepeat(e.target.checked)) {e.target.checked=repeatMisses();toast('설정을 저장하지 못했습니다.');}
    };
    controls.onclick=e=>{
      const b=e.target.closest('[data-filter]');
      if (b) {kind=b.dataset.filter;draw();}
    };
    select.onchange=draw;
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
