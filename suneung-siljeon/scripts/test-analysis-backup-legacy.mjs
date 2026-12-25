import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch();
const rec={id:'legacy:exam',date:'2026-12-24',subject:'수학',score:80,max:100,total:10,wrong:[{q:'01',a:'1',k:'2'}]};
const old={status:'done',memo:'예전 메모',unit:'수열',tries:4,due:'2027-01-04',solved:'2026-12-25',tags:['시간 부족']};
const row={date:'2026-12-24',subject:'수학',sec:3600};
const backup={v:2,records:[rec],notes:{'legacy:exam:01':old},study:[row,row,{...row,id:'independent-1'},{...row,id:'independent-2'},{...row,manual:1}]};
try{
 async function make(initial){
  const p=await browser.newPage({serviceWorkers:'block'}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await p.addInitScript(initial=>{if(sessionStorage.getItem('legacy-ready'))return;sessionStorage.setItem('legacy-ready','1');for(const [k,v] of Object.entries({...initial,seenWelcome:true,mig:1}))localStorage.setItem('md.'+k,JSON.stringify(v));},initial);
  await p.goto('http://localhost/#records');await p.waitForSelector('#imp',{state:'attached'});return {p,errors};
 }
 const get=p=>p.evaluate(async()=>{const {wrongItems,studyLog}=await import('/js/domain/model.js');const {tagCounts}=await import('/js/widgets/stats.js');return {items:wrongItems().map(({id,status,memo,unit,tries,due,tags})=>({id,status,memo,unit,tries,due,tags})),study:studyLog(),tags:tagCounts('수학'),notes:JSON.parse(localStorage.getItem('md.notes'))};});
 const upload=async(p,data)=>{await p.setInputFiles('#imp',{name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();await p.waitForSelector('#imp',{state:'attached'});};
 const a=await make({records:[rec],notes:backup.notes,study:backup.study});
 const b=await make({});
 // Each legacy identical study session gets a deterministic distinct identity.
 for(const {p,errors} of [a,b]){
  await upload(p,backup);const first=await get(p);assert.equal(first.study.length,5);assert.equal(first.study.reduce((n,x)=>n+x.sec,0),18000);
  assert.equal(new Set(first.study.map(x=>x.id)).size,5);
  assert.equal(first.items[0].status,'done');assert.equal(first.items[0].memo,old.memo);assert.equal(first.items[0].tries,4);assert.equal(first.items[0].due,old.due);
  assert.deepEqual(first.items[0].tags,old.tags);assert.equal(first.notes['legacy:exam:1'].solved,old.solved);assert.equal(first.tags.counts['시간 부족'],1);
  await upload(p,backup);assert.deepEqual(await get(p),first);assert.deepEqual(errors,[]);
 }
 assert.deepEqual((await get(a.p)).study,(await get(b.p)).study);
 // Already-normalized record from an older restore can still recover the old note.
 const c=await make({records:[{...rec,wrong:[{q:1,a:'1',k:'2'}]}],notes:backup.notes,study:[]});
 assert.equal((await get(c.p)).items[0].memo,old.memo);
 await upload(c.p,{...backup,notes:{'legacy:exam:1':{...old,memo:'가져오기 내용'}}});
 assert.equal((await get(c.p)).items[0].memo,old.memo,'existing alias should win incoming canonical');
 await c.p.reload();await c.p.waitForSelector('#imp',{state:'attached'});assert.equal((await get(c.p)).items[0].memo,old.memo);
 assert.deepEqual(c.errors,[]);
 console.log('ANALYSIS BACKUP LEGACY OK · repeated old backup idempotent, distinct equal sessions, canonical note state retained');
}finally{await browser.close();}
