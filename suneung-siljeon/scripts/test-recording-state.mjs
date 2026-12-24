import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({serviceWorkers:'block'});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
 await p.evaluate(async()=>new Promise((ok,fail)=>{const req=indexedDB.open('suneung-siljeon-exam-audio',1);req.onupgradeneeded=()=>req.result.createObjectStore('clips');req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite');tx.objectStore('clips').put(new Uint8Array([1,2,3,4]).buffer,5);tx.oncomplete=()=>{db.close();ok()};tx.onerror=()=>fail(tx.error)};req.onerror=()=>fail(req.error)}));
 await p.reload();await p.waitForSelector('#f');
 await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();});
 // 압축 해제한 폴더로도 입실 안내 원본을 보완할 수 있음을 실제 설정에서 알립니다.
 assert.match(await p.textContent('#voice-hint'),/ZIP\/폴더/);
 await p.selectOption('select.bc-cue','in');
 await p.waitForFunction(()=>/원본 일부 없음.*ZIP\/폴더/.test(document.querySelector('.bc-track small').textContent));
 assert.equal(await p.locator('.bc-play').isDisabled(),true);
 await p.selectOption('[name=voice]','original');
 assert.match(await p.textContent('#voice-hint'),/ZIP 또는 녹음 폴더/);
 assert.match(await p.textContent('.bc-track small'),/교시 녹음 일부 없음.*ZIP 또는 폴더/);
 await p.selectOption('[name=voice]','on');await p.selectOption('select.bc-cue','w5');
 assert.match(await p.textContent('.bc-track small'),/이 안내의 원본 없음/);
 const r=await p.evaluate(async()=>{
  const R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();if(!R.installed(36921))throw Error('fixture failed');
  const transaction=IDBDatabase.prototype.transaction, oncomplete=Object.getOwnPropertyDescriptor(IDBTransaction.prototype,'oncomplete');
  let once=false,notify,release,started,held;const hold=()=>{once=false;started=new Promise(r=>notify=r);held=new Promise(r=>release=r);};hold();
  IDBDatabase.prototype.transaction=function(...args){const tx=transaction.apply(this,args);if(this.name==='suneung-siljeon-exam-audio'&&args[0]==='clips'&&args[1]!=='readwrite'&&!once){once=true;Object.defineProperty(tx,'oncomplete',{set(fn){oncomplete.set.call(tx,ev=>{notify();held.then(()=>fn.call(tx,ev));});}});}return tx;};
  const bc=new BroadcastChannel('suneung-siljeon-exam-audio');
  try{
   bc.postMessage('changed');await started;
   await R.forgetRecordings();const cleared=!R.installed(36921);
   release();await new Promise(r=>setTimeout(r,100));
   const result={cleared,installed:R.installed(36921),source:R.broadcastSource('kor',{id:'start',bell:'start'},'original'),bytes:await R.recordingBytes(R.recordingFor('kor','start'))};
   // 원본 사용 끄기 역시 갱신 전 읽기에서 되살아나면 안 됩니다.
   hold();bc.postMessage('changed');await started;
   await R.selectOriginals(false);result.disabled=!R.preferOriginals();
   release();await new Promise(r=>setTimeout(r,100));result.stillDisabled=!R.preferOriginals();
   await R.selectOriginals(true);result.enabled=R.preferOriginals();return result;
  } finally {release();bc.close();IDBDatabase.prototype.transaction=transaction;}
 });
 assert.deepEqual(r,{cleared:true,installed:false,source:'none',bytes:null,disabled:true,stillDisabled:true,enabled:true});
 // 대표 본령 두 파일이 없더라도 남아 있는 원본 예고와 입실 안내는 정상 상태로 찾습니다.
 await p.evaluate(async()=>new Promise((ok,fail)=>{const req=indexedDB.open('suneung-siljeon-exam-audio',1);req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite'),clips=tx.objectStore('clips');for(const n of [2,6,36])clips.put(new Uint8Array([1,2,3,4]).buffer,n);tx.oncomplete=()=>{db.close();ok()};tx.onerror=()=>fail(tx.error)};req.onerror=()=>fail(req.error)}));
 await p.reload();await p.waitForSelector('#f');await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();});
 const partial=await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');return {packs:[36921,36922].map(id=>[R.installed(id),R.archiveComplete(id)]),missing:R.originalAvailability('kor',{id:'start'}),cue:R.broadcastSource('kor',{id:'w10',bell:'warn'},'original'),lang:R.broadcastSource('lang2',{id:'w10',bell:'warn'},'original')};});
 assert.deepEqual(partial,{packs:[[true,false],[true,false]],missing:'incomplete',cue:'recording',lang:'recording'});
 await p.selectOption('[name=voice]','original');await p.selectOption('select.bc-cue','w10');
 await p.waitForFunction(()=>/실제 녹음/.test(document.querySelector('.bc-track small').textContent));
 assert.match(await p.textContent('.bc-pack summary'),/1~4교시 \(일부\).*5교시 \(일부\)/);
 await p.selectOption('[name=voice]','on');await p.selectOption('select.bc-cue','in');await p.click('.bc-play');
 await p.waitForFunction(()=>/재생하지 못했습니다/.test(document.querySelector('.bc-track small').textContent));
 assert.match(await p.textContent('.bc-track small'),/원본 녹음을 재생하지 못했습니다.*화면 안내/);
 await p.waitForFunction(()=>document.querySelector('.bc-play').getAttribute('aria-pressed')==='false');
 await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.forgetRecordings();});
 assert.deepEqual(await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');return [R.installed(36921),R.installed(36922)];}),[false,false]);
 assert.deepEqual(errors,[]);console.log('RECORDING STATE OK · 삭제/원본 사용 여부와 늦은 읽기 경쟁');
}finally{await browser.close();}
