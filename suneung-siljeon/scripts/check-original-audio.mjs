import { waitForResolved } from './wait-resolved.mjs';
// 선택 검사: 교육청에서 사용자가 받은 원본 ZIP 경로만 인자로 넘깁니다.
// 원본 파일을 자동으로 내려받거나 저장소에 넣지 않습니다. 임시 브라우저에서만 읽습니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { stat, readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { inflateRawSync } from 'node:zlib';
import { createServer } from 'node:http';
import path from 'node:path';
const files=process.argv.slice(2);
if(!files.length||files.length>2){console.error('사용법: node scripts/check-original-audio.mjs <교육청 원본 ZIP> [두번째 ZIP]');process.exit(2);}
const sizes=await Promise.all(files.map(async f=>(await stat(f)).size));
const ids=new Set(sizes.map(s=>s===20707007?36921:s===3248894?36922:0));
assert.ok(!ids.has(0)&&ids.size===files.length,'원본 교시별 ZIP을 하나씩 선택하세요.');
const {chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch({args:['--mute-audio','--disable-background-networking']});
try{
 const context=await browser.newContext({serviceWorkers:'block'}), p=await context.newPage();
 await context.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();
  if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<input id="f" type="file" multiple>'});
  if(!/^\/(?:js\/lib\/[a-z-]+\.js|sounds\/[a-z0-9/_-]+\.mp3)$/.test(u.pathname))return r.abort();
  return r.fulfill({path:fileURLToPath(new URL('../public'+u.pathname,import.meta.url))});
 });
 await p.goto('http://localhost/');await p.setInputFiles('#f',files);
 const peer=await p.context().newPage();await peer.goto('http://localhost/');
 await peer.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js'); await R.prepareRecordings();});
 const result=await p.evaluate(async()=>{
  const R=await import('/js/lib/exam-recordings.js'), B=await import('/js/lib/broadcast.js');
  const selected=[...document.querySelector('#f').files];let changes=0;
  const other=R.ARCHIVES.find(a=>a.size!==selected[0].size);let atomic=false;
  try{await R.importRecordings([selected[0],new File([new Uint8Array(other.size)],'bad.zip')]);}catch{atomic=true;}
  if(!atomic||R.ARCHIVES.some(a=>R.installed(a.id)))throw Error('잘못된 ZIP 묶음의 일부만 저장됨');
  const unsub=R.onRecordingsChange(kind=>{if(kind==='recordings')changes++;});
  const count=await R.importRecordings(selected);if(changes!==1)throw Error('현재 탭 변경 알림 실패');unsub();
  for(const bad of [[selected[0],selected[0]],[new File([new Uint8Array(selected[0].size)],'bad.zip')]]){
   let rejected=false;try{await R.importRecordings(bad);}catch{rejected=true;}if(!rejected)throw Error('잘못된 ZIP 허용');
  }
  const ctx=new OfflineAudioContext(1,24000,24000),checked=[];
  for(const key of ['kor','math','eng','hist','tam1','tam2','lang2'])for(const entry of B.scriptFor(key)){
   const track=R.recordingFor(key,entry.id);if(!R.hasRecording(track))continue;
   const raw=await R.recordingBytes(track),buf=await ctx.decodeAudioData(raw.slice(0));
   const offset=({pre:.52,ready:.57,start:.62,end:.72})[entry.id]||.4;
   const end=Math.min(track.until||buf.duration,buf.duration);
   if(end-offset<.1||track.next&&track.next[1]>buf.duration||track.bellEnd&&track.bellEnd>buf.duration)throw Error('재생 구간 확인 실패 '+key+'.'+entry.id);
   let peak=0;for(let ch=0;ch<buf.numberOfChannels;ch++)for(const v of buf.getChannelData(ch))peak=Math.max(peak,Math.abs(v));
   if(!(peak>.01&&Number.isFinite(peak)))throw Error('녹음 무음 '+key+'.'+entry.id);
   checked.push({key,id:entry.id,n:track.n,seconds:Math.round(buf.duration*100)/100,peak:Math.round(peak*1000)/1000});
  }
  return {count,installed:R.ARCHIVES.filter(a=>R.installed(a.id)).map(a=>a.id),checked};
 });
 assert.equal(result.count,(ids.has(36921)?30:0)+(ids.has(36922)?6:0));
 assert.deepEqual(result.installed,[...ids].sort((a,b)=>a-b));
 assert.equal(new Set(result.checked.map(x=>x.n)).size,result.count); // 두 선택과목에서 준비령을 공유
 await waitForResolved(peer, async ids=>{const R=await import('/js/lib/exam-recordings.js');return ids.every(id=>R.installed(id));},result.installed);
 console.log('ORIGINAL AUDIO DECODE OK',JSON.stringify(result));
 // 페이지 재로드 후에도 실제 녹음으로 재생되는지, 최대 음량에서 책장 소리와 함께 합성한 결과를 검증합니다.
 const scenarios=[...(ids.has(36921)?['kor','math','hist','tam1','tam2'].map(key=>({key,id:'start',voice:'on',paper:1})):[]),...(ids.has(36922)?[{key:'lang2',id:'start',voice:'on',paper:1}]:[])];
 scenarios.push({key:ids.has(36921)?'kor':'lang2',id:'start',voice:'on',paper:1,ambient:true},{key:ids.has(36921)?'kor':'lang2',id:'start',voice:'original',paper:0,exact:true});
 if(ids.has(36921))scenarios.push({key:'math',id:'pre',voice:'on',paper:0},{key:'eng',id:'pre',voice:'on',paper:0},{key:'kor',id:'start',voice:'bell',paper:1});
 for(const scene of scenarios){
  await p.goto('http://localhost/');
  const mix=await p.evaluate(async({key,id,voice,paper,ambient,exact})=>{
   const sr=24000;let ctx,sources=[],seed=451;
   Math.random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
   window.AudioContext=class extends OfflineAudioContext{
    constructor(){super(2,sr*(id==='pre'?45:20),sr);ctx=this;}
    resume(){return Promise.resolve();}
    createBufferSource(){const s=super.createBufferSource(),start=s.start.bind(s);s.start=(t,o,d)=>{sources.push({t:t||0,o:o||0,d:d||0,duration:s.buffer?.duration||0});start(t,o,d);};return s;}
   };
   const R=await import('/js/lib/exam-recordings.js'), N=await import('/js/lib/noise.js'), A=await import('/js/lib/exam-audio.js'), B=await import('/js/lib/broadcast.js');
   await R.prepareRecordings();N.setMaster(.3);A.setBroadcastLevel(100);
   if(ambient){N.startNoise({hum:1,clock:1,paper:1,pencil:1,cough:1,chair:1,steps:1});const until=performance.now()+2400;while(sources.length<2&&performance.now()<until)await new Promise(r=>setTimeout(r,20));if(sources.length<2)throw Error('주변음 준비 실패');}
   const cue=B.scriptFor(key).find(x=>x.id===id),track=R.recordingFor(key,id),offset=id==='start'?.62:.52;
   if(R.broadcastSource(key,cue,voice)!=='recording')throw Error('원본 재생 설정 유지 실패');
   const reference=exact?await ctx.decodeAudioData((await R.recordingBytes(track)).slice(0)):null;
   const job=A.announce(key,cue,{voice,paper});
   const deadline=performance.now()+3000;
   const ready=()=>sources.some(s=>s.o===offset&&s.d>3)&&(!paper||sources.filter(s=>s.d===0&&s.t>0&&s.t<3).length>=22)&&(!track.next||voice==='bell'||sources.some(s=>s.o===track.next[0]&&s.d>10));
   while(!ready()&&performance.now()<deadline)await new Promise(r=>setTimeout(r,20));
   const orig=sources.find(s=>s.o===offset&&s.d>3);if(!ready())throw Error('원본·책장·추가 안내 준비 누락 '+JSON.stringify(sources));
   if(voice==='bell'&&Math.abs(orig.d-(track.bellEnd-offset))>.01)throw Error('타종 구간 길이 오류');
   const add=track.next&&sources.find(s=>s.o===track.next[0]);if(add&&Math.abs(add.d-(track.next[1]-track.next[0]))>.01)throw Error('이어지는 안내 구간 길이 오류');
   const rendered=await ctx.startRendering();await job;if(ambient)N.stopNoise();
   let peak=0,rms=0;for(let ch=0;ch<2;ch++)for(const v of rendered.getChannelData(ch)){peak=Math.max(peak,Math.abs(v));rms+=v*v;}
   let waveformError; if(reference){const x=reference.getChannelData(0),y=rendered.getChannelData(0),start=Math.round(orig.o*sr),end=Math.floor((orig.d-.08)*sr);let sum=0,n=0;for(let i=Math.ceil(.08*sr);i<end;i++){const v=y[i]-x[start+i]*.86;sum+=v*v;n++;}waveformError=Math.sqrt(sum/n);if(!(waveformError<.001))throw Error('원본 파형 변형 '+waveformError);}
   return {sources:sources.length,originalSeconds:orig.d,...(add?{followSeconds:add.d}:{}),peak,rms:Math.sqrt(rms/(rendered.length*2)),...(reference?{waveformError}: {})};
  },scene);
  assert.ok(mix.peak>.03&&mix.peak<.99&&mix.rms>.002,JSON.stringify(mix));console.log('ORIGINAL MIX OK',scene,mix);
 }
 const cleared=await p.evaluate(async key=>{
  const R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();await R.selectOriginals(false);
  const B=await import('/js/lib/broadcast.js');const cue=B.scriptFor(key).find(x=>x.id==='start');
  if(R.broadcastSource(key,cue)!=='practice')return false;
  await R.selectOriginals(true);await R.forgetRecordings();return !R.ARCHIVES.some(a=>R.installed(a.id));
 },ids.has(36921)?'kor':'lang2');
 assert.ok(cleared);
 await waitForResolved(peer, async()=>{const R=await import('/js/lib/exam-recordings.js');return !R.ARCHIVES.some(a=>R.installed(a.id));});
 console.log('원본 삭제·연습 방송 전환·다른 탭 동기화·잘못된 ZIP 거부 OK');
 await context.close();await checkActualApp(browser);
}finally{await browser.close();}

