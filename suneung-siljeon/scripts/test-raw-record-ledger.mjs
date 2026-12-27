// Actual record-list, analysis export/import and deletion handlers on synthetic local data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {rawRecordLedger} from '../public/js/lib/exam-record.js';
const source={snapshot:()=>({})};
globalThis.localStorage={getItem:()=>null};assert.deepEqual(rawRecordLedger(source),{ok:true,rows:[]});
for(const bad of ['null','{}','broken']){globalThis.localStorage={getItem:()=>bad};assert.deepEqual(rawRecordLedger(source),{ok:false,rows:null});}
globalThis.localStorage={getItem:()=>JSON.stringify([{id:'disk'}])};
assert.deepEqual(rawRecordLedger(source),{ok:false,rows:null});
assert.deepEqual(rawRecordLedger({snapshot:()=>({'md.records':'[null,{"id":"memory"}]'})}),{ok:true,rows:[null,{id:'memory'}]});
assert.deepEqual(rawRecordLedger({snapshot:()=>({'md.records':'{}'})}),{ok:false,rows:null});
delete globalThis.localStorage;
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch();
const base={type:'suneung',sys:'y28',subject:'수학',total:30,wrong:[{q:7,a:'1',k:'2'}],max:100,score:80};
const legacy={...base,id:'legacy',title:'이전 기록',date:'2026-12-23',score:'70',max:undefined,extra:'원본',wrong:[{q:'07',a:'1',k:'2'},null]},bad={...base,id:'bad',title:'손상 기록',date:'wrong-date',total:999,score:-20,max:0,subject:'',wrong:[{q:'NaN',a:'1'}]},target={...base,id:'target',title:'삭제 시험',date:'2026-12-24'},later={...base,id:'later',title:'나중 시험',date:'2026-12-25'},rows=[later,legacy,null,bad,target,'복구 필요'].map(v=>v===undefined?null:v),canonical=JSON.parse(JSON.stringify(rows));
const notes={'target:7':{status:'open',memo:'삭제 대상'},'legacy:07':{status:'open',memo:'남겨 둘 오답'}};
const errors=[],p=await browser.newPage({serviceWorkers:'block'});p.on('pageerror',e=>errors.push(e.message));
await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
await p.addInitScript(({rows,notes})=>{if(!sessionStorage.getItem('raw-seeded')){sessionStorage.setItem('raw-seeded','1');localStorage.setItem('md.records',JSON.stringify(rows));localStorage.setItem('md.notes',JSON.stringify(notes));localStorage.setItem('md.recPick',JSON.stringify('수학'));}Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{window.copied=s;}}});},{rows:canonical,notes});
const get=k=>p.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)||'null'),k),raw=()=>p.evaluate(()=>localStorage.getItem('md.records'));
const set=rows=>p.evaluate(rows=>localStorage.setItem('md.records',JSON.stringify(rows)),rows);
const redraw=()=>p.evaluate(async()=>{const {records}=await import('/views/records.js');records();});
const backup=async()=>{await p.locator('.rbackup details summary').click();await p.click('#cp');};
const selectTarget=async()=>{const d=p.locator('details.rec').filter({hasText:'삭제 시험'});await d.locator('summary').click();await d.locator('[data-del="target"]').click();};
try{
 await p.goto('http://localhost/#records');await p.waitForSelector('#imp',{state:'attached'});
 await backup();const copied=JSON.parse(await p.evaluate(()=>window.copied));assert.deepEqual(copied.records,canonical.filter(r=>r&&typeof r==='object'));assert.equal(Object.hasOwn(copied.records.find(r=>r.id==='legacy'),'max'),false);assert.match(await p.locator('.toast').last().innerText(),/2개.*제외/);assert.deepEqual(await get('records'),canonical);
 // A stale rendered row cannot authorize deletion of a replacement before
 // the button is clicked, and the dialog is not even displayed.
 const changedBefore=canonical.map(r=>r?.id==='target'?{...r,memo:'클릭 전 다른 탭 수정'}:r);await set(changedBefore);await selectTarget();await p.locator('.toast').filter({hasText:'시험 기록이 바뀌었습니다'}).last().waitFor();assert.equal(await p.locator('.dlg').count(),0);assert.deepEqual(await get('records'),changedBefore);
 await set(canonical);await redraw();
 // Change exactly the selected row while the dialog is open. It cannot be deleted.
 await selectTarget();await p.waitForSelector('.dlg');const changed=canonical.map(r=>r?.id==='target'?{...r,memo:'다른 탭 수정'}:r);await set(changed);await p.click('.dlg [data-a="1"]');await p.locator('.dlg').waitFor({state:'detached'});await p.locator('.toast').filter({hasText:'시험 기록이 바뀌었습니다'}).last().waitFor();assert.deepEqual(await get('records'),changed);assert.deepEqual(await get('notes'),notes);
 // After a fresh render, deletion removes only the selected exact row and its notes.
 await redraw();await selectTarget();await p.waitForSelector('.dlg');await p.click('.dlg [data-a="1"]');await p.waitForFunction(()=>!JSON.parse(localStorage.getItem('md.records')).some(r=>r?.id==='target'));const remaining=changed.filter(r=>r?.id!=='target');assert.deepEqual(await get('records'),remaining);assert.deepEqual(await get('notes'),{'legacy:07':notes['legacy:07']});
 // An unrelated analysis import appends without sorting or normalizing survivors.
 const added={...base,id:'new',date:'2026-12-01',title:'추가 시험'};
 await p.setInputFiles('#imp',{name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[added]}))});await p.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();assert.deepEqual((await get('records')).slice(0,remaining.length),remaining);assert.equal((await get('records')).at(-1).id,'new');
 // Malformed top-level source: export does not silently emit [] or replace clipboard.
 await p.evaluate(()=>{localStorage.setItem('md.records','{broken');window.copied='unchanged';});await redraw();await backup();await p.locator('.toast').filter({hasText:'분석 백업을 중단했습니다'}).waitFor();assert.equal(await p.evaluate(()=>window.copied),'unchanged');assert.equal(await raw(),'{broken');
 assert.deepEqual(errors,[]);console.log('RAW RECORD LEDGER OK · precise raw export, source hold, modal revision, unrelated survivor order and import append');
}finally{await browser.close();}
