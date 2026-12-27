// Real Chromium, guest exam. Delay only the existing CC0 paper recordings to simulate a cold slow connection.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try {
  for(const scenario of ['warm','cold','prepared','slow-decode','slow-submit','too-late','missing','muted','off','no-offline','offline-reject','offline-hung','late-scheduler']){
    const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(({scenario})=>{
      const srcNames=new WeakMap(), fileNames=new WeakMap(), origFetch=window.fetch;
      window.paperStarts=[];window.pageRequests=[];window.contextCount=0;window.offlineContexts=0;window.offlineRenders=0;window.offlineDecoded=[];window.liveDecoded=[];
      if(scenario==='no-offline'){window.OfflineAudioContext=undefined;window.webkitOfflineAudioContext=undefined;}
      const OAC=window.OfflineAudioContext;if(OAC)window.OfflineAudioContext=class extends OAC{constructor(...args){super(...args);offlineContexts++;}startRendering(...args){offlineRenders++;return super.startRendering(...args);}};
      const slice=ArrayBuffer.prototype.slice;ArrayBuffer.prototype.slice=function(...args){const b=slice.apply(this,args),name=fileNames.get(this);if(name)fileNames.set(b,name);return b;};
      if(['cold','off','late-scheduler'].includes(scenario))localStorage.setItem('md.cfg',JSON.stringify({sys:'y28',scope:'one',subject:'kor',noise:'off',voice:'off',prep:'0'}));
      const AC=window.AudioContext;window.AudioContext=class extends AC{constructor(...args){super(...args);window.contextCount++;}};
      document.addEventListener('submit', e=>{if(e.target.id==='f'){window.examStart=performance.now();if(scenario==='slow-submit'){const end=performance.now()+350;while(performance.now()<end){};}if(scenario==='late-scheduler')setTimeout(()=>{const end=performance.now()+1900;while(performance.now()<end){};},250);}},true);
      window.fetch=async (...args)=>{
        const name=new URL(typeof args[0]==='string'?args[0]:args[0].url||String(args[0]),location.href).pathname;
        if(/\/sounds\/page[1-4]\.mp3$/.test(name))window.pageRequests.push({name,when:performance.now()});
        const response=await origFetch(...args);
        if(!/\/sounds\/page[1-4]\.mp3$/.test(name))return response;
        const ab=response.arrayBuffer.bind(response);
        response.arrayBuffer=async()=>{const a=await ab();fileNames.set(a,name);return a;};
        return response;
      };
      const decode=BaseAudioContext.prototype.decodeAudioData;
      BaseAudioContext.prototype.decodeAudioData=function(data,ok,no){
        const name=fileNames.get(data), offline=typeof this.startRendering==='function';
        if(name&&offline&&scenario==='offline-reject'){const err=new Error('offline decode unsupported');no?.(err);return Promise.reject(err);}
        if(name&&offline&&scenario==='offline-hung')return new Promise(()=>{});
        const tag=b=>{if(name){srcNames.set(b,name);const rows=offline?offlineDecoded:liveDecoded;if(!rows.some(x=>x.name===name))rows.push({name,when:performance.now(),duration:b.duration});}return b;};
        const slower=fn=>['prepared','slow-decode','slow-submit'].includes(scenario)&&name?new Promise(resolve=>setTimeout(()=>resolve(fn()),['prepared','slow-submit'].includes(scenario)?750:100)):fn();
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
        if(['cold','slow-decode','slow-submit','too-late','muted','late-scheduler'].includes(scenario))await new Promise(resolve=>setTimeout(resolve,scenario==='muted'?1400:scenario==='slow-decode'?1100:scenario==='slow-submit'?1100:scenario==='too-late'?2800:scenario==='late-scheduler'?1100:750));
      }
      const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();
    });
    await p.goto('http://localhost/?practice=kor#setup');await p.waitForSelector('#f');
    await p.selectOption('[name=voice]','off');await p.selectOption('[name=prep]','0');
    if(['cold','off','late-scheduler'].includes(scenario))assert.deepEqual(await p.evaluate(()=>({requests:pageRequests.length,contexts:contextCount,offline:offlineContexts,starts:paperStarts.length})),{requests:0,contexts:0,offline:0,starts:0},'소음 끈 시험 설정에서 다운로드/오디오 실행');
    if(scenario!=='off')await p.selectOption('[name=noise]','normal');
    if(scenario==='missing'){
      await p.click('#setup-mix');await p.click('[data-t="paper"]');
      await p.locator('.toast').filter({hasText:'녹음을 불러오지 못했습니다'}).waitFor();
      assert.equal(await p.locator('[data-t="paper"]').getAttribute('aria-label'),'시험지 넘기는 소리 들어보기');
      await p.click('#ss-cancel'); // preview failure must not prevent starting an exam.
    }
    if(scenario==='slow-submit'){await p.waitForTimeout(600);const before=await p.evaluate(()=>({requests:pageRequests.length,contexts:contextCount,starts:paperStarts.length}));console.log('pre-submit',before);assert.deepEqual(before,{requests:4,contexts:0,starts:0},'설정에서 실제 소리/오디오 실행 없이 파일만 한 번 준비');}
    if(scenario==='prepared'){await p.waitForFunction(()=>offlineDecoded.length===4);assert.deepEqual(await p.evaluate(()=>({requests:pageRequests.length,contexts:contextCount,starts:paperStarts.length,live:liveDecoded.length,offline:offlineContexts,renders:offlineRenders})),{requests:4,contexts:0,starts:0,live:0,offline:1,renders:0},'offline decode without realtime audio or sound');}
    if(scenario==='warm')await p.evaluate(async()=>{const n=await import('/js/lib/noise.js');await n.warmPages();});
    await p.locator('#f [type=submit]').click();await p.waitForSelector('#omr');
    if(scenario==='muted')await p.click('#mute');
    await p.waitForTimeout(2500);
    const result=await p.evaluate(()=>({pageStarts:window.paperStarts,examStart:window.examStart,view:document.body.dataset.view,phase:document.querySelector('#phase')?.textContent,t0:JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].t0-performance.timeOrigin,requests:pageRequests,offlineDecoded,liveDecoded,offlineRenders}));
    console.log(scenario,JSON.stringify({count:result.pageStarts.length,first:result.pageStarts[0],openingMs:result.pageStarts[0]?.when-result.examStart,phase:result.phase,t0Ms:result.t0-result.examStart,openingAfterT0:result.pageStarts[0]?.when-result.t0,requests:result.requests,offlineDecoded:result.offlineDecoded,liveDecoded:result.liveDecoded,errors}));
    assert.equal(result.view,'exam');assert.equal(result.phase,'남은 시간');assert.equal(result.offlineRenders,0,'미리 디코딩 중 음원 렌더 실행');assert.deepEqual(errors,[]);
    if(['warm','cold','prepared','slow-decode','slow-submit','no-offline','offline-reject','offline-hung'].includes(scenario)){
      assert.ok(result.pageStarts.length>=6,'실제 첫 시험지 넘김이 사라짐: '+scenario);
      assert.ok(result.pageStarts[0].when-result.examStart<1800,'첫 장이 본령과 지나치게 어긋남');
      assert.ok(result.pageStarts[0].when-result.t0<1800,'기록된 본령과 첫 장이 지나치게 어긋남');
      const audible=Math.min(...result.pageStarts.map(s=>s.when+1000*s.delay));
      assert.ok(audible-result.t0<1800,'실제로 예약된 첫 소리가 본령에서 1.8초 넘게 밀림');
      assert.equal(result.requests.length,4,'첫 장 파일 중복 다운로드');
      if(scenario==='prepared'){assert.equal(result.offlineDecoded.length,4);assert.equal(result.liveDecoded.length,0,'미리 디코딩한 실제 파일을 반복 디코딩');}
      if(['no-offline','offline-reject','offline-hung'].includes(scenario)){assert.equal(result.offlineDecoded.length,0);assert.equal(result.liveDecoded.length,4,'미지원/실패 브라우저의 기존 디코딩 경로');}
    }
    else assert.equal(result.pageStarts.length,0,'음소거/녹음 누락/지나치게 늦은 파일로 첫 시험지 재생: '+scenario);
    if(scenario==='off')assert.equal(result.requests.length,0,'소음을 끈 시험에서 파일 다운로드');
    await p.close();
  }
}finally{await browser.close();}
