// Fixture WAV silence only: local recording presence changes actual exam source, not just its label.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/probe')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Local fixture</title>'});if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/probe');
 const seed=async keys=>p.evaluate(async keys=>{
   const {deviceDatabase}=await import('/js/lib/device-db.js'),name=await deviceDatabase('-exam-audio');
   const sr=8000,n=sr*4,bytes=new ArrayBuffer(44+n*2),d=new DataView(bytes),b=new Uint8Array(bytes);
   for(const [i,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])b.set([...t].map(c=>c.charCodeAt(0)),i);
   d.setUint32(4,bytes.byteLength-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,n*2,true);
   await new Promise((ok,fail)=>{const req=indexedDB.open(name,1);req.onupgradeneeded=()=>req.result.createObjectStore('clips');req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite'),clips=tx.objectStore('clips');for(const n of keys)clips.put(bytes,n);tx.oncomplete=()=>{db.close();ok()};tx.onabort=()=>{db.close();fail(tx.error)};};req.onerror=()=>fail(req.error);});
 },keys);
 const setup=async()=>{await p.goto('http://localhost/#setup');await p.reload();await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','kor');await p.selectOption('[name=voice]','on');await p.selectOption('[name=noise]','off');await p.selectOption('[name=prep]','0');await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();});};
 const readiness=p.locator('#exam-audio-readiness'),count=p.locator('#original-count'),preview=p.locator('.bc-track small');
 await seed([2]); // ancillary recording only (entry); both start and end absent
 await setup();await p.waitForFunction(()=>document.querySelector('#original-count').textContent.includes('0/2'));
 await p.selectOption('select.bc-cue','start');
 const source=async(key,id,voice='on')=>p.evaluate(async ({key,id,voice})=>{const R=await import('/js/lib/exam-recordings.js'),B=await import('/js/lib/broadcast.js');return R.broadcastSource(key,B.scriptFor(key,'y28').find(e=>e.id===id),voice);},{key,id,voice});
 assert.equal(await source('kor','start'),'bell');assert.match(await preview.innerText(),/원본 일부 없음.*연습 타종/);
 console.log('ancillary only:',await count.innerText(),await readiness.innerText(),await preview.innerText());
 assert.match(await readiness.innerText(),/원본 일부 없음.*연습 타종.*화면 안내/,'부분 설치 교시를 합성 방송으로 잘못 설명');
 // A real preview of the absent core cue produces only its practice chime.
 await p.evaluate(()=>{const start=AudioBufferSourceNode.prototype.start;window.previewBuffers=[];AudioBufferSourceNode.prototype.start=function(...args){previewBuffers.push(this.buffer.duration);return start.apply(this,args);};});
 await p.click('.bc-play');await p.waitForFunction(()=>previewBuffers.length>0);
 assert.match(await preview.innerText(),/연습 타종으로 안내/);
 assert.equal(await p.evaluate(()=>previewBuffers.length),1);
 await p.click('.bc-play');
 // The first actual exam cue confirms the same fallback, not a synthesized sentence.
 await p.evaluate(()=>{previewBuffers.length=0;});await p.click('#f [type=submit]');await p.waitForSelector('#omr');
 await p.waitForFunction(()=>document.querySelector('#exam-notice')?.textContent.includes('연습 타종으로 안내'));
 assert.match(await p.locator('#banner').innerText(),/본령입니다/);await p.waitForFunction(()=>previewBuffers.length>0);assert.equal(await p.evaluate(()=>previewBuffers.length),1);
 await p.click('#stop');await p.click('.dlg [data-a="1"]');await p.waitForSelector('body[data-view="home"]');
 await seed([5]);await setup();await p.waitForFunction(()=>document.querySelector('#original-count').textContent.includes('1/2'));
 assert.equal(await source('kor','start'),'recording');assert.equal(await source('kor','end'),'bell');
 assert.match(await readiness.innerText(),/원본 일부 없음.*연습 타종.*화면 안내/);
 await p.selectOption('[name=scope]','day');await p.waitForFunction(()=>document.querySelector('#original-count').textContent.includes('1/11'));
 assert.match(await readiness.innerText(),/원본 일부 없음.*타종.*화면 안내.*미설치 교시.*연습 방송/);
 await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','math');
 assert.equal(await source('math','start'),'practice');assert.equal(await readiness.innerText(),'연습용 방송으로 진행합니다');
 await p.selectOption('[name=subject]','kor');await p.selectOption('[name=voice]','original');assert.match(await readiness.innerText(),/화면 안내/);
 await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.selectOriginals(false);});
 await p.selectOption('[name=voice]','on');assert.match(await count.innerText(),/1\/2/);assert.match(await readiness.innerText(),/원본 사용 꺼짐.*연습 방송/);assert.equal(await source('kor','start'),'practice');
 assert.deepEqual(errors,[]);console.log('AUDIO READINESS SOURCES OK · partial and whole-subject missing, actual preview chime, mixed day, disabled files retained');
}finally{await browser.close();}
