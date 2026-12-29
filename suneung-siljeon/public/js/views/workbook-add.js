import { esc } from '../core/util.js';
import { icon, askDiscard } from '../core/ui.js';
import { accountGuard } from '../lib/account-task.js';
import { questionFields } from '../lib/workbook.js';
import { saveQuestions } from '../domain/workbook.js';
import { packScan } from '../exam/scan.js';
import { askAI } from '../services/ai.js';

function fields(q, index, count) {
  return `<fieldset class="wb-fields" data-item="${index}">
    <legend>${count>1?`${index+1}번 문제`:'문제와 정답'}</legend>
    ${q.uncertain?'<p class="wb-caution">정답을 추정했거나 흐린 부분이 있습니다. 원본과 대조해 주세요.</p>':''}
    <label>문제<textarea name="prompt" rows="3" maxlength="1500" placeholder="문제와 필요한 조건을 적어 주세요.">${esc(q.prompt)}</textarea></label>
    <label>보기 <small>단답형은 비워 두세요.</small>
      <textarea name="choices" rows="3" maxlength="1220" placeholder="번호 없이 한 줄에 하나씩 입력하세요.">${esc(q.choices?.join('\n'))}</textarea>
    </label>
    <div class="wb-fields-pair">
      <label>정답<input name="answer" maxlength="80" value="${esc(q.answer)}" placeholder="보기 번호 또는 단답"></label>
      <label>단원 <small>선택</small><input name="concept" maxlength="80" value="${esc(q.concept)}" placeholder="예) 이차함수"></label>
    </div>
    ${count>1?'<label class="wb-choose"><input type="checkbox" name="include" checked> 이 문제 저장</label>':''}
  </fieldset>`;
}
const tabs = [['upload','사진·PDF'],['paste','글 붙여넣기'],['manual','직접 입력']];
const subject = `<label class="wb-subject">과목 <input name="subject" maxlength="24" list="wb-subjects" placeholder="예) 수학" autocomplete="off"></label>
  <datalist id="wb-subjects">${['국어','수학','영어','한국사','사회탐구','과학탐구'].map(s=>`<option value="${s}"></option>`).join('')}</datalist>`;