// 실제 모바일 시험 설정 화면과 서비스 워커도 같은 원본 ZIP 경로로 확인합니다.
async function checkActualApp(browser){
 const root=path.resolve(fileURLToPath(new URL('../public/',import.meta.url)));
 const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.mp3':'audio/mpeg','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.json':'application/json','.pdf':'application/pdf','.webmanifest':'application/manifest+json'};
 const srv=createServer(async(req,res)=>{try{
  const name=decodeURIComponent(new URL(req.url,'http://local').pathname),f=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!f.startsWith(root+path.sep))throw Error('outside');
  let b=await readFile(f);if(name==='/js/config.js')b=b.toString().replace(/(SUPABASE_(?:URL|ANON_KEY):\s*)'[^']*'/g,"$1''");
  res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(b);
 }catch{res.writeHead(404);res.end();}});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${srv.address().port}/`;
 const ctx=await browser.newContext({serviceWorkers:'allow',viewport:{width:390,height:844},reducedMotion:'reduce'});
 try{
  await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await ctx.addInitScript(()=>{if(!sessionStorage.getItem('ready')){sessionStorage.setItem('ready','1');localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');}});
  const p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(base+'#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');
  await p.selectOption('[name=subject]',ids.has(36921)?'kor':'lang2');
  await p.selectOption('[name=voice]','on');await p.locator('.bc-pack summary').click();
  await p.locator('[data-broadcast-zip]').setInputFiles(files);
  await p.waitForFunction(()=>document.querySelector('.bc-pack small').textContent.includes('저장했습니다'));
  const have=await p.locator('.bc-pack summary').textContent();for(const id of ids)assert.ok(have.includes(id===36921?'1~4교시':'5교시'));
  await p.locator('.bc-cue').selectOption('start');await p.waitForFunction(()=>document.querySelector('.bc-track small').dataset.real==='1');
  await p.locator('.bc-level-btn').click();await p.locator('.bc-level input').press('End');
  await p.waitForFunction(()=>document.querySelector('.bc-level input').value==='100');
  await p.waitForFunction(()=>navigator.serviceWorker.controller,null,{timeout:30000});
  await ctx.unrouteAll({behavior:'wait'});await ctx.setOffline(true);await p.reload();await p.waitForSelector('#f');
  await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]',ids.has(36921)?'kor':'lang2');await p.selectOption('[name=voice]','on');
  await p.locator('.bc-cue').selectOption('start');await p.waitForFunction(()=>document.querySelector('.bc-track small').dataset.real==='1');
  assert.equal(await p.locator('.bc-level input').inputValue(),'100');
  await p.locator('.bc-play').click();await waitForResolved(p, async()=>{const A=await import('/js/lib/exam-audio.js');return (A.announcementTime()?.elapsed||0)>.1;});
  assert.equal(await p.locator('.bc-track small').getAttribute('data-real'),'1');
  await p.locator('.bc-play').click();assert.equal(await p.locator('.bc-play').getAttribute('aria-pressed'),'false');
  await p.locator('.bc-pack summary').click();await p.locator('.bc-clear').click();await p.locator('.dlg [data-a="1"]').click();
  await p.waitForFunction(()=>document.querySelector('.bc-pack small').textContent.includes('삭제했습니다'));
  await p.locator('[data-broadcast-zip]').setInputFiles(files);
  await p.waitForFunction(()=>document.querySelector('.bc-pack small').textContent.includes('저장했습니다'));
  await p.waitForFunction(()=>document.querySelector('.bc-track small').dataset.real==='1');
  // 사용자가 압축을 풀어 둔 폴더를 선택하는 경우도 같은 원본인지 확인합니다.
  const temp=await mkdtemp(path.join(tmpdir(),'recording-fixture-'));
  try {
   await p.locator('.bc-clear').click();await p.locator('.dlg [data-a="1"]').click();
   await p.waitForFunction(()=>document.querySelector('.bc-pack small').textContent.includes('삭제했습니다'));
   for(let idx=0;idx<files.length;idx++){
    const dir=path.join(temp,'archive-'+idx);await mkdir(dir);
    const z=await readFile(files[idx]);
    for(let j=0;z.readUInt32LE(j)===0x04034b50;){
     const len=z.readUInt32LE(j+18),nameLen=z.readUInt16LE(j+26),extra=z.readUInt16LE(j+28),begin=j+30+nameLen+extra;
     const track=z.subarray(j+30,j+33).toString('ascii');
     await writeFile(path.join(dir,track+'.mp3'),inflateRawSync(z.subarray(begin,begin+len)));j=begin+len;
    }
    await p.locator('[data-broadcast-folder]').setInputFiles(dir);
    await p.waitForFunction(()=>document.querySelector('.bc-pack small').textContent.includes('원본 MP3를 저장했습니다'));
   }
   for(const a of ids)assert.ok((await p.locator('.bc-pack summary').textContent()).includes(a===36921?'1~4교시':'5교시'));
   await p.waitForFunction(()=>document.querySelector('.bc-track small').dataset.real==='1');
   const broken=path.join(temp,'invalid');await mkdir(broken);await writeFile(path.join(broken,'005.mp3'),Buffer.alloc(124032));
   await p.locator('[data-broadcast-folder]').setInputFiles(broken);
   await p.waitForFunction(()=>document.querySelector('.bc-pack small').textContent.includes('원본과 다른 MP3'));
   assert.equal(await p.locator('.bc-track small').getAttribute('data-real'),'1');
   console.log('ORIGINAL FOLDER OK · extracted original clips imported offline, invalid file rejected without changing existing audio');
  }finally{await rm(temp,{recursive:true,force:true});}
  assert.deepEqual(errs,[]);console.log('실제 모바일 화면 ZIP 가져오기·음량 저장·오프라인 미리듣기·삭제·재가져오기 OK');
 }finally{await ctx.close();srv.close();}
}
