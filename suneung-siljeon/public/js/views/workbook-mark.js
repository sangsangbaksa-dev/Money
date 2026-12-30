import { esc } from '../core/util.js';
import { askDiscard, printInProgress } from '../core/ui.js';
import { gradeRetest } from '../domain/workbook.js';
import { solveWorkbook } from './workbook-solve.js';

// 탭을 닫거나 계정을 바꾸면 버립니다. 네 자리 번호는 출력물 대조용이며 문항 식별에 쓰지 않습니다.
let draft;
function forget() {
  draft=null;
  const host=document.querySelector('.wb-mark,.wb-retest')?.closest('.wb-shell');
  if (host) host.innerHTML='<p role="alert">문제집을 다시 열어 주세요.</p>';
}
for (const name of ['md-user','md-wipe']) globalThis.addEventListener?.(name,forget);
globalThis.addEventListener?.('storage',e=>{
  if ((e.key==='md.owner'&&e.oldValue!==e.newValue)||e.key===null) forget();
});

const answered = values => values.filter(value=>value.trim()).length;
const hasInput = state => state?.values.some(value=>value.length>0);
// 다른 메뉴에 다녀와도 손으로 옮긴 답은 이 탭에만 남아 있습니다.
export const pendingRetest = () => !!(draft && draft.active() && !draft.results && (draft.busy || hasInput(draft)));
const makeSheet = (rows,code,active) => ({rows,code,active,values:rows.map(()=>''),busy:false});
const label = (q,value) => q.choices.length ? value+'번' : value;
export function draftCode(rows) {
  if (draft&&!draft.active()) draft=null;
  if (!rows) return draft?.code;
  if (!draft || draft.results || rows.length!==draft.rows.length) return null;
  return rows.every((q,i)=>q===draft.rows[i] || JSON.stringify(q)===JSON.stringify(draft.rows[i])) ? draft.code : null;
}

function line(q,i,value) {
  const field=q.choices.length
    ? `<div class="wb-mark-picks" role="group" aria-label="${i+1}번 답">
        ${q.choices.map((_,n)=>`<button type="button" data-pick-answer="${n+1}" aria-pressed="${value===String(n+1)}">${n+1}</button>`).join('')}
      </div>`
    : `<input aria-label="${i+1}번 답" type="text" autocomplete="off" spellcheck="false" maxlength="80" enterkeyhint="next" placeholder="단답 입력" value="${esc(value)}">`;
  return `<li data-index="${i}">
    <details><summary><b>${i+1}번</b> <span>${esc(q.prompt)}</span></summary>
      <div class="wb-retest-text">${esc(q.prompt)}</div>
      ${q.choices.map((c,n)=>`<div class="wb-retest-text">${'①②③④⑤'[n]} ${esc(c)}</div>`).join('')}
    </details>${field}
  </li>`;
}

function showResults(host,state,back) {
  const {results,active,code}=state;
  const wrong=results.filter(q=>q&&!q.history.at(-1).ok);
  const count=results.filter(Boolean).length;
  draft=null;
  host.innerHTML=`<section class="wb-views wb-mark" data-pinned>
    <div class="wb-section-title"><h2 tabindex="-1">채점 결과</h2><strong>시험지 ${code}</strong></div>
    <div>
      <h3>${count}문제 중 ${count-wrong.length}문제 정답</h3>
      <p>오답 ${wrong.length}개 · 미채점 ${results.length-count}개</p>
    </div>
    <ol class="wb-mark-results">${results.map((q,i)=>{
      const title=`<b>${i+1}번</b>`;
      if (!q) return `<li>${title}<span>미채점</span></li>`;
      const {ok,mine}=q.history.at(-1);
      return `<li>${title}<strong class="${ok?'':'wb-red'}">${ok?'정답':'오답'}</strong>
        <span>내 답 ${esc(label(q,mine))}</span>
        ${ok?'':`<details><summary>정답 확인</summary>${esc(label(q,q.answer))}</details>`}</li>`;
    }).join('')}</ol>
    <div class="wb-buttons">
      ${wrong.length?`<button class="btn pri" data-mark-retry>오답 ${wrong.length}문제 다시 풀기</button>`:''}
      <button class="btn" data-mark-list>문제집으로</button>
    </div>
  </section>`;
  const retry=host.querySelector('[data-mark-retry]');
  if (retry) retry.onclick=()=>{
    if (active()&&retry.isConnected) solveWorkbook(host,wrong.map(q=>q.id),back);
  };
  host.querySelector('[data-mark-list]').onclick=()=>{ if(active()&&host.isConnected)back(); };
  host.querySelector('h2').focus();
}

