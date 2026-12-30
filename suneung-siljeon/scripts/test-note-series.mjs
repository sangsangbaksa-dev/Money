// node suneung-siljeon/scripts/test-note-series.mjs
// 합성 로그인·실전 PDF만 사용합니다. 실제 계정, 시험지, 네트워크 연결이 필요 없습니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {existsSync} from 'node:fs';

const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public',import.meta.url)), base='http://localhost';
const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
const errors=[],uploads=[],output=process.env.SUNEUNG_QA_OUTPUT;
async function makePaper() {
  const src=await browser.newPage();
  await src.setContent('<meta charset="UTF-8"><style>body{font:24px sans-serif}article{break-before:page;padding:7% 4%}article:first-child{break-before:auto}h2{border-bottom:2px solid;padding-bottom:22px}</style>'+
    [1,2,3,4].map(page=>'<article><h2>국어 영역　연습 자료　'+page+'쪽</h2><p>제시문을 읽고 가장 적절한 설명을 고르시오.</p></article>').join(''));
  const buffer=await src.pdf({format:'A4'});
  await src.close();
  return {name:'PRIVATE-pages.pdf',mimeType:'application/pdf',buffer};
}
async function setup(doc,{width=375,height=760,member=true}={}) {
  const ctx=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width,height},isMobile:width<720,hasTouch:width<720,colorScheme:width<720?'light':'dark'});
  ctx.setDefaultTimeout(9000);
  ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.route('**/*',r=>{
    const req=r.request(), u=new URL(req.url());
    const script=body=>r.fulfill({contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':base},body});
    if (req.method()!=='GET'||u.pathname.startsWith('/api/')) {uploads.push(req.method()+' '+u.pathname);return r.abort();}
    if (u.href==='https://esm.sh/@supabase/supabase-js@2') return script('export const createClient=()=>window.mockClient;');
    if (u.href==='https://fixture.invalid/auth/v1/settings') return r.fulfill({contentType:'application/json',body:'{"external":{}}'});
    if (u.origin!==base) return r.abort();
    if (u.pathname==='/js/config.js') return script('export const CONFIG='+(member?"{SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'fake'}":'{}')+';');
    const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
    return f.startsWith(root+path.sep)&&existsSync(f)?r.fulfill({path:f,...(/\.m?js$/.test(f)?{contentType:'text/javascript'}:{})}):r.abort();
  });
  await ctx.addInitScript(enabled=>{
    if (location.origin!=='http://localhost') return;
    if (enabled) {
      const session={user:{id:'student-one',email:'test@example.invalid',user_metadata:{kind:'student'}}};
      localStorage.setItem('sb-fixture-auth-token',JSON.stringify(session));
      if (!localStorage.getItem('md.owner')) localStorage.setItem('md.owner',JSON.stringify(session.user.id));
      const from=()=>({data:[],select(){return this;},eq(){return this;},order(){return this;},range(){return this;},maybeSingle(){return {data:null};},upsert(){return {};}});
      let notify;
      window.mockClient={auth:{onAuthStateChange(fn){notify=fn;},getSession:async()=>({data:{session}})},from};
      window.switchStudent=()=>{
        const next={user:{...session.user,id:'student-two'}};
        localStorage.setItem('sb-fixture-auth-token',JSON.stringify(next));
        notify('SIGNED_IN',next);
      };
    }
    if (!localStorage.getItem('md.mig')) {
      localStorage.setItem('md.mig','1');
      localStorage.setItem('md.seenWelcome','true');
    }
  },member);
  const p=await ctx.newPage();
  await p.goto(base+'/#notes');
  await p.waitForLoadState('networkidle');
  await p.evaluate(async pdf=>{
    const {store}=await import('/js/core/store.js'), {addDays,today}=await import('/js/core/util.js');
    const {savePaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
    const {workbookPdfId}=await import('/js/lib/workbook-paper.js');
    const {notes}=await import('/js/views/notes.js');
    const buf=Uint8Array.from(atob(pdf),c=>c.charCodeAt(0)).buffer, id=await workbookPdfId(buf);
    const date=addDays(today(),-2), examAt=Date.now()-172800000, subject='국어';
    const r={id:'mock',type:'suneung',subject,examAt,date,total:45,right:39,max:100,score:86,wrong:[
      {q:1,a:'5',k:'2'},{q:2,a:'3',k:'4'},{q:3,a:'314',k:'207',s:true},{q:4,a:'1',k:'?'},
      {q:5,a:'5',k:'2'},{q:6,a:'4',k:'1'}
    ]};
    const proof={id,pages:4,examAt,subject,recordId:r.id,manual:{1:2},marked:{1:1,2:2,3:3}};
    const ok=await savePaper(TIMED_PAPER_SLOT,{kind:'pdf',name:'문제지.pdf',buf,subject,attempt:'one',mockId:id,pages:4,review:proof});
    if (!ok) throw Error('합성 시험지 저장 실패');
    store.set('records',[r,{...r,id:'another',examAt:examAt-10000,wrong:[r.wrong[0]]}]);
    store.set('notes',{'mock:1':{memo:'숨길 메모',ai:'숨길 해설',unit:'독서'},'mock:2':{unit:'독서'},
      'mock:3':{unit:'문학'},'mock:5':{status:'done'},'mock:6':{due:addDays(today(),3)}});
    store.set('st.reviewLog',[{d:date,id:'mock:2',ok:true}]);
    sessionStorage.setItem('qa-original',localStorage.getItem('md.records'));
    notes({filter:{st:'due'}});
  },doc.buffer.toString('base64'));
  await p.locator('[data-np-start]').waitFor();
  return p;
}
const pick=(p,v)=>p.click('[data-np-select="'+v+'"]');
const start=async p=>{
  await p.click('[data-np-start]');
  await p.locator('.np-series canvas').waitFor();
};
const pageAt=async(p,n)=>p.locator('.np-series canvas[aria-label="문제지 원본 '+n+'쪽"]').waitFor();
const submit=async p=>{
  await p.click('[data-np-submit]');
  await p.locator('.np-result:visible').waitFor();
};
const next=async(p,n)=>{
  await p.click('[data-np-next]');
  await p.getByRole('heading',{name:'국어 '+n+'번',exact:true}).waitFor();
};
const state=p=>p.evaluate(()=>({
  notes:JSON.parse(localStorage.getItem('md.notes')),
  log:JSON.parse(localStorage.getItem('md.st.reviewLog')),
  intact:sessionStorage.getItem('qa-original')===localStorage.getItem('md.records')
}));
const screen=async(p,name)=>{
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if (output) await p.screenshot({path:path.join(output,'series-'+name+'.png')});
};
try {
  const doc=await makePaper(), p=await setup(doc);
  assert.match(await p.textContent('[data-np-start]'),/4문항/);
  await p.fill('.note[data-id="mock:3"] input[name=ans]','991');
  await start(p);
  await pageAt(p,2);
  await p.evaluate(()=>{window.firstSheet=document.querySelector('.np-series canvas');});
  assert.equal(await p.locator('article.note:visible, .np-series .ink').count(),0);
  assert.doesNotMatch(await p.locator('.nlist').innerText(),/숨길|207|314|991|정답은|처음 낸 답/);
  assert.equal(await p.isDisabled('[data-np-submit]'),true);
  await pick(p,5);
  await pick(p,3);
  assert.equal((await state(p)).log.length,1);
  await screen(p,'mobile');
  await p.evaluate(()=>{const b=document.querySelector('[data-np-submit]');b.click();b.click();});
  await p.locator('.np-result:visible').waitFor();
  assert.match(await p.textContent('.np-result'),/정답은 ②/);
  await screen(p,'wrong');
  assert.equal((await state(p)).log.length,2);
  await next(p,2);
  assert.ok(await p.evaluate(()=>window.firstSheet===document.querySelector('.np-series canvas')));
  await screen(p,'following');
  await pick(p,4);
  await submit(p);
  assert.match(await p.textContent('.np-result'),/해결로/);
  await next(p,3);
  await pageAt(p,3);
  assert.equal(await p.inputValue('.np-entry input'),'');
  await p.fill('.np-entry input','207');
  await p.press('.np-entry input','Enter');
  await p.locator('.np-result:visible').waitFor();
  assert.match(await p.textContent('.np-result'),/정답입니다/);
  await next(p,4);
  await pageAt(p,3);
  assert.match(await p.textContent('.np-entry'),/직접/);
  await p.click('[data-np-skip]');
  assert.match(await p.textContent('.np-summary'),/맞힘 2 · 틀림 1 · 건너뜀 1/);
  const saved=await state(p);
  assert.deepEqual(saved.log.slice(1).map(x=>[x.id,x.ok]),[['mock:1',false],['mock:2',true],['mock:3',true]]);
  assert.ok(saved.intact);
  assert.equal(saved.notes['mock:1'].memo,'숨길 메모');
  assert.equal(saved.notes['mock:2'].status,'done');
  assert.equal(saved.notes['mock:4'],undefined);
  await p.click('[data-np-end]');
  await p.locator('.note[data-id="mock:4"]').waitFor();
  assert.equal(await p.locator('[data-np-start]').count(),0);
  await p.context().close();
  // 320px에서도 날짜 필터와 원래 입력을 유지하고, 기록을 하나씩 되돌릴 수 있습니다.
  const m=await setup(doc,{width:320,height:640});
  await m.selectOption('[data-filter=u]','독서');
  await m.locator('[data-np-start]').waitFor();
  assert.match(await m.textContent('[data-np-start]'),/2문항/);
  await start(m); await pick(m,2); await submit(m);
  await screen(m,'small');
  await m.waitForTimeout(450); // 기존 되돌리기 버튼의 연타 방지 시간
  assert.equal(await m.locator('[data-toast-key=noteundo]').count(),0);
  await m.click('[data-np-undo]');
  await m.locator('.np-entry').waitFor();
  await pageAt(m,2);
  assert.equal(await m.isDisabled('[data-np-submit]'),true);
  await m.click('[data-np-end]');
  await m.locator('[data-np-start]').waitFor();
  assert.equal(await m.inputValue('[data-filter=u]'),'독서');
  assert.equal((await state(m)).log.length,1);
  assert.equal((await state(m)).notes['mock:1'].tries,undefined);
  await m.selectOption('[data-filter=u]','전체');
  await m.fill('.note[data-id="mock:3"] input[name=ans]','126');
  await start(m); await m.click('[data-np-end]');
  assert.equal(await m.inputValue('.note[data-id="mock:3"] input[name=ans]'),'126');
  // 확인 직후 목록으로 돌아가도 이전 화면의 늦은 응답이 복습 횟수를 바꾸지 않습니다.
  await start(m);
  await pick(m,2);
  await m.evaluate(()=>{
    const old=document.querySelector('[data-np-submit]');
    old.click();
    document.querySelector('[data-np-end]').click();
    old.click();
  });
  await m.locator('[data-np-start]').waitFor();
  assert.equal((await state(m)).log.length,1);
  await start(m);
  await pick(m,2); await submit(m);
  // 기록이 바뀐 뒤에는 이전 문항의 되돌리기로 새 결과를 지우지 않습니다.
  await m.evaluate(async()=>{
    const {setNote}=await import('/js/domain/model.js');
    setNote('mock:1',{tries:8});
    document.querySelector('[data-np-undo]').click();
  });
  assert.equal((await state(m)).notes['mock:1'].tries,8);
  assert.equal((await state(m)).log.length,2);
  await m.context().close();

  const w=await setup(doc,{width:1280,height:860});
  await screen(w,'desktop-launch');
  await start(w);
  await w.click('.np-series [data-page-next]'); await pageAt(w,3);
  await w.click('.np-series [data-set-page]');
  await w.waitForFunction(()=>document.querySelector('.np-place')?.textContent.includes('직접 지정한 쪽 · 3쪽'));
  await screen(w,'desktop');
  await w.click('[data-np-skip]'); await pageAt(w,2);
  await w.click('[data-np-skip]'); await pageAt(w,3);
  await w.click('[data-np-skip]');
  await pick(w,0); await submit(w);
  assert.equal((await state(w)).log.at(-1).ok,false);
  assert.equal((await state(w)).log.at(-1).id,'mock:4');
  await w.click('[data-np-next]');
  assert.match(await w.textContent('.np-summary'),/건너뜀 3/);
  await w.context().close();

  const s=await setup(doc,{width:768});
  await start(s); await pick(s,2);
  const other=await s.context().newPage();
  await other.goto(base+'/#notes');
  await other.evaluate(()=>{
    const old=JSON.parse(localStorage.getItem('md.notes'));
    localStorage.setItem('md.notes',JSON.stringify({...old,'mock:1':{...old['mock:1'],tries:9}}));
  });
  await s.click('[data-np-submit]');
  await s.locator('[data-np-start]').waitFor();
  assert.equal((await state(s)).log.length,1);
  assert.equal((await state(s)).notes['mock:1'].tries,9);
  await other.close();

  // 한 화면에 30개만 그려도 같은 회차와 현재 단원 안의 미해결만 이어집니다.
  await s.evaluate(async()=>{
    const {store}=await import('/js/core/store.js'), {notes}=await import('/js/views/notes.js');
    const {today,addDays}=await import('/js/core/util.js');
    const [r,k]=store.get('records',[]);
    store.set('records',[r,{...k,date:addDays(today(),-4),wrong:Array.from({length:35},(_,i)=>({q:i+1,a:'1',k:'2'}))}]);
    notes({filter:{st:'due'}});
  });
  await s.locator('[data-np-start]').waitFor();
  assert.equal(await s.locator('[data-note-paper]').count(),0);
  assert.match(await s.textContent('[data-np-start]'),/4문항/);
  await start(s); await pick(s,2);
  await s.evaluate(async()=>{
    const {savePaper,loadPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
    const f=await loadPaper(TIMED_PAPER_SLOT);
    await savePaper(TIMED_PAPER_SLOT,{...f,attempt:'next',review:undefined});
  });
  await s.click('[data-np-submit]');
  await s.locator('article.note').first().waitFor();
  assert.equal((await state(s)).log.length,1);
  assert.equal((await state(s)).notes['mock:1'].tries,9);
  assert.equal(await s.locator('[data-np-start]').count(),0);
  await s.context().close();

  // 다른 계정으로 바뀐 뒤 이전 화면에서 잡고 있던 확인 단추는 무효입니다.
  const a=await setup(doc);
  await start(a); await pick(a,2);
  await a.evaluate(()=>{window.oldForm=document.querySelector('.np-series form');window.switchStudent();});
  await a.waitForFunction(()=>localStorage.getItem('md.owner')===JSON.stringify('student-two'));
  await a.evaluate(()=>window.oldForm.requestSubmit());
  assert.equal(await a.locator('.np-series').count(),0);
  assert.ok(!(await state(a)).log?.some(x=>x.id==='mock:1'));
  await a.context().close();
  assert.deepEqual(errors,[]);
  assert.deepEqual(uploads,[]);
  console.log('통과 · 최근 PDF 연속 복습, 문항별 확인·간격·해결, 원본과 기록 보호');
} finally {await browser.close();}
