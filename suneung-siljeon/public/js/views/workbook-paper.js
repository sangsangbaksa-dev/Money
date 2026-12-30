import { icon, askDiscard, toast } from '../core/ui.js';
import { accountGuard } from '../lib/account-task.js';
import { savePaper } from '../lib/paper.js';
import { printedItems, samplePDF } from '../lib/workbook-sample.js';
import { workbookSubjects, bookPapers, differentSubjects, defaultPaperTitle } from '../lib/workbook.js';
import { openWorkbookPdf } from '../lib/workbook-paper.js';
import { saveQuestions, workbookData } from '../domain/workbook.js';
import { aiLeft, PAGES_PER_READ, readExamRange } from '../services/ai.js';
import { originalViewer, closeOriginal } from './workbook-original.js';
import { verifyPages } from './workbook-verify.js';

export function addExamPDF(host,{done,back,single,empty}) {
  const active=accountGuard();
  host.innerHTML=`<section class="wp-add">
    <div class="wb-section-title"><h2>문제지 PDF로 연습하기</h2>
      ${empty?'':'<button type="button" class="link" data-close>목록으로</button>'}</div>
    <div data-choose>
      <p>시험지를 올리면 문제를 번호순으로 정리합니다. 틀린 문제는 맞힐 때까지 다시 나옵니다.</p>
      <label class="wb-file">${icon('notes')}
        <strong>문제지 PDF 선택</strong><span>한 파일에 최대 60MB</span>
        <input type="file" name="paper" accept="application/pdf,.pdf">
      </label>
      <p>파일은 이 기기에서 먼저 열립니다. 이름과 수험번호는 가려 주세요.</p>
      <div class="wp-split"><button class="link" type="button" data-single>사진이나 글로 문제 추가</button>
      <button class="link" type="button" data-sample>공통수학 예시 PDF 열기</button></div>
    </div>
    <div class="wp-grid" hidden>
      <div data-original></div>
      <div class="wp-right">
        <div class="wp-split"><strong data-size></strong><button type="button" class="link" data-reset>다른 파일</button></div>
        <div class="wp-options">
          <p data-subject-guide>한 파일에 여러 과목이 있으면 과목별로 쪽을 나눠 읽어 주세요.</p>
          <label>과목<input type="text" name="subject" list="wp-subjects" maxlength="24" placeholder="예) 수학" autocomplete="off"></label>
          <datalist id="wp-subjects">${workbookSubjects.map(v=>`<option value="${v}"></option>`).join('')}</datalist>
          <label>문제지 이름 <small>선택</small><input type="text" name="title" maxlength="60" placeholder="예) 9월 모의평가"></label>
          <div class="wb-fields-pair">
            <label>시작 쪽<input type="number" name="first" min="1" step="1" value="1"></label>
            <label>마지막 쪽<input type="number" name="last" min="1" step="1"></label>
          </div>
          <p data-budget></p>
          <button type="button" class="btn pri" data-pdf-read>문항 읽기</button>
          <button type="button" class="btn pri" data-print-start hidden>예시 문제 저장하고 풀기</button>
          <button type="button" class="link" data-direct>직접 문항과 정답 입력</button>
        </div>
        <div class="wp-progress" hidden>
          <progress max="100" value="0" aria-label="문항 읽기 진행률"></progress>
          <button type="button" class="link" data-stop>읽기 중단</button>
        </div>
        <p data-progress role="status"></p>
        <div data-verify hidden></div>
        <p class="wp-device">원본 PDF는 이 기기에만 저장됩니다. 확인을 마친 문항과 풀이 기록은 계정에 동기화됩니다.</p>
      </div>
    </div>
    <p class="wb-error" role="alert" data-error></p>
  </section>`;
  const find=s=>host.querySelector(s);
  const area=find('.wp-add'), pick=find('[name=paper]'), label=find('.wb-file'), chooser=find('[data-choose]');
  const live=()=>active()&&area.isConnected;
  const grid=find('.wp-grid'), form=find('.wp-options'), err=find('[data-error]'), verify=find('[data-verify]');
  const first=find('[name=first]'), last=find('[name=last]'), subject=find('[name=subject]'), title=find('[name=title]');
  const read=find('[data-pdf-read]'), status=find('[data-progress]'), progress=find('progress');
  let doc,viewer,append,ctrl,busy=false;
  const lock=on=>{
    busy=on;
    for(const x of area.querySelectorAll('button,input,textarea')) {
      if(x.hasAttribute('data-stop') || x.closest('[data-original]'))continue;
      if(on) {if(!x.disabled){x.disabled=true;x.dataset.locked='';}}
      else if(x.hasAttribute('data-locked')) {x.disabled=false;delete x.dataset.locked;}
    }
  };
  const budget=()=>{
    const a=+first.value,b=+last.value,left=aiLeft();
    const valid=Number.isInteger(a)&&Number.isInteger(b)&&a>0&&b>=a&&b<=doc.rec.pages;
    const count=valid?Math.ceil((b-a+1)/PAGES_PER_READ):0;
    find('[data-budget]').textContent=!valid?'시작 쪽과 마지막 쪽을 확인해 주세요.':
      count>left?`이 범위는 AI ${count}회가 필요합니다. 오늘 ${left}회 남아 있습니다. ${left?'쪽 수를 줄여 주세요.':'직접 입력할 수도 있습니다.'}`:
      `선택한 ${b-a+1}쪽을 이미지로 바꿔 OpenAI로 보냅니다. AI ${count}회 사용 예정 · 오늘 ${left}회 남음`;
    read.disabled=busy||!valid||count>left;
    return valid&&count<=left;
  };
  first.oninput=last.oninput=budget;
  first.onchange=()=>{if(!busy)viewer.show(+first.value);};
  const save=async questions=>{
    if(busy||!live())return;
    lock(true);
    const label=subject.value.trim()||'기타';
    const titles=new Set(workbookData().items.map(q=>q.paper?.title).filter(Boolean));
    const base=(label==='기타'?'':label+' ')+'문제지';
    let proposed=base;
    for(let i=2;titles.has(proposed);i++)proposed=base+' '+i;
    const link={id:doc.id,pages:doc.rec.pages,title:title.value.trim()||proposed};
    const saved=await saveQuestions(questions,label,null,link);
    if(saved.error){lock(false);return saved.error;}
    if(!active())return;
    const stored=await savePaper(doc.id,doc.rec,active);
    if(!live())return;
    closeOriginal();
    done(saved.saved.map(q=>q.id));
    if(!stored)toast('기기에 원본을 저장하지 못했습니다. 다음에 PDF를 다시 연결해 주세요.');
  };
  const previewSample=(prepared,existing)=>{
    const remaining=prepared.filter(q=>!existing.some(x=>x.paper.n===q.n));
    const start=find('[data-print-start]');
    form.querySelector('.wb-fields-pair').hidden=true;
    read.hidden=find('[data-direct]').hidden=true;
    subject.value=subject.value||'수학'; title.value=title.value||'공통수학 미니 모의고사';
    grid.classList.add('wp-sample');
    find('[data-subject-guide]').hidden=true;
    find('[data-size]').textContent=title.value;
    subject.closest('label').hidden=title.closest('label').hidden=true;
    start.hidden=false;
    start.textContent=remaining.length?remaining.length+'문제 저장하고 풀기':'저장한 문제 다시 풀기';
    find('[data-budget]').textContent=remaining.length?
      '문제와 해설을 함께 준비했습니다. AI로 파일을 전송하지 않습니다.':
      '이미 내 문제집에 있는 문제지입니다. 이전 풀이 기록은 그대로 남습니다.';
    start.focus({preventScroll:true});
    start.onclick=async()=>{
      if(!live()||busy)return;
      if(remaining.length)err.textContent=await save(remaining)||'';
      else {
        const stored=existing.sort((a,b)=>a.paper.n-b.paper.n).map(q=>q.id);
        lock(true);
        const kept=await savePaper(doc.id,doc.rec,active);
        if(!live())return;
        closeOriginal();
        done(stored);
        if(!kept)toast('다음에 예시 PDF를 다시 연결해 주세요.');
      }
    };
  };
  const open=async (file,sample=false)=>{
    if(!file||busy||!live())return;
    err.textContent='';lock(true);label.querySelector('strong').textContent='문제지 여는 중';
    try {
      doc=await openWorkbookPdf(file);
      if(!live())return;
      viewer=originalViewer(find('[data-original]'),live,()=>ctrl?.abort());
      const prepared=printedItems(doc);
      if(sample&&!prepared)throw new Error('예시가 바뀌었습니다. 화면을 새로 열고 다시 시도하세요.');
      const existing=workbookData().items.filter(q=>q.paper?.id===doc.id);
      if(existing.length){
        const file=bookPapers(existing).get(doc.id), prior=existing[0];
        subject.value=file.subjects.size===1?prior.subject:'';
        find('[data-subject-guide]').textContent=`저장한 과목　${file.label}\n추가할 과목과 쪽을 선택하세요.`;
        // 기존에 사용자가 붙인 이름은 유지하고, 과목명으로 만든 자동 제목만 새 과목에 맞춘다.
        let typed=false;
        const setTitle=()=>{
          if(typed)return;
          const same=existing.find(q=>q.subject===subject.value.trim());
          const renamed=defaultPaperTitle(prior)&&differentSubjects(prior.subject,subject.value);
          title.value=same?.paper.title??(file.subjects.size===1&&!renamed?prior.paper.title:'');
        };
        setTitle();
        title.oninput=()=>{typed=true;};
        subject.addEventListener('input',setTitle,{signal:viewer.signal});
      }
      first.max=last.max=last.value=doc.rec.pages;
      append=verifyPages(verify,{viewer,subject,pages:doc.rec.pages,existing,save});
      find('[data-size]').textContent=`총 ${doc.rec.pages}쪽${existing.length?' · 이미 저장한 문제 '+existing.length+'개':''}`;
      chooser.hidden=true;grid.hidden=false;host.classList.add('wp-wide');
      await viewer.open(doc.rec,1);
      if(!live())return;
      lock(false);
      if(prepared){previewSample(prepared,existing);return;}
      budget();
      if(matchMedia('(pointer:fine)').matches)subject.focus({preventScroll:true});
    } catch(e) {
      if(!live())return;
      closeOriginal();grid.hidden=true;chooser.hidden=false;host.classList.remove('wp-wide');
      err.textContent=/[가-힣]/.test(e.message)?e.message:'PDF를 열지 못했습니다. 다른 파일을 골라 주세요.';
      label.querySelector('strong').textContent='문제지 PDF 선택';
      lock(false);
    } finally {pick.value='';}
  };
  find('[data-sample]').onclick=async()=>{
    if(!live()||busy)return;
    lock(true);err.textContent='';
    try {
      const res=await fetch(new URL(samplePDF,document.baseURI),{credentials:'omit',redirect:'error'});
      if(!res.ok)throw new Error();
      const blob=await res.blob();
      if(!live())return;
      lock(false);
      await open(new File([blob],'공통수학.pdf',{type:'application/pdf'}),true);
    } catch {
      if(live()){lock(false);err.textContent='예시 문제지를 열지 못했습니다. 연결을 확인하고 다시 눌러 주세요.';}
    }
  };
  pick.onchange=()=>open(pick.files[0]);
  label.ondragover=e=>{e.preventDefault();label.classList.add('wp-drag');};
  label.ondragleave=()=>label.classList.remove('wp-drag');
  label.ondrop=e=>{
    e.preventDefault();label.classList.remove('wp-drag');
    if(e.dataTransfer.files.length!==1){err.textContent='문제지 PDF 한 부만 선택해 주세요.';return;}
    open(e.dataTransfer.files[0]);
  };
  const exit=async action=>{
    if(busy||(!verify.hidden&&!await askDiscard('저장하지 않은 문항이 있습니다. 그만하고 나갈까요?','나가기','계속 확인')))return;
    if(live()){closeOriginal();host.classList.remove('wp-wide');action();}
  };
  find('[data-reset]').onclick=()=>exit(()=>addExamPDF(host,{done,back,single,empty}));
  if(!empty)find('[data-close]').onclick=()=>exit(back);
  find('[data-single]').onclick=()=>exit(single);
  find('[data-direct]').onclick=()=>{
    if(busy||!live())return;
    form.querySelector('.wb-fields-pair').hidden=true;read.hidden=true;
    find('[data-budget]').hidden=find('[data-direct]').hidden=true;
    append([]);find('[data-more]').click();
  };
  find('[data-stop]').onclick=()=>ctrl?.abort();
  read.onclick=async()=>{
    if(!live()||busy||!budget())return;
    const a=Number(first.value),b=Number(last.value),selected=subject.value.trim()||'기타';
    let offset=a,items=[],started=false,partial=false;
    ctrl=new AbortController();
    lock(true);status.textContent=err.textContent='';
    progress.parentElement.hidden=false;progress.value=0;
    const signal=ctrl.signal;
    try{
      const finished=await readExamRange({first:a,last:b,total:doc.rec.pages,subject:selected,signal,
        render:(start,end)=>{
          started=true;status.textContent=`${start}~${end}쪽 읽는 중 · 지금까지 ${items.length}문제`;
          return viewer.images(start,end,()=>signal.aborted);
        },
        complete:(reply,start,end)=>{
          if(!live()||signal.aborted)return false;
          items.push(...reply.questions);offset=end+1;
          partial||=reply.truncated===true;
          progress.value=Math.round((offset-a)*100/(b-a+1));
        }
      });
      if(!live())return;
      if(finished) {
        form.querySelector('.wb-fields-pair').hidden=read.hidden=find('[data-direct]').hidden=find('[data-budget]').hidden=true;
        if(!items.length&&offset>b&&verify.hidden){
          read.hidden=form.querySelector('.wb-fields-pair').hidden=find('[data-direct]').hidden=find('[data-budget]').hidden=false;
        }
        status.textContent=items.length?`${a}~${b}쪽에서 ${items.length}문제를 읽었습니다.`:'이 범위에서는 새 문제를 찾지 못했습니다. 직접 입력할 수 있습니다.';
      }
    } catch(e) {
      if(live()&&!signal.aborted)err.textContent=/[가-힣]/.test(e.message)?e.message:'연결을 확인한 뒤 다시 시도해 주세요.';
    } finally {
      if(live()){
        lock(false);progress.parentElement.hidden=true;
        if(offset<=b){
          if(started)status.textContent=`${offset}쪽부터 다시 읽을 수 있습니다.${offset>a?' 앞에서 읽은 문항은 아래에 남겨 두었습니다.':''}`;
          if(offset>a){first.value=offset;read.textContent='이어서 읽기';}
        }
        if(offset>a) {
          append(items,partial?'일부 문항이 빠졌거나 잘렸을 수 있습니다. 원본과 번호를 비교해 주세요.':'');
          find('[data-verify] h2').focus({preventScroll:true});
          if(offset>b&&items.length)verify.scrollIntoView({block:'start'});
        }
        budget();
      }
    }
  };
}
