import { onNavigate } from '../core/router.js';
import { toast } from '../core/ui.js';
import { currentWrongItem } from '../domain/model.js';
import { workbookData } from '../domain/workbook.js';
import { subjectKey } from '../lib/workbook.js';
import { accountGuard } from '../lib/account-task.js';
import { reviewOriginal, reviewPage, saveReviewPage, timedPaperMember } from '../lib/timed-paper.js';
import { originalViewer, closeOriginal } from './workbook-original.js';
import { bindNoteSeries } from './note-series.js';

let dispose;
export function closeNotePapers() {
  dispose?.();
  dispose=null;
}
onNavigate(closeNotePapers);
for (const name of ['md-user','md-wipe']) globalThis.addEventListener?.(name,closeNotePapers);
globalThis.addEventListener?.('storage',e=>{
  if (e.key==null || e.key==='md.owner' || e.key==='md.records') closeNotePapers();
});

const sameExam=(rec,proof)=>rec?.type==='suneung' && rec.id===proof.recordId &&
  rec.examAt===proof.examAt && rec.subject===proof.subject;
function unchanged(item,proof) {
  const now=currentWrongItem(item.rec.id,item.id);
  return now?.status==='open' && sameExam(now.rec,proof) && now.q===item.q &&
    now.a===item.a && now.k===item.k && now.short===item.short;
}

// 원본·과목·문항 번호가 모두 맞는 한 건만 사용한다. 다른 과목을 지워도 잘못 연결하지 않는다.
function knownPage(proof,n) {
  const course=subjectKey(proof.subject);
  if (!course) return null;
  const rows=workbookData().items.filter(({paper,subject})=>paper?.id===proof.id && subjectKey(subject)===course &&
    paper.pages===proof.pages && paper.n===n);
  const page=rows.length===1 && rows[0].paper.page;
  return Number.isSafeInteger(page) && page>=1 && page<=proof.pages ? page : null;
}

function pageSource(proof,n) {
  const own=timedPaperMember(), manual=own && reviewPage(proof,n,'manual');
  if (manual) return {page:manual,label:'직접 지정한 쪽',home:'저장한 쪽',saved:true};
  const known=knownPage(proof,n);
  if (known) return {page:known,label:'내 문제집',home:'문제 위치'};
  const seen=own && reviewPage(proof,n,'marked');
  if (seen) return {page:seen,label:'마킹할 때 보던 쪽',home:'마킹한 쪽'};
  return {page:1,label:'',home:'첫 쪽'};
}

function bindPageEditor(host,viewer,proof,item,source,active) {
  const stage=host.querySelector('.wp-scroll'), home=host.querySelector('[data-page-home]');
  const tools=document.createElement('div');
  tools.className='np-place';
  tools.innerHTML='<span role="status"></span><button type="button" class="link" data-set-page></button>';
  host.append(tools);
  const label=tools.firstElementChild, button=tools.lastElementChild;
  let saving=false, error='';
  const ready=()=>active() && !saving && stage.getAttribute('aria-busy')!=='true' &&
    !!stage.querySelector('canvas') && !!timedPaperMember();
  function paint() {
    if (!active()) return;
    const at=viewer.current;
    home.textContent=source.home;
    home.hidden=at===source.page;
    label.textContent=error || (source.label ? source.label+' · '+source.page+'쪽' : item.q+'번이 있는 쪽을 찾아보세요.');
    button.disabled=!ready();
    button.hidden=!!source.saved && at===source.page;
    button.textContent=saving?'저장 중':item.q+'번 위치로 저장';
  }
  home.onclick=()=>viewer.show(source.page);
  // 쪽 번호는 그리기 시작할 때 먼저 바뀝니다. 실제 그림이 표시된 뒤에만 지정할 수 있습니다.
  const watch=new MutationObserver(paint);
  watch.observe(stage,{childList:true,attributes:true,attributeFilter:['aria-busy']});
  const stop=()=>watch.disconnect();
  viewer.signal.addEventListener('abort',stop,{once:true});
  button.onclick=async()=>{
    if (!ready() || button.hidden) return;
    const page=viewer.current;
    saving=true; error=''; paint();
    try {
      const saved=await saveReviewPage(proof,item.q,page,()=>active()&&unchanged(item,proof));
      if (!active()) return;
      if (!saved) error='기록이나 문제지가 바뀌었습니다. 다시 열어 주세요.';
      else {
        proof.manual={...proof.manual,[item.q]:page};
        source=pageSource(proof,item.q);
      }
    } catch { error='위치를 저장하지 못했습니다. 기기 저장 공간을 확인해 주세요.'; }
    finally { saving=false; paint(); }
  };
  paint();
  return ()=>{
    stop();
    viewer.signal.removeEventListener('abort',stop);
    tools.remove();
  };
}

