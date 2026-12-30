import { dayText, esc, rich, today } from '../core/util.js';
import { askDiscard, toast } from '../core/ui.js';
import { accountGuard } from '../lib/account-task.js';
import { correctAnswer, keptExplanation, needsRetry, recordTry, rotateQueue } from '../lib/workbook.js';
import { repeatMisses, saveQuestions, updateQuestion, workbookData } from '../domain/workbook.js';
import { questionSource, closeOriginal } from './workbook-original.js';
import { printedAnswer, printedVariant, savedVariant } from '../lib/workbook-sample.js';
import { askAI } from '../services/ai.js';

const label = (item, answer) => item.choices.length ? `${answer}번 · ${item.choices[+answer-1]||''}` : answer;
const inputFor = item => item.choices.length ? `<fieldset class="wb-choices"><legend>답을 고르세요.</legend>
  ${item.choices.map((choice,i)=>`<label><input type="radio" name="mine" value="${i+1}" required><span>${i+1}</span>${esc(choice)}</label>`).join('')}</fieldset>`
  : '<label class="wb-short">내 답<input name="mine" maxlength="80" required autocomplete="off" placeholder="단위와 기호까지 정답과 같게 적어 주세요."></label>';

function feedback(item, count) {
  const {mine,ok}=item.history.at(-1), repeat=repeatMisses();
  const later=item.due?dayText(item.due)+'에 다시 풀어 보세요.':'예정된 복습을 모두 마쳤습니다.';
  const wrong=repeat ? (count>1?'다른 문제를 푼 뒤 이 문제가 다시 나옵니다.':'맞힐 때까지 오답에 남습니다.') : '오답에 남겼습니다. 목록에서 다시 풀 수 있습니다.';
  const next= !ok && repeat && count===1?'다시 풀기':count?'다음 문제':'결과 보기';
  return `<div class="wb-feedback ${ok?'wb-correct':'wb-miss'}" role="status" tabindex="-1">
      <strong>${ok?'맞았습니다.':'틀렸습니다.'}</strong>
      <p>${ok&&item.parentId?'변형 문제는 원래 문제와 따로 기록합니다. ':''}${ok?later:wrong}</p>
    </div>
    <div class="wb-result-actions">
      <button type="button" class="btn pri" data-next>${next}</button>
      ${ok?'':'<button type="button" class="btn" data-variant>변형 문제 만들기</button>'}
    </div>
    <div class="wb-answer"><p>내 답 <b>${esc(label(item,mine))}</b></p>
      ${ok?'':`<details><summary>정답 확인</summary><p>${esc(label(item,item.answer))}</p></details>`}
    </div>
    <details class="wb-correct-key">
      <summary>정답 수정</summary>
      <p>저장된 정답 <b>${esc(label(item,item.answer))}</b></p>
      <p>정답을 바꾸면 이 문제를 다시 풉니다. 이전 기록과 메모는 남고, 저장된 풀이는 지워집니다.</p>
      <label>새 정답${item.choices.length?'<small>보기 번호</small>':''}
        <input name="correction" maxlength="80" autocomplete="off" ${item.choices.length?'inputmode="numeric"':''}></label>
      <p class="wb-red" data-correct-error role="alert"></p>
      <button type="button" class="btn" data-correct-key>정답 수정 후 다시 풀기</button>
    </details>
    <section class="wb-solution">
      <button type="button" class="link" data-help>${item.explanation?'저장된 풀이 보기':'AI 풀이 받기'}</button>
      <div class="wb-explanation" hidden></div>
      <p class="wb-disclaimer">AI 풀이와 변형 문제는 오류가 있을 수 있습니다. 답이 다르면 원문과 정답표를 확인하세요.</p>
    </section>
    <details class="wb-notes">
      <summary>${item.memo?'내 풀이 메모':'다음에 기억할 점 적기'}</summary>
      <textarea name="memo" aria-label="내 풀이 메모" rows="3" maxlength="350" placeholder="예) 부호를 바꾸기 전에 식을 한 줄 더 쓰자.">${esc(item.memo)}</textarea>
      <button type="button" class="btn" data-memo>메모 저장</button>
    </details>`;
}

