// 자체 제작한 6쪽짜리 문제지를 실제 PDF.js로 읽습니다. AI와 외부 요청은 전부 가로챕니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium }=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const source='private-source-8297', subject='수학';
const questions=Array.from({length:12},(_,i)=>({
  n:i+1, page:Math.floor(i/2)+1, prompt:(i+1)+' + 1 = ?',
  choices:Array.from({length:5},(_,j)=>String(i+1+j)), answer:i%2?'2':'', concept:'덧셈', uncertain:false
}));
const tutor={explanation:'3에 1을 더하면 4입니다.',concept:'덧셈'};
const variant={question:{prompt:'13 + 1 = ?',choices:['13','14','15','16','17'],answer:'2',concept:'덧셈'},explanation:'13에 1을 더하면 14입니다.'};

// 페이지마다 왼쪽 위 바탕색을 달리해 쪽 번호만 맞고 그림이 뒤바뀌는 오류도 찾습니다.
const shade=n=>n*30;
async function makePdf(browser) {
  const page=await browser.newPage();
  try {
    await page.setContent('<style>@page{size:420px 600px;margin:0}body{margin:0;font:20px sans-serif}'+
      'section{height:590px;break-after:page}section:last-child{break-after:auto}header{height:72px}p{margin:30px}</style>'+
      Array.from({length:6},(_,i)=>{
        const gray=shade(i+1);
        return '<section><header style="background:rgb('+[gray,gray,gray].join(',')+')"></header>'+
          questions.slice(i*2,i*2+2).map(q=>'<p>'+q.n+'. '+q.prompt+'<br>'+q.choices.join(' / ')+'</p>').join('')+'</section>';
      }).join(''));
    return {name:source+'.pdf',mimeType:'application/pdf',buffer:await page.pdf({preferCSSPageSize:true,printBackground:true})};
  } finally {await page.close();}
}

async function verifyPage(page, number, file) {
  if(file) {
    assert.deepEqual(Object.keys(file).sort(),['data','mime']);
    assert.equal(file.mime,'image/jpeg');
    assert.ok(file.data.startsWith('/9j/'),'JPEG 헤더');
  } else {
    await page.locator('[data-original] canvas[aria-label="문제지 원본 '+number+'쪽"]').waitFor();
  }
  const gray=await page.evaluate(async data=>{
    const image=data ? await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/jpeg'}))
      : document.querySelector('[data-original] canvas');
    const c=document.createElement('canvas'),ctx=c.getContext('2d');
    ctx.drawImage(image,0,0,100,100);
    image.close?.();
    return ctx.getImageData(8,6,1,1).data[0];
  },file?.data);
  assert.ok(Math.abs(gray-shade(number))<6,(file?'전송 이미지 ':'원문 ')+number+'쪽 표식 불일치 ('+gray+')');
}

async function localApp(context,requests,errors) {
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!=='http://localhost') {
      if(req.method()!=='GET')errors.push('외부 전송 시도');
      return route.abort();
    }
    if(url.pathname==='/api/ai'){
      if(req.method()==='HEAD')return route.fulfill({status:204,headers:{'X-MD-AI':'openai-v1'}});
      const {kind,payload}=req.postDataJSON(),body=req.postData();
      if(req.method()!=='POST'||req.headers()['x-md-ai']!=='openai-v1')errors.push('AI 요청 방식');
      if(body.includes(source)||body.includes('application/pdf')||body.includes('JVBERi0'))errors.push('원본 또는 파일명 전송');
      requests.push({kind,payload});
      if(kind==='paperread') {
        const {startPage,files}=payload;
        return route.fulfill({json:{questions:questions.filter(q=>q.page>=startPage&&q.page<startPage+files.length),truncated:false}});
      }
      if(kind==='papertutor')return route.fulfill({json:tutor});
      if(kind==='papervariant')return route.fulfill({json:variant});
      errors.push('예상하지 않은 AI 요청 '+kind);
      return route.abort();
    }
    if(url.pathname==='/js/config.js')return route.fulfill({contentType:'text/javascript',body:'export const CONFIG={}'});
    const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
    return file.startsWith(root)?route.fulfill({path:file}).catch(()=>route.abort()):route.abort();
  });
}

async function openWorkbook(browser,settings={},items) {
  const context=await browser.newContext({reducedMotion:'reduce',serviceWorkers:'block',...settings});
  const requests=[],errors=[];
  await localApp(context,requests,errors);
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(snapshot=>{
    localStorage.setItem('md.seenWelcome','true');
    localStorage.setItem('md.mig','1');
    if(snapshot)localStorage.setItem('md.workbook',JSON.stringify(snapshot));
  },items);
  await page.goto('http://localhost/#workbook');
  return {context,page,requests,errors};
}

