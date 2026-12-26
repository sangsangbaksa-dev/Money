// 시계만 보는 동안 변화 없는 임시 답안은 계속 덮어쓰지 않되, 변경·강제 저장·생존 확인은 유지합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=scope]','one');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.click('#f [type=submit]');await p.waitForSelector('.watch-only');
 const data=await p.evaluate(async()=>{
   const {S}=await import('/js/core/state.js'),{saveRun}=await import('/js/exam/draft.js');
   const date=Date.now,set=Storage.prototype.setItem,get=Storage.prototype.getItem;let now=date(),writes=0;Date.now=()=>now;Storage.prototype.setItem=function(k,v){if(k==='md.examRun')writes++;return set.call(this,k,v);};
   try{
     saveRun(true);const original=JSON.parse(localStorage.getItem('md.examRun'));
     writes=0;for(let i=0;i<10;i++){now+=2000;saveRun(false);}const idle=writes;
     const q=S.run.queue[S.run.i];q.events+=1;now+=2000;saveRun(false);const changed=writes;
     const saved=JSON.parse(localStorage.getItem('md.examRun'));
     now+=60000;saveRun(false);const heartbeat=writes;const after=JSON.parse(localStorage.getItem('md.examRun'));
     now+=100;saveRun(true);const force=writes;
     Storage.prototype.getItem=function(k){if(k==='md.examRun')throw Error('fixture read blocked');return get.call(this,k);};
     now+=2000;saveRun(false);const blockedRead=writes;
     Storage.prototype.getItem=get;
     return {idle,changed,heartbeat,force,blockedRead,t0:original.run.queue[0].t0,persistedT0:saved.run.queue[0].t0,events:saved.run.queue[0].events,advanced:after.at>saved.at};
   }finally{Date.now=date;Storage.prototype.setItem=set;Storage.prototype.getItem=get;}
 });
 assert.equal(data.idle,0,'변경 없는 20초 동안 임시 저장이 계속 발생합니다');
 assert.equal(data.changed,1);assert.equal(data.heartbeat,2);assert.equal(data.force,3);assert.equal(data.blockedRead,4);assert.equal(data.events,1);assert.equal(data.t0,data.persistedT0);assert.equal(data.advanced,true);
 assert.deepEqual(errors,[]);console.log('DRAFT HEARTBEAT OK · 10 idle writes avoided, change/heartbeat/force durable');
}finally{await browser.close();}
