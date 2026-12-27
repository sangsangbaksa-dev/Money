// 실제 브라우저의 두 백업 화면과 윤년 달력 날짜를 가상 데이터로 검사합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {validDay} from '../public/js/lib/calendar-day.js';
import {validBackupEntry} from '../public/js/lib/backup-data.js';
import {pomoDays} from '../public/js/lib/pomo-clock.js';
import {quizLog,addRound} from '../public/js/domain/cardquiz.js';
assert.ok(validDay('2024-02-29')&&validDay('2000-02-29'));for(const bad of ['2025-02-29','1900-02-29','2026-04-31','2026-13-01','2026-01-00','0000-01-01'])assert.equal(validDay(bad),false);
assert.ok(validBackupEntry('md.records',[{id:'leap',date:'2024-02-29'}]));assert.ok(validBackupEntry('md.records',[{id:'legacy'}]));
for(const key of ['md.records','md.study','md.exams'])assert.equal(validBackupEntry(key,[{id:'bad',date:'2025-02-29'}]),false);assert.equal(validBackupEntry('md.goals',{dday:{date:'2026-04-31'}}),false);
const badDays={'2025-02-29':60,'2024-02-29':120,'2026-13-01':30};
assert.deepEqual(pomoDays({days:badDays,paused:true,dur:210,left:0,start:1}),{'2024-02-29':120});
assert.deepEqual(quizLog({days:badDays}).days,{'2024-02-29':120});assert.deepEqual(addRound({days:badDays},'2026-13-01').days,{'2024-02-29':120});
assert.equal(validBackupEntry('md.study',[{date:'2026-12-23',sec:-120}]),false);
assert.equal(validBackupEntry('md.exams',[{date:'2026-12-23',name:''}]),false);
assert.equal(validBackupEntry('md.records',[{id:'r',date:'2026-12-23',score:'bad'}]),false);
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch();
try{
 const page=await browser.newPage({serviceWorkers:'block'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
 await page.goto('http://localhost/#records');await page.waitForSelector('#imp',{state:'attached'});
 const records=['2025-02-29','2026-04-31','2026-13-01','2024-02-29'].map((date,i)=>({id:'rec'+i,date,subject:'수학',score:80,max:100,total:30,wrong:[]}));
 const study=records.map((r,i)=>({id:'study'+i,date:r.date,subject:'수학',sec:300}));
 const exams=records.map((r,i)=>({id:'exam'+i,date:r.date,name:'가상 시험 '+i}));
 const todos=Object.fromEntries(records.map(r=>[r.date,[{t:'가상 할 일'}]]));
 await page.setInputFiles('#imp',{name:'calendar.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records,study,exams,todos,goals:{dday:{label:'가상',date:'2026-04-31'},targets:{수학:90}}}))});
 await page.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();
 const r=await page.evaluate(()=>({records:JSON.parse(localStorage.getItem('md.records')).map(x=>x.date),study:JSON.parse(localStorage.getItem('md.study')).map(x=>x.date),exams:JSON.parse(localStorage.getItem('md.exams')).map(x=>x.date),todos:Object.keys(JSON.parse(localStorage.getItem('md.todos'))),goals:JSON.parse(localStorage.getItem('md.goals')).dday.date,notice:[...document.querySelectorAll('.toast')].map(x=>x.textContent)}));
 for(const k of ['records','study','exams','todos'])assert.deepEqual(r[k],['2024-02-29']);assert.equal(r.goals,'');assert.match(r.notice.join(' '),/날짜가 깨진 기록 3개/);assert.deepEqual(errors,[]);

 // 형식 오류와 동일 ID 충돌을 구분해 알려 복원 결과를 오해하지 않게 합니다.
 const malformed={v:2,records:[null,{id:{},date:'2026-12-23'},{id:'x'.repeat(65),date:'2026-12-23'},{id:'rec3',date:'2024-02-29',score:0}],cuts:{rec3:[90,80]}};
 await page.setInputFiles('#imp',{name:'bad-shape.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(malformed))});
 await page.locator('.toast').filter({hasText:'형식이 맞지 않는 시험 기록'}).waitFor();
 const summary=await page.evaluate(()=>({saved:JSON.parse(localStorage.getItem('md.records')),cuts:JSON.parse(localStorage.getItem('md.cuts')),notice:[...document.querySelectorAll('.toast')].at(-1)?.textContent||''}));
 assert.deepEqual(summary.saved.map(x=>x.id),['rec3']);assert.equal(summary.saved[0].score,80);assert.equal(summary.cuts?.rec3,undefined);assert.match(summary.notice,/형식.*3개/);assert.match(summary.notice,/시험 ID가 같지만 내용이 다른 1개 묶음/);assert.match(summary.notice,/새 시험 기록.*없/);
 // Same ID and actual grading body, with mutable grade/memo differences, is
 // still a normal duplicate. Its linked cuts may be restored, unlike above.
 await page.setInputFiles('#imp',{name:'same-record.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[{...records[3],grade:2,memo:'가상 옛 메모'}],cuts:{rec3:[92,82]}}))});
 await page.locator('.toast').filter({hasText:'이미 있는 시험 기록 1개'}).waitFor();
 const duplicate=await page.evaluate(()=>({saved:JSON.parse(localStorage.getItem('md.records')),cuts:JSON.parse(localStorage.getItem('md.cuts')),notice:[...document.querySelectorAll('.toast')].at(-1)?.textContent||''}));
 assert.deepEqual(duplicate.saved,summary.saved);assert.deepEqual(duplicate.cuts.rec3.slice(0,2),[92,82]);assert.match(duplicate.notice,/이미 있는 시험 기록 1개/);assert.doesNotMatch(duplicate.notice,/내용이 다른/);
 // 실제 다운로드는 성공하고 브라우저에 남은 임시 URL은 회수됩니다.
 await page.evaluate(()=>{const revoke=URL.revokeObjectURL;window.revoked=[];URL.revokeObjectURL=u=>{window.revoked.push(u);return revoke.call(URL,u);};});
 await page.click('.rbackup summary');
 const [download]=await Promise.all([page.waitForEvent('download'),page.click('#exp')]);
 assert.match(download.suggestedFilename(),/suneungsiljeon-.*\.json$/);await page.waitForFunction(()=>window.revoked.length===1);
 await page.evaluate(()=>location.hash='lf-backup');await page.waitForSelector('#lfbExport');await page.uncheck('#lfbSafe');
 const d={app:'markingday',version:1,data:{'md.records':JSON.stringify([{id:'bad-date',date:'2025-02-29',subject:'수학',score:10,max:100,total:30,wrong:[]}])}};
 await page.setInputFiles('#lfbFile',{name:'invalid-date.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))});
 await page.locator('#lfbMsg .lf-err').waitFor();assert.equal(await page.locator('.dlg').count(),0);
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).map(x=>x.id)),['rec3']);
 // 숫자나 이름이 손상된 전체 백업 역시 현재의 유효한 기록을 덮어쓸 수 없습니다.
 for(const [key,bad,keep] of [['md.study',{id:'bad-sec',date:'2026-12-23',sec:-120},'study3'],['md.exams',{id:'bad-name',date:'2026-12-23',name:''},'exam3'],['md.records',{id:'bad-score',date:'2026-12-23',score:'bad'},'rec3']]){
   await page.setInputFiles('#lfbFile',{name:'invalid-value.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({app:'markingday',version:1,data:{[key]:JSON.stringify([bad])}}))});
   await page.locator('#lfbMsg .lf-err').waitFor();assert.equal(await page.locator('.dlg').count(),0);
   assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).map(x=>x.id),key),[keep]);
 }
 assert.deepEqual(errors,[]);console.log('BACKUP CALENDAR DATE OK · 잘못된 날짜 거부 및 윤년 기록 보존');

}finally{await browser.close()}
