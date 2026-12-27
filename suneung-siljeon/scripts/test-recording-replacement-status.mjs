// Cross-tab replacement of a local corrupt placeholder with a generated silent PCM fixture.
// Never retrieve any recording or external content.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const context=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/probe')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Local non-audio fixture</title>'});if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
 const writer=await context.newPage(),player=await context.newPage(),errors=[];
 for(const p of [writer,player])p.on('pageerror',e=>errors.push(e.message));
 await writer.goto('http://localhost/probe');
 await writer.evaluate(async()=>{
   const {deviceDatabase}=await import('/js/lib/device-db.js'),name=await deviceDatabase('-exam-audio');
   window.channel=new BroadcastChannel('suneung-siljeon-exam-audio');
   window.write=async(healthy=false)=>{
     let bytes=new Uint8Array([1,2,3,4]).buffer;
     if(healthy){const sr=8000,n=sr*4;bytes=new ArrayBuffer(44+n*2);const d=new DataView(bytes),b=new Uint8Array(bytes);for(const [i,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])b.set([...t].map(c=>c.charCodeAt(0)),i);
     d.setUint32(4,bytes.byteLength-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,n*2,true);}
     await new Promise((ok,fail)=>{const req=indexedDB.open(name,1);req.onupgradeneeded=()=>req.result.createObjectStore('clips');req.onerror=()=>fail(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite');tx.objectStore('clips').put(bytes,5);tx.oncomplete=()=>{db.close();ok()};tx.onabort=()=>{db.close();fail(tx.error)};};});
     if(healthy)channel.postMessage('changed');
   };
   await write();
 });
 await player.addInitScript(()=>{const base=AudioContext.prototype.createBufferSource;window.emitted=[];AudioContext.prototype.createBufferSource=function(){const s=base.call(this),start=s.start.bind(s);s.start=(...args)=>{emitted.push(s.buffer.duration);return start(...args);};return s;};});
 await player.goto('http://localhost/#setup');await player.waitForSelector('#f');
 await player.selectOption('[name=scope]','one');await player.selectOption('[name=subject]','kor');await player.selectOption('[name=voice]','original');await player.selectOption('select.bc-cue','start');await player.selectOption('[name=noise]','off');
 await player.evaluate(async()=>{window.R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();window.statusCount=0;R.onRecordingsChange(k=>{if(k==='status')statusCount++;});});
 await player.click('.bc-play');const status=player.locator('.bc-track small');
 await player.waitForFunction(()=>/재생하지 못했습니다/.test(document.querySelector('.bc-track small').textContent));
 await player.waitForFunction(()=>document.querySelector('.bc-play').getAttribute('aria-pressed')==='false');
 assert.equal(await status.getAttribute('data-real'),'0');
 // An ordinary status read alone must not clear the observed failure.
 const before=await player.evaluate(()=>statusCount);await player.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await player.waitForFunction(n=>statusCount>n,before);
 assert.match(await status.innerText(),/재생하지 못했습니다/);
 const readAt=await player.evaluate(()=>statusCount);await writer.evaluate(()=>write(true));await player.waitForFunction(n=>statusCount>n,readAt);
 assert.equal(await player.evaluate(async()=>((await R.recordingBytes(R.recordingFor('kor','start'))).byteLength-44)/16000),4);
 await player.waitForTimeout(80);
 assert.match(await status.innerText(),/실제 녹음.*2021학년도/,'replacement must clear prior slot failure and prompt fresh playback');assert.equal(await status.getAttribute('data-real'),'1');
 await player.evaluate(()=>{emitted.length=0;});await player.click('.bc-play');await player.waitForFunction(()=>emitted.includes(4));assert.match(await status.innerText(),/실제 녹음/);await player.click('.bc-play');assert.deepEqual(errors,[]);
 console.log('RECORDING REPLACEMENT STATUS OK · genuine old failure retained on visibility refresh, cleared by same-slot replacement, actual silent 4s playback');
}finally{await browser.close();}
