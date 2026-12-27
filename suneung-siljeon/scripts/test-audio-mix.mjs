// 실제 스피커를 재생하지 않고 제공 음원과 타종·22자리 책장 넘김을 한 오디오 시계에서 합성해 최대 크기를 확인합니다.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium }=createRequire(import.meta.url)('playwright'), browser=await chromium.launch();
try {
  const p=await browser.newPage({serviceWorkers:'block'});
  await p.route('**/*',r=>{
    const u=new URL(r.request().url()); if(u.origin!=='http://localhost')return r.abort();
    if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html>'});
    if(!/^\/(?:js\/lib\/[a-z-]+\.js|sounds\/[a-z0-9/_-]+\.mp3)$/.test(u.pathname))return r.abort();
    return r.fulfill({path:fileURLToPath(new URL('../public'+u.pathname,import.meta.url))});
  });
  for (const [key,ambient] of [['kor',false],['math',false],['hist',false],['tam1',false],['lang2',false],['kor',true]]) {
    await p.goto('http://localhost/');
    const result=await p.evaluate(async ({key,ambient})=>{
      const sr=24000;let ctx, sources=[], seed=451;
      const pageBytes=new WeakMap(), decodedPages=new Set(), fetchLocal=window.fetch.bind(window);
      window.fetch=async(input,...args)=>{
        const response=await fetchLocal(input,...args), name=new URL(typeof input==='string'?input:input.url||String(input),location.href).pathname;
        if(/\/sounds\/page[1-4]\.mp3$/.test(name)){
          const bytes=response.arrayBuffer.bind(response);
          response.arrayBuffer=async()=>{const data=await bytes();pageBytes.set(data,name);return data;};
        }
        return response;
      };

      Math.random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
      window.AudioContext=class extends OfflineAudioContext {
        constructor(){super(2,sr*20,sr);ctx=this;}
        resume(){return Promise.resolve();}
        decodeAudioData(data,ok,no){
          const name=pageBytes.get(data),mark=b=>{if(name&&b?.duration>0)decodedPages.add(name);return b;};
          return super.decodeAudioData(data,ok?b=>ok(mark(b)):undefined,no).then(mark);
        }
        createBufferSource(){const s=super.createBufferSource(), start=s.start.bind(s);s.start=(t,o,d)=>{sources.push({t:t||0,duration:s.buffer?.duration||0});start(t,o,d);};return s;}
      };
      const N=await import('/js/lib/noise.js'), A=await import('/js/lib/exam-audio.js'), B=await import('/js/lib/broadcast.js');
      N.setMaster(.3); A.setBroadcastLevel(100);
      // This is the fully loaded peak-mix test, not the cold-opening deadline
      // test. Decode all four CC0 page clips before the opening clock starts.
      // Warming must not schedule sound; missing media remains a test failure.
      await N.warmPages();
      if(decodedPages.size!==4||sources.length!==0)throw Error('첫 장 음원 4개 준비 실패 '+JSON.stringify([...decodedPages]));

      if (ambient) {
        N.startNoise({hum:1,clock:1,paper:1,pencil:1,cough:1,chair:1,steps:1});
        const beds=performance.now()+2400;
        while(sources.length<2&&performance.now()<beds)await new Promise(r=>setTimeout(r,20));
        if(sources.length<2)throw Error('주변음 준비 실패');
      }
      const cue=B.scriptFor(key).find(x=>x.id==='start');
      const job=A.announce(key,cue,{voice:'on',paper:1});
      const until=performance.now()+4000;
      while((sources.length<24||!sources.some(s=>s.t>3&&s.duration>2))&&performance.now()<until)await new Promise(r=>setTimeout(r,20));
      const scheduled=sources.length;
      if(scheduled<24)throw Error('음원 준비 누락 '+JSON.stringify(sources));
      const rendered=await ctx.startRendering(); await job; if(ambient)N.stopNoise();
      let peak=0, rms=0, voice=0;
      for(let ch=0;ch<2;ch++){const samples=rendered.getChannelData(ch);for(let i=0;i<samples.length;i++){const v=samples[i];peak=Math.max(peak,Math.abs(v));rms+=v*v;if(i>=sr*4&&i<sr*12)voice+=v*v;}}
      return {scheduled,peak,rms:Math.sqrt(rms/(rendered.length*2)),voice:Math.sqrt(voice/(sr*8*2))};
    },{key,ambient});
    console.log(key+(ambient?'+ambient':''),result);
    assert.ok(result.peak>.03&&result.peak<.99,`${key}: 최대 음량 ${result.peak}`);
    assert.ok(result.voice>.002,`${key}: 방송 음성 누락`);
  }
  console.log('AUDIO MIX OK · 본령·책장·음성 합성 최대 크기 확인');
} finally {await browser.close();}
