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
  for(const voice of ['on','original','off','mute','missing','disabled']){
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
      AudioContext.prototype.decodeAudioData=function(bytes){return new Promise((ok,fail)=>setTimeout(()=>decode.call(this,bytes).then(ok,fail),800));};
    });
    await p.goto('http://localhost/#setup');await p.waitForSelector('#app');
    await p.evaluate(async mode=>{
      await new Promise((ok,fail)=>{
        const req=indexedDB.open('markingday-exam-audio',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('clips');
        req.onsuccess=()=>{const db=req.result,tx=db.transaction('clips','readwrite');
          tx.objectStore('clips').put(new Uint8Array([1,2,3,4]).buffer,5);
          if(mode==='disabled')tx.objectStore('clips').put(true,'practice');
          tx.oncomplete=()=>{db.close();ok()};tx.onerror=()=>fail(tx.error);
        };req.onerror=()=>fail(req.error);
      });
    },voice);
    await p.reload();await p.waitForSelector('#f');
    await p.evaluate(async()=>{const R=await import('/js/lib/exam-recordings.js');await R.prepareRecordings();if(!R.installed(36921))throw Error('가상 파일 준비 실패');});
    await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]',voice==='missing'?'lang2':'kor');await p.selectOption('[name=prep]','0');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]',voice==='mute'?'on':['missing','disabled'].includes(voice)?'original':voice);
    await p.click('#f [type=submit]');await p.waitForSelector('#exam-notice',{state:'attached'});
    const notice=p.locator('#exam-notice');
    if(voice==='mute')await p.click('#mute');
    if(['on','original','missing','disabled'].includes(voice)){
      await notice.waitFor({state:'visible'});
      assert.match(await notice.textContent(),{on:/연습 타종으로 안내/,original:/원본 녹음을 재생하지 못했습니다.*화면 안내/,missing:/이 교시 원본 녹음을 찾지 못해.*화면/,disabled:/교육청 녹음 사용이 꺼져.*화면/}[voice]);
      assert.equal(await p.locator('.toast').count(),0,'시험 답안 위에 알림이 뜹니다');
      assert.equal(await notice.getAttribute('role'),'status');
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'방송 오류 알림 가로 넘침');
    }else{
      await p.waitForTimeout(1800);assert.equal(await notice.isVisible(),false,'의도적 음소거에도 재생 실패 알림이 표시됨');
    }
    assert.match(await p.locator('#banner').textContent(),/본령입니다/);
    if(voice==='missing'){
      await notice.waitFor({state:'hidden'});
      await p.evaluate(async()=>{const {S}=await import('/js/core/state.js');const sess=S.run.queue[S.run.i];sess.t0=Date.now()-(sess.spec.min*60-600)*1000;});
      await p.waitForFunction(()=>document.querySelector('#banner').textContent.includes('10분'));
      assert.equal(await notice.isVisible(),false,'같은 교시의 원본 미설치 알림이 중복 표시됨');
    }
    assert.equal(await p.locator('body').getAttribute('data-view'),'exam');
    assert.deepEqual(errors,[]);await p.close();
  }
  console.log('EXAM AUDIO NOTICE OK · 원본 실패·미설치·비활성, 대체 타종, 화면 안내, 음소거');
}finally{await browser.close();}