export function solveWorkbook(host, ids, back) {
  const alive=accountGuard();
  let queue=[...new Set(ids)], attempts=0, correct=0, missed=new Set(), busy=false;
  const find=key=>host.querySelector(key);
  const live=()=>host.isConnected && alive();
  const error=s=>{const el=find('.wb-error'); if(el)el.textContent=s;};
  const lock=on=>{
    busy=on;
    for (const el of host.querySelectorAll('button, input, textarea')) {
      if(el.closest('[data-original]'))continue;
      if(on){if(!el.disabled){el.disabled=true;el.dataset.busy='';}}
      else if(el.hasAttribute('data-busy')){el.disabled=false;delete el.dataset.busy;}
    }
  };
  const focus=(el,scroll=true)=>{
    el.focus({preventScroll:true});
    if(scroll && (el.getBoundingClientRect().top<0 || el.getBoundingClientRect().bottom>innerHeight*.8))
      el.scrollIntoView({block:'center'});
  };
  function finish() {
    const {wrong}=workbookData(), left=wrong.filter(q=>missed.has(q.id));
    host.innerHTML=`<section class="wb-end">
      <h2 tabindex="-1">이번 연습을 마쳤습니다.</h2>
      <p>${attempts}번 풀고 ${correct}번 맞혔습니다. ${left.length?`아직 틀린 ${left.length}문제를 오답에 남겼습니다.`:'맞힌 문제는 다음 복습일에 다시 나옵니다.'}</p>
      ${left.length?'<button type="button" class="btn pri" data-retry>오답 다시 풀기</button>':''}
      <button type="button" class="btn" data-list>문제 목록</button></section>`;
    find('[data-list]').onclick=back;
    if (left.length) find('[data-retry]').onclick=()=>solveWorkbook(host,left.map(q=>q.id),back);
    focus(find('h2'));
  }
  function render() {
    if (!live()) return;
    closeOriginal();
    host.classList.remove('wp-wide');
    const {items}=workbookData();
    queue=queue.filter(id=>items.some(q=>q.id===id));
    if (!queue.length) return finish();
    let item=items.find(q=>q.id===queue[0]);
    const parent=items.find(q=>q.id===item.parentId);
    host.classList.toggle('wp-wide',!!item.paper);
    host.innerHTML=`<div class="wb-section-title">
      <p>${item.parentId?'변형 문제':needsRetry(item)?'오답 다시 풀기':item.tries?'복습':'처음 푸는 문제'} · 남은 문제 ${queue.length}개</p>
      <button type="button" class="link" data-list>목록으로</button></div>
      ${item.paper?'<div class="wp-grid wp-solve"><div data-original></div>':''}
      <section class="wb-problem">
        <p class="wb-topic">${esc([item.subject,item.paper?.title,item.concept].filter(Boolean).join(' · '))}</p>
        <h2 class="wb-prompt" tabindex="-1">${item.paper?item.paper.n+'번 · ':''}${esc(item.prompt)}</h2>
        <form>${inputFor(item)}
          <button type="submit" class="btn pri">답 확인</button>
        </form>
        <div data-result></div><p role="alert" class="wb-error"></p>
      </section>${item.paper?'</div>':''}`;
    const form=find('form'), result=find('[data-result]');
    const current=()=>live() && form.isConnected;
    const request=item.paper?questionSource(find('[data-original]'),item.paper,current):askAI;
    focus(find('.wb-prompt'),!item.paper);
    if(item.paper)host.scrollIntoView({block:'start'});
    async function leave() {
      if (busy) return false;
      const memo=find('[name=memo]');
      if (memo && memo.value.trim()!==item.memo && !await askDiscard('저장하지 않은 메모가 있습니다. 메모를 지우고 이동할까요?','이동','계속 쓰기')) return false;
      return current();
    }
    find('[data-list]').onclick=async()=>{if(await leave())back();};
    const update=async next=>{
      const changed=await updateQuestion(item,next);
      if (!current()) return false;
      if (changed.error) {error(changed.error);return false;}
      item=changed.updated;
      return true;
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(busy||!current()||form.hidden)return;
      const raw=new FormData(form).get('mine');
      const next=recordTry(item,printedAnswer(item,parent,raw),today());
      if(!next)return error('답을 입력해 주세요.');
      lock(true);
      if(typeof raw==='string'&&raw.trim().length<=80)next.history.at(-1).mine=raw.trim();
      const success=await update(next);
      lock(false);
      if (!success) return;
      error('');
      attempts++;
      if(needsRetry(item)) missed.add(item.id); else correct++;
      queue=rotateQueue(queue,item,repeatMisses());
      form.hidden=true;
      result.innerHTML=feedback(item,queue.length);
      if(parent && needsRetry(parent) && !queue.includes(parent.id)) {
        queue.push(parent.id);
        if(queue.length===1)find('[data-next]').textContent='원래 문제 풀기';
      }
      find('[data-next]').onclick=async()=>{ if(await leave())render(); };
      find('[name=correction]').oninput=()=>{find('[data-correct-error]').textContent='';};
      find('[data-correct-key]').onclick=async()=>{
        if(!await leave() || !current())return;
        const revised=correctAnswer(item,find('[name=correction]').value,today());
        const message=find('[data-correct-error]');
        message.textContent=revised.error||'';
        if(revised.error){find('[name=correction]').focus();return;}
        lock(true);
        try{
          if(!await update(revised))return;
          queue=[item.id,...queue.filter(id=>id!==item.id)];
          render();
          toast('정답을 수정했습니다. 이 문제를 다시 풀어 보세요.');
        } finally {lock(false);}
      };
      find('[data-memo]').onclick=async()=>{
        if (busy) return;
        lock(true);
        if(await update({...item,memo:find('[name=memo]').value.trim()})) {
          error('');
          find('.wb-notes summary').textContent=item.memo?'내 풀이 메모':'다음에 기억할 점 적기';
          toast('메모를 저장했습니다.');
        }
        lock(false);
      };
      const payload=()=>({subject:item.subject,prompt:item.prompt,choices:item.choices,answer:item.answer,mine:item.history.at(-1).mine});
      find('[data-help]').onclick=async e=>{
        if (busy) return;
        const button=e.currentTarget, out=find('.wb-explanation');
        if (!out.hidden) {out.hidden=true;button.textContent='풀이 보기';return;}
        let explanation=item.explanation;
        if(!explanation){
          lock(true);
          try {
            const reply=await request('tutor',payload(),button);
            if(!reply?.explanation||!current())return;
            explanation=reply.explanation;
            // 저장하지 못해도 AI 횟수를 쓴 풀이는 보여 줍니다. 저장하지 못한 이유는 아래 오류 문구에 남습니다.
            await update({...item,explanation:keptExplanation(explanation)});
          } finally {lock(false);}
        }
        if (!current())return;
        out.innerHTML=rich(explanation);
        out.hidden=false;
        button.textContent='풀이 접기';
        out.scrollIntoView({block:'nearest'});
      };
      const variant=find('[data-variant]');
      const prepared=printedVariant(item);
      if(variant && prepared)variant.textContent='변형 문제 풀기';
      if (variant) variant.onclick=async()=>{
        if(!await leave())return;
        lock(true);
        try{
          const known=prepared&&savedVariant(workbookData().items,item,prepared);
          if(known){
            queue=[known.id,...queue.filter(id=>id!==known.id)];
            render();
            return;
          }
          const generated=prepared?{question:prepared,explanation:prepared.explanation}:await request('variant',{...payload(),edition:crypto.randomUUID?.() || String(Date.now())},variant);
          if(!generated?.question||!current())return;
          const source=parent||item;
          const saved=await saveQuestions([{...generated.question,explanation:generated.explanation}],item.subject,source);
          if(!current())return;
          if(saved.error)return error(saved.error);
          queue.unshift(saved.saved[0].id);
          render();
        } finally{lock(false);}
      };
      focus(find('.wb-feedback'));
    };
  }
  render();
}
