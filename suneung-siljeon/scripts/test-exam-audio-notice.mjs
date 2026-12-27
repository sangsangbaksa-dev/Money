// 실제 시험에서 원본 녹음 재생이 실패했을 때 화면으로 알려야 합니다.
// 저작권 있는 원본을 사용하지 않고 완전히 가상의 손상된 4바이트 파일로 재현합니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../public/',import.meta.url));
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({args:['--mute-audio']});
try {
  for(const voice of ['on','original','off','mute','missing','disabled','short-on','short-original','loading','storage','status-ui','partial','partial-on']){
    const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin!=='http://localhost')return r.abort();
      if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});
      const f=resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
      if(!f.startsWith(root))return r.abort();
      return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));
    });
    if(voice==='mute')await p.addInitScript(()=>{
      // 브라우저가 음원을 확인하는 동안 사용자가 음소거하는 경우.
      const decode=AudioContext.prototype.decodeAudioData;
      // Keep the decode genuinely in flight until the mute interaction finishes.
      // A fixed 800ms delay could expire before Playwright clicks on a busy runner.
      let release;const gate=new Promise(ok=>{release=ok;});window.releaseMuteDecode=release;window.muteDecodeStarted=0;window.muteDecodePending=0;
      AudioContext.prototype.decodeAudioData=function(bytes){window.muteDecodeStarted++;window.muteDecodePending++;return gate.then(()=>decode.call(this,bytes)).finally(()=>{window.muteDecodePending--;});};
    });
    await p.goto('http://localhost/#setup');await p.waitForSelector('#app');
    await p.evaluate(async mode=>{
      await new Promise((ok,fail)=>{
        const req=indexedDB.open('markingday-exam-audio',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('clips');
        req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite');
          let bytes=new Uint8Array([1,2,3,4]).buffer;
          if(mode.startsWith('short-')){
            // 디코딩 가능한 0.1초 PCM도 실제 타종 시작 위치까지 오지 못합니다.
            bytes=new ArrayBuffer(44+3200);const d=new DataView(bytes),b=new Uint8Array(bytes);
            for(const [i,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])b.set([...t].map(c=>c.charCodeAt(0)),i);
            d.setUint32(4,bytes.byteLength-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,16000,true);d.setUint32(28,32000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,3200,true);
          }
          tx.objectStore('clips').put(bytes,5);
          if(mode==='disabled')tx.objectStore('clips').put(true,'practice');
          tx.oncomplete=()=>{db.close();ok()};tx.onerror=()=>fail(tx.error);
        };req.onerror=()=>fail(req.error);
      });
    },voice);
    if(voice==='loading')await p.addInitScript(()=>{
      const transaction=IDBDatabase.prototype.transaction,oncomplete=Object.getOwnPropertyDescriptor(IDBTransaction.prototype,'oncomplete');
      IDBDatabase.prototype.transaction=function(...args){const tx=transaction.apply(this,args);if(this.name==='markingday-exam-audio'&&args[0]==='clips'&&args[1]!=='readwrite'){Object.defineProperty(tx,'oncomplete',{set(fn){oncomplete.set.call(tx,ev=>setTimeout(()=>fn.call(tx,ev),2500));}});}return tx;};
    });
    if(voice==='storage')await p.addInitScript(()=>{
      const open=IDBFactory.prototype.open;IDBFactory.prototype.open=function(name,...args){if(name==='markingday-exam-audio')throw Error('fixture storage blocked');return open.call(this,name,...args);};
    });
    await p.reload();await p.waitForSelector('#f');
    if(!['loading','storage'].includes(voice))await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();if(!R.installed(36921))throw Error('가상 파일 준비 실패');});
    if(voice==='status-ui'){
      await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','lang2');await p.selectOption('[name=voice]','original');
      await p.waitForFunction(()=>document.querySelector('.bc-track small').textContent.includes('교시 원본 없음'));
      await p.locator('.bc-pack summary').click();await p.waitForSelector('.bc-switch');
      await p.click('.bc-switch');await p.waitForFunction(()=>document.querySelector('.bc-switch').getAttribute('aria-checked')==='false'&&!document.querySelector('.bc-switch').disabled);
      await p.click('.bc-switch');await p.waitForFunction(()=>document.querySelector('.bc-switch').getAttribute('aria-checked')==='true'&&!document.querySelector('.bc-switch').disabled);
      const r=await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();return {direct:R.originalAvailability('lang2',{id:'start'}),ui:document.querySelector('.bc-track small').textContent};});
      assert.equal(r.direct,'archive');assert.match(r.ui,/교시 원본 없음/);assert.deepEqual(errors,[]);await p.close();continue;
    }
    await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]',voice==='missing'?'lang2':'kor');await p.selectOption('[name=prep]','0');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]',voice==='mute'?'on':['missing','disabled','short-original','loading','storage','partial'].includes(voice)?'original':['short-on','partial-on'].includes(voice)?'on':voice);
    await p.click('#f [type=submit]');await p.waitForSelector('#exam-notice',{state:'attached'});
    const notice=p.locator('#exam-notice');
    if(voice==='mute'){
      await p.waitForFunction(()=>window.muteDecodeStarted>0&&window.muteDecodePending>0);
      assert.equal(await notice.isVisible(),false,'음소거 전에 지연된 디코딩이 이미 실패했습니다');
      await p.click('#mute');assert.equal(await p.locator('#mute').getAttribute('aria-pressed'),'true');
      await p.evaluate(()=>window.releaseMuteDecode());await p.waitForFunction(()=>window.muteDecodePending===0);
    }
    if(['on','original','missing','disabled','short-on','short-original','loading','storage','partial','partial-on'].includes(voice)){
      await notice.waitFor({state:'visible'});
      assert.match(await notice.textContent(),{on:/연습 타종으로 안내/,original:/원본 녹음을 재생하지 못했습니다.*화면 안내/,missing:/이 교시 원본 녹음을 찾지 못해.*화면/,disabled:/교육청 녹음 사용이 꺼져.*화면/,'short-on':/연습 타종으로 안내/,'short-original':/원본 녹음을 재생하지 못했습니다.*화면 안내/,loading:/확인.*지연/,storage:/녹음 저장소를 읽지 못/,partial:/원본 녹음을 재생하지 못했습니다.*화면 안내/,'partial-on':/연습 타종으로 안내/}[voice]);
      assert.equal(await p.locator('.toast').count(),0,'시험 답안 위에 알림이 뜹니다');
      assert.equal(await notice.getAttribute('role'),'status');
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'방송 오류 알림 가로 넘침');
    }else{
      await p.waitForTimeout(1800);assert.equal(await notice.isVisible(),false,'의도적 음소거에도 재생 실패 알림이 표시됨');
    }
    assert.match(await p.locator('#banner').textContent(),/본령입니다/);
    if(voice==='loading')await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();if(!R.installed(36921))throw Error('지연된 파일이 실제로 보존되지 않음');});
    if(voice==='missing'){
      await notice.waitFor({state:'hidden'});
      await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');const sess=S.run.queue[S.run.i];sess.t0=Date.now()-(sess.spec.min*60-600)*1000;});
      await p.waitForFunction(()=>document.querySelector('#banner').textContent.includes('10분'));
      assert.equal(await notice.isVisible(),false,'같은 교시의 원본 미설치 알림이 중복 표시됨');
    }
    if(['partial','partial-on'].includes(voice)){
      await notice.waitFor({state:'hidden'});
      await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');const sess=S.run.queue[S.run.i];sess.t0=Date.now()-(sess.spec.min*60-600)*1000;});
      await p.waitForFunction(()=>document.querySelector('#banner').textContent.includes('10분'));await notice.waitFor({state:'visible'});
      assert.match(await notice.textContent(),voice==='partial'?/원본 녹음 일부.*화면/:/원본 녹음 일부.*연습 타종/);
      await notice.waitFor({state:'hidden'});
      await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');const sess=S.run.queue[S.run.i];sess.t0=Date.now()-(sess.spec.min*60-300)*1000;});
      await p.waitForFunction(()=>document.querySelector('#banner').textContent.includes('5분'));await p.waitForTimeout(250);
      assert.equal(await notice.isVisible(),false,'실제 원본에 없는 5분 안내까지 누락 경고가 뜸');
    }
    assert.equal(await p.locator('body').getAttribute('data-view'),'exam');
    assert.deepEqual(errors,[]);await p.close();
  }
  console.log('EXAM AUDIO NOTICE OK · 원본 실패·미설치·비활성, 대체 타종, 화면 안내, 음소거');
}finally{await browser.close();}
