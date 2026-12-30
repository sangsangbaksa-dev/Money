import { esc } from '../core/util.js';
import { questionFields, differentSubjects } from '../lib/workbook.js';
import { wrongKeySubject } from '../lib/workbook-key.js';
import { attachKeyReader } from './workbook-key.js';
import { answerKey } from '../lib/workbook-paper.js';

function row(q,pages) {
  return `<div class="wp-row">
    <div class="wp-line">
      <label><input type="checkbox" data-include checked aria-label="${q.n}번 포함"><b>${q.n}번</b></label>
      <button class="link" type="button" data-source>${q.page}쪽 보기</button>
      <label><small>정답</small><input type="text" name="key" autocomplete="off" maxlength="80" aria-label="${q.n}번 정답" value="${esc(q.answer||'')}"></label>
    </div>
    <details>
      <summary><strong data-duplicate hidden>이미 저장됨 </strong>${q.uncertain?'<strong>정답 확인 </strong>':''}<span>${esc(q.prompt)}</span></summary>
      <div class="wb-fields-pair">
        <label>문항 번호<input type="number" name="n" min="1" max="100" value="${q.n}"></label>
        <label>원본 쪽<input type="number" name="page" min="1" max="${pages}" value="${q.page}"></label>
      </div>
      <label>문제<textarea name="prompt" rows="3" maxlength="1500">${esc(q.prompt)}</textarea></label>
      <label>보기 <small>한 줄에 하나씩, 단답형은 빈칸</small>
        <textarea name="choices" rows="3">${esc(q.choices.join('\n'))}</textarea>
      </label>
      <label>단원이나 개념<input type="text" name="concept" maxlength="80" value="${esc(q.concept||'')}"></label>
    </details>
  </div>`;
}

