// 가상의 PCM 파형으로 실제 녹음 경로의 속도/음높이/잔향 없는 재생을 검사합니다. 원본 교육청 MP3는 사용하지 않습니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch();
try{
 for(const [seed0,ambient] of [[42,false],[451,false],[2028,true]]){
 const p=await browser.newPage({serviceWorkers:'block'});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html>'});const f=path.resolve(root,'.'+u.pathname);if(!f.startsWith(root)||!/\.(js|mp3)$/.test(u.pathname))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
 await p.goto('http://localhost/');
 const result=await p.evaluate(async({seed0,ambient})=>{
  const sr=16000,n=sr*4,amplitude=.99,bytes=new ArrayBuffer(44+n*2),d=new DataView(bytes),b=new Uint8Array(bytes);
  for(const [i,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])b.set([...t].map(c=>c.charCodeAt(0)),i);
  d.setUint32(4,bytes.byteLength-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,n*2,true);
  for(let i=0;i<n;i++){let v=Math.round(amplitude*32767*Math.sin(2*Math.PI*500*i/sr));d.setInt16(44+i*2,v,true);}
  await new Promise((ok,fail)=>{const req=indexedDB.open('suneung-siljeon-exam-audio',1);req.onupgradeneeded=()=>req.result.createObjectStore('clips');req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite');tx.objectStore('clips').put(bytes,5);tx.oncomplete=()=>{db.close();ok()};tx.onerror=()=>fail(tx.error);};req.onerror=()=>fail(req.error);});
  let ctx,sources=[];
  window.AudioContext=class extends OfflineAudioContext {constructor(){super(2,sr*8,sr);ctx=this;}resume(){return Promise.resolve();}createBufferSource(){const s=super.createBufferSource(),f=s.start.bind(s);s.start=(t,o,d)=>{sources.push({t,o,d});f(t,o,d)};return s;}};
  const A=await import('/js/lib/exam-audio.js'),R=await import('/js/lib/exam-recordings.js'),N=await import('/js/lib/noise.js');let seed=seed0;Math.random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;N.setMaster(.3);
  await R.prepareRecordings();A.setBroadcastLevel(100);if(ambient){N.startNoise({hum:1,clock:1,paper:1,pencil:1,cough:1,chair:1,steps:1});const deadline=performance.now()+2400;while(sources.length<2&&performance.now()<deadline)await new Promise(r=>setTimeout(r,20));if(sources.length<2)throw Error('가상 주변음 준비 실패');}const base=sources.length;
  const cue={id:'start',bell:'start',text:'가상 안내'},notices=[];
  const job=A.announce('kor',cue,{voice:'on',paper:1,onFallback:s=>notices.push(s)});
  let limit=performance.now()+5000;while(sources.length<base+23&&performance.now()<limit)await new Promise(r=>setTimeout(r,10));
  if(sources.length<base+23)throw Error('가상 원본 또는 책장 넘김 미재생');
  const rendered=await ctx.startRendering();await job;let peak=0;
  for(let ch=0;ch<2;ch++)for(const v of rendered.getChannelData(ch))peak=Math.max(peak,Math.abs(v));
  if(ambient)N.stopNoise();return {sources:sources.length-base,notices,peak};
 },{seed0,ambient});
 console.log('original mix',seed0,ambient,JSON.stringify(result));assert.ok(result.sources>=23);assert.deepEqual(result.notices,[]);assert.ok(result.peak<.99,JSON.stringify(result));assert.deepEqual(errors,[]);await p.close();
 }
}finally{await browser.close()}