function enter(host,state,back,close) {
  const {rows,code,values,active}=state;
  const panel=document.createElement('section');
  panel.className='wb-views wb-mark';
  panel.setAttribute('data-pinned','');
  panel.innerHTML=`<div class="wb-section-title"><h2 tabindex="-1">답안 입력</h2><strong>시험지 ${code}</strong></div>
    <p>시험지 번호와 문항 순서를 확인하세요. 선택한 번호를 다시 누르면 답이 지워집니다.</p>
    <form autocomplete="off">
      <ol class="wb-mark-rows">${rows.map((q,i)=>line(q,i,values[i])).join('')}</ol>
      <div aria-live="polite"><strong data-progress></strong><p>빈칸은 채점하지 않으며 기존 기록도 바뀌지 않습니다.</p></div>
      <p role="alert" class="wb-error"></p>
      <div class="wb-buttons">
        <button type="submit" class="btn pri">채점하고 저장</button>
        <button type="button" class="btn" data-mark-back>시험지로 돌아가기</button>
        <button type="button" class="link" data-mark-clear>입력 지우기</button>
      </div>
      <p>저장 전에는 이 탭에서만 이어 쓸 수 있습니다. 새로고침하거나 계정을 바꾸면 입력한 답이 사라집니다.</p>
    </form>`;
  host.append(panel);
  const find=s=>panel.querySelector(s);
  const form=find('form'), submit=find('[type=submit]'), error=find('.wb-error');
  const live=()=>{
    if (!panel.isConnected||draft!==state) return false;
    if (active()) return true;
    forget();
    return false;
  };
  const read=()=>{
    for(const input of form.querySelectorAll('input')) values[+input.closest('li').dataset.index]=input.value;
  };
  const update=()=>{
    const count=answered(values);
    find('[data-progress]').textContent=`${count}문제 입력 · 빈칸 ${rows.length-count}개`;
    submit.disabled=!count||state.busy;
    find('[data-mark-clear]').disabled=!hasInput(state)||state.busy;
  };
  const lock=on=>{
    state.busy=on;
    for(const elem of form.elements) elem.disabled=on;
    update();
    if (!on) {
      state.notify?.();
      delete state.notify;
    }
  };
  form.oninput=e=>{
    if (!live() || state.busy || !e.target.matches('input')) return;
    values[+e.target.closest('li').dataset.index]=e.target.value;
    update();
  };
  form.onclick=e=>{
    const button=e.target.closest('[data-pick-answer]');
    if (!button || state.busy || !live()) return;
    const i=+button.closest('li').dataset.index, choice=button.dataset.pickAnswer;
    values[i]=values[i]===choice?'':choice;
    for(const b of button.parentElement.children) b.setAttribute('aria-pressed',String(b.dataset.pickAnswer===values[i]));
    update();
  };
  form.onkeydown=e=>{
    if (e.key!=='Enter'||e.isComposing||!e.target.matches('input')) return;
    e.preventDefault();
    (e.target.closest('li').nextElementSibling?.querySelector('input,button')||submit).focus();
  };
  find('[data-mark-back]').onclick=()=>{
    if (!live()||state.busy) return;
    read();
    panel.remove();
    close();
  };
  find('[data-mark-clear]').onclick=async()=>{
    if (!live()||state.busy) return;
    lock(true);
    const clear=await askDiscard('입력한 답을 모두 지울까요? 아직 채점하지 않은 답만 지워집니다.');
    lock(false);
    if (!clear||!live()) return;
    values.fill('');
    for(const input of form.querySelectorAll('input')) input.value='';
    for(const b of form.querySelectorAll('[aria-pressed=true]')) b.setAttribute('aria-pressed','false');
    state.error=error.textContent='';
    update();
    find('h2').focus();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if (!live()||state.busy) return;
    read();
    const count=answered(values);
    if (!count) return update();
    lock(true);
    error.textContent='';
    try {
      const blanks=rows.length-count;
      const ok=await askDiscard(`시험지 ${code}의 ${count}문제를 채점해 문제집에 저장할까요?${blanks?' 빈칸 '+blanks+'개는 채점하지 않습니다.':''}`,'채점하고 저장','계속 입력');
      if (!ok||!live()) return;
      submit.textContent='저장 중…';
      const saved=await gradeRetest(rows,values);
      if (draft!==state||!active()) return;
      if (saved.error) state.error=saved.error;
      else state.results=saved.results;
    } catch {
      state.error='채점 결과를 확인하지 못했습니다. 문제집에서 기록을 확인해 주세요.';
    } finally {
      lock(false);
      submit.textContent='채점하고 저장';
      if (live()&&state.results) showResults(host,state,back);
      else if (live()) error.textContent=state.error||'';
    }
  };
  error.textContent=state.error||'';
  update();
  find('h2').focus();
}

