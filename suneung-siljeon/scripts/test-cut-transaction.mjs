// Real local Chromium: a failed record write must not persist a mismatched grade/cut pair.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--disable-background-networking','--mute-audio']});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.origin!=='http://localhost'||/\.(mp3|wav|ogg)$/i.test(u.pathname))return r.abort();
   if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});
   const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
   return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();
 });
 const a=await ctx.newPage(),b=await ctx.newPage(),errors=[];
 for(const p of [a,b])p.on('pageerror',e=>errors.push(e.message));
 const rec={id:'synthetic-score',date:'2026-12-26',title:'가상 국어',type:'suneung',sys:'y28',subject:'국어',score:95,max:100,total:45,used:4800,grade:2,editAt:1,wrong:[]};
 await a.goto('http://localhost/#records');await a.waitForSelector('body[data-view=records]');
 await a.evaluate(r=>{localStorage.setItem('md.records',JSON.stringify([r]));localStorage.setItem('md.cuts',JSON.stringify({[r.id]:[96,80,70,60,50,40,30,20]}));},rec);
 const open=async p=>{await p.goto('http://localhost/#records');await p.reload();await p.waitForSelector('.rec summary');await p.click('.rec summary');await p.waitForSelector('.cutf');};
 const read=()=>a.evaluate(()=>({rec:JSON.parse(localStorage.getItem('md.records'))[0],cuts:JSON.parse(localStorage.getItem('md.cuts'))}));
 await open(a);const before=await read();await a.fill('.cutf [name=c1]','90');
 await a.evaluate(()=>{const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.blockRecord&&k==='md.records')throw new DOMException('full','QuotaExceededError');return real.call(this,k,v);};window.blockRecord=true;});
 await a.click('.cutf [type=submit]');
 assert.deepEqual(await read(),before,'a failed grade update must not leave different cuts on disk');
 assert.match(await a.textContent('.cutres'),/저장하지 못/);assert.equal(await a.inputValue('.cutf [name=c1]'),'90');
 await a.evaluate(()=>window.blockRecord=false);await a.click('.cutf [type=submit]');await a.waitForSelector('.cutf');
 const after=await read();assert.equal(after.rec.grade,1);assert.equal(after.cuts[rec.id][0],90);
 await a.reload();await a.waitForSelector('.rec summary');assert.equal((await read()).rec.grade,1);
 // Clearing the cuts and stored grade is also atomic when the record write fails.
 await a.click('.rec summary');await a.waitForSelector('.cutf');await a.evaluate(()=>{const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.blockRecord&&k==='md.records')throw new DOMException('full','QuotaExceededError');return real.call(this,k,v);};window.blockRecord=true;});
 await a.click('.cutf [data-clear]');assert.deepEqual(await read(),after);assert.match(await a.textContent('.cutres'),/저장하지 못/);
 await a.evaluate(()=>window.blockRecord=false);await a.click('.cutf [data-clear]');await a.waitForSelector('.cutf');const cleared=await read();assert.equal(cleared.rec.grade,null);assert.equal(cleared.cuts[rec.id],undefined);
 assert.deepEqual(errors,[]);console.log('CUT TRANSACTION OK');
}finally{await browser.close();}
