// Offline browser with a synthetic local question sheet: hidden answer sheet must not accept global marking shortcuts.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const route=r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost'||/\.(mp3|wav|ogg)$/i.test(u.pathname))return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();};
 await p.route('**/*',route);
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
 const customStart=q=>q.evaluate(async()=>{
   const {store}=await import('/js/core/store.js'),{attachPaper}=await import('/js/exam/paperfiles.js'),{customExams}=await import('/js/exam/scan.js'),{startRun}=await import('/js/exam/session.js');
   const ce={id:'fixture',name:'가상 시험지',min:50,q:10,short:[],nch:{},pts:{},key:{},at:Date.now()};
   store.set('customExams',[ce]);
   const c=document.createElement('canvas');c.width=200;c.height=300;c.getContext('2d').fillText('Synthetic question page',20,30);
   const file=new File([await new Promise(r=>c.toBlob(r))],'fixture.png',{type:'image/png'});
   if(!await attachPaper(ce.id,[file]))throw Error('fixture attachment failed');
   startRun('naesin',{sys:'y28',ce:customExams()[0],omr:'digital',scope:'one',prep:'0',noise:'off',voice:'off'});
 });
 await customStart(p);
 await p.waitForSelector('.expaper .pp');
 const stored=()=>p.evaluate(()=>{const x=JSON.parse(localStorage.getItem('md.examRun'));return {marks:x.run.queue[x.run.i].marks,cur:x.run.queue[x.run.i].cur,t0:x.run.queue[x.run.i].t0,id:x.run.queue[x.run.i].recordId};});
 const current=()=>p.evaluate(async()=>(await import('/js/core/state.js')).S.cur);
 assert.ok(await p.locator('#omr').isHidden());
 assert.ok(await p.locator('.expaper').isVisible());
 const before=await stored(),q=await current();
 await p.evaluate(()=>document.activeElement.blur());
 await p.keyboard.press('3');await p.keyboard.press('ArrowDown');
 assert.deepEqual(await stored(),before,'hidden answer sheet accepted numeric keyboard input');
 assert.equal(await current(),q,'hidden answer sheet changed question focus');
 await p.locator('[data-pane=ans]').tap();await p.waitForSelector('#omr .r .b');
 await p.evaluate(()=>document.activeElement.blur());await p.keyboard.press('3');
 assert.deepEqual((await stored()).marks['1'],[3]);await p.keyboard.press('ArrowUp');assert.equal(await current(),1);
 await p.locator('[data-pane=paper]').tap();await p.evaluate(()=>document.activeElement.blur());
 const preserved=await stored(),preservedQ=await current();
 await p.keyboard.press('Backspace');await p.keyboard.press('4');await p.keyboard.press('n');await p.keyboard.press('ArrowDown');
 assert.deepEqual(await stored(),preserved);
 assert.equal(await current(),preservedQ);
 await p.reload();await p.waitForSelector('.expaper .pp');assert.ok(await p.locator('#omr').isHidden());
 assert.deepEqual(await stored(),preserved);
 await p.setViewportSize({width:844,height:390});await p.waitForSelector('#omr .r .b');
 // A wider split view shows both panes; its keyboard marking remains available.
 await p.evaluate(()=>document.activeElement.blur());await p.keyboard.press('ArrowDown');await p.keyboard.press('2');
 assert.equal(Object.values((await stored()).marks).filter(m=>m.length).length,2);
 await p.close();
 // Actual landscape tablet with the linked question sheet visible alongside its OMR.
 const pad=await browser.newPage({viewport:{width:1024,height:768},screen:{width:1024,height:768},hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:'reduce'});
 pad.on('pageerror',e=>errors.push(e.message));await pad.route('**/*',route);await pad.goto('http://localhost/#setup');await pad.waitForSelector('#f');await customStart(pad);
 await pad.waitForSelector('.expaper .pp');assert.ok(await pad.locator('#omr .b[data-q="1"][data-v="2"]').isVisible());
 await pad.evaluate(()=>document.activeElement.blur());await pad.keyboard.press('2');
 assert.deepEqual(await pad.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].marks['1']),[2]);await pad.close();
 // Standard 2028 mock exam on a keyboard desktop: numeric and directional controls still work.
 const pc=await browser.newPage({viewport:{width:1280,height:800},serviceWorkers:'block',reducedMotion:'reduce'});
 pc.on('pageerror',e=>errors.push(e.message));await pc.route('**/*',route);await pc.goto('http://localhost/#setup');await pc.waitForSelector('#f');
 await pc.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:'one',subject:'kor',omr:'digital',korC:0,mathC:0,tam:['생활과 윤리','사회·문화'],prep:'0',noise:'off',voice:'off'});});
 await pc.waitForSelector('#omr .r .b');await pc.evaluate(()=>document.activeElement.blur());await pc.keyboard.press('2');await pc.keyboard.press('3');
 assert.deepEqual(await pc.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].marks),{'1':[2],'2':[3]});await pc.close();
 assert.deepEqual(errors,[]);
 console.log('MOBILE PAPER KEYBOARD OK: hidden OMR cannot change; visible answer and landscape split shortcuts preserved');
}finally{await browser.close();}
