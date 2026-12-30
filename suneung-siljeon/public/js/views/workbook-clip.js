import { printInProgress } from '../core/ui.js';
import { loadPaper, pager, PAPER_MAX, readPaperFiles } from '../lib/paper.js';
import { workbookPdfId } from '../lib/workbook-paper.js';
import { subjectKey, validPaperLink } from '../lib/workbook.js';

// 선택한 순서가 곧 새 시험지의 번호다. 출력할 수 없는 문항을 임의로 빼지 않는다.
function unavailable(rows) {
  if (!rows.length || rows.length>25) return '원문은 한 번에 1~25문제까지 자를 수 있습니다.';
  if (rows.some(q=>q.parentId || !validPaperLink(q.paper))) return '원문을 자르려면 변형 문제를 빼고 PDF에 연결된 문항만 선택하세요.';
  const {paper,subject}=rows[0];
  if (rows.some(q=>q.paper.id!==paper.id || q.paper.pages!==paper.pages)) return '원문을 자르려면 같은 PDF에서 고른 문제만 선택하세요.';
  if (rows.some(q=>subjectKey(q.subject)!==subjectKey(subject))) return '원문은 한 과목씩 자를 수 있습니다. 같은 과목만 선택하세요.';
  if (new Set(rows.map(q=>q.paper.n)).size!==rows.length) return '같은 번호가 두 번 들어갔습니다. 원문 번호마다 한 문제만 선택하세요.';
  return '';
}

async function original(link,file,live) {
  if (file && file.type!=='application/pdf' && !/\.pdf$/i.test(file.name)) return;
  const rec=file?await readPaperFiles([file]):await loadPaper(link.id);
  if (!live() || rec?.kind!=='pdf' || rec.pages!==link.pages || !(rec.buf instanceof ArrayBuffer) ||
      !rec.buf.byteLength || rec.buf.byteLength>PAPER_MAX) return;
  if (await workbookPdfId(rec.buf)!==link.id || !live()) return;
  // 파일을 직접 고르면 readPaperFiles가 실제 쪽수를 읽는다. 보관된 원본도 같은 기준으로 확인한다.
  if (!file) {
    const doc=await pager(rec);
    try { if (doc.n!==link.pages) return; }
    finally { doc.destroy(); }
  }
  return {kind:'pdf',buf:rec.buf,pages:link.pages};
}

export function bindWorkbookClip(host,{active,unchanged}) {
  host.innerHTML=`<button type="button" class="btn" data-wb-clip>PDF 원문 자르기</button>
    <input type="file" data-wb-clip-file hidden accept="application/pdf,.pdf" autocomplete="off">
    <p role="status" data-wb-clip-status></p>`;
  const panel=host.closest('.wb-retest'), button=host.querySelector('button'), input=host.querySelector('input');
  const status=host.querySelector('p'), hint='지문과 그림을 직접 잘라 별도 시험지로 인쇄할 수 있습니다.';
  const stale='문제집이 바뀌었습니다. 목록에서 다시 선택해 주세요.';
  const failed='원문 편집기를 열지 못했습니다. 아래에서 일반 문제지는 인쇄할 수 있습니다.';
  const visible=()=>active() && panel.isConnected && !panel.hidden;
  let picked,request,choose,waiting;
  const paint=(message,needFile=false)=>{
    choose=needFile;
    button.textContent=needFile?'원본 PDF 다시 선택':'PDF 원문 자르기';
    button.disabled=false;
    status.textContent=message;
  };
  const end=(job,message=hint,needFile=false)=>{
    if (!job || job!==request) return;
    request=null;
    job.ctrl.abort();
    job.watch?.disconnect();
    job.close?.();
    if (panel.isConnected) paint(message,needFile);
  };
  const start=async file=>{
    if (request || !visible() || unavailable(picked)) return;
    if (printInProgress()) {status.textContent='인쇄 창을 닫고 다시 시도해 주세요.';return;}
    const rows=picked, link=rows[0].paper;
    if (!unchanged(rows)) return paint(stale);
    const job=request={ctrl:new AbortController()};
    const {signal}=job.ctrl;
    const live=()=>request===job && visible() && picked===rows && unchanged(rows);
    const cancel=()=>end(job,stale);
    for (const event of ['md-user','md-wipe','pagehide','hashchange']) window.addEventListener(event,cancel,{signal});
    window.addEventListener('storage',e=>{
      if (!e.key || e.key==='md.owner' || (e.key==='md.workbook' && !live())) cancel();
    },{signal});
    button.disabled=true;
    status.textContent='원본과 쪽 번호를 확인하고 있습니다.';
    try {
      const paper=await original(link,file,live).catch(()=>null);
      if (!live()) return cancel();
      if (!paper) return end(job,file?'등록한 원본과 일치하지 않습니다. 처음 사용한 PDF를 선택하세요.':
        '이 기기에서 원본을 확인하지 못했습니다. 처음 사용한 PDF를 다시 고르면 이번 인쇄에만 사용합니다.',true);
      const {openClipSheet}=await import('../lib/clip-sheet.js');
      if (!live()) return cancel();
      if (printInProgress()) return end(job,'인쇄 창을 닫고 다시 시도해 주세요.');
      const questions=rows.map(q=>({number:q.paper.n,page:q.paper.page}));
      paint(hint);
      button.focus({preventScroll:true});
      // 편집기를 열거나 취소해도 시험지 코드와 입력 중인 답안은 바꾸지 않는다.
      job.close=openClipSheet({mode:'study',questions,paper,current:live});
      const dialog=document.getElementById('clip-sheet');
      if (!dialog || !live()) return end(job,failed);
      dialog.addEventListener('close',()=>end(job),{signal});
      job.watch=new MutationObserver(()=>{
        if (!dialog.isConnected || !visible()) end(job);
      });
      job.watch.observe(document.body,{childList:true});
    } catch { end(job,failed); }
  };
  button.onclick=()=>{
    if (!visible() || request) return;
    if (choose) {waiting=picked;input.click();}
    else start();
  };
  input.onchange=()=>{
    const file=input.files[0];
    input.value='';
    if (file && waiting===picked) start(file);
    waiting=null;
  };
  return rows=>{
    end(request);
    picked=rows;
    waiting=null;
    const issue=unavailable(rows);
    paint(issue||hint);
    button.hidden=!!issue;
  };
}
