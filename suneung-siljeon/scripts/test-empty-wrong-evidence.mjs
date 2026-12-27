import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch(),p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
try{
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
 const base={date:'2026-12-27',subject:'수학',type:'suneung',sys:'y28',score:95,max:100,total:30},make=(id,extra={})=>({...base,id,title:id,...extra});
 const rows=[make('perfect',{score:100,right:30,wrong:[]}),make('absent'),make('malformed',{wrong:{q:7}}),make('empty-unknown',{wrong:[]}),make('known-number',{wrong:[{q:7,a:'1',k:'2'}]})];
 const file=(name,data)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
 const capture=async()=>{await p.evaluate(()=>location.hash='lf-backup');await p.waitForSelector('#lfbCsv');await p.evaluate(()=>{URL.createObjectURL=blob=>{window.csvPromise=blob.text();return 'blob:synthetic';};HTMLAnchorElement.prototype.click=function(){};});await p.click('#lfbCsv');return p.evaluate(()=>window.csvPromise);};
 const fields=(csv,id)=>csv.split(/\r?\n/).map(l=>l.split(',')).find(l=>l[2]===id);
 await p.goto('http://localhost/#records');await p.waitForSelector('#imp',{state:'attached'});await p.setInputFiles('#imp',file('synthetic-analysis.json',{v:2,records:[rows[3]]}));await p.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();assert.equal(await p.locator('.nextsteps .wrongnums').textContent(),'오답 번호 확인 필요');
 await p.setInputFiles('#imp',file('synthetic-analysis.json',{v:2,records:[...rows.slice(0,3),rows[4]],notes:{'known-number:7':{status:'open',memo:'유효 오답 노트'}}}));await p.locator('.toast').filter({hasText:'불러왔습니다'}).last().waitFor();
 const detail=id=>p.locator('details.rec').filter({has:p.locator('summary b',{hasText:new RegExp('^'+id+'$')})});
 for(const r of rows.slice(1,4))assert.match(await detail(r.id).textContent(),/오답 번호 확인 필요/);
 assert.doesNotMatch(await detail('perfect').textContent(),/오답 번호 확인 필요/);assert.match(await detail('known-number').locator('.wl').textContent(),/틀린 번호 7/);
 const canon=await p.evaluate(async()=>{const {wrongItems}=await import('/domain/model.js');return wrongItems().map(n=>({q:n.q,memo:n.memo}));});assert.deepEqual(canon,[{q:7,memo:'유효 오답 노트'}]);
 const csvA=await capture();assert.deepEqual(rows.map(r=>fields(csvA,r.id)[9]),['0','','','','1']);assert.equal(fields(csvA,'absent')[5],'95');
 await p.uncheck('#lfbSafe');await p.setInputFiles('#lfbFile',file('synthetic-full.json',{app:'suneungsiljeon',version:1,data:{'md.records':JSON.stringify(rows)}}));await p.waitForSelector('.dlg');await p.click('.dlg [data-a="1"]');await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.records'))[2]?.wrong?.q===7);
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))),rows);
 await p.evaluate(()=>location.hash='records');await p.waitForSelector('#imp',{state:'attached'});for(const r of rows.slice(1,4))assert.match(await detail(r.id).textContent(),/오답 번호 확인 필요/);assert.doesNotMatch(await detail('perfect').textContent(),/오답 번호 확인 필요/);assert.match(await detail('known-number').locator('.wl').textContent(),/틀린 번호 7/);
 const csvB=await capture();assert.deepEqual(rows.map(r=>fields(csvB,r.id)[9]),['0','','','','1']);
 await p.click('#lfbExport');const backup=JSON.parse(await p.evaluate(()=>window.csvPromise));assert.deepEqual(JSON.parse(backup.data['md.records']),rows);
 // A verified full correct count with an explicit empty wrong list is true zero.
 await p.evaluate(async row=>{localStorage.setItem('md.records',JSON.stringify([row]));location.hash='records';},rows[0]);await p.waitForSelector('.nextsteps .wrongnums');assert.equal(await p.locator('.nextsteps .wrongnums').textContent(),'없음');
 assert.deepEqual(errors,[]);console.log('EMPTY WRONG EVIDENCE OK · analysis and full import, unknown blank vs genuine zero, known wrong and note preserved, exact raw export');
}finally{await browser.close();}
