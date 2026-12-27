// Actual-time 2028 seven-subject physical OMR mock day, no accelerated clock and no personal data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(process.argv[2]||fileURLToPath(new URL('../../public/',import.meta.url))),{chromium}=createRequire(import.meta.url)('playwright');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.mp3':'audio/mpeg','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.mjs':'application/javascript','.pdf':'application/pdf','.webmanifest':'application/manifest+json'};
const server=createServer(async(req,res)=>{try{
 const name=decodeURIComponent(new URL(req.url,'http://local').pathname),f=path.resolve(root,'.'+(name==='/'?'/index.html':name));
 if(!f.startsWith(root+path.sep))throw Error('outside');
 const body=name==='/js/config.js'?'export const CONFIG={};':await readFile(f);res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port+'/',browser=await chromium.launch({args:['--mute-audio']});
const log=(event,details={})=>console.log(JSON.stringify({event,at:new Date().toISOString(),...details}));
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{log('stopped');await browser.close().catch(()=>{});server.close();process.exit(2);});
try{
 const ctx=await browser.newContext({timezoneId:'Asia/Seoul',serviceWorkers:'allow',viewport:{width:1280,height:900},screen:{width:1280,height:900},reducedMotion:'reduce'});
 const only=r=>r.request().url().startsWith(base)?r.continue():r.abort();
 await ctx.route('**/*',only);await ctx.addInitScript(()=>{if(!sessionStorage.getItem('mockReady')){sessionStorage.setItem('mockReady','1');localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');}});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(30000);
 await p.goto(base+'#setup');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await p.selectOption('[name=scope]','day5');await p.selectOption('[name=omr]','digital');await p.selectOption('[name=real]','custom');
 const expectAnchor=Math.ceil((Date.now()+90000)/60000)*60000;
 const custom=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(expectAnchor));
 await p.fill('[name=customStart]',custom);await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.selectOption('[name=prep]','0');
 await p.locator('#f [type=submit]').click();await p.waitForSelector('#omr .sheet.real',{state:'attached'});
 const read=()=>p.evaluate(()=>({draft:JSON.parse(localStorage.getItem('md.examRun')),view:document.body.dataset.view,phase:document.querySelector('#phase')?.textContent,remain:document.querySelector('#remain')?.textContent,breakRemain:document.querySelector('#br')?.textContent,locked:document.body.classList.contains('locked'),submitDisabled:document.querySelector('#submit')?.disabled,records:JSON.parse(localStorage.getItem('md.records')||'[]').length}));
 const state=await read(),anchor=state.draft.run.queue[0].at;
 assert.equal(anchor,expectAnchor);
 const expected=[['kor',0,80],['math',110,100],['eng',270,70],['hist',370,30],['tam1',415,40],['tam2',470,40],['lang2',535,30]];
 const targets=state.draft.run.queue.filter(q=>!q.brk);
 assert.equal(targets.length,7);
 const ids=Object.fromEntries(targets.map(q=>[q.key,q.recordId]));
 assert.equal(new Set(Object.values(ids)).size,7);
 for(const [i,[key,offset,dur]] of expected.entries()){assert.equal(targets[i].key,key);assert.equal(targets[i].at,anchor+offset*60000);assert.equal(targets[i].spec.min,dur);}
 assert.equal(state.submitDisabled,true);assert.equal(state.records,0);
 log('start real-day 2028',{root,custom,anchor:new Date(anchor).toISOString(),ends:new Date(anchor+565*60000).toISOString(),periods:expected,ids});
 const completed=new Set(),started=new Set(),breaks=new Set(),reloaded=new Set(),marked=new Map();let lastHeartbeat=-1,offline=false;
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 while(Date.now()<=anchor+565*60000+120000){
  const s=await read(),run=s.draft?.run,now=Date.now();
  assert.ok(run,'draft disappeared before scoring');
  assert.equal(s.records,0);assert.deepEqual(errors,[]);
  const first=run.queue.filter(q=>!q.brk);
  for(const [i,[key,offset,dur]] of expected.entries()){
    const q=first[i];assert.equal(q.recordId,ids[key]);assert.equal(q.at,anchor+offset*60000);
    if(q.t0!=null)assert.equal(q.t0,q.at);
    const done=run.done.find(d=>d.recordId===q.recordId);
    if(done&&!completed.has(key)){
      assert.equal(done.used,dur*60);assert.equal(done.endedAt,q.at+dur*60000);
      assert.equal(done.said.start,1);assert.deepEqual(done.marks,marked.get(key)?.marks);assert.deepEqual(done.idInk,marked.get(key)?.ink);assert.equal(done.said.w10,1);assert.equal(done.said.w5,1);assert.equal(done.said.end,1);
      if(key==='eng')assert.equal(done.said.lisEnd,1);
      completed.add(key);log('period complete',{key,used:done.used,flags:done.said,done:run.done.length});
    }
  }
  if(s.view==='score'){
    assert.equal(completed.size,7);assert.equal(run.i,run.queue.length);
    for(const [i,completedSubject] of run.done.entries()){
      await p.waitForSelector('#paste');
      const {q,short=[]}=completedSubject.spec;
      const key=Array.from({length:q},(_,n)=>short.includes(n+1)?'123':'1').join(' ');
      await p.fill('#paste',key);
      assert.match(await p.locator('#sum').textContent(),new RegExp('정답 '+q+'/'+q+'문항 입력'));
      await p.click('#grade-btn');await p.waitForSelector('.scorebig');
      const records=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]'));
      assert.equal(records.length,i+1);
      const record=records.find(x=>x.id===completedSubject.recordId);assert.ok(record);
      assert.equal(record.right,q);assert.equal(record.score,record.max);
      for(const f of ['name','hw','idText','idInk','idInkRecovery','school'])assert.equal(Object.hasOwn(record,f),false);
      log('synthetic grade saved once',{key:completedSubject.key,right:record.right,score:record.score,max:record.max});
      await p.click('#next');
    }
    await p.waitForFunction(()=>document.body.dataset.view==='records');
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),7);
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun'))),null);
    log('PASS',{actualElapsedSeconds:Math.round((Date.now()-anchor)/1000),periods:[...completed],breaks:[...breaks],offlineReloads:[...reloaded],records:7});break;
  }
  const q=run.queue[run.i];
  if(q?.brk){
    if(!breaks.has(run.i)){breaks.add(run.i);log('break',{index:run.i,label:q.brk,end:q.end,remain:s.breakRemain});}
    // First break: offline reload from the previously cached worker, then reconnect.
    if(breaks.size===1&&!reloaded.has('first-break')&&now+60_000<q.end){
      await ctx.unrouteAll({behavior:'wait'});await ctx.setOffline(true);
      await p.reload();await p.waitForSelector('.breakv');const after=await read();assert.equal(after.draft.run.i,run.i);assert.equal(after.draft.run.queue[run.i].end,q.end);assert.equal(after.draft.run.done[0].recordId,ids.kor);
      await ctx.setOffline(false);await ctx.route('**/*',only);reloaded.add('first-break');log('offline break reload preserved',{index:run.i,end:q.end});
    }
  }else if(q){
    if(now<q.t0){assert.equal(s.locked,true);assert.equal(s.submitDisabled,true);}
    else if(!started.has(q.key)){started.add(q.key);log('period started',{key:q.key,t0:q.t0,remain:s.remain});assert.equal(s.submitDisabled,false);
      await p.waitForSelector('#omr .sheet.real');
      await p.evaluate(({n,short})=>{
        for(const [i,d] of [...'12345618'].entries()){const el=document.querySelector('#wid'+i);el.value=d;el.dispatchEvent(new Event('input',{bubbles:true}));const b=document.querySelector(`#omr .b[data-q="id${i}"][data-v="${d}"]`);if(!b.classList.contains('on'))b.click();}
        const form=document.querySelector('#omr .b[data-q="form"][data-v="2"]');if(form&&!form.classList.contains('on'))form.click();
        for(let i=1;i<=n;i++){if(short.includes(i)){for(const [j,d] of [1,2,3].entries())document.querySelector(`#omr .b[data-q="${i}_${j}"][data-v="${d}"]`).click();}else document.querySelector(`#omr .b[data-q="${i}"][data-v="1"]`).click();}
      },{n:q.spec.q,short:q.spec.short||[]});
      if(await p.locator('#omr-pen').getAttribute('aria-pressed')!=='true')await p.locator('#omr-pen').click();
      for(const k of ['nm','hw']){const el=p.locator(`#omr [data-ink="${k}"] svg.ink-layer`);await el.scrollIntoViewIfNeeded();const r=await el.boundingBox();assert.ok(r?.width>0&&r.height>0);await p.mouse.move(r.x+r.width*.2,r.y+r.height*.35);await p.mouse.down();await p.mouse.move(r.x+r.width*.65,r.y+r.height*.7,{steps:5});await p.mouse.up();}
      const result=await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');const {candidateIssues}=await import('/js/exam/candidate.js');const sess=S.run.queue[S.run.i];return{marks:sess.marks,ink:sess.idInk,issues:candidateIssues(sess)};});assert.deepEqual(result.issues,[]);assert.ok(result.ink.nm.length&&result.ink.hw.length);marked.set(q.key,result);log('physical answers and candidate ink stored',{key:q.key,marks:Object.keys(result.marks).length});
}
    // During each actual subject, verify the draft periodically. One offline refresh during mathematics.
    if(q.key==='math'&&!reloaded.has('math')&&now>=q.t0+15*60000&&now<q.t0+25*60000){
      await ctx.unrouteAll({behavior:'wait'});await ctx.setOffline(true);await p.reload();await p.waitForSelector('#omr .sheet.real');
      const after=await read(),next=after.draft.run.queue[run.i];assert.equal(next.recordId,q.recordId);assert.equal(next.t0,q.t0);assert.deepEqual(next.marks,marked.get(q.key).marks);assert.deepEqual(next.idInk,marked.get(q.key).ink);
      await ctx.setOffline(false);await ctx.route('**/*',only);reloaded.add('math');log('offline math reload preserved',{key:q.key,t0:q.t0});
    }
    const minute=Math.floor((now-anchor)/60000);
    if(minute>=0&&minute%15===0&&minute!==lastHeartbeat){lastHeartbeat=minute;assert.ok(now-s.draft.at<=70000,'heartbeat stale');log('heartbeat',{minute,key:q.key,phase:s.phase,remain:s.remain,done:run.done.length});}
  }
  await sleep(15000);
 }
 assert.equal(completed.size,7,'full day did not finish');assert.equal(await p.evaluate(()=>document.body.dataset.view),'records');
}finally{await browser.close();server.close();}
