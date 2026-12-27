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
assert.equal(examDevice({width:390,height:844},10,false,true),'desktop','터치 노트북의 좁은 창');
assert.equal(examDevice({width:1280,height:900},10,false,true),'desktop','터치 노트북의 기기별 선택');
assert.equal(examDevice({width:390,height:844},10,true,false),'phone');
assert.equal(defaultAnswerMode(null,'desktop'),'digital');assert.equal(defaultAnswerMode(null,'tablet'),'digital');assert.equal(defaultAnswerMode(null,'phone'),'paper');assert.equal(defaultAnswerMode('digital','phone'),'digital');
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
 assert.equal(await phone.inputValue('[name=omr]'),'paper','휴대폰은 기본 시계·방송');
 // 계정에서 옮긴 OMR 값은 명시적인 현재 기기 선택이 아닙니다. 홈 바로 시작도 휴대폰 기본 시계로 시작합니다.
 await phone.evaluate(()=>{const c=JSON.parse(localStorage.getItem('md.cfg'))||{};c.omr='digital';localStorage.setItem('md.cfg',JSON.stringify(c));localStorage.setItem('md.seenWelcome','true');});
 await phone.goto('http://localhost/#home');await phone.reload();await phone.waitForSelector('#quick-go');await phone.locator('#quick-go').tap();await phone.waitForSelector('.examtop.watch-only');assert.equal(await phone.locator('#omr').count(),0);
 // 이전 버전에서 직접 선택한 기기 설정은 홈 바로 시작에도 복원합니다.
 await phone.evaluate(()=>{localStorage.removeItem('md.examRun');localStorage.setItem('suneung-siljeon-answer-mode-phone','digital');});
 await phone.goto('http://localhost/#home');await phone.reload();await phone.waitForSelector('#quick-go');await phone.locator('#quick-go').tap();await phone.waitForSelector('#omr');assert.equal(await phone.locator('.examtop.watch-only').count(),0);
 // 초가 바뀌어도 시계 문구 노드는 보존해 OMR 전체에 새 진입 효과나 스타일 계산을 유발하지 않습니다.
 assert.equal(await phone.locator('#app.enter').count(),0);
 const clock=await phone.evaluateHandle(()=>{
   const phase=document.querySelector('#phase').firstChild,remain=document.querySelector('#remain').firstChild;
   return {phase,remain,start:remain.textContent};
 });
 await phone.waitForFunction(c=>document.querySelector('#remain').textContent!==c.start,clock,{timeout:6000});
 assert.equal(await clock.evaluate(c=>c.remain===document.querySelector('#remain').firstChild&&c.phase===document.querySelector('#phase').firstChild),true);
 await clock.dispose();
 await phone.evaluate(()=>{localStorage.removeItem('md.examRun');localStorage.removeItem('suneung-siljeon-answer-mode-phone');});await phone.goto('http://localhost/#setup');await phone.reload();await phone.waitForSelector('#f');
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
   await audit(pad,'태블릿 OMR '+w);
   // 화면 전체를 무리하게 줄이지 않고 같은 인쇄 좌표를 확대합니다.
   // 실제 24px 터치 영역의 바깥값도 옆 답으로 잘못 기록되지 않아야 합니다.
   const sizing=await pad.evaluate(()=>{
     const sc=document.querySelector('#exam-sheet-scroll'),sheet=sc.querySelector('.sheet'),a=sheet.querySelector('.r .b'),b=a.nextElementSibling,
       r=a.getBoundingClientRect(),n=b.getBoundingClientRect(),w=sheet.querySelector('#wid0').getBoundingClientRect();
     return {loupe:document.body.classList.contains('loupe'),pitch:n.left-r.left,idWidth:w.width,idHeight:w.height,room:sc.clientHeight,scroll:sc.scrollWidth>sc.clientWidth};
   });
   assert.ok(sizing.loupe&&sizing.pitch>=24&&sizing.idWidth>=24&&sizing.idHeight>=24&&sizing.room>=150&&sizing.scroll,JSON.stringify(sizing));
   await pad.locator('[data-jump=q1]').tap();
   for(const [v,dx] of [[2,-11],[4,11]]){
     const b=pad.locator('#omr .b[data-q="2"][data-v="'+v+'"]');await b.scrollIntoViewIfNeeded();
     const r=await b.boundingBox();await pad.touchscreen.tap(r.x+r.width/2+dx,r.y+r.height/2);
     assert.deepEqual((await read(pad)).marks['2'],[v],'인접 마킹으로 잘못 기록됨');
   }
   // 원래 채점 기대값을 그대로 유지합니다.
   await pad.locator('#omr .b[data-q="2"][data-v="4"]').tap();
   assert.ok(!(await read(pad)).marks['2']?.length,'같은 답을 다시 눌러 지우기');
   await pad.locator('[data-jump=id]').tap();
   const input=pad.locator('#wid0');await input.scrollIntoViewIfNeeded();await input.tap();
   assert.equal(await pad.evaluate(()=>document.activeElement.id),'wid0');
   assert.ok(await pad.evaluate(()=>{const s=document.querySelector('#exam-sheet-scroll');return s.scrollLeft<s.scrollWidth-s.clientWidth;}),'수험번호로 가로 이동');
   await pad.locator('[data-jump=q1]').tap();
await pad.evaluate(()=>document.activeElement.blur());await pad.keyboard.press('?');await pad.locator('.keysheet').waitFor();await pad.locator('.keysheet [data-a="1"]').click();assert.equal(await pad.locator('#omr .b.on[data-q="1"]').getAttribute('data-v'),'3');assert.equal(await pad.locator('#nm').inputValue(),'가상수험생');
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
