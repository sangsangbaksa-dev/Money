// Local silent PCM fixtures only; emulate existing device storage changing in a second tab.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/probe')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Silent local audio tests</title>'});const f=path.resolve(root,'.'+u.pathname);if(!f.startsWith(root)||!u.pathname.endsWith('.js'))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
 const writer=await context.newPage(),player=await context.newPage(),errors=[];
 for(const p of [writer,player])p.on('pageerror',e=>errors.push(e.message));
 await writer.goto('http://localhost/probe');
 await writer.evaluate(async()=>{
   const {deviceDatabase}=await import('/js/lib/device-db.js'),name=await deviceDatabase('-exam-audio');
   window.change=new BroadcastChannel('suneung-siljeon-exam-audio');
   window.write=async(seconds,announce=true)=>{
     const sr=8000,n=sr*seconds,bytes=new ArrayBuffer(44+n*2),d=new DataView(bytes),b=new Uint8Array(bytes);
     for(const [i,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])b.set([...t].map(c=>c.charCodeAt(0)),i);
     d.setUint32(4,bytes.byteLength-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,n*2,true);
     await new Promise((ok,fail)=>{const req=indexedDB.open(name,1);req.onupgradeneeded=()=>req.result.createObjectStore('clips');req.onerror=()=>fail(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite');tx.objectStore('clips').put(bytes,5);tx.oncomplete=()=>{db.close();ok()};tx.onabort=()=>{db.close();fail(tx.error)};};});
     if(announce)change.postMessage('changed');
   };
   await write(4,false);
 });
 await player.goto('http://localhost/probe');
 await player.evaluate(async()=>{
   const Native=AudioContext;window.played=[];window.decoded=[];window.status=0;window.hold=false;window.releaseDecode=null;
   window.AudioContext=class extends Native{
     decodeAudioData(bytes){const p=super.decodeAudioData(bytes);return p.then(buffer=>{decoded.push(buffer.duration);return hold?new Promise(ok=>{releaseDecode=()=>ok(buffer)}):buffer;});}
     createBufferSource(){const source=super.createBufferSource(),start=source.start.bind(source);source.start=(...args)=>{played.push(source.buffer.duration);return start(...args);};return source;}
   };
   window.A=await import('/js/lib/exam-audio.js');window.R=await import('/js/lib/exam-recordings.js');
   R.onRecordingsChange(k=>{if(k==='status')status++;});await R.prepareRecordings();
   window.cue={id:'start',bell:'start',text:'가상 무음 검증'};
   window.go=()=>{window.job=A.announce('kor',cue,{voice:'original',onFallback:(msg)=>{window.fallback=msg;}});};
 });
 await player.evaluate(()=>go());await player.waitForFunction(()=>played.length===1);assert.deepEqual(await player.evaluate(()=>played),[4]);
 await player.evaluate(()=>A.silence());
 const before=await player.evaluate(()=>status);
 await writer.evaluate(()=>write(6));await player.waitForFunction(n=>status>n,before);
 assert.equal(await player.evaluate(async()=>{const bytes=await R.recordingBytes(R.recordingFor('kor','start'));return (bytes.byteLength-44)/16000;}),6,'same-key replacement reached local store');
 await player.evaluate(()=>go());await player.waitForFunction(()=>played.length===2);
 assert.deepEqual(await player.evaluate(()=>played),[4,6],'second playback must use replaced bytes, not cached 4-second buffer');
 await player.evaluate(()=>A.silence());
 // A replacement during an already-started decode must never emit the older buffer.
 await player.evaluate(()=>{A.dropAudioCache();hold=true;go();});await player.waitForFunction(()=>typeof releaseDecode==='function');
 const at=await player.evaluate(()=>status);
 await writer.evaluate(()=>write(7));await player.waitForFunction(n=>status>n,at);
 await player.evaluate(async()=>{hold=false;releaseDecode();await job;});
 assert.deepEqual(await player.evaluate(()=>played),[4,6],'invalidated in-flight buffer must not start');
 await player.evaluate(()=>go());await player.waitForFunction(()=>played.length===3);
 assert.deepEqual(await player.evaluate(()=>played),[4,6,7]);
 await player.evaluate(()=>A.silence());
 assert.deepEqual(errors,[]);
 console.log('RECORDING REPLACEMENT CACHE OK · actual Chromium decoded 4→6→7 seconds, same-slot update, in-flight stale buffer suppressed');
}finally{await browser.close()}
