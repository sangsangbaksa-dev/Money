// 실제 PDF를 브라우저에서 만들고, 계정·AI·업데이트 알림은 모두 로컬에서 모의합니다.
import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { FAKE } from './fake-account.mjs';

const { chromium }=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const origin='http://localhost';
const questions=Array.from({length:6},(_,i)=>({
  n:i+1,page:i+1,prompt:(i+1)+' + 1 = ?',choices:[String(i+1),String(i+2)],answer:'2',concept:'덧셈',uncertain:false
}));
const student={email:'learner@example.invalid',password:'local-fixture-only'};

async function makePdf(browser) {
  const page=await browser.newPage();
  try {
    await page.setContent('<style>@page{size:420px 600px;margin:0}p{break-before:page;font:24px sans-serif}</style>'+
      questions.map(q=>'<p>'+q.n+'. '+q.prompt+'<br>'+q.choices.join(' / ')+'</p>').join(''));
    return {name:'synthetic.pdf',mimeType:'application/pdf',buffer:await page.pdf({preferCSSPageSize:true})};
  } finally {await page.close();}
}

async function open(browser,mode) {
  const login=mode==='sync',mobile=mode==='retry';
  const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',
    viewport:{width:mobile?360:1280,height:795},isMobile:mobile,hasTouch:mobile});
  const errors=[],requests=[];
  // 첫 묶음 또는 두 번째 묶음의 응답을 중단 버튼을 누를 때까지 지연합니다.
  const holdPage=mode==='stop'?1:mode==='partial'?5:null;
  let release;
  const hold=new Promise(resolve=>{release=resolve;});
  const script=body=>({contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':origin},body});
  await context.routeWebSocket('**/*',ws=>ws.close());
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(login&&req.url()==='https://esm.sh/@supabase/supabase-js@2')return route.fulfill(script(FAKE));
    if(login&&req.url()==='https://fake.supabase.co/auth/v1/settings')return route.fulfill({json:{external:{}}});
    if(url.origin!==origin){
      if(req.method()!=='GET')errors.push('외부 전송 시도');
      return route.abort();
    }
    if(url.pathname==='/js/config.js')return route.fulfill(script(login
      ?"export const CONFIG={SUPABASE_URL:'https://fake.supabase.co',SUPABASE_ANON_KEY:'fake'}"
      :'export const CONFIG={}'));
    if(url.pathname==='/api/ai'){
      if(req.method()==='HEAD')return route.fulfill({status:204,headers:{'X-MD-AI':'openai-v1'}});
      const {kind,payload}=req.postDataJSON();
      if(kind!=='paperread'||req.method()!=='POST'){errors.push('예상 밖의 AI 요청');return route.abort();}
      const {startPage,files}=payload;
      requests.push([startPage,files.length]);
      if(mode==='retry'&&startPage===5&&requests.length===2)return route.fulfill({status:503,json:{error:'일시 중단'}});
      if(mode==='missing'&&startPage===5)return route.fulfill({json:{questions:[{...questions[4],n:4},questions[5]],truncated:false}});
      if(mode==='empty')return route.fulfill({json:{questions:[],truncated:false}});
      if(startPage===holdPage)await hold;
      return route.fulfill({json:{questions:questions.slice(startPage-1,startPage-1+files.length),truncated:false}});
    }
    const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
    return file.startsWith(root)?route.fulfill({path:file}).catch(()=>route.abort()):route.abort();
  });
  const page=await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({login,student})=>{
    localStorage.setItem('md.seenWelcome','true');
    localStorage.setItem('md.mig','1');
    if(!login)return;
    const {email,password}=student,u={email,id:'local-student',user_metadata:{kind:'student'}};
    localStorage.setItem('fake.pw.'+email,JSON.stringify({password,u}));
    const sw=new EventTarget();
    sw.controller={};
    sw.register=async()=>({update:async()=>{}});
    Object.defineProperty(navigator,'serviceWorker',{value:sw});
  },{login,student});
  await page.goto(origin+'/#workbook');
  const $=s=>page.locator(s);
  if(login) {
    await $('#auth [data-mode=in]').click();
    await $('#auth [name=email]').fill(student.email);
    await $('#auth [name=pw]').fill(student.password);
    await $('#auth button[type=submit]').click();
    await page.waitForFunction(()=>document.body.dataset.view!=='account');
    assert.equal(new URL(page.url()).hash,'#workbook','로그인 후 선택했던 문제집으로 복귀');
  }
  const used=()=>page.evaluate(async()=>(await import('/js/services/ai.js')).aiUsed());
  const book=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('md.workbook')||'[]'));
  return {context,page,$,errors,requests,release,used,book};
}

