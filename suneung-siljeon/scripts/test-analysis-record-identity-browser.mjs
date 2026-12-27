// Actual local browser: backup links belong only to matching exams; unreadable originals are not empty records.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const local={id:'synthetic-same-id',date:'2026-12-24',type:'suneung',sys:'y28',title:'가상 수학',subject:'수학',score:70,max:100,total:30,wrong:[{q:7,a:'1',k:'2',s:false}],right:21,used:1000};
 const foreign={...local,title:'가상 국어',subject:'국어',score:90,total:45,wrong:[{q:7,a:'3',k:'4',s:false}]};
 const independent={...local,id:'independent-id',title:'별도 시험',wrong:[{q:9,a:'1',k:'3',s:false}]};
 const note={status:'done',memo:'복구용 가상 메모',tags:['계산 실수']};
 await p.goto('http://localhost/#records');await p.waitForSelector('#imp',{state:'attached'});
 const put=kv=>p.evaluate(kv=>{for(const [k,v] of Object.entries(kv))localStorage.setItem('md.'+k,v);},kv);
 const raw=k=>p.evaluate(k=>localStorage.getItem('md.'+k),k);
 const upload=async d=>{await p.locator('#imp').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))});await p.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();};
 const reload=async()=>{await p.reload();await p.waitForSelector('#imp',{state:'attached'});};
 await put({records:JSON.stringify([local]),notes:'{}',cuts:'{}'});await reload();
 await upload({v:2,records:[foreign,independent],notes:{'synthetic-same-id:7':note,'independent-id:9':note},cuts:{'synthetic-same-id':[90],'independent-id':[85]}});
 const rows=JSON.parse(await raw('records')),notes=JSON.parse(await raw('notes')),cuts=JSON.parse(await raw('cuts'));
 assert.deepEqual(rows.find(x=>x.id===local.id),local);assert.equal(rows.length,2);
 assert.equal(notes['synthetic-same-id:7'],undefined);assert.equal(cuts['synthetic-same-id'],undefined);assert.equal(notes['independent-id:9'].memo,note.memo);assert.equal(cuts['independent-id'][0],85);
 // Damaged notes and cuts must be preserved instead of treated as empty maps.
 await put({records:JSON.stringify([local]),notes:'null',cuts:'broken'});await reload();
 await upload({v:2,records:[local],notes:{'synthetic-same-id:7':note},cuts:{'synthetic-same-id':[90]}});
 assert.equal(await raw('notes'),'null');assert.equal(await raw('cuts'),'broken');
 // Damaged record source prevents attaching/importing linked exam data, while remaining recovery data is left untouched.
 await put({records:'null',notes:'{}',cuts:'{}'});await reload();
 await upload({v:2,records:[independent],notes:{'independent-id:9':note},cuts:{'independent-id':[85]}});
 assert.equal(await raw('records'),'null');assert.equal(await raw('notes'),'{}');assert.equal(await raw('cuts'),'{}');
 assert.deepEqual(errors,[]);console.log('ANALYSIS RECORD IDENTITY BROWSER OK');
}finally{await browser.close();}
