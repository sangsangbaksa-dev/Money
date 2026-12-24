// 가상의 PCM 파형으로 실제 녹음 경로의 속도/음높이/잔향 없는 재생을 검사합니다. 원본 교육청 MP3는 사용하지 않습니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch();
try{
 const p=await browser.newPage({serviceWorkers:'block'});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html>'});const f=path.resolve(root,'.'+u.pathname);if(!f.startsWith(root)||!u.pathname.endsWith('.js'))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
 await p.goto('http://localhost/');
 const result=await p.evaluate(async()=>{
  const sr=16000,n=sr*4,amplitude=.4,bytes=new ArrayBuffer(44+n*2),d=new DataView(bytes),b=new Uint8Array(bytes);
  for(const [i,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])b.set([...t].map(c=>c.charCodeAt(0)),i);
  d.setUint32(4,bytes.byteLength-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,n*2,true);
  for(let i=0;i<n;i++){let v=0;if(i>=sr&&i<sr*1.1||i>=sr*2&&i<sr*2.1)v=Math.round(amplitude*32767*Math.sin(2*Math.PI*500*i/sr));d.setInt16(44+i*2,v,true);}
  await new Promise((ok,fail)=>{const req=indexedDB.open('suneung-siljeon-exam-audio',1);req.onupgradeneeded=()=>req.result.createObjectStore('clips');req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite');tx.objectStore('clips').put(bytes,5);tx.oncomplete=()=>{db.close();ok()};tx.onerror=()=>fail(tx.error);};req.onerror=()=>fail(req.error);});
  let ctx,sources=[];
  window.AudioContext=class extends OfflineAudioContext {constructor(){super(1,sr*5,sr);ctx=this;}resume(){return Promise.resolve();}createBufferSource(){const s=super.createBufferSource(),f=s.start.bind(s);s.start=(t,o,d)=>{sources.push({t,o,d});f(t,o,d)};return s;}};
  const A=await import('/js/lib/exam-audio.js'),R=await import('/js/lib/exam-recordings.js');
  await R.prepareRecordings();A.setBroadcastLevel(100);
  const cue={id:'start',bell:'start',text:'가상 안내'},notices=[];
  const job=A.announce('kor',cue,{voice:'original',paper:0,onFallback:s=>notices.push(s)});
  let limit=performance.now()+2500;while(!sources.length&&performance.now()<limit)await new Promise(r=>setTimeout(r,10));
  if(!sources.length)throw Error('가상 원본 미재생');
  const rendered=await ctx.startRendering();await job;const data=rendered.getChannelData(0);
  let cross=0,ss=0,oo=0,tail=0,peak=0;
  for(let i=0;i<data.length;i++){const expectedIndex=i+Math.round(.62*sr),inside=(expectedIndex>=sr&&expectedIndex<sr*1.1||expectedIndex>=sr*2&&expectedIndex<sr*2.1);if(inside){const expected=d.getInt16(44+expectedIndex*2,true)/32768;cross+=expected*data[i];ss+=expected*expected;oo+=data[i]*data[i];peak=Math.max(peak,Math.abs(data[i]));}else tail=Math.max(tail,Math.abs(data[i]));}
  return {sources,notices,correlation:cross/Math.sqrt(ss*oo),gain:cross/ss,tail,peak};
 });
 console.log('original waveform',JSON.stringify(result));assert.equal(result.sources.length,1);assert.equal(result.sources[0].o,.62);assert.deepEqual(result.notices,[]);assert.ok(result.correlation>.9999&&Math.abs(result.gain-.86)<.002&&result.tail<.0005,JSON.stringify(result));assert.deepEqual(errors,[]);
}finally{await browser.close()}
