// Local browser: imported grade cuts must fit the linked exam's actual maximum.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--disable-background-networking','--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const rec={id:'fixture-history',date:'2026-12-24',type:'suneung',sys:'y28',title:'가상 한국사',subject:'한국사',score:45,max:50,total:20,wrong:[{q:7,a:'1',k:'2'}]};
 await p.goto('http://localhost/#records');await p.waitForSelector('#imp',{state:'attached'});
 await p.evaluate(r=>{localStorage.setItem('md.records',JSON.stringify([r]));localStorage.setItem('md.cuts','{}');},rec);await p.reload();await p.waitForSelector('#imp',{state:'attached'});
 const getCuts=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.cuts')||'{}'));
 const upload=async cuts=>{await p.locator('#imp').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[rec],cuts:{[rec.id]:cuts}}))});await p.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();};
 for(const bad of [[90,80,70,60,50,40,30,20],[40,'garbage',30],[40,' ',30],[40,35,30,25,20,15,10,5,0]]){
   await upload(bad);assert.deepEqual(await getCuts(),{},'invalid imported cuts must not override a matching exam');
 }
 await upload(['40',35,30,25,20,15,10,5]);assert.deepEqual((await getCuts())[rec.id],[40,35,30,25,20,15,10,5]);
 // An existing valid grade cut remains untouched by a later invalid backup.
 await upload([100,90,80,70,60,50,40,30]);assert.deepEqual((await getCuts())[rec.id],[40,35,30,25,20,15,10,5]);
 assert.deepEqual(errors,[]);console.log('ANALYSIS CUT BOUNDS OK');
}finally{await browser.close();}
