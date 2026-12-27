// Local synthetic PCM only; test actual fallback callbacks and accessible handoff status.
import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),b=await chromium.launch({args:['--mute-audio']});
const base=Date.parse('2026-12-27T08:40:00+09:00');
const wrapper="export * from './exam-audio.js?qa';import {announce as actual} from './exam-audio.js?qa';export const announce=(key,entry,opts={})=>actual(key,entry,{...opts,onFallback:(text,code)=>{window.qaFallbacks.push({key,id:entry.id,text,code,view:document.body.dataset.view});opts.onFallback?.(text,code);}});";
try{
for(const scenario of ['break','score','delayed','muted','next','cancel']){
 const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block',timezoneId:'Asia/Seoul'});
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/probe')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Local silent fixture</title>'});if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});if(u.pathname==='/js/lib/exam-audio.js'&&!u.search)return r.fulfill({contentType:'text/javascript',body:wrapper});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await c.addInitScript(({scenario})=>{window.qaFallbacks=[];window.qaStarts=[];window.endDecodeHeld=false;let release;const gate=new Promise(ok=>release=ok);window.releaseEnd=release;
 const dec=BaseAudioContext.prototype.decodeAudioData;BaseAudioContext.prototype.decodeAudioData=function(bytes,...args){if(['next','delayed','cancel'].includes(scenario)&&bytes.byteLength===4){endDecodeHeld=true;return gate.then(()=>dec.call(this,bytes,...args));}return dec.call(this,bytes,...args);};
 const start=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){qaStarts.push({duration:this.buffer.duration,view:document.body.dataset.view});return start.apply(this,args);};},{scenario});
 const p=await c.newPage();p.setDefaultTimeout(8000);await p.clock.install({time:new Date(base)});await p.goto('http://localhost/probe');
 await p.evaluate(async scenario=>{const {deviceDatabase}=await import('/js/lib/device-db.js'),name=await deviceDatabase('-exam-audio');const sr=8000,n=sr*4,bytes=new ArrayBuffer(44+n*2),d=new DataView(bytes),b=new Uint8Array(bytes);for(const [i,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])b.set([...t].map(c=>c.charCodeAt(0)),i);d.setUint32(4,bytes.byteLength-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,n*2,true);
 await new Promise((ok,fail)=>{const req=indexedDB.open(name,1);req.onupgradeneeded=()=>req.result.createObjectStore('clips');req.onerror=()=>fail(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite');const os=tx.objectStore('clips');os.put(bytes,5);if(['next','delayed','cancel'].includes(scenario))os.put(new Uint8Array([1,2,3,4]).buffer,7);tx.oncomplete=()=>{db.close();ok()};tx.onabort=()=>{db.close();fail(tx.error)}};});},scenario);
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
 await p.selectOption('[name=scope]',scenario==='score'?'one':'day');
 await p.selectOption(scenario==='score'?'[name=subject]':'[name=real]',scenario==='score'?'kor':'0');
 for(const [name,val] of Object.entries({omr:scenario==='break'?'digital':'paper',noise:'off',voice:'original',prep:'0'}))await p.selectOption('[name='+name+']',val);
 await p.click('#f [type=submit]');await p.waitForSelector('#remain');await p.waitForFunction(()=>qaStarts.some(x=>x.duration===4));const before=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0]),t0=before.t0;
 if(scenario==='break')await p.locator('#omr .b[data-q="1"][data-v="3"]').click();
 if(scenario==='muted')await p.click('#mute');
 await p.clock.fastForward(t0+80*60000-await p.evaluate(()=>Date.now())+250);await p.waitForSelector(scenario==='score'?'#grade-btn':'.breakv');
 if(scenario==='delayed'){await p.waitForFunction(()=>endDecodeHeld);await p.evaluate(()=>releaseEnd());}
 if(['break','score','delayed'].includes(scenario))await p.waitForFunction(()=>qaFallbacks.some(x=>x.id==='end'));
 if(scenario==='next'){await p.waitForFunction(()=>endDecodeHeld);await p.click('#skip');await p.waitForSelector('#remain');await p.evaluate(()=>releaseEnd());await p.waitForFunction(()=>qaFallbacks.some(x=>x.key==='math'));}
 if(scenario==='cancel'){await p.waitForFunction(()=>endDecodeHeld);await p.click('#stop');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#grade-btn');await p.evaluate(()=>releaseEnd());}
 await p.waitForTimeout(100);
 const result=await p.evaluate(()=>({view:document.body.dataset.view,visibleText:document.querySelector('#end-audio-notice:not([hidden])')?.textContent||document.querySelector('#exam-notice:not([hidden])')?.textContent||[...document.querySelectorAll('.toast')].map(x=>x.textContent).join(' | '),endStatus:document.querySelector('#end-audio-notice:not([hidden])')?.textContent||'',done:JSON.parse(localStorage.getItem('md.examRun')).run.done[0],calls:qaFallbacks,started:qaStarts,current:JSON.parse(localStorage.getItem('md.examRun')).run.queue[JSON.parse(localStorage.getItem('md.examRun')).run.i]?.key||null}));
 console.log(scenario,JSON.stringify({view:result.view,endStatus:result.endStatus,calls:result.calls,started:result.started,current:result.current}));
 if(['break','score','delayed'].includes(scenario)){
  assert.ok(result.calls.some(x=>x.id==='end'));assert.match(result.endStatus,/^종료령 · 국어 · .*화면(?: 안내|으로)/);
  assert.equal(await p.locator('#end-audio-notice').getAttribute('role'),'status');assert.equal(await p.locator('.toast').count(),0);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'종료령 안내 가로 넘침');
  assert.ok(await p.locator(scenario==='score'?'#grade-btn':'#br').isVisible(),'종료 안내로 기존 조작/시계 가려짐');
  assert.equal(result.done.recordId,before.recordId);assert.equal(result.done.t0,t0);
  if(scenario==='break'){assert.deepEqual(result.done.marks['1'],[3]);await p.click('#skip');await p.waitForSelector('#remain');assert.equal(await p.locator('#end-audio-notice').count(),0);}
 }
 if(scenario==='muted'){assert.ok(!result.calls.some(x=>x.id==='end'));assert.equal(result.endStatus,'');}
 if(scenario==='next'){assert.ok(!result.calls.some(x=>x.id==='end'));assert.equal(result.current,'math');assert.equal(result.endStatus,'');assert.equal(await p.locator('#end-audio-notice').count(),0);}
 if(scenario==='cancel'){assert.ok(!result.calls.some(x=>x.id==='end'));assert.equal(result.view,'score');assert.equal(result.endStatus,'');}
 await c.close();
}
 console.log('END AUDIO HANDOFF OK · immediate associated break/score, delayed local decode, mute, fast next and cancel, exact answer/time');
}finally{await b.close();}
