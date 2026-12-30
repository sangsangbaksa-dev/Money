import { onNavigate } from '../core/router.js';
import { toast } from '../core/ui.js';
import { pager, loadPaper, savePaper } from '../lib/paper.js';
import { openWorkbookPdf, pageFiles } from '../lib/workbook-paper.js';
import { askAI } from '../services/ai.js';

let close=()=>{};
// 화면에서 뺀 캔버스를 바로 비웁니다. iOS는 캔버스 메모리 합계가 넘으면 다음 쪽부터 흰 화면이 됩니다.
const release=cv=>{cv.width=cv.height=0;};
export function closeOriginal() { close();close=()=>{}; }
onNavigate(closeOriginal);

// 그림과 수식은 원본 그대로 봅니다. 페이지를 바꾸는 동안에도 직전 쪽이 새 번호로 보이지 않게 합니다.
export function originalViewer(host,alive,leave=()=>{}) {
  closeOriginal();
  const ctrl=new AbortController(), {signal}=ctrl;
  const live=()=>!signal.aborted&&host.isConnected&&alive();
  let pg=null,seq=0,current=1,zoom=1;
  host.innerHTML=`<div class="wp-frame">
    <div class="wp-bar">
      <button type="button" data-page-prev aria-label="이전 쪽">‹</button>
      <span data-page-count aria-live="polite"></span>
      <button type="button" data-page-next aria-label="다음 쪽">›</button>
      <button type="button" data-page-home class="link">문제 위치</button>
      <button type="button" data-page-zoom class="link">확대</button>
    </div>
    <div class="wp-scroll" tabindex="0" role="region" aria-label="문제지 원본"></div>
  </div>`;
  const find=s=>host.querySelector(s), stage=find('.wp-scroll');
  const home=find('[data-page-home]'), prev=find('[data-page-prev]'), next=find('[data-page-next]');
  close=()=>{
    ctrl.abort();seq++;pg?.destroy();pg=null;
    stage.querySelectorAll('canvas').forEach(release);
    leave();
  };
  let origin=1;
  async function show(page) {
    if(!live()||!pg||page<1||page>pg.n||!Number.isInteger(page))return;
    current=page;
    const token=++seq, cv=document.createElement('canvas');
    find('[data-page-count]').textContent=page+' / '+pg.n+'쪽';
    prev.disabled=page===1;
    next.disabled=page===pg.n;
    home.hidden=page===origin;
    stage.setAttribute('aria-busy','true');
    stage.querySelectorAll('canvas').forEach(release);
    stage.textContent='원본을 불러오고 있습니다.';
    try {
      const {w,h}=await pg.size(page-1);
      if(!live()||seq!==token)return;
      await pg.draw(page-1,cv,Math.max(1,Math.round(2240*w/Math.max(w,h))),1);
      if(!live()||seq!==token)return;
      cv.setAttribute('role','img');
      cv.setAttribute('aria-label','문제지 원본 '+page+'쪽');
      cv.style.width=zoom*100+'%';
      stage.replaceChildren(cv);
      stage.scrollTop=stage.scrollLeft=0;
    } catch {
      if(live()&&seq===token)stage.textContent='이 쪽을 표시하지 못했습니다. 다른 쪽을 열어 보세요.';
    } finally {
      if(!cv.isConnected)release(cv);
      if(live()&&seq===token)stage.removeAttribute('aria-busy');
    }
  }
  prev.onclick=()=>show(current-1);
  next.onclick=()=>show(current+1);
  home.onclick=()=>show(origin);
  find('[data-page-zoom]').onclick=e=>{
    zoom=zoom===1?2:1;
    e.currentTarget.textContent=zoom===1?'확대':'쪽 맞춤';
    const cv=stage.querySelector('canvas');
    if(cv)cv.style.width=zoom*100+'%';
  };
  return {
    signal,show,
    async open(rec,page) {
      const ready=await pager(rec);
      if(!live()){ready.destroy();return;}
      pg?.destroy();
      pg=ready;origin=page;
      await show(page);
    },
    get current(){return current;},
    textItems:page=>pg.textItems(page-1),
    images:(a,b,stop)=>pageFiles(pg,a,b,()=>!live()||stop?.()),
  };
}

export function questionSource(host,paper,live) {
  host.innerHTML=`<div data-viewer hidden></div>
    <div data-reconnect hidden><p>이 기기에는 문제지 원본이 없습니다. 같은 PDF를 다시 선택하면 표시됩니다.</p>
    <label class="wp-attach">문제지 다시 연결<input type="file" accept="application/pdf,.pdf"></label></div>
    ${paper.page>1?'<label class="wb-choose wp-context"><input type="checkbox" data-context>풀이와 변형 문제에 앞쪽 지문도 포함</label>':''}
    <p data-warn role="status"></p>`;
  const find=s=>host.querySelector(s), box=find('[data-viewer]'), relink=find('[data-reconnect]');
  const viewer=originalViewer(box,live), warn=find('[data-warn]');
  const active=()=>live()&&!viewer.signal.aborted;
  let ready=false;
  const attach=async rec=>{
    if(!active())return;
    try {
      if(!rec?.buf||rec.pages!==paper.pages)throw new Error();
      box.hidden=false;
      await viewer.open(rec,paper.page);
      if(active()){relink.hidden=true;ready=true;}
    } catch { if(active()){relink.hidden=false;box.hidden=true;} }
  };
  loadPaper(paper.id).then(attach,()=>attach(null));
  find('input[type=file]').onchange=async e=>{
    const input=e.target,file=input.files[0];
    if(!file||!active())return;
    input.value='';input.disabled=true;warn.textContent='';
    try {
      const {id,rec}=await openWorkbookPdf(file);
      if(!active())return;
      if(id!==paper.id) { warn.textContent='처음 등록한 문제지와 다른 파일입니다.';return; }
      const saved=await savePaper(id,rec,active);
      if(!active())return;
      await attach(rec);
      if(!saved&&active())warn.textContent='저장 공간이 부족해 이 창에서만 원본을 볼 수 있습니다.';
    } catch { if(active())warn.textContent='문제지를 불러오지 못했습니다. 같은 PDF를 선택해 주세요.'; }
    finally {if(active())input.disabled=false;}
  };
  return async(kind,body,button)=>{
    if(!active())return null;
    if(!ready){toast('원본 문제지를 먼저 열어 주세요.');return null;}
    const {n,page,pages}=paper;
    try {
      const first=find('[data-context]')?.checked?page-1:page;
      const files=await viewer.images(first,page);
      if(active())return await askAI('paper'+kind,{...body,n,page,totalPages:pages,files},button,{signal:viewer.signal});
    } catch {if(active())toast('문제지 원본을 읽지 못했습니다.');}
    return null;
  };
}
