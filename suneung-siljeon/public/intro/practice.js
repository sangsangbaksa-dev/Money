import { practiceItems, practiceChanges } from './practice-items.js';
import { answerMatches, rotateQueue } from '../js/lib/workbook.js';
import { publicPage } from './public-page.js';

const work=document.getElementById('work'),steps=document.getElementById('steps');
const progress=document.getElementById('progress');
let queue=[],log=[],started=false,changing=false;
publicPage(()=>started);

const graphic=`<svg class="plot" viewBox="0 0 300 198" role="img" aria-label="아래로 열린 포물선은 x축에서 −1과 5, y축에서 5를 지납니다.">
  <path stroke="currentColor" stroke-width="1.25" fill="none" d="M14 145H286m-6 -4 6 4-6 4M89 184V10m-4 6 4-6 4 6"/>
  <path class="curve" d="M50.5 178.46875 Q 145 -140.46875 239.5 178.46875" fill="none" stroke-width="2"/>
  <g fill="currentColor" text-anchor="middle" font-size="13" font-family="Georgia, serif">
    <circle cx="61" cy="145" r="2.6"/><circle cx="229" cy="145" r="2.6"/><circle cx="89" cy="75" r="2.6"/>
    <text x="50" y="136">−1</text><text x="239" y="136">5</text><text x="75" y="76">5</text>
    <text x="80" y="161">O</text>
    <g font-style="italic"><text x="285" y="163">x</text><text x="103" y="15">y</text><text x="228" y="44">y = f(x)</text></g>
  </g>
</svg>`;

