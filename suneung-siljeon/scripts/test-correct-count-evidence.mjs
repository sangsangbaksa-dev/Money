// Synthetic 390px UI: count evidence is independent from valid scores/notes.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {cleanRecord} from '../public/js/lib/clean-record.js';import {recordCountEvidence,hasVerifiedScore} from '../public/js/lib/exam-record.js';import {validBackupEntry} from '../public/js/lib/backup-data.js';
const base={date:'2026-12-27',subject:'수학',type:'suneung',sys:'y28',score:95,max:100,total:30,wrong:[{q:7,a:'1',k:'2'}]},make=(id,right,extra={})=>({...base,id,title:id,right,...extra});
const bad=[make('missing',undefined),make('boolean',true),make('fraction',3.5),make('over',45),make('negative',-1),make('hex','0x10'),make('exponent','1e1'),make('missing-total',2,{total:undefined}),make('fraction-total',2,{total:3.5}),make('over-total',2,{total:201})],good=[make('zero',0,{score:0,wrong:Array.from({length:30},(_,i)=>({q:i+1,a:'1',k:'2'}))}),make('valid',29),make('decimal-string','29',{total:'30'})];
for(const r of bad){assert.equal(recordCountEvidence(r).right,null);assert.equal(cleanRecord(r).right,null);assert.ok(hasVerifiedScore(cleanRecord(r)));assert.equal(cleanRecord(r).wrong[0].q,7);assert.ok(validBackupEntry('md.records',[r]));}
for(const r of good){const c=recordCountEvidence(r);assert.equal(c.status,'verified');assert.equal(cleanRecord(r).right,c.right);assert.equal(cleanRecord(r).total,30);}
assert.deepEqual(recordCountEvidence(make('max',200,{total:200})),{status:'verified',total:200,right:200});
for(const right of [false,'',' ','3.0',[],{}])assert.equal(recordCountEvidence(make('invalid',right)).right,null);
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch(),p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
try{
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
 const historical=make('historical',true),existingZero=make('historical-zero',0,{score:0}),old=[historical,existingZero];
 await p.addInitScript(rows=>{if(!sessionStorage.getItem('count-seeded')){sessionStorage.setItem('count-seeded','1');localStorage.setItem('md.records',JSON.stringify(rows));}},old);
 // Use an explicit page init fixture, not a network request.
 await p.goto('http://localhost/#records');await p.waitForSelector('#imp',{state:'attached'});
 await p.evaluate(async rows=>{localStorage.setItem('md.records',JSON.stringify(rows));const {records}=await import('/views/records.js');records();},old);
 const payload={v:2,records:[...bad,...good],notes:{'missing:7':{status:'open',memo:'합성 오답노트'}}};
 await p.setInputFiles('#imp',{name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});await p.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();
 assert.match(await p.locator('.toast').last().innerText(),/맞은 문항 수 확인 필요 10개/);
 const cell=async id=>p.locator('details.rec').filter({has:p.locator('summary b',{hasText:new RegExp('^'+id+'$')})}).locator('p.muted').first().textContent();
 for(const r of [...bad,historical])assert.match(await cell(r.id),/맞은 문항 수 확인 필요/);
 for(const r of [...good,existingZero])assert.match(await cell(r.id),new RegExp(Number(r.right)+'/30 맞음'));
 const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')));assert.deepEqual(saved.slice(0,2),old);for(const r of bad){const s=saved.find(x=>x.id===r.id);assert.equal(s.right,null);assert.equal(s.score,95);assert.equal(s.wrong[0].q,7);}
 const notes=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.notes')));assert.equal(notes['missing:7'].memo,'합성 오답노트');
 // Manual comparison reports no invented difference, but both scores remain.
 await p.evaluate(()=>location.hash='ex-compare');await p.waitForSelector('#exc-a');await p.selectOption('#exc-a','missing');await p.selectOption('#exc-b','valid');assert.match(await p.locator('.ex-cmp tr').filter({hasText:'맞은 수'}).innerText(),/맞은 문항 수 확인 필요\s+29\/30\s+-/);assert.match(await p.locator('.ex-cmp tr').filter({hasText:'점수'}).first().innerText(),/95\/100.*95\/100/s);
 // Result view count and marksheet are independently honest.
 await p.evaluate(async()=>{const {recs}=await import('/domain/model.js'),{resultView}=await import('/exam/score.js');resultView(recs().find(r=>r.id==='missing'));});assert.match(await p.locator('.rsum').innerText(),/맞은 문항 수 확인 필요/);assert.equal(await p.locator('.marksheet').count(),0);
 await p.evaluate(async()=>{const {recs}=await import('/domain/model.js'),{resultView}=await import('/exam/score.js');resultView(recs().find(r=>r.id==='valid'));});assert.match(await p.locator('.rsum').innerText(),/29 \/ 30 문항 맞음/);assert.match(await p.locator('.marksheet').getAttribute('aria-label'),/29문항 정답/);
 const capture=async()=>{await p.evaluate(()=>location.hash='lf-backup');await p.waitForSelector('#lfbCsv');await p.evaluate(()=>{URL.createObjectURL=blob=>{window.csvPromise=blob.text();return 'blob:synthetic';};HTMLAnchorElement.prototype.click=function(){};});await p.click('#lfbCsv');return p.evaluate(()=>window.csvPromise);};
 let csv=await capture();const fields=(csv,id)=>csv.split(/\r?\n/).map(l=>l.split(',')).find(l=>l[2]===id);
 for(const r of [...bad,historical])assert.equal(fields(csv,r.id)[7],'');assert.equal(fields(csv,'missing-total')[8],'');assert.equal(fields(csv,'fraction-total')[8],'');assert.equal(fields(csv,'over-total')[8],'');
 for(const r of [...good,existingZero])assert.equal(fields(csv,r.id)[7],String(Number(r.right)));assert.equal(fields(csv,'missing')[5],'95');assert.equal(fields(csv,'missing')[10],'7');
 // Full backup retains exact raw values for recovery, not normalized metadata.
 const full=[make('raw-boolean',true),make('raw-missing',undefined),make('raw-over',45),make('raw-zero',0,{score:0})];
 await p.uncheck('#lfbSafe');await p.setInputFiles('#lfbFile',{name:'synthetic-full.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({app:'suneungsiljeon',version:1,data:{'md.records':JSON.stringify(full)}}))});await p.waitForSelector('.dlg');await p.click('.dlg [data-a="1"]');await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.records')).length===4);assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))),JSON.parse(JSON.stringify(full)));
 await p.evaluate(()=>location.hash='records');await p.waitForSelector('#imp',{state:'attached'});for(const r of full.slice(0,3))assert.match(await cell(r.id),/맞은 문항 수 확인 필요/);assert.match(await cell('raw-zero'),/0\/30 맞음/);
 csv=await capture();for(const r of full.slice(0,3))assert.equal(fields(csv,r.id)[7],'');assert.equal(fields(csv,'raw-zero')[7],'0');
 assert.deepEqual(errors,[]);console.log('CORRECT COUNT EVIDENCE OK · analysis and full backup, honest list/compare/result/CSV, raw preserved, explicit zero and verified points/notes');
}finally{await browser.close();}