async function loadPdf(session,pdf) {
  const {$,book,used}=session;
  await $('input[name=paper]').setInputFiles(pdf);
  await $('[data-original] canvas').waitFor();
  assert.equal(await $('input[name=last]').inputValue(),'6');
  assert.deepEqual(await book(),[]);
  assert.equal(await used(),0);
}

async function approve(session,count,hint) {
  const {$,requests}=session;
  await $('[data-pdf-read]').click();
  const send=$('.ai-transfer [data-send]');
  await send.waitFor();
  assert.match(await $('#ai-payload').textContent(),hint);
  assert.equal(requests.length,count,'동의 전에 추가 전송하지 않음');
  assert.ok(await send.isDisabled());
  await $('.ai-transfer input').check();
  await send.click();
}

async function retry(session,pdf) {
  const {$,requests,used,book}=session;
  await loadPdf(session,pdf);
  await approve(session,0,/1~6쪽.*2회/);
  await $('.wp-row').nth(3).waitFor();
  const values=name=>$('.wp-row [name='+name+']').evaluateAll(items=>items.map(i=>i.value));
  assert.deepEqual(requests,[[1,4],[5,2]]);
  assert.equal(await used(),1,'성공한 첫 묶음만 사용 횟수에 반영');
  assert.deepEqual(await values('n'),['1','2','3','4']);
  assert.equal(await $('[name=first]').inputValue(),'5');
  assert.equal(await $('[name=last]').inputValue(),'6');
  await $('.wp-row [name=key]').first().fill('1');
  await $('[data-pdf-read]').click();
  await $('.ai-transfer [data-cancel]').click();
  assert.equal(requests.length,2);
  assert.equal(await used(),1);
  await approve(session,2,/5~6쪽.*1회/);
  await $('.wp-row').nth(5).waitFor();
  assert.deepEqual(requests,[[1,4],[5,2],[5,2]],'5쪽부터만 다시 읽음');
  assert.equal(await used(),2);
  assert.deepEqual(await values('prompt'),questions.map(q=>q.prompt));
  assert.deepEqual(await values('key'),['1','2','2','2','2','2'],'먼저 읽어 수정한 답 보존');
  const save=$('[data-pdf-save]');
  assert.ok(await save.isDisabled());
  await save.evaluate(e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true})));
  await save.evaluate(()=>new Promise(requestAnimationFrame));
  assert.deepEqual(await book(),[]);
  await $('[name=keys]').fill('2 2 2 2 2 2');
  await $('[data-verified]').check();
  await save.click();
  assert.deepEqual(await book(),[],'미적용 정답표를 무시하고 저장하지 않음');
  assert.match(await $('[data-key-error]').textContent(),/정답표.*적용/);
  assert.ok(await $('[name=keys]').evaluate(e=>e===document.activeElement));
  await $('[data-apply-keys]').click();
  assert.ok(await save.isDisabled());
  await $('[data-verified]').check();
  await save.click();
  await $('.wb-prompt').waitFor();
  const stored=await book();
  assert.deepEqual(stored.map(q=>[q.paper.n,q.paper.page,q.prompt,q.answer]),questions.map(q=>[q.n,q.page,q.prompt,q.answer]));
}