export function verifyPages(el,{viewer,subject,pages,existing,save}) {
  el.innerHTML=`<div class="wp-drafts">
    <h2 tabindex="-1">문항과 정답 확인</h2>
    <p>문제 번호와 답을 원본에 맞춰 주세요. 문제를 누르면 보기와 쪽 번호도 고칠 수 있습니다.</p>
    <p class="wb-caution" data-partial hidden></p>
    <p class="wb-caution" data-existing role="status"></p>
    <details class="wp-key-file"></details>
    <label>정답표 <small>선택</small><textarea rows="2" name="keys" maxlength="8300" placeholder="1번부터 ③ ② ⑤ … 또는 1:3 2:2 3:5"></textarea></label>
    <p class="wp-key-source" data-key-source role="status"></p>
    <p class="wp-preview" data-preview-keys role="status"></p>
    <div data-key-table class="wp-key-table" role="region" aria-label="정답표와 기존 답 비교" tabindex="0" hidden></div>
    <div class="wp-split"><button type="button" class="link" data-apply-keys>정답표 적용</button>
    <button type="button" class="link" data-cancel-keys hidden>불러온 답 지우기</button>
    <span role="status" data-applied></span>
    <button type="button" class="link" data-undo-keys hidden>적용 취소</button></div>
    <p class="wb-error" role="alert" data-key-error></p>
    <div class="wp-rows"></div>
    <button type="button" class="link" data-more>빠진 문항 추가</button>
    <div class="wp-confirm">
      <p data-tally aria-live="polite"></p>
      <p role="alert" class="wb-error" data-wrong-subject></p>
      <label class="wb-choose"><input type="checkbox" data-verified>문항과 정답을 확인했습니다.</label>
      <p role="alert" class="wb-error" data-fail></p>
      <button type="button" class="btn pri" data-pdf-save disabled>저장하고 풀기</button>
    </div></div>`;
  const find=s=>el.querySelector(s), list=find('.wp-rows'), verified=find('[data-verified]');
  const failure=find('[data-fail]'), applyError=find('[data-key-error]'), submit=find('[data-pdf-save]');
  // 한 쪽씩 부분 적용하더라도 출처는 해당 답에만 연결하며 저장 데이터에는 넣지 않는다.
  const sources=new Map(), warning=find('[data-wrong-subject]');
  const label=()=>subject.value.trim();
  const conflict=source=>source && wrongKeySubject(label(),source.subject)?
    `${source.page}은 ${source.subject} 정답표입니다. ${label()} 정답표를 선택하거나 문제지 과목을 확인해 주세요.`:'';
  const rows=()=>[...list.children];
  const included=()=>rows().filter(r=>r.querySelector('[data-include]').checked);
  // 다른 범위에서 같은 번호를 읽은 경우 선택한 한쪽에만 정답을 적용한다.
  const keyRows=()=>{
    const all=rows(), numbers=all.map(r=>+r.querySelector('[name=n]').value);
    return new Set(numbers).size===all.length?all:included();
  };
  const excluded=new WeakSet();
  function checkNumber(r){
    const n=+r.querySelector('[name=n]').value, select=r.querySelector('[data-include]');
    const blocked=existing.some(q=>q.paper.n===n&&!differentSubjects(q.subject,label()));
    r.querySelector('[data-duplicate]').hidden=!blocked;
    select.disabled=blocked;
    select.checked=!blocked&&!excluded.has(select);
    select.setAttribute('aria-label',(n||'—')+'번 포함');
    r.classList.toggle('wp-muted',!select.checked);
  }
  const read=r=>{
    const val=k=>r.querySelector('[name="'+k+'"]').value.trim();
    return {n:+val('n'),page:+val('page'),answer:val('key'),prompt:val('prompt'),concept:val('concept'),
      choices:val('choices').split(/\n+/).map(s=>s.trim()).filter(Boolean)};
  };
  const tally=()=>{
    const all=included(), blank=all.filter(r=>!r.querySelector('[name=key]').value.trim()).length;
    find('[data-tally]').textContent=`${all.length}문제 선택${blank?' · 정답이 빈 문항 '+blank+'개':''}`;
    const duplicates=list.querySelectorAll('[data-duplicate]:not([hidden])').length;
    find('[data-existing]').textContent=duplicates?`이미 저장한 번호 ${duplicates}개를 제외했습니다. 다른 과목이라면 위에서 과목을 바꿔 주세요.`:'';
    warning.textContent='';
    for(const r of all){
      const issue=conflict(sources.get(r.querySelector('[name=key]')));
      if(issue){warning.textContent=read(r).n+'번 · '+issue;break;}
    }
    submit.disabled=!all.length||!verified.checked||!!warning.textContent;
  };
  const keys=find('[name=keys]'),preview=find('[data-preview-keys]'),undo=find('[data-undo-keys]');
  const apply=find('[data-apply-keys]'),table=find('[data-key-table]'),cancel=find('[data-cancel-keys]');
  let pending=false,previous=[],draft=null;
  const compare=()=>{
    preview.textContent='';
    const all=keyRows().map(read);
    const {result,error}=pending?answerKey(keys.value,all):{};
    const issue=conflict(draft)||(draft&&error);
    const source=find('[data-key-source]');
    source.textContent=issue||'';
    if(draft&&!issue)source.innerHTML=`<small>내 문제집</small><span>${esc(label()||'과목 미입력')}</span>
      <small>${esc(draft.page)}</small><span>${esc(draft.subject||'과목 미표기')}${draft.form?' '+esc(draft.form):''}</span>`;
    source.classList.toggle('wb-error',!!issue);
    table.replaceChildren();
    table.hidden=!draft||!result;
    cancel.hidden=!draft;
    keys.closest('label').hidden=!!draft;
    apply.className=draft?'btn pri':'link';
    apply.disabled=!!issue;
    if(!result)return;
    if(draft){
      const choice=(q,v)=>q.choices.length && /^[1-5]$/.test(v)?'①②③④⑤'[+v-1]:esc(v||'—');
      const lines=all.filter(q=>result.has(q.n)).map(q=>{
        const next=result.get(q.n),diff=q.answer && q.answer!==next;
        return `<tr class="${diff?'wp-different':''}"><th scope="row">${q.n}번</th><td>${choice(q,q.answer)}</td>
          <td>${choice(q,next)}${diff?'<small>다름</small>':''}</td></tr>`;
      });
      table.innerHTML=`<table><thead><tr><th scope="col">문항</th><th scope="col">기존 답</th><th scope="col">정답표</th></tr></thead>
        <tbody>${lines.join('')}</tbody></table>`;
      if(issue)return;
    }
    const diff=all.filter(q=>q.answer && result.has(q.n) && result.get(q.n)!==q.answer);
    const numbers=diff.slice(0,8).map(q=>q.n+'번').join(', ');
    const more=diff.length>8?' 외 '+(diff.length-8)+'개':'';
    const kept=result.size<all.length?' 나머지 '+(all.length-result.size)+'개는 그대로 둡니다.':'';
    preview.textContent=result.size+'개 적용 예정.'+kept+
      (diff.length?' 기존 답과 다른 문항은 '+numbers+more+'입니다.':'');
  };
  const changed=()=>{
    previous=[];
    undo.hidden=true;
    compare();
    verified.checked=false;
    failure.textContent=applyError.textContent=find('[data-applied]').textContent='';
    tally();
  };
  const add=q=>{
    list.insertAdjacentHTML('beforeend',row(q,pages));
    const r=list.lastElementChild, select=r.querySelector('[data-include]');
    r.querySelector('[data-source]').onclick=()=>{
      const {page}=read(r);
      if(!Number.isInteger(page)||page<1||page>pages){r.querySelector('details').open=true;return r.querySelector('[name=page]').focus();}
      viewer.show(page);
      const frame=el.closest('.wp-grid').querySelector('.wp-frame');
      if(frame.getBoundingClientRect().top<0 || frame.getBoundingClientRect().top>innerHeight*.6)frame.scrollIntoView({block:'start'});
    };
    r.oninput=event=>{
      if(event.target.name==='key')sources.delete(event.target);
      if(event.target===select){
        if(select.checked)excluded.delete(select);else excluded.add(select);
      }
      if(event.target.name==='n')checkNumber(r);
      const v=read(r);
      r.querySelector('b').textContent=(v.n||'—')+'번';
      r.querySelector('[data-source]').textContent=(v.page||'—')+'쪽 보기';
      r.querySelector('summary span').textContent=v.prompt||'문제 입력';
      r.classList.toggle('wp-muted',!select.checked);
      changed();
    };
    checkNumber(r);
    return r;
  };
  verified.onchange=tally;
  subject.addEventListener('input',()=>{
    verified.checked=false;
    rows().forEach(checkNumber);
    failure.textContent=applyError.textContent='';
    compare();
    tally();
  },{signal:viewer.signal});
  cancel.onclick=()=>{
    pending=false;draft=null;keys.value='';changed();
    clearKeyFile();
    find('.wp-key-file summary').focus();
  };
  const clearKeyFile=attachKeyReader(find('.wp-key-file'),{
    viewer,pages,keys,apply,questions:()=>keyRows().map(read),hasDraft:()=>pending,
    preview(text,source){
      const issue=conflict(source);
      if(issue)return issue;
      draft=source;pending=true;keys.value=text;changed();
    }
  });
  keys.oninput=()=>{draft=null;pending=!!keys.value.trim();changed();};
  undo.onclick=()=>{
    for(const [input,value,before] of previous){
      input.value=value;
      if(before)sources.set(input,before);else sources.delete(input);
    }
    changed();
    find('[data-applied]').textContent='적용 전 정답으로 돌아갔습니다.';
    keys.focus();
  };
  apply.onclick=()=>{
    if(conflict(draft)){compare();return;}
    const all=keyRows(),{result,error}=answerKey(find('[name=keys]').value,all.map(read));
    if(error)return void (applyError.textContent=error);
    const source=draft;
    pending=false;draft=null;
    keys.value='';
    changed();
    for(const r of all) {
      const n=read(r).n, input=r.querySelector('[name=key]');
      if(!result.has(n)||(!source&&input.value===result.get(n)&&!sources.has(input)))continue;
      previous.push([input,input.value,sources.get(input)]);
      input.value=result.get(n);
      if(source)sources.set(input,source);else sources.delete(input);
    }
    clearKeyFile();
    find('.wp-key-file').open=false;
    undo.hidden=!previous.length;
    find('[data-applied]').textContent=(source?source.page+' · ':'')+result.size+'개 반영';
    tally();
  };
  find('[data-more]').onclick=()=>{
    const all=rows().map(read);
    const n=Array.from({length:100},(_,i)=>i+1).find(n=>!all.some(q=>q.n===n));
    if(!n)return void (failure.textContent='시험지 한 부에 100문제까지 담을 수 있습니다.');
    const r=add({n,page:viewer.current||1,prompt:'',choices:[],answer:'',concept:''});
    changed();
    r.querySelector('details').open=true;
    r.querySelector('[name=prompt]').focus();
  };
  submit.onclick=async()=>{
    if(!verified.checked)return;
    tally();
    if(warning.textContent)return;
    if(pending){applyError.textContent='입력한 정답표를 먼저 적용하거나 비워 주세요.';(draft?(apply.disabled?cancel:apply):keys).focus();return;}
    const valid=[];
    for(const r of included()) {
      const q=read(r), fields=questionFields(q);
      const bad=!Number.isInteger(q.n)||q.n<1||q.n>100||valid.some(x=>x.n===q.n);
      const wrongPage=!Number.isInteger(q.page)||q.page<1||q.page>pages;
      if(bad||wrongPage||fields.error) {
        const what=bad?'n':wrongPage?'page':!q.answer||fields.error.includes('정답')?'key':fields.error.includes('보기')?'choices':'prompt';
        r.querySelector('details').open=what!=='key';
        r.querySelector('[name="'+what+'"]').focus();
        failure.textContent=bad?'겹치거나 잘못된 문항 번호를 확인하세요.':wrongPage?'원본 쪽 번호를 확인하세요.':q.n+'번 · '+fields.error;
        return;
      }
      valid.push({...fields,n:q.n,page:q.page});
    }
    if(!valid.length)return;
    failure.textContent=await save(valid.sort((a,b)=>a.n-b.n))||'';
  };
  return (items,notice='')=>{
    const nums=new Set(rows().map(r=>read(r).n)), incoming=new Set();
    let overlap=false,earlier=false;
    for (const q of items) {
      if(incoming.has(q.n)){overlap=true;continue;}
      if(nums.has(q.n))earlier=true;
      incoming.add(q.n);
      nums.add(q.n);
      add(q);
    }
    const caution=find('[data-partial]');
    const sorted=[...nums].sort((a,b)=>a-b);
    const gap=sorted.find((n,i)=>i&&n!==sorted[i-1]+1);
    if(earlier||overlap||notice||gap){
      caution.hidden=false;
      caution.textContent=earlier?'앞서 읽은 범위와 같은 번호가 있습니다. 저장할 과목에 해당하는 문항만 선택해 주세요.':
        notice||(overlap?'같은 번호가 여러 번 나와 처음 읽은 문항만 넣었습니다. 쪽 번호를 확인해 주세요.':`${gap}번 앞에 건너뛴 번호가 있습니다. 원본을 확인해 주세요.`);
    }
    el.hidden=false;
    changed();
  };
}
