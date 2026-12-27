// Real elapsed-time, disposable guest exam. No Date.now override, no user data.
import assert from 'node:assert/strict';
import { waitForWaitingWorker } from '../wait-sw.mjs';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(process.argv[2] ?? fileURLToPath(new URL('../../public/',import.meta.url)));
const {chromium}=createRequire(import.meta.url)('playwright');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.mp3':'audio/mpeg','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json','.mjs':'application/javascript','.pdf':'application/pdf'};
let release='old';
const server=createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local').pathname),f=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!f.startsWith(root+path.sep))throw Error('outside');let body=name==='/js/config.js'?'export const CONFIG={};':await readFile(f);if(name==='/sw.js')body=body.toString().replace(/suneung-siljeon-v\d+/, 'suneung-siljeon-english-real-'+release);if(name==='/'||name==='/index.html')body=body.toString().replace('<head>','<head><meta name="fixture-release" content="'+release+'">');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch({args:['--mute-audio']});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{console.log(JSON.stringify({event:'stopped',at:new Date().toISOString()}));await browser.close().catch(()=>{});server.close();process.exit(2);});
const log=(event,details={})=>console.log(JSON.stringify({event,at:new Date().toISOString(),...details}));
try{
 const ctx=await browser.newContext({serviceWorkers:'allow',viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 const local=r=>r.request().url().startsWith(base)?r.continue():r.abort();await ctx.route('**/*',local);
 await ctx.addInitScript(()=>{if(!sessionStorage.getItem('ready')){sessionStorage.setItem('ready','1');localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');}
  const originalSet=Storage.prototype.setItem;globalThis.draftWrites=0;Storage.prototype.setItem=function(k,v){if(this===localStorage&&k==='md.examRun')draftWrites++;return originalSet.call(this,k,v);};
  const files=new WeakMap(),buffers=new WeakMap(),native=globalThis.fetch;
  const slice=ArrayBuffer.prototype.slice;ArrayBuffer.prototype.slice=function(...args){const b=slice.apply(this,args),f=files.get(this);if(f)files.set(b,f);return b;};
  globalThis.fetch=async(...args)=>{const r=await native(...args),u=new URL(typeof args[0]==='string'?args[0]:args[0].url||String(args[0]),location.href);if(!/\/sounds\/(?:room[12]|clock1|page[1-4])\.mp3$/.test(u.pathname))return r;const read=r.arrayBuffer.bind(r);r.arrayBuffer=async()=>{const a=await read();files.set(a,u.pathname.split('/').at(-1));return a;};return r;};
  const decode=BaseAudioContext.prototype.decodeAudioData;BaseAudioContext.prototype.decodeAudioData=function(data,ok,no){const f=files.get(data),tag=b=>{if(f)buffers.set(b,f);return b;};return decode.call(this,data,ok?b=>ok(tag(b)):undefined,no).then(tag);};
  globalThis.audioStarts=[];globalThis.totalStarts=0;const start=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){totalStarts++;const f=buffers.get(this.buffer);if(f)audioStarts.push({f,loop:this.loop,time:performance.now()});return start.apply(this,args);};
 });
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(25000);
 await p.goto(base+'#setup');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);assert.equal(await p.inputValue('[name=omr]'),'paper');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','eng');await p.selectOption('[name=voice]','bell');await p.selectOption('[name=noise]','normal');await p.selectOption('[name=prep]','0');
 await p.locator('#f [type=submit]').tap();await p.waitForSelector('.watch-only');assert.equal(await p.locator('#omr').count(),0);
 const read=()=>p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('md.examRun')),q=d?.run?.queue[0];return {id:q?.recordId,t0:q?.t0,savedAt:d?.at,draftWrites:globalThis.draftWrites,said:q?.said||{},used:q?.used,remaining:document.querySelector('#remain')?.textContent??null,view:document.body.dataset.view,loops:audioStarts.filter(x=>x.loop).map(x=>x.f),starts:audioStarts.length,totalStarts:globalThis.totalStarts,listening:!document.querySelector('#lchip')?.hidden,records:JSON.parse(localStorage.getItem('md.records')||'[]').length};});
 const first=await read();assert.ok(first.id&&first.t0);const t0=first.t0;
 assert.equal((await read()).totalStarts,0,'no audio buffer starts before listening');
 log('start English listening',{durationMinutes:70,root,initial:await read(),expectedFinish:new Date(t0+4200000).toISOString()});
 const waitUntil=async seconds=>{while(Date.now()<t0+seconds*1000)await new Promise(r=>setTimeout(r,Math.min(1000,t0+seconds*1000-Date.now())));};
 for(const min of [5,10,15,20,24]){
   await waitUntil(min*60+1);
   if(min===10){await ctx.unrouteAll({behavior:'wait'});await ctx.setOffline(true);log('offline');}
   if(min===15){await p.reload();await p.waitForSelector('.watch-only');log('offline-reloaded');}
   if(min===20){await ctx.setOffline(false);await ctx.route('**/*',local);log('online');}
   const s=await read();assert.equal(s.id,first.id);assert.equal(s.t0,t0);assert.equal(s.records,0);assert.equal(s.listening,true);assert.equal(s.starts,0);assert.equal(s.totalStarts,0);assert.equal(s.said.lis,1);assert.deepEqual(errors,[]);
   log('quiet-minute-'+min,s);
 }
 await waitUntil(1500);
 await p.waitForFunction(()=>document.getElementById('lchip').hidden,{},{timeout:10000});
 const transition=await read();assert.equal(transition.said.lisEnd,1);assert.equal(transition.id,first.id);assert.ok(transition.savedAt>=t0+1500000);log('listening transition saved immediately',transition);
 await p.waitForFunction(()=>['room1.mp3','room2.mp3','clock1.mp3'].every(f=>audioStarts.some(a=>a.loop&&a.f===f)));
 log('background resumed',await read());
 for(const min of [30,35,40,45,50,55,60,65]){
   await waitUntil(min*60+1);
   if(min===40){release='new';await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});await waitForWaitingWorker(p, 120000);log('update waiting during exam',{worker:await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return {waiting:r.waiting?.state,active:r.active?.state}})});}
   if(min===45){await ctx.unrouteAll({behavior:'wait'});await ctx.setOffline(true);await p.reload();await p.waitForSelector('.watch-only');log('offline-reloaded while update waits');}
   if(min===50){await ctx.setOffline(false);await ctx.route('**/*',local);log('online second time');}
   const s=await read();assert.equal(s.id,first.id);assert.equal(s.t0,t0);assert.equal(s.records,0);assert.equal(s.said.lisEnd,1);assert.equal(s.listening,false);assert.ok(s.savedAt>=Date.now()-70000);assert.deepEqual(errors,[]);
   assert.equal(await p.locator('meta[name=fixture-release]').getAttribute('content'),'old');
   if(min>=40)assert.ok(await p.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting));
   if(min===60||min===65)assert.equal(s.said[min===60?'w10':'w5'],1);
   log('minute-'+min,s);
 }
 await waitUntil(4200);await p.waitForSelector('#paste');
 const finished=await p.evaluate(()=>{const r=JSON.parse(localStorage.getItem('md.examRun')).run;return {i:r.i,done:r.done.map(q=>({id:q.recordId,t0:q.t0,used:q.used,said:q.said})),records:JSON.parse(localStorage.getItem('md.records')||'[]').length};});
 assert.equal(finished.done[0].id,first.id);assert.equal(finished.done[0].t0,t0);assert.equal(finished.done[0].used,4200);assert.equal(finished.done[0].said.end,1);assert.equal(finished.records,0);
 assert.ok(await p.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting));assert.equal(await p.locator('meta[name=fixture-release]').getAttribute('content'),'old');
 log('natural finish and update still waiting',finished);
 await p.locator('#grade-skip').tap();await p.locator('.dlg [data-a="1"]').tap();
 await p.waitForFunction(()=>document.querySelector('meta[name=fixture-release]')?.content==='new',{},{timeout:25000});
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun'))),null);assert.deepEqual(errors,[]);
 log('PASS',{elapsedSeconds:Math.round((Date.now()-t0)/1000),quiet25Min:true,backgroundResumed:true,scoreRecords:0,naturalFinish:true,updateInstalledAfterSkip:true,externalListeningAudioNotPlayed:true});
}finally{await browser.close();server.close();}
