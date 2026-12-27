import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const errors=[];
 async function page(w,h,mode,paper=false){
  const p=await browser.newPage({viewport:{width:w,height:h},screen:{width:w,height:h},hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:'reduce'});
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
  await p.addInitScript(({mode,paper})=>{if(localStorage.getItem('md.mig'))return;const cfg={sys:'y28',omr:mode,noise:'off',voice:'off',prep:0};const customExams=[{id:'synthetic',name:'내가 만든 매우 긴 시험지 제목',q:5,min:10,key:{1:'2',2:'1',3:'1',4:'1',5:'1'},pts:{1:20,2:20,3:20,4:20,5:20},...(paper?{paper:{pages:1}}:{})}];for(const [k,v] of Object.entries({mig:1,seenWelcome:true,cfg,customExams}))localStorage.setItem('md.'+k,JSON.stringify(v));},{mode,paper});
  await p.goto('http://localhost/#omrscan');await p.waitForSelector('[data-cstart]');
  // Both explicit starts are reachable even on a small portrait phone.
  const buttons=await p.locator('.cestarts button').evaluateAll(bs=>bs.map(b=>({x:b.getBoundingClientRect().x,right:b.getBoundingClientRect().right})));
  assert.ok(buttons.every(b=>b.x>=0&&b.right<=w+1));
  return p;
 }
 const run=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run);
 const phone=await page(320,640,'paper');
 assert.equal(await phone.getByRole('button',{name:'화면 OMR'}).count(),1);
 await phone.locator('[data-cstart]').tap();await phone.waitForSelector('#omr');
 assert.equal((await run(phone)).cfg.omr,'digital');
 const q=phone.locator('#omr .b[data-q="1"][data-v="2"]');await q.tap();
 await phone.reload();await phone.waitForSelector('#omr');assert.ok(await q.evaluate(e=>e.classList.contains('on')));
 assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('md.cfg')).omr),'paper','normal exam preference overwritten');
 // Digital mode still auto-grades the saved template, not a paper exit.
 await phone.locator('#submit').tap();await phone.locator('.dlg [data-a="1"]').tap();
 await phone.waitForSelector('.scorebig');
 const digitalRecords=await phone.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]'));
 assert.equal(digitalRecords.length,1);assert.equal(digitalRecords[0].score,20);
 assert.equal(await phone.locator('#grade-later,#grade-skip').count(),0);
 const printed=await page(390,844,'digital',true);await printed.locator('[data-cpaperstart]').tap();await printed.waitForSelector('.watch-only');
 assert.equal(await printed.locator('#omr').count(),0);assert.equal(await printed.locator('.expaper').count(),0);
 const r=await run(printed);assert.equal(r.cfg.omr,'paper');assert.equal(r.queue[0].ce.paper,undefined);
 assert.equal(await printed.evaluate(()=>JSON.parse(localStorage.getItem('md.customExams'))[0].paper.pages),1);
 await printed.locator('#submit').tap();await printed.locator('.dlg [data-a="1"]').tap();await printed.waitForSelector('body[data-view="score"] #grade-btn');
 assert.ok(await printed.locator('#mine').count(),'paper grade missing manual answer');
 // Paper-only custom exams also offer explicit no-score completion.
 assert.ok(await printed.locator('#grade-later').isVisible());
 assert.ok(await printed.locator('#grade-skip').isVisible());
 assert.ok(await printed.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.AXE_FILE){
  await printed.addScriptTag({path:process.env.AXE_FILE});
  const violations=await printed.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});
  assert.deepEqual(violations,[]);
 }
 const template=await printed.evaluate(()=>JSON.parse(localStorage.getItem('md.customExams')));
 await printed.fill('#paste','21111');await printed.fill('#mine','21-11');
 await printed.locator('#grade-later').tap();await printed.waitForFunction(()=>document.body.dataset.view==='home');
 await printed.reload();await printed.goto('http://localhost/#setup');await printed.locator('#resume').tap();
 await printed.waitForSelector('#mine');assert.equal(await printed.inputValue('#paste'),'21111');assert.equal(await printed.inputValue('#mine'),'21-11');
 await printed.locator('#grade-skip').tap();await printed.locator('.dlg [data-a="0"]').tap();
 assert.equal(await printed.inputValue('#mine'),'21-11');assert.equal(await printed.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);
 await printed.locator('#grade-skip').tap();await printed.locator('.dlg [data-a="1"]').tap();await printed.waitForFunction(()=>document.body.dataset.view==='home');
 assert.deepEqual(await printed.evaluate(()=>JSON.parse(localStorage.getItem('md.customExams'))),template);
 assert.equal(await printed.evaluate(()=>JSON.parse(localStorage.getItem('md.records')||'[]').length),0);
 await printed.reload();await printed.goto('http://localhost/#setup');assert.equal(await printed.locator('#resume').count(),0);
 const tablet=await page(820,1180,'paper');await tablet.locator('[data-cstart]').tap();await tablet.waitForSelector('#omr-display');await tablet.locator('#omr-display').tap();assert.equal(await tablet.locator('#omr').isVisible(),false);await tablet.reload();await tablet.waitForSelector('.watch-only');await tablet.locator('#omr-display').tap();assert.equal(await tablet.locator('#omr').isVisible(),true);
 assert.deepEqual(errors,[]);console.log('CUSTOM ANSWER MODE OK · phone digital auto-grade, printed defer/resume/cancel/skip without score, linked file retained, tablet toggle');
}finally{await browser.close();}
