import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try {
 const c=await browser.newContext({timezoneId:'Asia/Seoul',viewport:{width:390,height:844},serviceWorkers:'block'}),A=await c.newPage(),B=await c.newPage(),errors=[];
 for(const p of [A,B])p.on('pageerror',e=>errors.push(e.message));
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await A.addInitScript(()=>{if(localStorage.getItem('md.mig'))return;const rec={id:'synthetic',date:'2026-12-24',type:'suneung',subject:'국어',title:'가상 시험',score:98,max:100,right:44,total:45,wrong:[{q:7,a:'1',k:'2',s:false}]};for(const [k,v] of Object.entries({mig:1,seenWelcome:true,records:[rec],notes:{'synthetic:7':{status:'open',tries:0,due:'2026-12-25'}},noteF:{st:'open',s:'전체',u:'전체'}}))localStorage.setItem('md.'+k,JSON.stringify(v));});
 await A.goto('http://localhost/#notes');await A.waitForSelector('[data-try="1"]');await B.goto('http://localhost/#notes');await B.waitForSelector('[data-try="1"]');
 const set=patch=>B.evaluate(async patch=>(await import('/js/domain/model.js')).setNote('synthetic:7',patch),patch);
 const get=()=>A.evaluate(()=>JSON.parse(localStorage.getItem('md.notes'))['synthetic:7']);
 const due=await B.evaluate(async()=>(await import('/js/core/util.js')).addDays((await import('/js/core/util.js')).today(),3));
 await set({tries:2,due,memo:'다른 탭 메모'});
 const snapshot=await get();await A.click('[data-try="1"]');await A.getByText('다른 화면에서 복습 기록이 바뀌었습니다.',{exact:false}).waitFor();
 assert.deepEqual(await get(),snapshot);await A.getByText('2번 다시 풂',{exact:false}).waitFor();
 await A.click('[data-try="1"]');const changed=await get();
 assert.equal(changed.tries,3);assert.equal(changed.memo,'다른 탭 메모');
 const expected=await A.evaluate(async()=>(await import('/js/core/util.js')).addDays((await import('/js/core/util.js')).today(),4));
 assert.equal(changed.due,expected);
 await A.waitForTimeout(900);await A.click('[data-try="1"]');assert.equal((await get()).tries,4,'normal repeated wrong attempt remains valid');
 await A.waitForTimeout(900);await set({status:'done',solved:'2026-12-26'});const done=await get();
 await A.click('[data-try="1"]');await A.waitForFunction(()=>!document.querySelector('[data-id="synthetic:7"]'));assert.deepEqual(await get(),done);
 await A.locator('[data-st="done"]').click();await A.click('details.more > summary');await A.waitForSelector('[data-toggle]');await set({status:'open',solved:''});const open=await get();
 await A.click('[data-toggle]');assert.deepEqual(await get(),open);
 await A.locator('[data-st="open"]').click();await A.waitForSelector('[data-try="1"]');
 await B.evaluate(()=>localStorage.setItem('md.records','[]'));await A.click('[data-try="1"]');assert.deepEqual(await get(),open);
 // 잘못 누른 결과 되돌리기: 날짜·횟수·복습 기록이 누르기 전으로
 const read=k=>A.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)),k);
 await A.evaluate(()=>{const rec={id:'u1',date:'2026-12-20',type:'suneung',subject:'국어',title:'가상 시험',score:98,max:100,right:44,total:45,wrong:[{q:7,a:'1',k:'2',s:false}]},p={id:'p1',subject:'수학',title:'가상 문제',date:'2026-12-20',k:'3',mc:true,ai:'풀이',status:'open',tries:0,due:'2026-12-21'};
  for(const [k,v] of Object.entries({records:[rec],notes:{},'st.reviewLog':[],photoNotes:[p],noteF:{st:'open'}}))localStorage.setItem('md.'+k,JSON.stringify(v));});
 await A.goto('http://localhost/#notes');await A.reload();await A.waitForSelector('[data-id="u1:7"] [data-try="1"]');
 await A.click('[data-id="u1:7"] [data-try="1"]');assert.equal((await read('notes'))['u1:7'].tries,1);
 await A.waitForTimeout(450);await A.click('.toast button');assert.deepEqual((await read('notes'))['u1:7'],{});assert.deepEqual(await read('st.reviewLog'),[]);await A.waitForSelector('[data-id="u1:7"] [data-try="1"]');
 // 사진 풀이: 다른 탭에서 먼저 복습한 문제를 한 번 더 세지 않음
 await B.goto('http://localhost/#notes');await B.reload();
 for(const p of [A,B]){await p.click('[data-st="photo"]');await p.waitForSelector('[data-pid="p1"] [data-try="1"]');}
 await B.click('[data-pid="p1"] [data-try="1"]');assert.equal((await read('photoNotes'))[0].tries,1);
 await A.click('[data-pid="p1"] [data-try="1"]');await A.getByText('다른 화면에서 복습 기록이 바뀌었습니다.',{exact:false}).waitFor();assert.equal((await read('photoNotes'))[0].tries,1);
 assert.deepEqual(errors,[]);console.log('STALE NOTE REVIEW OK · two tabs progress, correct gap, normal repeat, solved and deleted protections');
}finally{await browser.close();}
