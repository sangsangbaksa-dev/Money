import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),b=await chromium.launch({args:['--mute-audio']});
try{
 const p=await b.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const date='2026-12-26',row=(id,date,sec)=>({id,date,sec,subject:'수학'}),known=row('today',date,300),conflict=[row('same','2026-12-25',600),row('same','2026-12-25',900)];
 await p.addInitScript(rows=>{if(!localStorage.getItem('md.mig'))for(const[k,v]of Object.entries({mig:1,seenWelcome:true,study:rows}))localStorage.setItem('md.'+k,JSON.stringify(v));window.texts=[];window.downloads=0;window.finishBlob=null;const fill=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(s,...a){texts.push(String(s));return fill.call(this,s,...a);};HTMLAnchorElement.prototype.click=function(){downloads++;};const blob=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(cb,...a){blob.call(this,b=>{window.finishBlob=()=>{window.finishBlob=null;cb(b);};},...a);};},[known,...conflict]);
 await p.clock.setFixedTime(new Date(date+'T12:00:00+09:00'));await p.goto('http://localhost/#lf-share');await p.waitForSelector('#lfCv');await p.waitForFunction(()=>texts.includes('수능실전 성장 기록'));
 const texts=()=>p.evaluate(()=>window.texts),clear=()=>p.evaluate(()=>window.texts.length=0),set=rows=>p.evaluate(rows=>localStorage.setItem('md.study',JSON.stringify(rows)),rows),redraw=async()=>{await clear();await p.click('[data-theme=dark]');await p.waitForFunction(()=>texts.includes('수능실전 성장 기록'));};
 assert.ok((await texts()).includes('확인 5분'),JSON.stringify(await texts()));assert.ok((await texts()).includes('미확인'));
 // A damaged day outside the last week and beyond the first known gap must
 // not taint the current confirmed total or completed streak.
 await set([known,row('old','2026-11-01',-1)]);await redraw();assert.ok((await texts()).includes('5분'));assert.ok((await texts()).includes('1'));assert.ok(!(await texts()).includes('미확인'));
 // New uncertainty while card shown invalidates export before and during async PNG.
 await set([known,...conflict]);await clear();await p.click('#lfcSave');await p.waitForFunction(()=>texts.includes('확인 5분'));assert.equal(await p.evaluate(()=>!!finishBlob),false);assert.equal(await p.evaluate(()=>downloads),0);
 await p.click('#lfcSave');await p.waitForFunction(()=>!!finishBlob);await p.evaluate(()=>{localStorage.setItem('md.study','{broken');finishBlob();});await p.waitForFunction(()=>texts.includes('시간 미확인'));assert.equal(await p.evaluate(()=>downloads),0);
 await p.click('#lfcSave');await p.waitForFunction(()=>!!finishBlob);await p.evaluate(()=>finishBlob());await p.waitForFunction(()=>downloads===1);
 // Export is owner-scoped even if another account has identical data.
 await p.click('#lfcSave');await p.waitForFunction(()=>!!finishBlob);await p.evaluate(()=>{localStorage.setItem('md.owner','fixture-other-owner');finishBlob();});await p.waitForTimeout(150);assert.equal(await p.evaluate(()=>downloads),1);
 assert.deepEqual(errors,[]);assert.equal(await p.evaluate(()=>localStorage.getItem('md.study')),'{broken');console.log('GROWTH STUDY EVIDENCE OK');
}finally{await b.close();}
