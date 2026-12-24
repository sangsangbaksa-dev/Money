// 가상 성적·오답 기록 삭제 시 저장 오류와 계정 변경에서 일부만 삭제되지 않아야 합니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch();
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const record=id=>({id,date:'2026-12-22',title:'가상 시험 '+id,type:'suneung',subject:'수학',sys:'y28',mathLayout:'sample28',score:96,max:100,total:30,right:29,used:3000,wrong:[{q:22,a:'3',k:'23',s:true}]});
 const seed={seenWelcome:true,mig:1,records:[record('synthetic'),record('synthetic:child')],notes:{'synthetic:22':{status:'open',memo:'가상 메모'},'synthetic:child:22':{status:'open',memo:'다른 기록'}},cuts:{synthetic:[90], 'synthetic:child':[95]},revived:['synthetic','other'],deleted:Array.from({length:501},(_,i)=>'prior'+i)};
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
 await p.addInitScript(data=>{if(!sessionStorage.getItem('on')){sessionStorage.setItem('on','1');for(const [k,v] of Object.entries(data))localStorage.setItem('md.'+k,JSON.stringify(v));}const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(this===localStorage&&k===window.failKey)throw new DOMException('full','QuotaExceededError');return set.call(this,k,v)};},seed);
 await p.goto('http://localhost/#records');await p.waitForSelector('.rec');
 const keys=['records','notes','cuts','revived','deleted'];
 const snap=()=>p.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,JSON.parse(localStorage.getItem('md.'+k))])),keys);
 const before=await snap();
 const askDelete=async()=>{const item=p.locator('.rec').filter({has:p.locator('[data-del="synthetic"]')});if(!await item.getAttribute('open')&&await item.locator('[data-del="synthetic"]').isVisible()===false)await item.locator('summary').click();await item.locator('[data-del="synthetic"]').click();await p.waitForSelector('.dlg');};
 for(const failKey of ['md.notes','md.deleted']){
   await p.evaluate(k=>window.failKey=k,failKey);
   await askDelete();await p.click('.dlg [data-a="1"]');await p.waitForSelector('.toast');
   assert.match(await p.locator('.toast').last().textContent(),/삭제하지 못했습니다.*유지/);
   assert.deepEqual(await snap(),before,'부분 삭제: '+failKey);
   await p.reload();await p.waitForSelector('.rec');assert.deepEqual(await snap(),before,'새로고침 뒤 부분 삭제: '+failKey);
 }
 // 확인 창을 띄운 뒤 다른 계정으로 바뀐 경우에는 같은 ID의 새 자료를 삭제하지 않습니다.
 await askDelete();await p.evaluate(()=>localStorage.setItem('md.owner',JSON.stringify('synthetic-new-owner')));
 await p.click('.dlg [data-a="1"]');assert.match(await p.locator('.toast').last().textContent(),/계정 또는 화면/);assert.deepEqual(await snap(),before);
 await p.evaluate(()=>localStorage.removeItem('md.owner'));
 await askDelete();await p.click('.dlg [data-a="1"]');await p.waitForFunction(()=>document.querySelectorAll('.rec').length===1);
 const after=await snap();
 assert.deepEqual(after.records,[before.records[1]]);assert.deepEqual(after.notes,{'synthetic:child:22':seed.notes['synthetic:child:22']});assert.deepEqual(after.cuts,{'synthetic:child':[95]});assert.deepEqual(after.revived,['other']);
 assert.deepEqual(after.deleted,[...seed.deleted,'synthetic'],'아직 동기화하지 않은 삭제 ID 유실');
 await p.reload();await p.waitForSelector('.rec');assert.deepEqual(await snap(),after);assert.deepEqual(errors,[]);
 console.log('RECORD DELETE OK · rollback, account guard, related records and offline tombstones');
}finally{await browser.close();}
