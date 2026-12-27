// Real Chromium, guest exam. Delay only the existing CC0 paper recordings to simulate a cold slow connection.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try {
  for(const scenario of ['warm','cold','slow-decode','too-late','missing','muted']){
    const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(({scenario})=>{
      const srcNames=new WeakMap(), fileNames=new WeakMap(), origFetch=window.fetch;
      window.paperStarts=[];
      document.addEventListener('submit', e=>{if(e.target.id==='f')window.examStart=performance.now();},true);
      window.fetch=async (...args)=>{
        const response=await origFetch(...args), name=new URL(typeof args[0]==='string'?args[0]:args[0].url||String(args[0]),location.href).pathname;
        if(!/\/sounds\/page[1-4]\.mp3$/.test(name))return response;
        const ab=response.arrayBuffer.bind(response);
        response.arrayBuffer=async()=>{const a=await ab();fileNames.set(a,name);return a;};
        return response;
      };
      const decode=BaseAudioContext.prototype.decodeAudioData;
      BaseAudioContext.prototype.decodeAudioData=function(data,ok,no){
        const name=fileNames.get(data), tag=b=>{if(name)srcNames.set(b,name);return b;};
        const slower=fn=>scenario==='slow-decode'&&name?new Promise(resolve=>setTimeout(()=>resolve(fn()),100)):fn();
        return decode.call(this,data,ok?b=>slower(()=>ok(tag(b))):undefined,no).then(b=>slower(()=>tag(b)));
      };
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        const name=srcNames.get(this.buffer);
        if(name)window.paperStarts.push({name,when:performance.now(),delay:(args[0]??this.context.currentTime)-this.context.currentTime});
        return start.apply(this,args);
      };
    },{scenario});
    await p.route('**/*',async r=>{
      const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();
      if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});
      if(/\/sounds\/page[1-4]\.mp3$/.test(u.pathname)){
        if(scenario==='missing')return r.fulfill({status:503,body:''});
        // 음소거는 소리가 도착하기 전에 눌러야 하므로, 검사가 느린 컴퓨터에서도 먼저 눌리게 조금 더 늦춥니다
        if(['cold','slow-decode','too-late','muted'].includes(scenario))await new Promise(resolve=>setTimeout(resolve,scenario==='muted'?1400:scenario==='slow-decode'?1100:scenario==='too-late'?2150:750));
      }
      const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();
    });
    await p.goto('http://localhost/?practice=kor#setup');await p.waitForSelector('#f');
    await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','normal');await p.selectOption('[name=prep]','0');
    if(scenario==='missing'){
      await p.click('#setup-mix');await p.click('[data-t="paper"]');
      await p.locator('.toast').filter({hasText:'녹음을 불러오지 못했습니다'}).waitFor();
      assert.equal(await p.locator('[data-t="paper"]').getAttribute('aria-label'),'시험지 넘기는 소리 들어보기');
      await p.click('#ss-cancel'); // preview failure must not prevent starting an exam.
    }
    if(scenario==='warm')await p.evaluate(async()=>{const n=await import('/js/lib/noise.js');await n.warmPages();});
    await p.locator('#f [type=submit]').click();await p.waitForSelector('#omr');
    if(scenario==='muted')await p.click('#mute');
    await p.waitForTimeout(2500);
    const result=await p.evaluate(()=>({pageStarts:window.paperStarts,examStart:window.examStart,view:document.body.dataset.view,phase:document.querySelector('#phase')?.textContent}));
    console.log(scenario,JSON.stringify({count:result.pageStarts.length,first:result.pageStarts[0],openingMs:result.pageStarts[0]?.when-result.examStart,phase:result.phase,errors}));
    assert.equal(result.view,'exam');assert.equal(result.phase,'남은 시간');assert.deepEqual(errors,[]);
    if(['warm','cold','slow-decode'].includes(scenario)){
      assert.ok(result.pageStarts.length>=6,'실제 첫 시험지 넘김이 사라짐: '+scenario);
      assert.ok(result.pageStarts[0].when-result.examStart<1800,'첫 장이 본령과 지나치게 어긋남');
    }
    else assert.equal(result.pageStarts.length,0,'음소거/녹음 누락/지나치게 늦은 파일로 첫 시험지 재생: '+scenario);
    await p.close();
  }
}finally{await browser.close();}
