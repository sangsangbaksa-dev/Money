// Real local Chromium: a stale grade-cut editor must never use an old exam score.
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
 const rec={id:'synthetic-score',date:'2026-12-26',title:'가상 국어',type:'suneung',sys:'y28',subject:'국어',score:95,max:100,total:45,used:4800,grade:null,editAt:1,wrong:[]};
 await a.goto('http://localhost/#records');await a.waitForSelector('body[data-view=records]');
 await a.evaluate(r=>{localStorage.setItem('md.records',JSON.stringify([r]));localStorage.setItem('md.cuts',JSON.stringify({[r.id]:[90,80,70,60,50,40,30,20]}));},rec);
 const open=async p=>{await p.goto('http://localhost/#records');await p.reload();await p.waitForSelector('.rec summary');await p.click('.rec summary');await p.waitForSelector('.cutf');};
 const read=()=>a.evaluate(()=>({rec:JSON.parse(localStorage.getItem('md.records'))[0],cuts:JSON.parse(localStorage.getItem('md.cuts'))}));
 await open(a);await open(b);await a.fill('.cutf [name=c1]','92');
 await b.evaluate(()=>{const l=JSON.parse(localStorage.getItem('md.records'));l[0].score=50;l[0].editAt=2;localStorage.setItem('md.records',JSON.stringify(l));});
 await a.click('.cutf [type=submit]');assert.match(await a.textContent('.cutres'),/다른 화면에서 시험 점수/);
 assert.equal(await a.inputValue('.cutf [name=c1]'),'92');let state=await read();assert.equal(state.rec.score,50);assert.equal(state.rec.grade,null);assert.equal(state.cuts[rec.id][0],90);
 // A fresh score editor computes the grade from the corrected record.
 await open(a);await a.fill('.cutf [name=c1]','92');await a.click('.cutf [type=submit]');await a.waitForSelector('.cutf');
 state=await read();assert.equal(state.rec.score,50);assert.equal(state.rec.grade,5);assert.equal(state.cuts[rec.id][0],92);
 // Old editor B cannot clear the newer cuts.
 await b.click('.cutf [data-clear]');assert.match(await b.textContent('.cutres'),/다른 화면에서 시험 점수/);assert.deepEqual(await read(),state);
 assert.deepEqual(errors,[]);console.log('CUT EDITOR CROSS TAB OK');
}finally{await browser.close();}