export function bindMark(host,{active,back,refresh}) {
  const find=s=>host.querySelector(s);
  const panel=find('.wb-retest'), open=find('[data-mark-open]'), resume=find('[data-mark-resume]');
  const key=find('[data-print-key]'), note=find('[data-print-note]'), help=note.textContent;
  const live=()=>{
    if (!panel.isConnected) return false;
    if (active()) return true;
    forget();
    return false;
  };
  let rows,code,changing=false;
  const start=async prior=>{
    if (!live() || panel.hidden || draft?.busy || changing || printInProgress()) return;
    if (!prior && hasInput(draft) && !draft.results) {
      const previous=draft;
      changing=true;
      const ok=await askDiscard(`시험지 ${draft.code}에 입력한 답을 지우고 새 시험지로 바꿀까요?`,'지우고 바꾸기','취소');
      changing=false;
      if (!ok||!live()||draft!==previous||draft.busy) return;
    }
    if (prior?.results) return showResults(host,prior,back);
    draft=prior||makeSheet(rows,code,active);
    panel.hidden=true;
    key.disabled=true;
    enter(host,draft,back,()=>{
      panel.hidden=false;
      refresh();
      (resume.hidden?open:resume).focus();
    });
  };
  open.onclick=()=>start(draftCode(rows)?draft:null);
  resume.onclick=()=>{ if (draft) start(draft); };
  return {
    printed(next,no) {
      if (!draft?.busy&&!hasInput(draft)) {
        draft=makeSheet(next,no,active);
        refresh();
      }
    },
    update(next,no) {
      rows=next;code=no;
      const same=draftCode(rows);
      const blocked=draft&&!draft.results&&hasInput(draft)&&rows.some(q=>draft.rows.some(d=>d.id===q.id));
      open.disabled=!rows.length||!!draft?.busy;
      open.textContent=same&&hasInput(draft)?'답안 이어 쓰기':'답안 입력';
      resume.hidden=!draft||!!same;
      if (!resume.hidden) resume.textContent=`시험지 ${draft.code} · ${draft.results?'채점 결과 보기':hasInput(draft)?'답안 이어 쓰기':'답안 입력'}`;
      resume.disabled=!!draft?.busy;
      if (draft?.busy) draft.notify=()=>{ if (live())refresh(); };
      key.disabled=!rows.length||!!blocked;
      note.textContent=blocked?'입력한 답을 채점하거나 지우면 정답표를 인쇄할 수 있습니다.':help;
    }
  };
}