async function stop(session,pdf,from=1) {
  const {$,requests,release,page,book,used}=session;
  await loadPdf(session,pdf);
  await Promise.all([
    page.waitForRequest(req=>req.method()==='POST'&&req.url()===origin+'/api/ai'&&req.postDataJSON().payload.startPage===from),
    approve(session,0,/1~6쪽.*2회/)
  ]);
  try {await $('[data-stop]').click();} finally {release();}
  await page.waitForFunction(()=>document.querySelector('[data-pdf-read]')?.disabled===false);
  assert.deepEqual(requests,from===1?[[1,4]]:[[1,4],[5,2]],'중단 후 다음 묶음을 보내지 않음');
  assert.equal(await used(),from===1?0:1);
  assert.deepEqual(await book(),[]);
  assert.deepEqual(await $('.wp-row [name=n]').evaluateAll(rows=>rows.map(e=>+e.value)),
    questions.slice(0,from-1).map(q=>q.n),'중단 전 확정된 묶음 유지');
  assert.equal(await $('[name=first]').inputValue(),String(from));
}

const partial=(session,pdf)=>stop(session,pdf,5);

// 모의 계정의 원격 할 일 한 건을 실제 동기화 경로로 받아 화면 갱신을 유발합니다.
async function pull(page,label) {
  const result=await page.evaluate(async t=>{
    const key='fake.t.user_data';
    const rows=JSON.parse(localStorage.getItem(key)||'[]').filter(r=>r.key!=='todos');
    rows.push({key:'todos',value:{'2026-12-29':[{t,done:false}]},updated_at:new Date(Date.now()+5000).toISOString(),deleted:false});
    localStorage.setItem(key,JSON.stringify(rows));
    const {runSync}=await import('/js/core/store.js');
    await runSync();
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    return localStorage.getItem('md.todos')||'';
  },label);
  assert.ok(result.includes(label),'다른 기록의 동기화 확인');
}

async function mayUpdate(page) {
  return page.evaluate(()=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('워커 갱신 질의에 응답 없음')),2500);
    const channel=new MessageChannel();
    channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data);};
    navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{
      data:{type:'md-update-ready'},ports:[channel.port2]
    }));
  }));
}

async function manual($) {
  await $('[data-direct]').click();
  await $('.wp-row [name=prompt]').fill(questions[0].prompt);
  await $('.wp-row [name=choices]').fill(questions[0].choices.join('\n'));
  await $('.wp-row [name=key]').fill('2');
  await $('[data-verified]').check();
  await $('[data-pdf-save]').click();
  await $('.wb-prompt').waitFor();
}

async function sync(session,pdf) {
  const {$,page,book,requests}=session;
  const keep=async (label,selector)=>{
    await pull(page,label+' 동기화');
    assert.ok(await $(selector).isVisible(),label+' 유지');
    assert.equal(await mayUpdate(page),false,label+' 확인 중 업데이트 보류');
  };
  await loadPdf(session,pdf);
  await manual($);
  await $('[data-original] canvas').waitFor();
  const answer=$('.wb-choices input[value="1"]');
  await answer.check();
  await answer.blur();
  await pull(page,'풀이 중 새 할 일');
  assert.ok(await answer.isChecked(),'다른 기록 동기화 후 현재 선택한 답 유지');
  assert.equal(await mayUpdate(page),false,'복습 중 업데이트 보류');
  await page.evaluate(()=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'md-updated'}})));
  await $('.wb-problem form button[type=submit]').click();
  await $('.wb-feedback').waitFor();
  await keep('채점 결과','.wb-feedback');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('md.reloadAt')),null);
  await $('[data-next]').click();
  await $('.wb-choices input[value="2"]').check();
  await $('.wb-problem form button[type=submit]').click();
  await $('.wb-feedback').waitFor();
  assert.deepEqual((await book())[0].history.map(t=>t.ok),[false,true]);
  await $('[data-next]').click();
  await $('.wb-end').waitFor();
  await keep('완료 요약','.wb-end');
  await $('.wb-end [data-list]').click();
  await $('[data-filter=wrong]').click();
  await keep('오답 필터','[data-filter=wrong][aria-pressed=true]');
  await $('[data-filter=all]').click();
  await $('.wb-history summary').click();
  await keep('펼친 풀이 기록','.wb-history[open]');
  await $('.wb-history summary').click();
  const paper=(await book())[0].paper.id;
  await $('[data-paper-filter]').selectOption(paper);
  await keep('선택한 문제지','[data-paper-filter]');
  assert.equal(await $('[data-paper-filter]').inputValue(),paper);
  assert.deepEqual(requests,[]);
}

