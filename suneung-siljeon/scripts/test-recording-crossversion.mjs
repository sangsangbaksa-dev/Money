import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const ctx=await browser.newContext({serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/probe')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Local fixture</title>'});const f=path.resolve(root,'.'+u.pathname);if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
 const previous=await ctx.newPage(),current=await ctx.newPage();
 const errors=[];for(const p of [previous,current])p.on('pageerror',e=>errors.push(e.message));
 await previous.goto('http://localhost/probe');
 await previous.evaluate(async()=>{
   localStorage.setItem('markingday-exam-volume','33');localStorage.setItem('suneung-siljeon-exam-volume','40');
   // Emulate the old, already-open tab and existing device DB with non-audio fixture bytes.
   window.legacy=new BroadcastChannel('markingday-exam-audio');window.interim=new BroadcastChannel('suneung-siljeon-exam-audio');
   window.received=[];legacy.onmessage=e=>received.push(['legacy',e.data]);interim.onmessage=e=>received.push(['interim',e.data]);
   window.store=async change=>new Promise((ok,fail)=>{const req=indexedDB.open('markingday-exam-audio',1);req.onupgradeneeded=()=>req.result.createObjectStore('clips');req.onerror=()=>fail(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite');change(tx.objectStore('clips'));tx.oncomplete=()=>{db.close();ok();};tx.onabort=()=>{db.close();fail(tx.error);};};});
   await store(clips=>clips.put(new Uint8Array([1,2,3]).buffer,5));
 });
 await current.goto('http://localhost/probe');
 assert.deepEqual(await current.evaluate(async()=>{window.R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();return [R.installed(36921),R.preferOriginals(),R.broadcastLevel()];}),[true,true,40]);
 await previous.evaluate(async()=>{await store(clips=>clips.put(true,'practice'));localStorage.setItem('markingday-exam-volume','0');legacy.postMessage('changed');});
 await current.waitForFunction(()=>!R.preferOriginals()&&R.broadcastLevel()===0&&localStorage.getItem('suneung-siljeon-exam-volume')==='0');
 await current.evaluate(async()=>{await R.selectOriginals(true);R.adjustLevel(45);await R.saveLevel();});
 await previous.waitForFunction(()=>received.some(r=>r[0]==='legacy'&&r[1]==='changed')&&received.some(r=>r[0]==='interim'&&r[1]==='changed')&&localStorage.getItem('markingday-exam-volume')==='45');
 await previous.waitForTimeout(120);
 const state=await previous.evaluate(async()=>({signals:received.slice(),keys:await new Promise((ok,fail)=>{const req=indexedDB.open('markingday-exam-audio',1);req.onerror=()=>fail(req.error);req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips'),q=tx.objectStore('clips').getAllKeys();tx.oncomplete=()=>{db.close();ok(q.result);};};})}));
 assert.deepEqual(state.signals.sort(),[['interim','changed'],['legacy','changed']]);assert.deepEqual(state.keys,[5]);
 // Interim renamed tabs also stay compatible. A changed-key event is mirrored once, not looped.
 await previous.evaluate(()=>localStorage.setItem('suneung-siljeon-exam-volume','10'));
 await current.waitForFunction(()=>R.broadcastLevel()===10&&localStorage.getItem('markingday-exam-volume')==='10');
 assert.deepEqual(errors,[]);console.log('CROSS-VERSION RECORDINGS OK · shared legacy clips, two channel names, bidirectional volume, no echo');
}finally{await browser.close();}
