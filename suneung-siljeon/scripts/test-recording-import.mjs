import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({args:['--mute-audio']});
try {
  const p=await browser.newPage({serviceWorkers:'block'}), errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
  await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
  // Even with no files, cues absent in the supported source should not prompt an impossible import.
  await p.selectOption('[name=voice]','original');
  await p.selectOption('.bc-cue','w5');
  assert.match(await p.textContent('.bc-track small'),/이 안내의 원본 없음/);
  // These buffers are non-audio fixtures. Only this test digest maps marked sizes to the known hash.
  // The app must still reject an unrelated or modified MP3 and keep previously stored tracks.
  const before=await p.evaluate(async()=>{
    const R=await import('/js/lib/exam-recordings.js'),{RECORDING_FINGERPRINTS:F}=await import('/js/lib/recording-fingerprints.js');
    await R.prepareRecordings();
    const digest=crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest=async(alg,data)=>{
      const b=new Uint8Array(data),row=F.find(x=>x[2]===b.length&&x[1]===b[0]);
      return row?Uint8Array.from(row[3].match(/../g).map(h=>parseInt(h,16))).buffer:digest(alg,data);
    };
    window.fixture=(n,bad=false)=>{const row=F.find(x=>x[1]===n), bytes=new Uint8Array(row[2]);bytes[0]=bad?0:n;return new File([bytes],'선택한-녹음.mp3',{type:'audio/mpeg'});};
    try{const count=await R.importRecordingFiles([fixture(22),fixture(24)]);return {count,installed:R.installed(36921),complete:R.archiveComplete(36921),start:R.hasRecording(R.recordingFor('hist','start')),kor:R.hasRecording(R.recordingFor('kor','start'))};}catch(e){return {error:e.message};}
  });
  assert.deepEqual(before,{count:2,installed:true,complete:false,start:true,kor:false});
  // 개인용 탐구 편집본은 2028 일반 재생에만 사용합니다.
  assert.deepEqual(await p.evaluate(async () => {
    const R = await import('/js/lib/exam-recordings.js');
    await R.importRecordingFiles([fixture(103), fixture(104)]);
    const entry = { id: 'start', bell: 'start', integrated: true };
    return [R.broadcastSource('tam1', entry), R.broadcastSource('tam1', entry, 'original'),
      R.broadcastSource('tam1', { ...entry, integrated: false }), R.broadcastSource('tam2', entry),
      R.playbackTrack('tam2', { id: 'w10', integrated: true })?.n];
  }), ['recording', 'none', 'practice', 'practice', 104]);
  // A history-only original must not suppress the usual practice broadcast in math.
  const subjectModes=await p.evaluate(async()=>{
    const R=await import('/js/lib/exam-recordings.js'),start={id:'start',bell:'start'},pre={id:'pre',bell:'pre'};
    await R.prepareRecordings();
    return {mathDefault:R.broadcastSource('math',start,'on'),mathOriginal:R.broadcastSource('math',start,'original'),
      mathStatus:R.originalAvailability('math',start),histDefault:R.broadcastSource('hist',start,'on'),
      histMissing:R.broadcastSource('hist',pre,'on'),histOnlyMissing:R.broadcastSource('hist',pre,'original'),
      histStatus:R.originalAvailability('hist',pre)};
  });
  assert.deepEqual(subjectModes,{mathDefault:'practice',mathOriginal:'none',mathStatus:'archive',histDefault:'recording',histMissing:'bell',histOnlyMissing:'none',histStatus:'incomplete'});

  assert.match(await p.textContent('.bc-coverage [data-key=hist]'),/2\/6/);
  assert.match(await p.textContent('.bc-coverage [data-key=kor]'),/0\/6/);
  // Individual file input accepts additional verified originals; partial selection preserves prior tracks.
  const payload=await p.evaluate(async()=>{const f=fixture(35);return {size:f.size};});
  const bytes=Buffer.alloc(payload.size);bytes[0]=35;
  await p.locator('[data-broadcast-mp3]').setInputFiles({name:'5교시 본령.mp3',mimeType:'audio/mpeg',buffer:bytes});
  await p.waitForFunction(()=>/1개.*저장/.test(document.querySelector('.bc-pack > small').textContent));
  const after=await p.evaluate(async()=>{
    const R=await import('/js/lib/exam-recordings.js');
    const reject=await R.importRecordingFiles([fixture(6),fixture(7,true)]).then(()=>false,()=>true);
    return {reject,hist:R.hasRecording(R.recordingFor('hist','start')),lang:R.hasRecording(R.recordingFor('lang2','start')),uncommitted:R.hasRecording(R.recordingFor('kor','w10')),packs:[R.archiveComplete(36921),R.archiveComplete(36922)]};
  });
  assert.deepEqual(after,{reject:true,hist:true,lang:true,uncommitted:false,packs:[false,false]});
  assert.match(await p.textContent('.bc-pack summary'),/1~4교시 \(일부\).*5교시 \(일부\)/);
  assert.match(await p.textContent('.bc-coverage [data-key=lang2]'),/1\/6/);
  // A folder can contain genuine tracks alongside unrelated MP3s. Do not silently store either until the user confirms.
  const mixedSize=await p.evaluate(()=>fixture(6).size),good=Buffer.alloc(mixedSize);good[0]=6;
  const mixed=[{name:'2차-검증.mp3',mimeType:'audio/mpeg',buffer:good},{name:'다른-파일.mp3',mimeType:'audio/mpeg',buffer:Buffer.from([8,7,6])}];
  await p.locator('[data-broadcast-mp3]').setInputFiles(mixed);
  await p.waitForFunction(()=>document.querySelector('.dlg')||document.querySelector('.bc-pack > small').textContent.includes('다른 MP3'));
  assert.equal(await p.locator('.dlg').count(),1,'혼합 폴더에 검증된 원본만 저장할 수 있는 확인 선택이 없음');
  assert.match(await p.locator('.dlg').innerText(),/1개.*1개/s);
  await p.locator('.dlg [data-a="0"]').click();
  await p.waitForFunction(()=>/취소.*기존/.test(document.querySelector('.bc-pack > small').textContent));
  assert.equal(await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');return R.hasRecording(R.recordingFor('kor','w10'));}),false);
  await p.locator('[data-broadcast-mp3]').setInputFiles(mixed);
  await p.locator('.dlg [data-a="1"]').click();
  await p.waitForFunction(()=>/1개.*저장.*1개.*제외/.test(document.querySelector('.bc-pack > small').textContent));
  assert.deepEqual(await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');return [R.hasRecording(R.recordingFor('kor','w10')),R.hasRecording(R.recordingFor('hist','start')),R.hasRecording(R.recordingFor('lang2','start'))];}),[true,true,true]);
  await p.locator('[data-broadcast-mp3]').setInputFiles([mixed[1]]);
  await p.waitForFunction(()=>/원본 방송을 찾지 못/.test(document.querySelector('.bc-pack > small').textContent));
  assert.equal(await p.locator('.dlg').count(),0);
  await p.reload();await p.waitForSelector('#f');
  const restored=await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();return [R.hasRecording(R.recordingFor('hist','start')),R.hasRecording(R.recordingFor('lang2','start'))];});
  assert.deepEqual(restored,[true,true]);
  assert.deepEqual(errors,[]);console.log('RECORDING IMPORT OK · verified subsets, incremental files, atomic rejection and persistence');
}finally{await browser.close();}
