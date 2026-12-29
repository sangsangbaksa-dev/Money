// 실제 계정 또는 API를 사용하지 않는 늦은 AI·파일 응답 격리 검사.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/js/', import.meta.url)), browser = await chromium.launch();
try {
  const p = await browser.newPage({ serviceWorkers:'block' }), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin !== 'http://localhost') return r.abort();
    if (u.pathname === '/') return r.fulfill({ contentType:'text/html', body:'<main id="app"></main><nav id="tabs"></nav>' });
    if (u.pathname === '/config.js') return r.fulfill({ contentType:'application/javascript', body:'export const CONFIG={};' });
    const file=path.resolve(root,'.'+u.pathname);
    return file.startsWith(root)&&file.endsWith('.js')?r.fulfill({path:file,contentType:'application/javascript'}):r.abort();
  });
  await p.route('**/services/ai-notice.js', r => r.fulfill({ contentType:'text/javascript', body:'export const aiNotice = { confirm: async () => true };' }));
  await p.goto('http://localhost/');
  const r = await p.evaluate(async () => {
    const A = await import('/services/ai.js'), P = await import('/lib/paper.js'), G = await import('/lib/account-task.js'), S = await import('/exam/scan.js');
    localStorage.setItem('md.owner','"first"'); window.MK_THINK_MS=0;
    let release, calls=0, switched = () => dispatchEvent(new Event('md-user'));
    const fetch0 = window.fetch;
    window.fetch = (u,o) => String(u).includes('api/ai') ? new Promise(res => { calls++; release=res; }) : fetch0(u,o);
    const job = A.askAI('ask',{question:'첫 계정의 질문'});
    for(let n=0;!release&&n<1000;n++)await new Promise(r=>setTimeout(r,5)); if(!release)throw Error("가상 요청 미도착");
    localStorage.setItem('md.owner','"second"'); switched();
    release(new Response(JSON.stringify({text:'첫 계정의 답'}),{headers:{'content-type':'application/json'}}));
    const late = await job, use = localStorage.getItem('md.aiUse'), cache = localStorage.getItem('md.aiCache');
    const payload={question:'기존 캐시'}, key=A.aiKey('ask',payload);
    localStorage.setItem('md.aiCache',JSON.stringify({[key]:{at:Date.now(),j:{text:'비공개 캐시'}}}));
    window.MK_THINK_MS=50; const cached=A.askAI('ask',payload);
    localStorage.setItem('md.owner','"third"'); switched();
    const lateCache=await cached;
    window.MK_THINK_MS=0;
    const rec={kind:'img',name:'third paper',imgs:[new Blob(['fixture'])],pages:1};
    const saved=await P.savePaper('same',rec);
    const my=(await P.loadPaper('same'))?.name;
    const stale=G.accountGuard();
    localStorage.setItem('md.owner','"fourth"'); switched();
    const other=await P.loadPaper('same'), staleSave=await P.savePaper('stale',rec,stale);
    const noStale=await P.loadPaper('stale');
    S.omrscan(); document.querySelector('#scanman').click();
    const had=!!S.scanDraft; switched(); const cleared=S.scanDraft===null;
    return { late, use, cache, lateCache, calls, saved,my,other,noStale,staleSave,had,cleared };
  });
  assert.deepEqual(r,{late:null,use:null,cache:null,lateCache:null,calls:1,saved:true,my:'third paper',other:undefined,noStale:undefined,staleSave:false,had:true,cleared:true});
  // 이미지 크기를 줄이는 도중 계정이 바뀌면 새 계정으로 보내지 않습니다.
  await p.evaluate(async () => {
    const S=await import('/exam/scan.js'); S.omrscan();
    const real=window.createImageBitmap;
    window.createImageBitmap=f=>new Promise((resolve,reject)=>{window.releaseImage=()=>{window.createImageBitmap=real;const c=document.createElement('canvas');c.width=c.height=1;real(c).then(resolve,reject);};});
    const fetch0=window.fetch; window.sent=0; window.fetch=(u,o)=>String(u).includes('api/ai')?(window.sent++,Promise.resolve(new Response('{}'))):fetch0(u,o);
  });
  await p.locator('#scanq').setInputFiles({name:'problem.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG1sAAAAASUVORK5CYII=','base64')});
  await p.click('#scango'); await p.waitForFunction(()=>!!window.releaseImage);
  await p.evaluate(()=>{localStorage.setItem('md.owner','"fifth"');dispatchEvent(new Event('md-user'));window.releaseImage();});
  await p.waitForFunction(()=>!document.querySelector('#scango').dataset.busy);
  assert.equal(await p.evaluate(()=>window.sent),0);
  // 같은 계정이라도 AI를 기다리다가 직접 만들기로 전환한 뒤 도착한 결과는 무시합니다.
  await p.evaluate(()=>{
    const previous=window.fetch;
    window.fetch=(u,o)=>String(u).includes('api/ai')?new Promise(resolve=>{window.finishScan=()=>resolve(new Response(JSON.stringify({subject:'늦은 결과',minutes:50,questions:[{n:1,type:'mc',choices:5,points:100,answer:'1'}]}),{headers:{'content-type':'application/json'}}));}):previous(u,o);
  });
  await p.locator('#scanq').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-synthetic-test')});
  await p.click('#scango'); await p.waitForFunction(()=>!!window.finishScan);
  await p.locator('#scanq').setInputFiles([]);
  await p.fill('#scann','3'); await p.click('#scanman');
  await p.evaluate(()=>window.finishScan());
  await p.waitForFunction(()=>!document.querySelector('#scango').dataset.busy);
  assert.equal(await p.locator('.scr').count(),3,'늦은 AI 결과가 새 직접 작성 초안을 덮어씀');
  // 서버 오류 뒤에도 선택한 파일은 남아 있어야 같은 파일로 재시도할 수 있습니다.
  await p.evaluate(()=>{
    const previous=window.fetch;
    window.fetch=(u,o)=>String(u).includes('api/ai')?Promise.resolve(new Response(JSON.stringify({error:'임시 오류'}),{status:503,headers:{'content-type':'application/json'}})):previous(u,o);
  });
  await p.locator('#scanq').setInputFiles({name:'synthetic-retry.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-retry-fixture')});
  await p.click('#scango');
  await p.waitForFunction(()=>!document.querySelector('#scango').dataset.busy);
  assert.equal(await p.locator('#scanq').evaluate(el=>el.files[0]?.name),'synthetic-retry.pdf','서버 오류가 선택한 파일을 지움');
  assert.equal(await p.locator('.scr').count(),3);
  await p.locator('#scanq').setInputFiles([]);


  assert.match(await p.textContent('#scsum'),/만점 100점/);
  const field=(i,name)=>p.locator(`.scr[data-i="${i}"] [data-f="${name}"]`);
  // 4지선다 → 단답형 → 객관식 전환 시 화면에 표시된 선지 수와 실제 저장값이 같아야 합니다.
  await field(0,'choices').selectOption('4');
  await field(0,'type').selectOption('short');
  await field(0,'type').selectOption('mc');
  const selected=await field(0,'choices').inputValue();
  const draftChoices=await p.evaluate(async()=> (await import('/exam/scan.js')).scanDraft.rows[0].choices);
  assert.equal(String(draftChoices),selected,'유형을 다시 바꾼 뒤 표시된 선지 수와 실제 값 불일치');
  // 같은 초안의 이름/시간은 다른 화면을 열었다 돌아와도 남아야 합니다.
  await p.fill('#scname','가상 맞춤 시험'); await p.fill('#scmin','45');
  await p.evaluate(async()=>{const M=await import('/exam/scan.js');M.omrscan();});
  assert.equal(await p.inputValue('#scname'),'가상 맞춤 시험');
  assert.equal(await p.inputValue('#scmin'),'45');
  await field(0,'n').fill('1.5'); await p.click('#scok');
  await p.locator('.toast').filter({hasText:'번호는 1~100'}).waitFor(); await field(0,'n').fill('1');
  await field(0,'points').fill('1e2'); await p.click('#scok');
  await p.locator('.toast').filter({hasText:'배점은 0~1000점'}).waitFor();
  await field(0,'points').fill('12.25'); await field(2,'points').fill('0.5');
  assert.match(await p.textContent('#scsum'),/만점 19.13점/);
  for(let i=0;i<3;i++) await field(i,'answer').fill(String(i+1));
  await p.evaluate(()=>{const put=Storage.prototype.setItem;window.resumePut=()=>Storage.prototype.setItem=put;Storage.prototype.setItem=function(k,v){if(k==='md.customExams')throw new DOMException('full','QuotaExceededError');return put.call(this,k,v);};});
  await p.click('#scok'); await p.locator('.toast').filter({hasText:'OMR을 저장하지 못했습니다'}).waitFor();
  assert.equal(await p.locator('#scok').isEnabled(),true); assert.ok(await p.evaluate(async()=>!!(await import('/exam/scan.js')).scanDraft));
  await p.evaluate(()=>window.resumePut()); await p.click('#scok');
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.customExams')||'[]').length===1);
  const custom=await p.evaluate(async()=>{const M=await import('/exam/scan.js'),ce=M.customExams()[0];return {pts:ce.pts,max:M.customSpec(ce).max,name:ce.name,min:ce.min,nch:ce.nch};});
  assert.deepEqual(custom,{pts:{1:12.25,2:6.38,3:0.5},max:19.13,name:'가상 맞춤 시험',min:45,nch:{1:4}});
  // 같은 계정에서 다음 시험 결과로 넘어간 경우에도 앞 시험의 늦은 총평·코칭을
  // 새 시험 화면에 보여 주면 안 됩니다. 코칭 기록은 원래 시험에만 남깁니다.
  const lateResults=await p.evaluate(async()=>{
    const {resultView}=await import('/exam/score.js'),{store}=await import('/core/store.js');
    const day=new Date().toLocaleDateString('sv');
    const fixture=id=>({id,date:day,type:'suneung',title:'시험 '+id,subject:id==='first'?'국어':'수학',score:80,max:100,right:4,total:5,used:60,wrong:[{q:1,a:'2',k:'3',s:false}]});
    const first=fixture('first'),second=fixture('second'); store.set('records',[first,second]);
    const fetch0=window.fetch,releases={};
    window.fetch=(u,o)=>String(u).includes('api/ai')?new Promise(res=>{const k=JSON.parse(o.body).kind;releases[k]=()=>res(new Response(JSON.stringify({text:'첫 시험 '+k}),{headers:{'content-type':'application/json'}}));}):fetch0(u,o);
    try{
      resultView(first);
      const review=document.querySelector('#aireview'),coach=document.querySelector('#aicoach');
      const jobs=[review.onclick({currentTarget:review}),coach.onclick()];
      while(!releases.review||!releases.coach)await new Promise(r=>setTimeout(r,0));
      resultView(second);
      releases.review();releases.coach();await Promise.all(jobs);
      const rows=store.get('records',[]);
      return {reviewHidden:document.querySelector('#revout').hidden,coachHidden:document.querySelector('#coachout').hidden,firstCoach:rows.find(r=>r.id==='first')?.coach,secondCoach:rows.find(r=>r.id==='second')?.coach??null};
    }finally{window.fetch=fetch0;}
  });
  assert.deepEqual(lateResults,{reviewHidden:true,coachHidden:true,firstCoach:'첫 시험 coach',secondCoach:null},'앞 시험 AI 응답이 다음 시험 화면에 나타남');
  assert.deepEqual(errors,[]);
  console.log('ACCOUNT TASKS OK · AI 늦은 응답·선택 사진·시험지·검토 초안의 계정 격리');
} finally {await browser.close();}