// 두 번째 묶음에서 5번이 빠지고 4번이 다시 왔을 때 순서대로 답을 매기지 않습니다.
async function missing(session,pdf) {
  const {$,requests,book,used}=session;
  await loadPdf(session,pdf);
  await approve(session,0,/1~6쪽.*2회/);
  await $('[data-partial]').waitFor();
  assert.equal(await used(),2);
  assert.deepEqual(requests,[[1,4],[5,2]]);
  const nums=()=>$('.wp-row [name=n]').evaluateAll(nodes=>nodes.map(e=>+e.value));
  assert.deepEqual(await nums(),[1,2,3,4,6]);
  assert.equal(await $('.wp-row [name=page]').nth(3).inputValue(),'4');
  await $('[name=keys]').fill('2 2 2 2 2');
  await $('[data-apply-keys]').click();
  assert.ok((await $('[data-key-error]').textContent()).trim());
  await $('[data-more]').click();
  const added=$('.wp-row').last();
  assert.equal(await added.locator('[name=n]').inputValue(),'5');
  await added.locator('[name=page]').fill('5');
  await added.locator('[name=prompt]').fill(questions[4].prompt);
  await added.locator('[name=choices]').fill(questions[4].choices.join('\n'));
  await $('[name=keys]').fill('1:2 2:2 3:2 4:2 5:2 6:2');
  await $('[data-apply-keys]').click();
  await $('[data-verified]').check();
  await $('[data-pdf-save]').click();
  await $('.wb-prompt').waitFor();
  assert.deepEqual((await book()).map(q=>[q.paper.n,q.paper.page,q.prompt]),questions.map(q=>[q.n,q.page,q.prompt]));
}

async function empty(session,pdf) {
  const {$,requests,book,used}=session;
  await loadPdf(session,pdf);
  await approve(session,0,/1~6쪽.*2회/);
  await $('[name=keys]').waitFor();
  assert.deepEqual(requests,[[1,4],[5,2]]);
  assert.equal(await used(),2);
  assert.equal(await $('.wp-row').count(),0);
  await manual($);
  assert.equal((await book()).length,1);
  assert.equal(requests.length,2);
}
const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});

try {
  const pdf=await makePdf(browser);
  const labels={
    retry:'5쪽부터 다시 동의하고 앞서 고친 답과 나중에 읽은 문항을 함께 저장',
    stop:'첫 묶음 중단 후 다음 전송 차단',
    partial:'두 번째 묶음 중단 후 첫 묶음 유지',
    sync:'학생 로그인 후 문제집 복귀와 동기화·업데이트 중 오답 복습 유지',
    missing:'중복·누락 판독 후 빠진 번호 직접 보완',
    empty:'판독 결과가 없어도 직접 입력과 저장 가능'
  };
  for(const run of [retry,stop,partial,sync,missing,empty])await test(labels[run.name],async()=>{
    const session=await open(browser,run.name);
    try {
      await run(session,pdf);
      assert.deepEqual(session.errors,[]);
    } finally {
      session.release();
      await session.context.close();
    }
  });
} finally {await browser.close();}