// 합성 문제와 풀이 기록만 다른 프로필로 옮기면 기기 전용 PDF는 없습니다.
async function reconnect(browser,pdf,items) {
  const {context,page,requests,errors}=await openWorkbook(browser,{},items);
  await page.locator('[data-filter=wrong]').click();
  await page.locator('.wb-open').click();
  await page.locator('[data-reconnect]').waitFor();
  const input=page.locator('[data-reconnect] input');
  await input.setInputFiles({...pdf,buffer:Buffer.concat([pdf.buffer,Buffer.from('\n% different PDF\n')])});
  await page.locator('[data-warn]').filter({hasText:'다른 파일'}).waitFor();
  assert.equal(await page.locator('[data-original] canvas').count(),0);
  await input.setInputFiles({...pdf,name:'renamed.pdf'});
  await verifyPage(page,2);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('md.workbook'))),items);
  assert.equal(requests.length,0);
  assert.deepEqual(errors,[]);
  await context.close();
}

async function exercise(browser,pdf,width,colorScheme) {
  const mobile=width<700, title='합성 연습지';
  const {context,page,requests,errors}=await openWorkbook(browser,{
    viewport:{width,height:795},colorScheme,isMobile:mobile,hasTouch:mobile
  });
  const $=s=>page.locator(s);
  const book=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('md.workbook')||'[]'));
  const layout=async step=>{
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth)-width;
    assert.ok(overflow<=1,width+'px '+step+' 가로 넘침 '+overflow+'px');
  };
  const approve=async (before,description)=>{
    const send=$('.ai-transfer [data-send]');
    await send.waitFor();
    assert.equal(requests.length,before,'동의 전 전송');
    assert.ok(await send.isDisabled());
    assert.match(await $('.ai-transfer #ai-payload').textContent(),description);
    await $('.ai-transfer input').check();
    await send.click();
    await $('.ai-transfer').waitFor({state:'detached'});
  };
  const checkRequest=async (index,kind,numbers)=>{
    const request=requests[index];
    assert.equal(request?.kind,kind);
    const {files,...fields}=request.payload;
    assert.equal(fields.subject,subject);
    assert.equal(fields.totalPages,6);
    assert.equal(files.length,numbers.length);
    if(kind==='paperread'){
      assert.deepEqual(fields,{subject,startPage:numbers[0],totalPages:6});
    } else {
      const {n,prompt,choices,page}=questions[2];
      if(kind==='papervariant')delete fields.edition;
      assert.deepEqual(fields,{subject,n,prompt,choices,page,totalPages:6,answer:'2',mine:'1'});
    }
    for(const [i,n] of numbers.entries())await verifyPage(page,n,files[i]);
  };
  const mark=async value=>{
    await $('.wb-choices input[value="'+value+'"]').check();
    await $('.wb-problem form button[type=submit]').click();
    await $('.wb-feedback').waitFor();
  };
  const prompt=async question=>{
    const text=question.n+'번 · '+question.prompt;
    await $('.wb-prompt').filter({hasText:text}).waitFor();
    assert.equal((await $('.wb-prompt').textContent()).trim(),text);
  };

  await $('input[name=paper]').setInputFiles(pdf);
  await verifyPage(page,1);
  assert.ok(await $('[data-page-prev]').isDisabled());
  assert.equal(await $('input[name=last]').inputValue(),'6');
  await $('input[name=subject]').fill(subject);
  await $('input[name=title]').fill(title);
  await layout('등록');
  if(!mobile) {
    await $('[data-pdf-read]').click();
    await $('.ai-transfer [data-cancel]').click();
    assert.equal(requests.length,0);
  }
  await $('[data-pdf-read]').click();
  await approve(0,/1~6쪽.*2회/);
  await $('textarea[name=keys]').waitFor();
  assert.equal(requests.length,2,'한 번 동의 후 두 묶음만 전송');
  await checkRequest(0,'paperread',[1,2,3,4]);
  await checkRequest(1,'paperread',[5,6]);
  const keys=()=>$('input[name=key]').evaluateAll(items=>items.map(e=>e.value));
  assert.deepEqual(await keys(),questions.map(q=>q.answer));
  await $('[data-source]').last().click();
  await verifyPage(page,6);
  assert.ok(await $('[data-page-next]').isDisabled());
  await $('[data-verified]').check();
  await $('textarea[name=keys]').fill('2 2');
  assert.ok(!await $('[data-verified]').isChecked(),'답을 바꾸면 확인을 다시 받아야 함');
  await $('[data-apply-keys]').click();
  assert.ok((await $('[data-key-error]').textContent()).trim());
  assert.deepEqual(await keys(),questions.map(q=>q.answer),'불완전한 정답표는 적용하지 않음');
  await $('textarea[name=keys]').fill(questions.map(()=>'2').join(' '));
  await $('[data-apply-keys]').click();
  assert.deepEqual(await keys(),questions.map(()=>'2'));
  assert.ok(await $('[data-pdf-save]').isDisabled());
  assert.equal((await book()).length,0);
  await layout('정답 확인');
  await $('[data-verified]').check();
  await $('[data-pdf-save]').click();
  await prompt(questions[0]);
  await verifyPage(page,1);
  await layout('원문');
  const saved=await book();
  assert.equal(saved.length,12);
  const {id}=saved[0].paper;
  assert.match(id,/^wb-[a-f0-9]{48}$/);
  for(const [i,q] of saved.entries()) {
    assert.deepEqual(q.paper,{id,title,n:i+1,page:questions[i].page,pages:6});
    assert.equal(q.answer,'2');
    assert.equal(q.subject,subject);
    assert.equal(q.prompt,questions[i].prompt);
  }
  assert.ok(!JSON.stringify(saved).includes('JVBERi0'));
  assert.ok(!await page.evaluate(s=>JSON.stringify(localStorage).includes(s),source));

  // 3번은 2쪽에 있습니다. 다른 쪽을 보고 있어도 도움을 요청하면 원래 2쪽만 보내야 합니다.
  for(const q of questions.slice(1,3)) {
    await mark('2');
    await $('[data-next]').click();
    await prompt(q);
  }
  await verifyPage(page,2);
  await mark('1');
  assert.equal((await book())[2].misses,1);
  if(!mobile)await reconnect(browser,pdf,await book());
  await page.reload();
  await $('[data-filter=wrong]').click();
  assert.equal(await $('.wb-list>li[data-id]').count(),1);
  await $('.wb-open').click();
  await prompt(questions[2]);
  await verifyPage(page,2);
  const record=await page.evaluate(async id=>{
    const {loadPaper}=await import('/js/lib/paper.js');
    const rec=await loadPaper(id);
    return {name:rec.name,pages:rec.pages,bytes:rec.buf.byteLength};
  },id);
  assert.equal(record.pages,6);
  assert.equal(record.bytes,pdf.buffer.length);
  assert.ok(!record.name.includes(source));
  await $('[data-page-prev]').click();
  await verifyPage(page,1);
  await $('[data-page-next]').click();
  await verifyPage(page,2);
  await $('[data-page-next]').click();
  await verifyPage(page,3);
  await mark('1');
  await layout('오답 복습');
  await $('[data-help]').click();
  await approve(2,/2쪽/);
  await $('.wb-explanation').waitFor();
  assert.equal(await $('.wb-explanation').textContent(),tutor.explanation);
  await checkRequest(2,'papertutor',[2]);

  // 데스크톱에서만 앞쪽 지문을 추가해 선택한 범위를 비교합니다.
  assert.ok(!await $('[data-context]').isChecked());
  if(!mobile)await $('[data-context]').check();
  await $('[data-variant]').click();
  await approve(3,mobile?/2쪽/:/2쪽.*앞쪽/);
  await $('.wb-prompt').filter({hasText:variant.question.prompt}).waitFor();
  await checkRequest(3,'papervariant',mobile?[2]:[1,2]);
  await mark('2');
  await $('[data-next]').click();
  await prompt(questions[2]);
  await verifyPage(page,2);
  await mark('2');
  const after=await book(),original=after.find(q=>q.id===saved[2].id);
  assert.equal(after.length,13);
  assert.equal(after[0].parentId,original.id);
  assert.deepEqual(original.history.map(t=>t.ok),[false,false,true]);
  assert.equal(original.explanation,tutor.explanation);
  assert.deepEqual(original.paper,saved[2].paper);
  assert.equal(requests.length,4);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('문제지 PDF '+width+'px 통과 · 6쪽, 12문제, 원문 복원, 오답 반복, 풀이와 변형 문제');
}

const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']});
try {
  const pdf=await makePdf(browser);
  for(const [width,scheme] of [[360,'light'],[1280,'dark']])await exercise(browser,pdf,width,scheme);
} finally {await browser.close();}