export function addToWorkbook(host, { done, back, empty }) {
  const active = accountGuard();
  host.innerHTML = `<div class="wb-section-title"><h2>문제 추가</h2>${empty?'':'<button type="button" class="link" data-close>목록으로</button>'}</div>
    <form class="wb-add">
      <div role="group" aria-label="문제를 가져오는 방법" class="wb-source">
        ${tabs.map(([k,v])=>`<button type="button" data-mode="${k}" aria-pressed="${k==='upload'}">${v}</button>`).join('')}
      </div>
      ${subject}
      <div data-area="upload">
        <label class="wb-file">${icon('camera')}
          <strong>사진이나 PDF 선택</strong>
          <span>사진 6장까지 또는 PDF 1개(3MB 미만)</span>
          <input type="file" name="files" accept="image/jpeg,image/png,application/pdf" multiple>
        </label>
        <div class="wb-files" role="status"></div>
      </div>
      <label data-area="paste" hidden>문제와 보기
        <textarea name="source" maxlength="6500" rows="7" placeholder="문항 번호, 지문과 보기를 붙여 넣으세요. 정답표가 있으면 마지막에 함께 넣어도 됩니다."></textarea>
      </label>
      <div class="wb-read">
        <p>한 번에 8문제까지 읽습니다. 이름과 수험번호는 가려 주세요. 전송에 동의할 때만 OpenAI로 보냅니다.</p>
        <button class="btn pri" type="button" data-read>문제 읽기</button>
      </div>
      <div class="wb-preview" hidden></div>
      <p role="alert" class="wb-error"></p>
      <div class="wb-save" hidden>
        <button type="button" class="btn" data-revert>다시 입력</button>
        <button type="submit" class="btn pri">저장하고 풀기</button>
      </div>
      <button type="button" class="link wb-demo" data-example>예시 문제로 연습하기</button>
    </form>`;
  const find=s=>host.querySelector(s), all=s=>[...host.querySelectorAll(s)];
  const form=find('form'), input=form.elements.files, text=form.elements.source, preview=find('.wb-preview');
  const subjectInput=form.elements.subject, msg=find('.wb-error'), picker=find('.wb-file');
  const alive=()=>host.isConnected && active() && form.isConnected;
  let mode='upload', reading=false, saving=false, revision=0;
  const error=s=>{ msg.textContent=s; };
  const showFiles=()=>{
    revision++;
    const names=[...input.files].map(f=>esc(f.name));
    find('.wb-files').innerHTML=names.length?`<span>${names.join(' · ')}</span><button type="button" class="link" data-clear>선택 취소</button>`:'';
    if (names.length) find('[data-clear]').onclick=()=>{ input.value=''; showFiles(); picker.querySelector('input').focus(); };
  };
  input.onchange=()=>{ error('');showFiles(); };
  const draft=()=>[...preview.querySelectorAll('input:not([type=checkbox]),textarea')].some(f=>!!f.value.trim());
  const canReset=async()=>!draft()||await askDiscard('확인 중인 문제와 정답을 지울까요? 아직 문제집에 저장되지 않았습니다.','지우기','계속 확인');
  function renderPreview(list, truncated=false) {
    const show=!!list;
    preview.hidden=!show;
    find('.wb-save').hidden=!show;
    find('.wb-read').hidden=show;
    find('[data-example]').hidden=show && mode!=='manual';
    all('[data-area]').forEach(el=>el.hidden=show||el.dataset.area!==mode);
    preview.innerHTML=!list?'':(mode==='manual'?'':`<p class="wb-read-count" tabindex="-1">${list.length}문제를 읽었습니다. 보기와 정답을 확인하세요.</p>`)+
      (truncated?'<p class="wb-caution">일부 문항만 읽었습니다. 나머지는 나누어 올려 주세요.</p>':'')+
      list.map((q,i)=>fields(q,i,list.length)).join('');
    find('[data-revert]').textContent=mode==='manual'?'입력 지우기':'원본으로';
    if (show && mode!=='manual') find('.wb-read-count').focus();
    error('');
  }
  function select(key) {
    revision++;
    mode=key;
    all('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
    renderPreview(mode==='manual'?[{}]:null);
  }
  for (const tab of all('[data-mode]')) tab.onclick=async()=>{
    if (tab.dataset.mode!==mode && await canReset() && alive()) select(tab.dataset.mode);
  };
  find('[data-revert]').onclick=async()=>{ if (await canReset() && alive()) select(mode); };
  if (!empty) find('[data-close]').onclick=async()=>{ if (await canReset() && alive()) back(); };
  find('[data-example]').onclick=async()=>{
    if (!await canReset() || !alive()) return;
    select('manual');
    subjectInput.value='수학';
    renderPreview([{prompt:'일차함수 f(x) = 3x − 2에서 f(4)의 값은?',choices:['7','8','10','12','14'],answer:'3',concept:'일차함수'}]);
    find('[name=prompt]').focus();
  };
  const read=find('[data-read]');
  const lock=busy=>{
    for (const el of all('[data-mode], [data-example], [data-close], [data-clear], input, textarea')) el.disabled=busy;
  };
  read.onclick=async()=>{
    if (reading || saving || !preview.hidden) return;
    const files=[...input.files],source=text.value.trim(), token=revision;
    if (mode==='upload' && !files.length) {error('문제 사진이나 PDF를 선택해 주세요.'); input.focus();return;}
    if (mode==='paste' && !source) {error('문제 내용을 붙여 넣어 주세요.');text.focus();return;}
    if (mode==='upload' && (files.some(f=>f.size===0 || f.size>30000000) ||
       (files.length>1 && files.some(f=>f.type==='application/pdf')))) {
      return error('사진은 한 장에 30MB 이하, PDF는 3MB 미만 한 개만 선택하세요. 빈 파일은 읽을 수 없습니다.');
    }
    reading=true; lock(true); error(''); read.disabled=true;
    try {
      const info=mode==='upload'?{files:await packScan(files)}:{text:source};
      if (!alive() || token!==revision) return;
      const result=await askAI('readset',{subject:subjectInput.value.trim()||'기타',...info},read);
      if (!alive() || token!==revision || !result) return;
      if (!Array.isArray(result.questions)||!result.questions.length) return error('문제를 찾지 못했습니다. 내용을 직접 입력할 수도 있습니다.');
      renderPreview(result.questions,result.truncated);
    } catch(e) { if (alive()) error(e.message||'파일을 다시 확인해 주세요.'); }
    finally {reading=false;lock(false);read.disabled=false;}
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(reading||saving)return;
    if(preview.hidden)return read.click();
    const questions=[];
    for(const group of all('.wb-fields')) {
      if(group.querySelector('[name=include]:not(:checked)'))continue;
      const value=name=>group.querySelector(`[name="${name}"]`).value.trim();
      const q=questionFields({prompt:value('prompt'),choices:value('choices').split(/\r?\n/).filter(c=>c.trim()),answer:value('answer'),concept:value('concept')});
      if(q.error) {
        error(q.error);group.querySelector((q.error.startsWith('정답')?'input[name=answer]':q.error.includes('보기')?'textarea[name=choices]':'textarea[name=prompt]')).focus();
        return;
      }
      questions.push(q);
    }
    if(!questions.length)return error('저장할 문제를 한 개 이상 선택해 주세요.');
    saving=true; lock(true);
    const result=await saveQuestions(questions,subjectInput.value.trim());
    saving=false;lock(false);
    if(!alive())return;
    if(result.error)return error(result.error);
    done(result.saved.map(q=>q.id));
  };
}
