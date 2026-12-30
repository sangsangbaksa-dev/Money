import { onNavigate } from '../core/router.js';
import { toast } from '../core/ui.js';
import { currentWrongItem } from '../domain/model.js';
import { workbookData } from '../domain/workbook.js';
import { accountGuard } from '../lib/account-task.js';
import { reviewOriginal } from '../lib/timed-paper.js';
import { originalViewer, closeOriginal } from './workbook-original.js';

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

// 같은 원본의 같은 문항 번호가 문제집에 하나만 있을 때만 해당 쪽을 엽니다.
function knownPage(proof,n) {
  const rows=workbookData().items.filter(({paper})=>paper?.id===proof.id &&
    paper.pages===proof.pages && paper.n===n);
  const page=rows.length===1 && rows[0].paper.page;
  return Number.isSafeInteger(page) && page>=1 && page<=proof.pages ? page : null;
}

export function bindNotePapers(list,byId) {
  if (!list) return;
  const candidates=[];
  for (const card of list.querySelectorAll('article.note:not(.is-done)')) {
    const item=byId.get(card.dataset.id);
    if (item?.rec.type==='suneung' && Number.isSafeInteger(item.rec.examAt)) candidates.push({card,item});
  }
  if (!candidates.length) return;
  const owner=accountGuard(), live=()=>owner() && list.isConnected && dispose===cleanup;
  let cancel;
  function cleanup() {
    cancel?.();
    for (const box of list.querySelectorAll('.note-paper')) box.remove();
  }
  dispose=cleanup;

  // 확인은 화면당 한 번만 합니다. 카드에 대용량 원본을 붙여 두지 않습니다.
  return reviewOriginal(p=>candidates.some(({item})=>sameExam(item.rec,p)),live).then(rec=>{
    if (!live() || !rec) return;
    const proof=rec.review, rows=candidates.filter(({item})=>sameExam(item.rec,proof));
    if (!rows.length || !unchanged(rows[0].item,proof)) return;
    for (const {card,item} of rows) addButton(card,item,proof);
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
        const page=knownPage(proof,item.q);
        viewer=originalViewer(host,active,reset);
        if (!page) host.querySelector('[data-page-home]').textContent='첫 쪽';
        await viewer.open(rec,page||1);
      } catch {
        if (!active()) return;
        close();
        toast('문제지를 열지 못했습니다. 잠시 후 다시 시도해 주세요.');
      }
    };
  }
}
