// node suneung-siljeon/scripts/test-note-pages.mjs
// 합성 로그인·실전 PDF만 사용합니다. 실제 계정, 시험지, 네트워크 연결이 필요 없습니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {existsSync} from 'node:fs';
import {fillCandidate} from './candidate-fixture.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public',import.meta.url)), base='http://localhost';
const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
const errors=[],uploads=[],output=process.env.SUNEUNG_QA_OUTPUT;
const draft=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0]);
const slot=p=>p.evaluate(async()=>{
  const {loadPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
  return (await loadPaper(TIMED_PAPER_SLOT))?.review;
});
const read=p=>p.evaluate(async()=>{
  const {S}=await import('/js/core/state.js');
  return S.paperView?.visiblePage?.();
});
const tap=(p,v)=>p.tap('[data-pm="'+v+'"]');
const pane=(p,value)=>p.tap('.pvtoggle [data-pane='+value+']');
const canvas='.note-paper canvas', set='.note-paper [data-set-page]';
async function makePaper() {
  const src=await browser.newPage();
  await src.setContent('<meta charset="UTF-8"><style>body{font:24px sans-serif}article{break-before:page;padding:7% 4%}article:first-child{break-before:auto}h2{border-bottom:2px solid;padding-bottom:22px}</style>'+
    [1,2,3,4].map(page=>'<article><h2>국어 영역　연습 자료　'+page+'쪽</h2><p>제시문을 읽고 가장 적절한 설명을 고르시오.</p></article>').join(''));
  const buffer=await src.pdf({format:'A4'});
  await src.close();
  return {name:'PRIVATE-pages.pdf',mimeType:'application/pdf',buffer};
}
async function setup(doc,{keep=true,member=true,tape=false}={}) {
  const ctx=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width:375,height:720},isMobile:true,hasTouch:true});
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
      const cfg={sys:'y28',scope:'one',subject:'kor',omr:'digital',noise:'off',prep:'0',coach:'off',events:'off',voice:'off',fix:'free'};
      for(const [k,v] of Object.entries({cfg,mig:1,seenWelcome:true})) localStorage.setItem('md.'+k,JSON.stringify(v));
    }
  },member);
  const p=await ctx.newPage();
  await p.goto(base+'/?practice=kor&omr=pdf#setup');
  if (member) await p.waitForFunction(()=>localStorage.getItem('md.owner')===JSON.stringify('student-one'));
  await p.waitForLoadState('networkidle');
  if (tape) await p.selectOption('[name=fix]','tape',{force:true});
  await p.locator('#timed-paper input[type=file]').setInputFiles(doc);
  await p.locator('[data-pdf-file]').waitFor();
  await p.locator('[data-pdf-keep]').setChecked(keep);
  await p.tap('#f button[type=submit]');
  await p.waitForSelector('.paper-marks');
  await p.waitForFunction(async()=>(await import('/js/core/state.js')).S.paperView?.visiblePage()===1);
  await p.waitForTimeout(300); // 창 너비 변경이 끝난 뒤 시험지를 넘깁니다.
  return p;
}
async function pageAt(p,n,mixed=false) {
  await p.evaluate(({n,mixed})=>{
    const el=document.querySelector('#pv'), d=el.querySelector('.pp[data-p="'+(n-1)+'"]');
    const top=el.querySelector('.pvbar').getBoundingClientRect().bottom;
    const delta=mixed?(el.getBoundingClientRect().bottom-top)/2:30;
    el.scrollTop+=d.getBoundingClientRect().top-top+(mixed?-delta:delta);
  },{n,mixed});
  if (!mixed) await p.waitForFunction(async n=>(await import('/js/core/state.js')).S.paperView?.visiblePage()===n,n);
  assert.equal(await read(p),mixed?null:n);
}
async function grade(p) {
  await pane(p,'ans');
  await p.evaluate(()=>{
    for(let q=6;q<=45;q++)document.querySelector('#exam-sheet-scroll button.b[data-q="'+q+'"][data-v="1"]').click();
  });
  await fillCandidate(p);
  await p.tap('#submit');
  if (await p.locator('.dlg [data-a="1"]').count()) await p.tap('.dlg [data-a="1"]');
  await p.fill('#paste','22221'+'1'.repeat(40));
  await p.tap('#grade-btn');
  await p.tap('#tonotes');
  await p.locator('[data-note-paper]').first().waitFor();
}
const toggle=(p,q)=>p.locator('article.note[data-id$=":'+q+'"] [data-note-paper]').tap();
const displayed=(p,n)=>p.locator(canvas+'[aria-label="문제지 원본 '+n+'쪽"]').waitFor();
const turn=async(p,n,direction='next')=>{await p.tap('.note-paper [data-page-'+direction+']');await displayed(p,n);};
try {
  const doc=await makePaper();
  const p=await setup(doc);
  await pageAt(p,2);
  await tap(p,1);
  assert.deepEqual((await draft(p)).timedPdf.marked,{1:2});
  await pageAt(p,3,true);
  await tap(p,1);
  assert.deepEqual((await draft(p)).timedPdf.marked,{1:2});
  await pageAt(p,3);
  await tap(p,1);
  await tap(p,1);
  await tap(p,1);
  await pane(p,'ans');
  await p.locator('#exam-sheet-scroll button.b[data-q="3"][data-v="4"]').evaluate(el=>el.click());
  await pane(p,'paper');
  assert.deepEqual((await draft(p)).timedPdf.marked,{1:2,4:3,5:3});
  await p.reload();
  await p.waitForSelector('.paper-marks');
  assert.deepEqual((await draft(p)).timedPdf.marked,{1:2,4:3,5:3});
  // 저장 공간을 정리한 뒤 같은 원본을 다시 연결해도 이미 표시한 쪽은 유지합니다.
  await p.evaluate(async()=>{
    const {delPaper,TIMED_PAPER_SLOT}=await import('/js/lib/paper.js');
    await delPaper(TIMED_PAPER_SLOT);
  });
  await p.reload();
  await p.locator('.tp-reconnect').waitFor({state:'attached'});
  await pane(p,'paper');
  await p.locator('.tp-reconnect input').setInputFiles(doc);
  await p.waitForSelector('.paper-marks');
  await p.waitForFunction(async()=>!!await (await import('/js/lib/timed-paper.js')).recentPdf());
  assert.deepEqual((await draft(p)).timedPdf.marked,{1:2,4:3,5:3});
  await grade(p);
  assert.deepEqual((await slot(p)).marked,{1:2,4:3});
  await toggle(p,1);
  await displayed(p,2);
  assert.match(await p.locator('.np-place').innerText(),/마킹할 때 보던 쪽/);
  if (output) await p.locator('article.note').first().screenshot({path:path.join(output,'marked.png')});
  await turn(p,3);
  await p.tap(set);
  await p.waitForFunction(()=>document.querySelector('.np-place')?.innerText.includes('직접 지정'));
  assert.deepEqual((await slot(p)).manual,{1:3});
  assert.equal(await p.evaluate(async()=>{
    const {store}=await import('/js/core/store.js');
    const data=JSON.stringify(store.snapshot(k=>!/(Run|Draft)$/.test(k)));
    return /PRIVATE-pages|wb-[a-f0-9]{48}|timedPdf|marked|manual/.test(data);
  }),false);

  // 같은 원본의 문제집에 위치가 있더라도 학생이 지정한 쪽이 먼저입니다.
  await p.evaluate(async()=>{
    const {newQuestion}=await import('/js/lib/workbook.js'), {store}=await import('/js/core/store.js');
    const {TIMED_PAPER_SLOT,loadPaper}=await import('/js/lib/paper.js');
    const rec=await loadPaper(TIMED_PAPER_SLOT);
    store.set('workbook',[[1,'국어',2],[4,'국어 영역',2],[4,'통합사회',4],[3,'통합과학',4]].map(([n,subject,page],i)=>({
      ...newQuestion({prompt:n+'번 연습',answer:'2'},{id:'location'+i,subject,day:'2026-11-01'}),
      paper:{n,page,pages:rec.pages,title:'연습',id:rec.mockId}
    })));
  });
  await p.reload();
  await p.locator('[data-note-paper]').first().waitFor();
  await toggle(p,1); await displayed(p,3);
  assert.match(await p.locator('.np-place').innerText(),/직접 지정/);
  await toggle(p,4); await displayed(p,2);
  assert.match(await p.locator('.np-place').innerText(),/내 문제집/);
  // 다른 과목의 같은 번호만 남았을 때는 국어 응시 중 마킹한 쪽을 사용한다.
  await p.evaluate(async()=>{
    const {store}=await import('/js/core/store.js');
    store.set('workbook',store.get('workbook',[]).filter(q=>q.subject!=='국어 영역'));
  });
  await toggle(p,4); await toggle(p,4); await displayed(p,3);
  assert.match(await p.locator('.np-place').innerText(),/마킹할 때/);
  await toggle(p,3); await displayed(p,1);
  assert.match(await p.locator('.np-place').innerText(),/찾아보세요/);
  await toggle(p,2); await displayed(p,1);
  // 쪽을 넘기는 동안 렌더링되지 않은 위치는 클릭해도 저장하지 않습니다.
  assert.ok(await p.evaluate(()=>{
    document.querySelector('.note-paper [data-page-next]').click();
    document.querySelector('.note-paper [data-set-page]').click();
    return !!document.querySelector('.note-paper .wp-scroll[aria-busy=true]');
  }));
  await displayed(p,2);
  assert.deepEqual((await slot(p)).manual,{1:3});
  if (output) await p.locator('article.note[data-id$=":2"]').screenshot({path:path.join(output,'choose.png')});
  await p.tap(set);
  await p.waitForFunction(()=>document.querySelector('.np-place')?.innerText.includes('직접 지정'));
  assert.deepEqual((await slot(p)).manual,{1:3,2:2});
  await toggle(p,1); await displayed(p,3);
  // 다른 탭이 먼저 바꾼 위치를 오래된 화면으로 덮어쓰지 않습니다.
  const other=await p.context().newPage();
  await other.goto(base+'/#notes');
  await other.locator('[data-note-paper]').first().waitFor();
  await toggle(other,1); await displayed(other,3);
  await turn(other,4);
  await other.tap(set);
  await other.waitForFunction(()=>document.querySelector('.np-place')?.innerText.includes('직접 지정한 쪽 · 4쪽'));
  await other.close();
  await turn(p,2,'prev');
  await p.tap(set);
  await p.waitForFunction(()=>document.querySelector('.np-place')?.innerText.includes('바뀌었습니다'));
  assert.deepEqual((await slot(p)).manual,{1:4,2:2});
  await toggle(p,1); await toggle(p,1); await displayed(p,4);
  await turn(p,3,'prev');
  await p.tap('.note-paper [data-page-home]'); await displayed(p,4);

  // 원본이 새 응시로 바뀐 경우와 로그인 계정이 바뀐 경우를 분리합니다.
  await turn(p,3,'prev');
  await p.evaluate(async()=>{
    const lib=await import('/js/lib/paper.js'), rec=await lib.loadPaper(lib.TIMED_PAPER_SLOT);
    window.before=rec;
    await lib.savePaper(lib.TIMED_PAPER_SLOT,{...rec,attempt:'next',review:undefined});
  });
  await p.tap(set);
  await p.waitForFunction(()=>document.querySelector('.np-place')?.innerText.includes('바뀌었습니다'));
  assert.equal(await slot(p),undefined);
  await p.evaluate(async()=>{
    const lib=await import('/js/lib/paper.js');
    await lib.savePaper(lib.TIMED_PAPER_SLOT,window.before);
    window.oldButton=document.querySelector('.note-paper [data-set-page]');
    window.switchStudent();
  });
  await p.waitForFunction(()=>localStorage.getItem('md.owner')===JSON.stringify('student-two'));
  await p.evaluate(()=>window.oldButton.click());
  assert.equal(await p.locator('.note-paper').count(),0);
  assert.equal(await slot(p),undefined);
  await p.context().close();
  for (const options of [{keep:false},{member:false}]) {
    const q=await setup(doc,options);
    await pageAt(q,2);
    await tap(q,1);
    assert.equal((await draft(q)).timedPdf.marked,undefined);
    await q.context().close();
  }
  const q=await setup(doc,{tape:true});
  await pageAt(q,2);
  await tap(q,1);
  await q.selectOption('.pm-number select','1');
  await tap(q,3);
  const changing=await draft(q);
  assert.ok(changing.tapes?.[1]);
  assert.equal(changing.timedPdf.marked?.[1],undefined);
  await q.selectOption('.pm-number select','2');
  await q.evaluate(()=>{dispatchEvent(new Event('resize'));document.querySelector('[data-pm="1"]').click();});
  assert.equal((await draft(q)).timedPdf.marked?.[2],undefined);
  await q.selectOption('.pm-number select','3');
  await q.evaluate(async()=>{
    const {S}=await import('/js/core/state.js');
    S.paperView.visiblePage=()=>{throw Error('테스트용 표시 오류');};
    document.querySelector('[data-pm="5"]').click();
  });
  const lost=await draft(q);
  assert.deepEqual(lost.marks[3],[5]);
  assert.equal(lost.timedPdf.marked?.[3],undefined);
  await q.context().close();
  assert.deepEqual(errors,[]);
  assert.deepEqual(uploads,[]);
  console.log('통과 · 한 쪽만 기록, 답안 수정·복구·오답 필터, 명시한 위치 우선, 기기 보관·계정·동시 수정 분리');
} finally {await browser.close();}
