// Real elapsed-time, disposable guest exam. No Date.now override, no user data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(process.argv[2] ?? fileURLToPath(new URL('../../public/',import.meta.url)));
const {chromium}=createRequire(import.meta.url)('playwright');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.mp3':'audio/mpeg','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json','.mjs':'application/javascript','.pdf':'application/pdf'};
const server=createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://local').pathname),f=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!f.startsWith(root+path.sep))throw Error('outside');const body=name==='/js/config.js'?'export const CONFIG={};':await readFile(f);res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);}catch{res.writeHead(404);res.end();}});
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
  globalThis.audioStarts=[];const start=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){const f=buffers.get(this.buffer);if(f)audioStarts.push({f,loop:this.loop,time:performance.now()});return start.apply(this,args);};
 });
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(25000);
 await p.goto(base+'#setup');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);assert.equal(await p.inputValue('[name=omr]'),'paper');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=voice]','bell');await p.selectOption('[name=noise]','normal');await p.selectOption('[name=prep]','0');
 await p.locator('#f [type=submit]').tap();await p.waitForSelector('.watch-only');assert.equal(await p.locator('#omr').count(),0);
 const read=()=>p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('md.examRun')),q=d?.run?.queue[0];return {id:q?.recordId,t0:q?.t0,savedAt:d?.at,draftWrites:globalThis.draftWrites,said:q?.said||{},used:q?.used,remaining:document.querySelector('#remain')?.textContent??null,view:document.body.dataset.view,loops:audioStarts.filter(x=>x.loop).map(x=>x.f),starts:audioStarts.length,records:JSON.parse(localStorage.getItem('md.records')||'[]').length};});
 const first=await read();assert.ok(first.id&&first.t0);const t0=first.t0;
 await p.waitForFunction(()=>['room1.mp3','room2.mp3','clock1.mp3'].every(f=>audioStarts.some(a=>a.loop&&a.f===f)));
 log('start',{durationMinutes:80,root,initial:await read(),expectedFinish:new Date(t0+4800000).toISOString()});
 const waitUntil=async seconds=>{while(Date.now()<t0+seconds*1000)await new Promise(r=>setTimeout(r,Math.min(1000,t0+seconds*1000-Date.now())));};
 const check=async(label)=>{const s=await read();const elapsed=Math.round((Date.now()-t0)/1000),since=elapsed>=1800?elapsed-1800:elapsed;assert.ok(Date.now()-s.savedAt<=70000,label+' heartbeat stale');assert.ok(s.draftWrites<=Math.ceil(since/60)+12,label+' excessive draft writes '+s.draftWrites);assert.equal(s.id,first.id);assert.equal(s.t0,t0);assert.equal(s.records,0);assert.deepEqual(errors,[]);if(s.remaining){const [m,ss]=s.remaining.split(':').map(Number);const expected=Math.max(0,Math.ceil((t0+4800000-Date.now())/1000));assert.ok(Math.abs(m*60+ss-expected)<=3,`${label} unexpected ${s.remaining} expected ${expected}`);}log(label,{elapsedSeconds:Math.round((Date.now()-t0)/1000),...s});};
 for(const min of [5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,79]){
  await waitUntil(min*60+1);
  if(min===20){await ctx.unrouteAll({behavior:'wait'});await ctx.setOffline(true);log('offline');}
  if(min===30){await p.reload();await p.waitForSelector('.watch-only');assert.equal(await p.locator('#omr').count(),0);await p.locator('.ana').tap();await p.waitForFunction(()=>['room1.mp3','room2.mp3','clock1.mp3'].every(f=>audioStarts.some(a=>a.loop&&a.f===f)));assert.ok(!await p.evaluate(()=>audioStarts.some(a=>/^page/.test(a.f))));log('offline-reloaded');}
  if(min===40){await ctx.setOffline(false);await ctx.route('**/*',local);log('online');}
  await check('minute-'+min);if(min===70||min===75){const s=await read();assert.ok(s.said[min===70?'w10':'w5']);}
 }
 await waitUntil(80*60+1);await p.waitForSelector('#grade-later');const done=await read();assert.equal(done.t0,t0);assert.equal(done.id,first.id);assert.equal(done.used,4800);assert.equal(done.records,0);assert.ok(done.said.end);assert.deepEqual(errors,[]);await p.locator('#grade-skip').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForFunction(()=>document.body.dataset.view==='home');assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);log('PASS',{actualElapsedSeconds:Math.round((Date.now()-t0)/1000),duration:4800,scoreRecords:0,checked:['real time','offline 20-40m','offline refresh 30m','audio loops','warning flags','no bogus score','heartbeat freshness <=70s','low idle localStorage writes']});
}finally{await browser.close();server.close();}
