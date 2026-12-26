import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {examDevice,defaultAnswerMode} from '../public/js/domain/data.js';
import {fillCandidate} from './candidate-fixture.mjs';
assert.equal(examDevice({width:390,height:844},1,false),'phone');
assert.equal(examDevice({width:844,height:390},1,false),'phone');
assert.equal(examDevice({width:768,height:1024},1,true),'tablet');
assert.equal(examDevice({width:390,height:844},0,false),'desktop');
assert.equal(defaultAnswerMode(null),'digital');
assert.equal(defaultAnswerMode('digital'),'digital');
assert.equal(defaultAnswerMode('paper'),'paper');
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
const pageFor=async(kind,width,height)=>{
 const mobile=kind!=='desktop',p=await browser.newPage({viewport:{width,height},screen:{width,height},hasTouch:mobile,isMobile:mobile,serviceWorkers:'block',reducedMotion:'reduce'});
 p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});
  const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>{if(!localStorage.getItem('md.cfg'))localStorage.setItem('md.cfg',JSON.stringify({sys:'y28',scope:'one',subject:'kor',omr:'digital',noise:'off',voice:'off',prep:'0'}));});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');return p;
};
const audit=async(p,label)=>{
 if(!process.env.AXE_FILE)return;
 await p.addScriptTag({path:process.env.AXE_FILE});
 const violations=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});
 assert.deepEqual(violations,[],label);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' 가로 넘침');
};
const read=async p=>p.evaluate(()=>{const q=JSON.parse(localStorage.getItem('md.examRun')).run.queue[0];return {t0:q.t0,id:q.recordId,marks:q.marks,hidden:q.omrHidden};});
try{
 const phone=await pageFor('phone',390,844);
 assert.equal(await phone.inputValue('[name=omr]'),'digital','휴대폰도 처음부터 OMR');
 // 옛 버전이 남긴 'OMR 없음'(기기 값, 계정으로 옮겨 온 설정)은 따르지 않고, 홈에서 바로 시작해도 답안지가 나옵니다
 await phone.evaluate(()=>{localStorage.setItem('suneung-siljeon-answer-mode-phone','paper');const c=JSON.parse(localStorage.getItem('md.cfg'));c.omr='paper';localStorage.setItem('md.cfg',JSON.stringify(c));localStorage.setItem('md.seenWelcome','true');});
 await phone.goto('http://localhost/#home');await phone.reload();await phone.waitForSelector('#quick-go');await phone.locator('#quick-go').tap();await phone.waitForSelector('#omr .omr.sheet');assert.ok(await phone.locator('#omr').isVisible());
 await phone.evaluate(()=>localStorage.removeItem('md.examRun'));await phone.goto('http://localhost/#setup');await phone.reload();await phone.waitForSelector('#f');
 await phone.selectOption('[name=omr]','paper');
 assert.match(await phone.locator('#exam-summary').innerText(),/OMR 없음/);await audit(phone,'휴대폰 설정');
 await phone.locator('#f [type=submit]').tap();await phone.waitForSelector('.examtop.watch-only');
 assert.equal(await phone.locator('#omr').count(),0);assert.ok(await phone.locator('.ana').isVisible());await audit(phone,'휴대폰 시계');
 if(process.env.WATCH_SHOTS)await phone.screenshot({path:'/tmp/waldo-watch-phone.png'});
 await phone.locator('#submit').tap();await phone.locator('.dlg [data-a="1"]').tap();await phone.waitForSelector('#mine');
 await phone.fill('#paste','1'.repeat(45));await phone.fill('#mine','1'.repeat(45));await phone.click('#grade-btn');await phone.waitForSelector('.scorebig');
 await phone.click('#next');await phone.goto('http://localhost/#setup');await phone.waitForSelector('#f');
 assert.equal(await phone.inputValue('[name=omr]'),'paper');
 await phone.selectOption('[name=omr]','digital');await phone.reload();await phone.waitForSelector('#f');assert.equal(await phone.inputValue('[name=omr]'),'digital','명시적으로 고른 휴대폰 OMR 유지');
 await phone.locator('#f [type=submit]').tap();await phone.waitForSelector('#omr');assert.ok(await phone.locator('#omr').isVisible());
 assert.equal(await phone.locator('#omr-display').count(),0);
 assert.deepEqual(phone.errors,[]);await phone.close();
 for(const [w,h] of [[844,390],[320,568]]){
   const small=await pageFor('phone',w,h);await small.selectOption('[name=omr]','paper');await audit(small,'작은 화면 설정 '+w);
   await small.locator('#f [type=submit]').tap();await small.waitForSelector('.watch-only');assert.equal(await small.locator('#omr').count(),0);await audit(small,'작은 화면 시계 '+w);
   if(w>h){const face=await small.locator('.watch-only .ana').boundingBox();assert.ok(face.width>=h*.4,'가로 휴대폰 시계가 작음');assert.ok(Math.abs(face.x+face.width/2-w/2)<16,'가로 휴대폰 시계가 중앙에서 벗어남');}
   if(process.env.WATCH_SHOTS)await small.screenshot({path:'/tmp/waldo-watch-small-'+w+'.png'});await small.close();
 }
 const desktop=await pageFor('desktop',390,844);assert.equal(await desktop.inputValue('[name=omr]'),'digital','좁힌 PC를 휴대폰으로 혼동');await desktop.close();
 for(const [w,h] of [[768,1024],[1024,768]]){
   const pad=await pageFor('tablet',w,h);assert.equal(await pad.inputValue('[name=omr]'),'digital');
   await pad.locator('#f [type=submit]').tap();await pad.waitForSelector('#omr');await fillCandidate(pad);
   await pad.locator('#omr .b[data-q="1"][data-v="3"]').tap();const before=await read(pad);
   await pad.locator('#watch-size').tap();
   assert.equal(await pad.locator('#watch-size').getAttribute('aria-expanded'),'true');
   assert.equal(await pad.locator('#watch-size').getAttribute('aria-label'),'손목시계 축소');
   await pad.locator('#omr-display').tap();assert.equal(await pad.locator('#omr').isVisible(),false);
   // Without a reload, the hidden full screen resets the smaller watch and its labels.
   await pad.locator('#omr-display').tap();
   assert.equal(await pad.locator('.watch-expanded').count(),0);
   assert.equal(await pad.locator('#watch-size').getAttribute('aria-expanded'),'false');
   assert.equal(await pad.locator('#watch-size').getAttribute('aria-label'),'손목시계 확대');
   assert.equal(await pad.locator('#watch-size').getAttribute('title'),'손목시계 확대');
   await pad.locator('#omr-display').tap();assert.ok(await pad.locator('.watch-only').isVisible());
   assert.equal(await pad.locator('#omr-display').getAttribute('aria-expanded'),'false');
   assert.ok(await pad.evaluate(()=>document.querySelector('.examtop').getBoundingClientRect().top>=-1),'전환 뒤 교시 제목이 화면 위로 잘림');await audit(pad,'태블릿 시계 '+w);
   await pad.evaluate(()=>document.activeElement.blur());await pad.keyboard.press('?');assert.equal(await pad.locator('.keysheet').count(),0,'숨긴 OMR에서 단축키 팝업');await pad.keyboard.press('2');assert.deepEqual((await read(pad)).marks,before.marks,'숨긴 OMR에 키보드 답안 입력');
   assert.ok(await pad.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'시계 화면 넘침');
   const clock=(await pad.locator('.watch-only .ana').boundingBox());assert.ok(clock.width>=Math.min(w,h)*.28, '태블릿 시계가 지나치게 작음: '+clock.width);
   if(process.env.WATCH_SHOTS)await pad.screenshot({path:'/tmp/waldo-watch-'+w+'.png'});
   await pad.reload();await pad.waitForSelector('.watch-only');assert.equal(await pad.locator('#omr').isVisible(),false);
   const after=await read(pad);assert.deepEqual([after.t0,after.id,after.marks],[before.t0,before.id,before.marks]);
   await pad.locator('#omr-display').tap();await pad.waitForSelector('#omr .b.on[data-q="1"]');
   await audit(pad,'태블릿 OMR '+w);await pad.evaluate(()=>document.activeElement.blur());await pad.keyboard.press('?');await pad.locator('.keysheet').waitFor();await pad.locator('.keysheet [data-a="1"]').click();assert.equal(await pad.locator('#omr .b.on[data-q="1"]').getAttribute('data-v'),'3');assert.equal(await pad.locator('#nm').inputValue(),'가상수험생');
   await pad.locator('#omr-display').tap();await pad.locator('#submit').tap();await pad.locator('.dlg [data-a="1"]').tap();await pad.waitForSelector('#paste');
   assert.equal(await pad.locator('#mine').count(),0,'화면만 전환했는데 채점 방식 변경');
   await pad.fill('#paste','3'+'1'.repeat(44));await pad.click('#grade-btn');await pad.waitForSelector('.scorebig');
   assert.equal(await pad.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))[0].right),1);
   await pad.click('#next');await pad.goto('http://localhost/#setup');await pad.waitForSelector('#f');
   await pad.selectOption('[name=omr]','paper');await pad.reload();await pad.waitForSelector('#f');assert.equal(await pad.inputValue('[name=omr]'),'paper');
   await pad.locator('#f [type=submit]').tap();await pad.waitForSelector('.watch-only');assert.equal(await pad.locator('#omr').count(),0);
   assert.deepEqual(pad.errors,[]);await pad.close();
 }
 console.log('DEVICE WATCH MODE OK: phone default/no OMR, durable explicit choice, tablet toggle both orientations and unchanged timer/marks/scoring');
}finally{await browser.close();}
