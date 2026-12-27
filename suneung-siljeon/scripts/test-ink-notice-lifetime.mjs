// Actual offline Chromium: an exam notice must not move a currently drawn identity stroke.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');
 await p.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:'one',subject:'kor',korC:0,mathC:0,tam:['생활과 윤리','사회·문화'],prep:'0',omr:'digital',noise:'off',voice:'off'});});
 await p.click('[data-jump=id]');await p.click('#omr-pen');await p.locator('#exam-notice').waitFor({state:'hidden'});
 await p.clock.install();
 const notice=()=>p.locator('#exam-notice'),toast=msg=>p.evaluate(async msg=>{const {toast}=await import('/js/core/ui.js');toast(msg);},msg);
 const model=()=>p.evaluate(async()=>{const {S}=await import('/js/core/state.js');return S.curSess.idInk;});
 const raw=()=>p.evaluate(()=>{const x=JSON.parse(localStorage.getItem('md.examRun'));return x.run.queue[x.run.i].idInk;});
 const rect=k=>p.locator(`[data-ink=${k}] .ink-layer`).boundingBox();
 const active=k=>p.locator(`[data-ink=${k}] .ink-layer[data-ink-active]`).count();
 const down=async k=>{const r=await rect(k);await p.mouse.move(r.x+r.width*.2,r.y+r.height*.5);await p.mouse.down();assert.equal(await active(k),1);return r;};
 const move=async r=>{for(let i=1;i<8;i++)await p.mouse.move(r.x+r.width*(.2+i*.03),r.y+r.height*(.5+(i%2?.15:-.15)));};
 for(const [k,center,low,high] of [['hw',36,25.2,46.8],['nm',21,14.7,27.3]]){
   await toast('현재 수험생 정보를 확인하고 마킹합니다. 시험 시간은 계속 흐릅니다.');
   const r=await down(k);
   await p.clock.runFor(3600);assert.ok(await notice().isVisible(),'획을 그리는 동안 알림이 먼저 닫힘');
   assert.deepEqual(await rect(k),r,'알림 만료 중 답안지 좌표 이동');
   await move(r);await p.mouse.up();assert.equal(await active(k),0);
   const pts=(await model())[k][0], ys=pts.filter((_,i)=>i%2===1);
   assert.ok(Math.abs(ys[0]-center)<.2);assert.ok(ys.some(y=>Math.abs(y-low)<.2));assert.ok(ys.some(y=>Math.abs(y-high)<.2));
   assert.ok(ys.every(y=>y>=low-.2&&y<=high+.2),'필적의 세로 좌표 왜곡');
   assert.deepEqual((await raw())[k][0],pts);
   await p.clock.runFor(150);assert.ok(await notice().isHidden(),'획 종료 후 알림이 남음');
 }
 // A newer urgent message cancels the earlier deferred expiry. Cancel a
 // pointer and verify it saves the accepted stroke once without a stuck marker.
 await toast('현재 안내');await down('nm');await p.clock.runFor(3600);
 await toast('저장 공간이 부족합니다. 저장 공간을 확인해 주세요.');
 assert.equal(await notice().getAttribute('data-urgent'),'true');
 await p.locator('[data-ink=nm] .ink-layer').dispatchEvent('pointercancel',{pointerId:1,pointerType:'mouse'});
 assert.equal(await active('nm'),0);assert.equal((await model()).nm.length,2);
 await p.mouse.up();assert.equal((await model()).nm.length,2);
 await p.clock.runFor(150);assert.match(await notice().innerText(),/저장 공간이 부족/);
 await p.clock.runFor(7000);assert.ok(await notice().isHidden());
 // Actual capture release is also a terminal stroke, not an endless hold.
 await toast('현재 안내');await down('hw');await p.clock.runFor(3600);
 await p.locator('[data-ink=hw] .ink-layer').evaluate(el=>{if(el.hasPointerCapture(1))el.releasePointerCapture(1);});
 await p.mouse.move(35,50);await p.mouse.up();assert.equal(await active('hw'),0);
 assert.equal((await model()).hw.length,2);await p.clock.runFor(150);assert.ok(await notice().isHidden());
 // If an urgent notice first appears after accepted pointerdown, it must
 // stay visible and the stroke must keep its original coordinate transform.
 const beforeArrival=await down('nm');
 await toast('저장 공간이 부족합니다. 저장 공간을 확인해 주세요. 일부 임시 저장 상태를 확인해 주세요.');
 assert.equal(await notice().getAttribute('data-urgent'),'true');
 assert.ok(await notice().isVisible());
 const afterArrival=await rect('nm');
 await move(beforeArrival);await p.mouse.up();
 const arrivalPts=(await model()).nm.at(-1),arrivalY=arrivalPts.filter((_,i)=>i%2===1);
 console.log('INK ARRIVAL GEOMETRY', {before:beforeArrival.y,after:afterArrival.y,ys:arrivalY});
 assert.ok(arrivalY.some(y=>Math.abs(y-14.7)<.2)&&arrivalY.some(y=>Math.abs(y-27.3)<.2));
 assert.ok(arrivalY.every(y=>y>=14.5&&y<=27.5),'새 안내 삽입 중 필적 세로 좌표 왜곡');
 assert.deepEqual((await raw()).nm.at(-1),arrivalPts);
 assert.ok(await notice().isVisible(),'새 긴급 안내를 숨김');
 await p.clock.runFor(7000);assert.ok(await notice().isHidden());
 // Going to another view removes the marker; the old timeout does not hide a new exam notice.
 await toast('현재 안내');await down('nm');await p.clock.runFor(3600);
 await p.evaluate(async()=>{const {go}=await import('/js/core/router.js');go('home');});await p.mouse.up();
 assert.equal(await p.locator('[data-ink-active]').count(),0);
 await p.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:'one',subject:'kor',korC:0,mathC:0,tam:['생활과 윤리','사회·문화'],prep:'0',omr:'digital',noise:'off',voice:'off'});});
 await p.waitForSelector('#omr .sheet');await toast('새 시험 안내');
 await p.clock.runFor(150);assert.equal(await notice().innerText(),'새 시험 안내');
 await p.clock.runFor(3500);assert.ok(await notice().isHidden());
 assert.deepEqual(errors,[]);
 console.log('INK NOTICE LIFETIME OK: geometry stable, two persisted strokes, cancel/capture loss/navigation and urgent notice');
}finally{await browser.close();}
