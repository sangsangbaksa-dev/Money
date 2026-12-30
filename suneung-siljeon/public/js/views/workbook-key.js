import { readPaperFiles, pager } from '../lib/paper.js';
import { suggestKey } from '../lib/workbook-key.js';
import { answerKey } from '../lib/workbook-paper.js';

// 정답표는 기기 안에서만 연다. 읽은 번호와 답은 사용자가 적용하기 전까지 문항에 반영하지 않는다.
export function attachKeyReader(host,{viewer,pages,questions,keys,apply,hasDraft,preview}) {
  host.innerHTML=`<summary>정답표 PDF 불러오기</summary>
    <div class="wp-key-controls">
      <p>글자를 선택할 수 있는 PDF를 사용하세요. 여기서는 파일을 전송하지 않고 기기에서 한 쪽씩 읽습니다.</p>
      <div class="wp-key-pick">
        <label class="link">별도 PDF 선택<input type="file" accept="application/pdf,.pdf" name="keypdf"></label>
        <button type="button" class="link" data-key-original>문제지에서 찾기</button>
      </div>
      <div data-key-doc hidden>
        <div class="wp-split">
          <strong data-key-pages></strong>
          <button type="button" class="link" data-key-close>선택 해제</button>
        </div>
        <div class="wp-key-read">
          <label>정답표 쪽<input type="number" inputmode="numeric" name="keypage" min="1" step="1"></label>
          <button class="btn" type="button" data-key-read>이 쪽 읽기</button>
        </div>
      </div>
      <p data-key-info role="status"></p>
      <p class="wb-error" data-key-warn role="alert"></p>
    </div>`;
  const el=s=>host.querySelector(s);
  const input=el('[name=keypdf]'),page=el('[name=keypage]'),open=el('[data-key-doc]');
  const info=el('[data-key-info]'),error=el('[data-key-warn]'),read=el('[data-key-read]');
  let count=0, doc=null, operation=0, review=null;
  const valid=n=>n===operation && host.isConnected && !viewer.signal.aborted;
  const clear=()=>{
    ++operation;
    doc?.destroy();
    doc=null;count=0;
    open.hidden=true;
    error.textContent=info.textContent=page.value=input.value='';
  };
  const choose=(n,at,source)=>{
    count=n;
    el('[data-key-pages]').textContent=source+' · '+n+'쪽';
    page.max=n;
    page.value=at;
    page.closest('label').hidden=n===1;
    open.hidden=false;
    info.textContent='';
    (n===1?read:page).focus({preventScroll:true});
  };
  input.onchange=async()=>{
    const file=input.files[0];
    if(!file)return;
    clear();
    const token=operation;
    if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf'){
      error.textContent='정답표 PDF 한 부를 선택해 주세요.';
      return;
    }
    if(file.size>60*1024*1024){
      error.textContent='정답표는 60MB까지 열 수 있습니다.';
      return;
    }
    info.textContent='정답표 여는 중';
    try{
      const rec=await readPaperFiles([file]);
      if(!valid(token))return;
      const next=await pager(rec);
      if(!valid(token)){next.destroy();return;}
      doc=next;
      choose(doc.n,1,'별도 정답표');
    }catch{
      if(!valid(token))return;
      clear();
      error.textContent='정답표를 열지 못했습니다. 파일이 손상됐거나 암호가 걸려 있는지 확인해 주세요.';
    }
  };
  el('[data-key-original]').onclick=()=>{
    clear();
    choose(pages,pages,'현재 문제지');
  };
  el('[data-key-close]').onclick=()=>{clear();input.focus();};
  host.addEventListener('toggle',()=>{if(!host.open)clear();});
  viewer.signal.addEventListener('abort',clear,{once:true});
  page.oninput=()=>{++operation;info.textContent=error.textContent='';};
  read.onclick=async()=>{
    const n=Number(page.value),token=++operation;
    error.textContent=info.textContent='';
    if(!Number.isInteger(n)||n<1||n>count){
      error.textContent='정답표가 있는 쪽 번호를 확인해 주세요.';
      page.focus();
      return;
    }
    if(hasDraft()){
      error.textContent='먼저 입력한 정답표를 적용하거나 비워 주세요.';
      (keys.closest('label').hidden?apply:keys).focus();
      return;
    }
    info.textContent=n+'쪽 읽는 중';
    try{
      const items=await (doc?doc.textItems(n-1):viewer.textItems(n));
      if(!valid(token))return;
      info.textContent='';
      if(keys.disabled || hasDraft()){
        error.textContent='작성 중인 내용을 확인한 뒤 다시 읽어 주세요.';
        return;
      }
      const all=questions();
      const proposal=suggestKey(items,all,{withHeading:true});
      if(proposal.error){error.textContent=proposal.error;return;}
      const parsed=answerKey(proposal.text,all);
      if(parsed.error){error.textContent=parsed.error;return;}
      const warning=preview(proposal.text,{
        page:(doc?'별도 PDF ':'문제지 ')+n+'쪽',subject:proposal.subject,form:proposal.form
      });
      if(warning){
        error.textContent=warning;
        (count===1?input:page).focus({preventScroll:true});
        return;
      }
      if(!doc&&viewer.current!==n){
        review={page:n,before:viewer.current};
        viewer.show(n);
      }
      host.open=false;
      const table=host.parentElement.querySelector('[data-key-table]');
      apply.focus({preventScroll:true});
      table.scrollIntoView({block:'center'});
    }catch(e){
      if(!valid(token))return;
      info.textContent='';
      error.textContent=e.message?.startsWith('한 쪽의 글자가 너무 많습니다.')?
        '한 쪽의 글자가 너무 많습니다. 정답표를 직접 입력해 주세요.':
        '이 쪽을 읽지 못했습니다. 다른 쪽을 고르거나 정답표를 직접 입력해 주세요.';
    }
  };
  return ()=>{
    clear();
    // 대조 중 학생이 다른 쪽으로 이동했다면 그대로 둔다.
    if(review&&viewer.current===review.page)viewer.show(review.before);
    review=null;
  };
}
