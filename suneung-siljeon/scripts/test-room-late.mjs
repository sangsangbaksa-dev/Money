// Existing CC0 room and clock recordings: the clock must not wait for unrelated downloads,
// and the stereo room must recover when its second actual clip arrives.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try {
 const p=await browser.newPage({serviceWorkers:'block'}), errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{
   const files=new WeakMap(), buffers=new WeakMap(), native=globalThis.fetch;
   globalThis.fetch=async (...args)=>{
     const r=await native(...args), name=new URL(typeof args[0]==='string'?args[0]:args[0].url||String(args[0]),location.href).pathname;
     if(!/\/sounds\/(?:room[12]|clock1)\.mp3$/.test(name))return r;
     const read=r.arrayBuffer.bind(r);
     r.arrayBuffer=async()=>{const a=await read();files.set(a,name.split('/').at(-1));return a;};
     return r;
   };
   const decode=BaseAudioContext.prototype.decodeAudioData;
   BaseAudioContext.prototype.decodeAudioData=function(data,ok,no){
     const f=files.get(data),tag=b=>{if(f)buffers.set(b,f);return b;};
     return decode.call(this,data,ok?b=>ok(tag(b)):undefined,no).then(tag);
   };
   const start=AudioBufferSourceNode.prototype.start, stop=AudioBufferSourceNode.prototype.stop;
   globalThis.bedEvents=[];
   AudioBufferSourceNode.prototype.start=function(...args){
     const file=buffers.get(this.buffer);
     if(this.loop&&file)bedEvents.push({type:'start',file,time:performance.now()});
     return start.apply(this,args);
   };
   AudioBufferSourceNode.prototype.stop=function(...args){
     const file=buffers.get(this.buffer);
     if(this.loop&&file)bedEvents.push({type:'stop',file,time:performance.now()});
     return stop.apply(this,args);
   };
 });
 await p.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();
   if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><button id="go">start</button><button id="stop">stop</button>'});
   if(/\/sounds\/room2\.mp3$/.test(u.pathname))await new Promise(r=>setTimeout(r,2700));
   if(/\/sounds\/pencil1\.mp3$/.test(u.pathname))await new Promise(r=>setTimeout(r,3500));
   const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();
 });
 await p.goto('http://localhost/');
 await p.evaluate(async()=>{
   const m=await import('/js/lib/noise.js');
   document.querySelector('#go').onclick=()=>{globalThis.t0=performance.now();m.startNoise({hum:.5,clock:.5});};
   document.querySelector('#stop').onclick=()=>m.stopNoise();
 });
 await p.click('#go');
 await p.waitForTimeout(900);
 let ev=await p.evaluate(()=>bedEvents);
 assert.ok(ev.some(e=>e.file==='clock1.mp3'&&e.type==='start'),'시계가 느린 다른 녹음을 기다림');
 assert.ok(ev.some(e=>e.file==='room1.mp3'&&e.type==='start'),'먼저 도착한 공조음이 나오지 않음');
 assert.ok(!ev.some(e=>e.file==='room2.mp3'),'지연 시험 조건 미실행');
 await p.waitForTimeout(2300);
 ev=await p.evaluate(()=>bedEvents);
 assert.ok(ev.some(e=>e.file==='room2.mp3'&&e.type==='start'),'늦게 도착한 좌우 공조음 복구 누락');
 assert.equal(ev.filter(e=>e.file==='clock1.mp3'&&e.type==='start').length,1,'초침 중복');
 const active=()=>p.evaluate(()=>Object.fromEntries(['room1.mp3','room2.mp3','clock1.mp3'].map(f=>[f,bedEvents.filter(e=>e.file===f).reduce((n,e)=>n+(e.type==='start'?1:-1),0)])));
 assert.deepEqual(await active(),{'room1.mp3':1,'room2.mp3':1,'clock1.mp3':1});
 await p.click('#stop');await p.waitForTimeout(100);
 assert.deepEqual(await active(),{'room1.mp3':0,'room2.mp3':0,'clock1.mp3':0});
 await p.waitForTimeout(600);assert.deepEqual(await active(),{'room1.mp3':0,'room2.mp3':0,'clock1.mp3':0},'늦은 다운로드로 중지한 씬 재개');
 assert.deepEqual(errors,[]);
 console.log('ROOM LATE OK: independently start clock/room, restore stereo, stop exact');
}finally{await browser.close();}