function start() {
  queue=practiceItems.map(q=>q.n);
  log=practiceItems.map(()=>({attempts:0,right:false,changed:0}));
  started=false;
  render(false);
}
function label(q){return q.choices.length?'①②③④⑤'[Number(q.answer)-1]+' '+q.choices[Number(q.answer)-1]:q.answer;}
function summary() {
  started=false;
  const once=log.filter(x=>x.attempts===1).length;
  const tried=log.reduce((s,x)=>s+x.attempts,0);
  const extra=log.reduce((s,x)=>s+x.changed,0);
  const again=practiceItems.filter(q=>log[q.n-1].attempts>1);
  work.innerHTML=`<section data-summary>
    <div class="section-label">연습 결과</div>
    <h2 tabindex="-1">여섯 문제를 모두 맞혔습니다.</h2>
    <p>처음에 ${once}문제를 맞혔고, ${once===6?'다시 풀 문제는 없었습니다.':(6-once)+'문제는 다시 풀어 맞혔습니다.'}</p>
    <dl><div><dt>원래 문제를 푼 횟수</dt><dd>${tried}회</dd></div>
    <div><dt>변형 문제를 푼 횟수</dt><dd>${extra}회</dd></div></dl>
    ${again.length?`<h3>한 번 더 확인할 개념</h3>
    <ul>${again.map(q=>`<li>${q.n}번 · ${q.concept}</li>`).join('')}</ul>`:''}
    <div class="actions"><a class="primary" href="./#workbook" data-app>내 문제지로 시작하기</a>
    <button type="button" data-restart>처음부터 다시 풀기</button></div>
    <p class="minor"><a class="sheet" href="handouts/math-key.pdf" target="_blank" rel="noopener">정답과 해설 PDF 보기</a></p>
    <p class="minor">무료로 가입하면 내 문제지와 복습 기록을 저장할 수 있습니다.</p>
  </section>`;
  work.querySelector('[data-restart]').onclick=()=>{start();focusQuestion();};
  focusQuestion();
}
function focusQuestion() {
  const heading=work.querySelector('h2');
  heading.focus({preventScroll:true});
  const rect=work.getBoundingClientRect();
  if(rect.top<0||rect.top>innerHeight*.6)work.scrollIntoView({block:'start'});
}
function drawSteps(answered=0) {
  steps.innerHTML=log.map((row,i)=>{
    const current=(answered||queue[0])===i+1, state=row.right?'done':row.attempts?'retry':'blank';
    const caption=row.right?'정답':row.attempts?'다시 풀기':'풀기 전';
    return `<li class="${state}" ${current?'aria-current="step"':''}>
      <span aria-hidden="true">${i+1}</span><em>${current&&!answered?(changing?'변형 연습':'푸는 중'):caption}</em>
      <span class="sr">${i+1}번 ${caption}</span></li>`;
  }).join('');
  progress.textContent=`${log.filter(x=>x.right).length} / ${log.length}문제 정답`;
}
function render(variant){
  changing=variant;drawSteps();
  if(!queue.length)return summary();
  const n=queue[0], row=log[n-1];
  const q=(variant?practiceChanges:practiceItems)[n-1];
  work.innerHTML=`<article data-problem data-mode="${variant?'change':'original'}" data-n="${n}">
    <div class="section-label">${n}번 · ${variant?'변형 문제':row.attempts?'다시 풀기':q.choices.length?'객관식':'단답형'}</div>
    <h2 tabindex="-1" id="prompt">${q.prompt}</h2>
    ${!variant&&n===3?graphic:''}
    <form>
      ${q.choices.length?`<fieldset><legend class="sr">답 하나를 고르세요</legend>
        ${q.choices.map((v,i)=>`<label><input type="radio" name="mine" value="${i+1}" required>
          <span>${i+1}</span><b>${v}</b></label>`).join('')}
        </fieldset>`:`<label class="short">내 답<input name="mine" maxlength="8" inputmode="numeric" autocomplete="off" pattern="[0-9]{1,8}" required placeholder="정수를 입력하세요"></label>`}
      <button type="submit" data-mark class="primary">답 확인</button>
    </form>
    <section data-result hidden></section>
  </article>`;
  const form=work.querySelector('form'),result=work.querySelector('[data-result]');
  form.oninput=()=>{started=true;};
  form.onsubmit=e=>{
    e.preventDefault();
    if(form.hidden||!form.isConnected)return;
    const value=new FormData(form).get('mine');
    if(!value)return;
    started=true;
    // 체험 단답은 정수이므로 앞쪽의 0은 채점에 영향을 주지 않습니다.
    const ok=answerMatches(q,q.choices.length ? value : value.replace(/^0+(?=\d)/,''));
    if(variant)row.changed++;
    else {
      row.attempts++;
      row.right=ok;
      queue=rotateQueue(queue,{id:n,history:[{ok}]},true);
    }
    form.hidden=true;
    result.hidden=false;
    const next=variant?'원래 문제 다시 풀기':queue.length?(queue[0]===n?'다시 풀기':'다음 문제'):'결과 보기';
    const message=variant?'원래 문제를 다시 풀어야 복습이 끝납니다.':ok?practiceItems[n-1].concept:
      queue.length>1?'다른 문제를 푼 뒤 이 문제가 다시 나옵니다.':'남은 한 문제를 다시 풀어 보세요.';
    result.innerHTML=`<div class="feedback ${ok?'yes':'no'}">
      <h3 tabindex="-1">${ok?'정답입니다.':'오답입니다.'}</h3><p>${message}</p></div>
      <div class="actions"><button type="button" class="primary" data-next>${next}</button>
      ${ok||variant?'':'<button type="button" data-change>변형 문제 풀기</button>'}</div>
      <details data-explain><summary>정답과 풀이</summary>
        <p><strong>정답 ${label(q)}</strong></p><p>${q.explanation}</p>
      </details>`;
    if(!variant)drawSteps(n);
    result.querySelector('[data-next]').onclick=()=>{render(false);focusQuestion();};
    const change=result.querySelector('[data-change]');
    if(change)change.onclick=()=>{
      queue=[n,...queue.filter(id=>id!==n)];
      render(true);focusQuestion();
    };
    result.querySelector('h3').focus({preventScroll:true});
    if(result.getBoundingClientRect().bottom>innerHeight)result.scrollIntoView({block:'nearest'});
  };
}
start();
