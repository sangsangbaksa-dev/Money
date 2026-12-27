// Fresh guest session with a real service worker and CC0 audio (no account or external data).
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fillCandidate} from './candidate-fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'), root=path.resolve(fileURLToPath(new URL('../public/',import.meta.url)));
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.mp3':'audio/mpeg','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json','.mjs':'application/javascript','.pdf':'application/pdf'};
const server=createServer(async(req,res)=>{try{
 const name=decodeURIComponent(new URL(req.url,'http://local').pathname),f=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!f.startsWith(root+path.sep))throw Error('outside');
 const body=name==='/js/config.js'?'export const CONFIG={};':await readFile(f);
 res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port+'/';
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const ctx=await browser.newContext({serviceWorkers:'allow',viewport:{width:390,height:844},reducedMotion:'reduce'});
 await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 await ctx.addInitScript(()=>{
   if(!sessionStorage.getItem('ready')){sessionStorage.setItem('ready','1');localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');}
   const files=new WeakMap(),buffers=new WeakMap(),native=globalThis.fetch;
   // Offline predecode uses a copied buffer; retain the fixture's source label.
   const slice=ArrayBuffer.prototype.slice;ArrayBuffer.prototype.slice=function(...args){const b=slice.apply(this,args),f=files.get(this);if(f)files.set(b,f);return b;};
   globalThis.fetch=async(...args)=>{
     const r=await native(...args),u=new URL(typeof args[0]==='string'?args[0]:args[0].url||String(args[0]),location.href);
     if(!/\/sounds\/(?:room[12]|clock1|page[1-4])\.mp3$/.test(u.pathname))return r;
     const read=r.arrayBuffer.bind(r);
     r.arrayBuffer=async()=>{const a=await read();files.set(a,u.pathname.split('/').at(-1));return a;};return r;
   };
   const decode=BaseAudioContext.prototype.decodeAudioData;
   BaseAudioContext.prototype.decodeAudioData=function(data,ok,no){
     const f=files.get(data),tag=b=>{if(f)buffers.set(b,f);return b;};return decode.call(this,data,ok?b=>ok(tag(b)):undefined,no).then(tag);
   };
   globalThis.audioStarts=[];
   const start=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(...args){const f=buffers.get(this.buffer);if(f)audioStarts.push({f,loop:this.loop,time:performance.now()});return start.apply(this,args);};
 });
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(25000);
 await p.goto(base+'#setup');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','normal');await p.selectOption('[name=prep]','0');
 await p.locator('#f [type=submit]').click();await p.waitForSelector('#omr');
 await p.waitForFunction(()=>['room1.mp3','room2.mp3','clock1.mp3'].every(f=>audioStarts.some(a=>a.loop&&a.f===f)));
 await p.waitForFunction(()=>audioStarts.some(a=>/^page/.test(a.f)));
 await fillCandidate(p);await p.locator('#omr .b[data-q="1"][data-v="3"]').click();
 const before=await p.evaluate(()=>{const q=JSON.parse(localStorage.getItem('md.examRun')).run.queue[0];return {id:q.recordId,t0:q.t0,marks:q.marks,name:q.name}});
 const cached=await p.evaluate(async()=>{const bucket=(await caches.keys()).find(k=>k.startsWith('suneung-siljeon-sounds'));return (await (await caches.open(bucket)).keys()).map(x=>new URL(x.url).pathname.split('/').at(-1))});
 assert.ok(['room1.mp3','room2.mp3','clock1.mp3','page1.mp3'].every(f=>cached.includes(f)),'실제 소리 SW 캐시 누락');
 await ctx.unrouteAll({behavior:'wait'});await ctx.setOffline(true);
 await p.reload();await p.waitForSelector('#omr');await p.locator('#nm').click(); // unlock browser sound, do not alter name
 await p.waitForFunction(()=>['room1.mp3','room2.mp3','clock1.mp3'].every(f=>audioStarts.some(a=>a.loop&&a.f===f)));
 const after=await p.evaluate(()=>{const q=JSON.parse(localStorage.getItem('md.examRun')).run.queue[0];return {id:q.recordId,t0:q.t0,marks:q.marks,name:q.name}});
 assert.deepEqual(after,before,'오프라인 재접속으로 답안 또는 시간 유실');
 assert.equal(await p.locator('#omr .b.on[data-q="1"]').getAttribute('data-v'),'3');
 assert.ok(!await p.evaluate(()=>audioStarts.some(a=>/^page/.test(a.f))),'이어보기에서 지난 본령의 시험지 소리가 다시 시작됨');
 await p.locator('#submit').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('#paste');
 await p.fill('#paste','3'+'1'.repeat(44));await p.click('#grade-btn');await p.waitForSelector('.scorebig');
 const rec=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')));assert.equal(rec.length,1);assert.equal(rec[0].right,1);assert.equal(rec[0].id,before.id);
 await p.reload();await p.locator('body[data-view="records"]').waitFor();assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).length),1);
 assert.deepEqual(errors,[]);console.log('OFFLINE AUDIO RESUME OK: actual cached clips, time/answers/identity retained, grade once');
}finally{await browser.close();server.close();}
