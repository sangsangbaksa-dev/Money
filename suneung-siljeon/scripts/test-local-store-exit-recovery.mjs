// Study and notes edits held only in memory must not silently disappear on tab exit.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#home');await p.waitForSelector('#app > *');
 const result=await p.evaluate(async()=>{
  const {store}=await import('/js/core/store.js');const out={},exit=()=>!dispatchEvent(new Event('beforeunload',{cancelable:true}));
  localStorage.setItem('md.cards',JSON.stringify([{id:'old',front:'기존'}]));
  const original=Storage.prototype.setItem;let blocked=true;
  Storage.prototype.setItem=function(k,v){if(blocked&&['md.cards','md.studyRun'].includes(k))throw new DOMException('fixture quota','QuotaExceededError');return original.call(this,k,v);};
  const newest=[{id:'old',front:'기존'},{id:'new',front:'새 입력'}];
  store.set('cards',newest);store.set('studyRun',{subject:'수학',start:Date.now(),acc:0});
  out.memory=store.get('cards',[]);out.exitBlocked=exit();out.disk=JSON.parse(localStorage.getItem('md.cards'));
  blocked=false;document.dispatchEvent(new Event('visibilitychange'));
  out.recovered=JSON.parse(localStorage.getItem('md.cards'));out.study=JSON.parse(localStorage.getItem('md.studyRun'));out.exitAfterRecovery=exit();
  blocked=true;store.set('cards',[{id:'stale',front:'열린 탭 값'}]);blocked=false;
  localStorage.setItem('md.cards',JSON.stringify([{id:'other',front:'다른 탭 최신'}]));
  document.dispatchEvent(new Event('visibilitychange'));out.other=JSON.parse(localStorage.getItem('md.cards'));out.exitAfterConflict=exit();
  blocked=true;store.set('cards',[{id:'old-account',front:'이전 계정'}]);blocked=false;localStorage.setItem('md.owner','"other-account"');
  document.dispatchEvent(new Event('visibilitychange'));out.account=JSON.parse(localStorage.getItem('md.cards'));out.exitAfterOwner=exit();
  Storage.prototype.setItem=original;return out;
 });
 assert.equal(result.memory.length,2);assert.equal(result.disk.length,1);
 assert.equal(result.exitBlocked,true,'기기에 저장하지 못한 공부·암기 입력에서 종료 경고 없음');
 assert.deepEqual(result.recovered,result.memory);assert.equal(result.study.subject,'수학');assert.equal(result.exitAfterRecovery,false);
 assert.deepEqual(result.other,[{id:'other',front:'다른 탭 최신'}]);assert.deepEqual(result.account,result.other);assert.equal(result.exitAfterConflict,false);assert.equal(result.exitAfterOwner,false);
 await p.reload();await p.waitForSelector('#app > *');assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.cards'))[0].id),'other');
 assert.deepEqual(errors,[]);console.log('LOCAL STORE EXIT RECOVERY OK');
}finally{await browser.close();}