export function bindNotePapers(list,byId,series) {
  if (!list) return;
  const candidates=[];
  for (const card of list.querySelectorAll('article.note:not(.is-done)')) {
    const item=byId.get(card.dataset.id);
    if (item?.rec.type==='suneung' && Number.isSafeInteger(item.rec.examAt)) candidates.push({card,item});
  }
  // 연속 복습은 첫 30문항 뒤에 있는 오답도 현재 선택한 조건 안에서만 모읍니다.
  const eligible=(series?.items || []).filter(w=>w.status==='open' && w.rec.type==='suneung' && Number.isSafeInteger(w.rec.examAt));
  if (!candidates.length && eligible.length<2) return;
  const owner=accountGuard(), live=()=>owner() && list.isConnected && dispose===cleanup;
  let cancel, release;
  function cleanup() {
    release?.();
    cancel?.();
    for (const box of list.querySelectorAll('.note-paper')) box.remove();
  }
  dispose=cleanup;

  // 확인은 화면당 한 번만 합니다. 카드에 대용량 원본을 붙여 두지 않습니다.
  return reviewOriginal(p=>candidates.some(({item})=>sameExam(item.rec,p)) ||
    eligible.some(item=>sameExam(item.rec,p)),live).then(rec=>{
    if (!live() || !rec) return;
    const proof=rec.review, rows=candidates.filter(({item})=>sameExam(item.rec,proof));
    const items=eligible.filter(w=>sameExam(w.rec,proof));
    const first=rows[0]?.item || items[0];
    if (!first || !unchanged(first,proof)) return;
    for (const {card,item} of rows) addButton(card,item,proof);
    if (items.length>1) release=bindNoteSeries(list,{
      items,proof,live,check:series.check,redraw:series.redraw,closeCard:()=>cancel?.(),
      pageSource,bindPageEditor
    });
  }).catch(()=>{}); // 원본이 없어도 기존 사진 풀이와 복습은 그대로 사용합니다.

  function addButton(card,item,proof) {
    const box=document.createElement('div');
    box.className='note-paper';
    box.innerHTML='<button type="button" class="link" data-note-paper aria-expanded="false">응시한 문제지 보기</button><div hidden></div>';
    card.querySelector('.nfrom').after(box);
    const button=box.firstElementChild, host=box.lastElementChild;
    box.addEventListener('click',e=>e.stopPropagation());
    button.onclick=async()=>{
      const expanded=button.getAttribute('aria-expanded')==='true';
      cancel?.();
      if (expanded || !live()) return;
      let viewer;
      const reset=()=>{
        cancel=null;
        host.hidden=true;
        host.replaceChildren();
        button.setAttribute('aria-expanded','false');
        button.textContent='응시한 문제지 보기';
      };
      const close=()=>viewer ? closeOriginal() : reset();
      const active=()=>live() && cancel===close && box.isConnected;
      cancel=close;
      button.setAttribute('aria-expanded','true');
      button.textContent='문제지 닫기';
      host.hidden=false;
      host.textContent='문제지를 확인하고 있습니다.';
      try {
        // 확인한 원본과 바이트 식별값과 쪽수가 모두 같아야 합니다.
        const rec=await reviewOriginal(p=>sameExam(item.rec,p) &&
          p.id===proof.id && p.pages===proof.pages,active,false);
        if (!active()) return;
        if (!rec || !unchanged(item,proof)) {
          closeNotePapers();
          return toast('응시 기록이나 보관한 문제지가 바뀌었습니다.');
        }
        const source=pageSource(rec.review,item.q);
        viewer=originalViewer(host,active,reset);
        host.querySelector('[data-page-home]').textContent=source.home;
        if (timedPaperMember() && rec.pages>1) bindPageEditor(host,viewer,rec.review,item,source,active);
        await viewer.open(rec,source.page);
      } catch {
        if (!active()) return;
        close();
        toast('문제지를 열지 못했습니다. 잠시 후 다시 시도해 주세요.');
      }
    };
  }
}
