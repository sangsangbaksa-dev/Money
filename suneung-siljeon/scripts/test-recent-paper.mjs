// node suneung-siljeon/scripts/test-recent-paper.mjs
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
async function setup(doc,{width=375,height=820,key="kor",course=null,member=true}={}) {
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
  await p.goto(base+'/#setup');
  await p.waitForLoadState('networkidle');
  await p.evaluate(async({b64,course})=>{
    const {store}=await import('/js/core/store.js');
    const {savePaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
    const {workbookPdfId}=await import('/js/lib/workbook-paper.js');
    const {today}=await import('/js/core/util.js');
    const buf=Uint8Array.from(atob(b64),x=>x.charCodeAt(0)).buffer, id=await workbookPdfId(buf);
    const examAt=Date.now()-20000, pages=4, subject=course?.subject || '국어';
    const r={id:'prior',examAt,type:'suneung',sys:'y28',date:today(),subject,choice:null,score:97,total:45,right:44,
      title:'PRIVATE-title',wrong:[{q:3,a:2,k:4}]};
    const review={id,pages,examAt,subject,recordId:r.id,manual:{3:4}};
    const copy={kind:'pdf',name:'PRIVATE-source.pdf',buf,subject,at:examAt,pages,mockId:id,attempt:r.id,review};
    if (course) copy.course=course.key;
    if(!await savePaper(TIMED_PAPER_SLOT,copy))throw Error('기기 사본 준비 실패');
    store.set('records',[r]);
    store.set('cfg',{sys:'y28',scope:'one',subject:'kor',omr:'digital',prep:'0',noise:'off',events:'off',voice:'off'});
  },{b64:doc.buffer.toString('base64'),course});
  await p.goto(base+'/?practice='+key+'&omr=pdf#setup');
  await p.locator('#timed-paper').waitFor();
  await p.waitForLoadState('networkidle');
  return p;
}
const quick='[data-pdf-recent]', file='[data-pdf-file]', keep='[data-pdf-keep]', start='#f button[type=submit]';
const state=p=>p.evaluate(async()=>{
  const {loadPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
  const rec=await loadPaper(TIMED_PAPER_SLOT);
  return {attempt:rec?.attempt,review:rec?.review?.manual,course:rec?.course,
    run:JSON.parse(localStorage.getItem('md.examRun'))?.run?.queue?.[0],record:JSON.parse(localStorage.getItem('md.records'))?.[0]?.score};
});
const choose=async p=>{
  await p.click(quick); await p.locator(file).waitFor();
  assert.equal(await p.isChecked(keep),false);
  assert.match(await p.textContent('#pdf-policy'),/이번 탭에서만/);
  assert.doesNotMatch(await p.innerText('#timed-paper'),/PRIVATE-|제시문을|prior|wb-[a-f0-9]/);
};
async function inspect(p,name) {
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  if (output) await p.screenshot({path:path.join(output,'recent-'+name+'.png')});
}
const launch=async p=>{
  await p.click(start);
  await p.locator('#pv .pvpages').waitFor({state:'attached'});
  await p.waitForFunction(async()=>(await import('/js/core/state.js')).S.paperView?.n===4);
};
try {
  const doc=await makePaper();
  for (const width of [320,1280]) {
    // 이전 버전의 사본도 확인한 응시 기록이 하나일 때만 이어집니다.
    const p=await setup(doc,{width});
    await p.locator(quick).waitFor();
    assert.equal(await p.isVisible(file),false);
    assert.ok(!await p.locator('#pv, #timed-paper canvas').count());
    assert.doesNotMatch(await p.innerText('#timed-paper'),/PRIVATE-|제시문을|prior|wb-[a-f0-9]/);
    await inspect(p,width+'-before');
    await choose(p); await inspect(p,width+'-chosen');
    if (width===1280) {
      await p.check(keep);
      assert.match(await p.textContent('#pdf-policy'),/시험을 시작하면.*이전 오답/);
      await inspect(p,'replace');
    }
    assert.deepEqual((await state(p)).review,{3:4});
    await launch(p);
    const after=await state(p);
    assert.equal(after.record,97);
    assert.equal(after.run.timedPdf.pages,4);
    assert.deepEqual(after.run.marks,{});
    assert.doesNotMatch(JSON.stringify(after.run),/PRIVATE-|prior|review|manual/);
    if (width===320) {
      assert.equal(after.run.pdfInTab,true);
      assert.equal(after.attempt,'prior');
      assert.deepEqual(after.review,{3:4});
      await p.reload();
      await p.locator('.tp-reconnect').waitFor({state:'attached'});
    } else {
      assert.ok(!after.run.pdfInTab);
      assert.equal(after.attempt,after.run.recordId);
      assert.equal(after.review,undefined);
      assert.equal(after.course,'y28/1/kor//');
    }
    await p.context().close();
  }

  const m=await setup(doc,{width:375,key:'math',course:{key:'y28/2/math//sample28',subject:'수학'}});
  await m.locator(quick).waitFor();
  await m.selectOption('[name=mathLayout]','practice');
  assert.equal(await m.isVisible(quick),false);
  await m.selectOption('[name=mathLayout]','sample28');
  await choose(m);
  await m.selectOption('[name=subject]','kor');
  assert.equal(await m.isVisible(file),false);
  assert.equal(await m.isVisible(quick),false);
  assert.equal(await m.isVisible('[data-pdf-confirm]'),false);
  await m.click(start);
  assert.equal((await state(m)).run,undefined);
  await m.selectOption('[name=subject]','math');
  await m.locator(quick).waitFor();
  await m.selectOption('[name=sys]','y27');
  await m.locator('[name=mathC]').waitFor({state:'attached'});
  assert.equal(await m.isVisible(quick),false);
  assert.equal(await m.isVisible(file),false);
  await m.context().close();

  const t=await setup(doc,{width:768,key:'tam2',course:{key:'y28/4/tam1//',subject:'통합사회'}});
  assert.equal(await t.isVisible(quick),false);
  await t.selectOption('[name=subject]','tam1');
  await t.locator(quick).waitFor();
  await t.selectOption('[name=omr]','paper');
  assert.equal(await t.isVisible(quick),false);
  await t.selectOption('[name=omr]','digital');
  await t.selectOption('[name=scope]','day');
  assert.equal(await t.isVisible(quick),false);
  await t.context().close();

  const e=await setup(doc,{key:'lang2',course:{key:'y28/5/lang2/중국어/',subject:'제2외국어/한문'}});
  assert.equal(await e.isVisible(quick),false);
  await e.selectOption('[name=lang2Choice]','일본어');
  assert.equal(await e.isVisible(quick),false);
  await e.selectOption('[name=lang2Choice]','중국어');
  await e.locator(quick).waitFor();
  await e.context().close();

  // 두 탭에서 같은 파일을 다른 회차로 보관한 경우도 대조합니다.
  const c=await setup(doc);
  await choose(c); await c.check(keep);
  const other=await c.context().newPage();
  await other.goto(base+'/#setup');
  await other.evaluate(async()=>{
    const {savePaper,loadPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
    const rec=await loadPaper(TIMED_PAPER_SLOT);
    await savePaper(TIMED_PAPER_SLOT,{...rec,at:Date.now(),attempt:'different',review:undefined});
  });
  await c.click(start);
  await c.waitForFunction(()=>document.querySelector('.tp-status')?.textContent.includes('바뀌었습니다'));
  assert.equal((await state(c)).run,undefined);
  assert.equal((await state(c)).attempt,'different');
  assert.equal(await c.isVisible(file),false);
  await c.context().close();

  // 최종 확인과 저장 사이의 회차 교체도 쓰기 트랜잭션 안에서 한 번 더 확인합니다.
  const r=await setup(doc);
  const late=await r.evaluate(async()=>{
    const t=await import('/js/lib/timed-paper.js'), lib=await import('/js/lib/paper.js');
    const {store}=await import('/js/core/store.js'), {rawRecordLedger}=await import('/js/lib/exam-record.js');
    const readLedger=()=>rawRecordLedger(store);
    const recent=await t.recentPdf(readLedger), chosen=await t.pickStoredPdf(recent,()=>true,readLedger);
    const sess={sys:'y28',key:'kor',spec:{period:1},choice:null,title:'국어',recordId:'late'};
    if(!t.attachTimedPdf(sess,{...chosen,recent}))throw Error('사본 연결 실패');
    const rec=await lib.loadPaper(lib.TIMED_PAPER_SLOT);
    await lib.savePaper(lib.TIMED_PAPER_SLOT,{...rec,review:{...rec.review,manual:{3:1}}});
    return await t.keepTimedPdf(sess,()=>true);
  });
  assert.equal(late,false);
  assert.equal((await state(r)).attempt,'prior');
  assert.deepEqual((await state(r)).review,{3:1});
  await r.context().close();

  // 최근 파일의 실제 바이트가 다르면 같은 이름·쪽수·보관 시각이라도 거절합니다.
  const bad=await setup(doc);
  await bad.evaluate(async()=>{
    const lib=await import('/js/lib/paper.js'), f=await lib.loadPaper(lib.TIMED_PAPER_SLOT);
    await lib.savePaper(lib.TIMED_PAPER_SLOT,{...f,buf:new Uint8Array([1,2,3]).buffer});
  });
  await bad.click(quick);
  await bad.waitForFunction(()=>document.querySelector('.tp-status')?.textContent.includes('파일이 다릅니다'));
  assert.equal(await bad.isVisible(file),false);
  await bad.locator('#timed-paper input[type=file]').setInputFiles(doc);
  await bad.locator(file).waitFor();
  assert.doesNotMatch(await bad.innerText('#timed-paper'),/PRIVATE-/);
  await bad.context().close();

  const a=await setup(doc);
  await choose(a);
  await a.evaluate(()=>{
    window.oldReuse=document.querySelector('[data-pdf-recent]');
    const newValue=JSON.stringify('student-two');
    localStorage.setItem('md.owner',newValue);
    dispatchEvent(new StorageEvent('storage',{key:'md.owner',newValue}));
    window.oldReuse.click();
  });
  assert.equal(await a.locator(file).textContent(),'');
  assert.equal(await a.isVisible(quick),false);
  assert.equal((await state(a)).attempt,undefined);
  await a.context().close();

  const b=await setup(doc,{member:false});
  assert.equal(await b.isVisible(quick),false);
  // 선택과목과 교시 구분을 확인할 수 없는 과거 자료에는 빠른 사용을 제안하지 않습니다.
  assert.deepEqual(await b.evaluate(async()=>{
    const {timedCourse,storedCourse}=await import('/js/lib/recent-paper.js');
    const {store}=await import('/js/core/store.js'), lib=await import('/js/lib/paper.js');
    const test=(key,title,choice,period)=>timedCourse({sys:'y27',key,title,choice,spec:{period}});
    const {rawRecordLedger}=await import('/js/lib/exam-record.js'), readLedger=()=>rawRecordLedger(store);
    const f=await lib.loadPaper(lib.TIMED_PAPER_SLOT), [old]=store.get('records',[]);
    store.set('records',[old,{...old}]);
    return [test('kor','국어','언어와 매체',1),test('math','수학','미적분',2),
      test('tam1','화학Ⅰ','화학Ⅰ',4),test('tam2','화학Ⅰ','화학Ⅰ',4),
      test('eng','영어',null,4),storedCourse(f,readLedger),
      storedCourse({...f,course:'y28/2/math//practice'},readLedger)];
  }),['y27/1/kor/언어와 매체/','y27/2/math/미적분/','y27/4/tam1/화학Ⅰ/','y27/4/tam2/화학Ⅰ/','','','']);
  await b.context().close();
  assert.deepEqual(errors,[]);
  assert.deepEqual(uploads,[]);
  console.log('통과 · 본인·교시·과목·배열 대조, 보관본 유지와 명시적 교체, 다른 탭 보호');
} finally {await browser.close();}
