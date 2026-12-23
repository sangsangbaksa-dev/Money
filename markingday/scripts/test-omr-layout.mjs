// 평가원 견본을 참고한 연습 답안지의 후보자 필수 입력·좌표·모바일 조작 회귀 검사.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { candidateIssues, hasForm } from '../public/js/exam/candidate.js';
import { fillCandidate } from './candidate-fixture.mjs';
const m = { name:'가상수험생',hw:'연습 문구',idText:[...'12345678'],marks:Object.fromEntries(Array.from({length:8},(_,i)=>['id'+i,[i+1]])) };
assert.deepEqual(candidateIssues(m),[]);assert.equal(candidateIssues({...m,name:''}).length,1);
assert.ok(candidateIssues({...m,idText:[...'12345679']}).some(i=>i.text.includes('다릅니다')));
assert.ok(candidateIssues({...m,hw:''}).some(i=>i.field==='hw'));
assert.equal(hasForm({key:'tam1'}),false);assert.equal(hasForm({key:'lang2'}),false);assert.equal(hasForm({key:'kor'}),true);
const { chromium }=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try {
 const p=await browser.newPage({serviceWorkers:'block', reducedMotion:'reduce'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();
  if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});
  const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root))return r.abort();
  return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));
 });
 await p.goto('http://localhost/#setup');
 const start=(subject,sys,mathLayout)=>p.evaluate(async ({subject,sys,mathLayout})=>{
  const { startRun }=await import('/js/exam/session.js');const { go }=await import('/js/core/router.js');go('home');
  startRun('suneung',{sys,scope:'one',subject,mathLayout,korC:0,mathC:0,tam:['생활과 윤리','사회·문화'],prep:'0',omr:'digital',noise:'off',voice:'off'});
 },{subject,sys,mathLayout});
 await p.setViewportSize({width:1440,height:900});
 for(const sys of ['y27','y28'])for(const subject of ['kor','math','eng','hist','tam1','tam2','lang2']){
  await start(subject,sys,sys==='y28'?'sample28':'practice');await p.locator('#omr .sheet').first().waitFor();
  const result=await p.evaluate(async()=>{
   const { S }=await import('/js/core/state.js'),spec=S.curSess.spec,root=document.querySelector('#omr .omr.sheet');
   const nodes=[...root.querySelectorAll('.sx:is(.namebox,.hwbox,.idbox,.forms,.col,.sq,.sign,.sbox)')];
   const rect=el=>{const r=el.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom,c:el.className};};
   const boxes=nodes.map(rect), overlaps=[];
   for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];if(Math.min(a.r,b.r)-Math.max(a.l,b.l)>2&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>2)overlaps.push([a.c,b.c]);}
   const sheet=rect(root),outside=boxes.filter(b=>b.l<sheet.l-2||b.r>sheet.r+2||b.t<sheet.t-2||b.b>sheet.b+2).map(b=>b.c);
   const nums=[...root.querySelectorAll('.r>.n,.sqh>.n')].map(x=>+x.textContent).sort((a,b)=>a-b);
   return {n:spec.q,nums,overlaps,outside,ids:root.querySelectorAll('[data-id-text]').length,mark:root.querySelectorAll('[data-q^="id"]').length,form:!!root.querySelector('[data-q="form"]')};
  });
  assert.deepEqual(result.nums,Array.from({length:result.n},(_,i)=>i+1),`${sys}/${subject}: 문항 누락`);
  assert.equal(result.ids,8);assert.equal(result.mark,80);assert.equal(await p.locator('#omr .fl').count(),0);assert.equal(await p.locator('.clock.analog .ana .watch-case').count(),1);assert.ok((await p.locator('#remain').boundingBox()).width<=1.1);assert.equal(result.form,['kor','math','eng','hist'].includes(subject));
  assert.deepEqual(result.overlaps,[],`${sys}/${subject}: 겹침`);assert.deepEqual(result.outside,[],`${sys}/${subject}: 잘림`);
 }
 await start('kor','y28','practice');
 for(const width of [390,320,195,768,1280]){
  await p.setViewportSize({width,height:800});
  const fit=await p.evaluate(()=>{const title=document.querySelector('#omr .sh1'),r=title.getBoundingClientRect(),name=document.querySelector('#nm').getBoundingClientRect();return {window:document.documentElement.scrollWidth<=innerWidth+1,card:document.querySelector('#omr .omrscroll').clientWidth,visible:name.width>0,title:r.width>0&&r.height>0&&r.top<=name.top&&title.textContent.includes('2028학년도 연습용 답안지')};});
  assert.ok(fit.window&&fit.visible&&fit.title,`${width}: 가로 넘침 또는 성명·2028 연습 답안지 표제 숨김`);
 }
 // 좁은 화면에서도 맞춤 시험의 긴 영문 이름은 표제 안에서 줄바꿈됩니다.
 await p.setViewportSize({width:195,height:800});
 await p.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js');startRun('naesin',{sys:'y28',ce:{id:'fixture',name:'ABCDEFGHIJKLMNOPQRST',min:50,q:10,short:[],nch:{},pts:{},key:{},at:Date.now()},prep:'0',omr:'digital',noise:'off',voice:'off'});});
 await p.waitForSelector('#omr .sheet');
 const longTitle=await p.evaluate(()=>{const sheet=document.querySelector('#omr .sheet').getBoundingClientRect(),title=document.querySelector('#omr .sh1 .stt'),r=title.getBoundingClientRect();return {text:title.textContent,right:r.right,sheetRight:sheet.right,overflow:title.scrollWidth-title.clientWidth};});
 assert.ok(longTitle.text==='ABCDEFGHIJKLMNOPQRST'&&longTitle.right<=longTitle.sheetRight+1&&longTitle.overflow<=1,JSON.stringify(longTitle));
 await start('kor','y28','practice');
 // 작은 노트북에서도 시계 패널이 답안 폭을 빼앗아 마킹 칸이 지나치게 작아지면 안 됩니다.
 await p.setViewportSize({width:1024,height:768});
 const laptop=await p.evaluate(()=>{const sheet=document.querySelector('#omr .sheet').getBoundingClientRect(),top=document.querySelector('.examtop').getBoundingClientRect();return {sheet:sheet.width,scroll:document.querySelector('#exam-sheet-scroll').clientWidth,top:top.width,height:top.height,overflow:document.documentElement.scrollWidth-innerWidth};});
 assert.ok(laptop.sheet>=1280&&laptop.scroll>=850&&laptop.top>=laptop.scroll&&laptop.height<180&&laptop.overflow<=1,`1024px 화면의 작은 답란 또는 과도한 시계 패널: ${JSON.stringify(laptop)}`);
 // 시계가 위에 고정되는 좁은 데스크톱에서 이전 문항으로 이동해도 답란이 시계 아래에 숨으면 안 됩니다.
 const visible=await p.evaluate(async()=>{
   const row=document.querySelector('#omr [data-q="1"]').closest('.r'),header=document.querySelector('.examtop');
   const {S}=await import('/js/core/state.js'),{markCur}=await import('/js/exam/omr.js');
   window.scrollTo(0,Math.max(0,row.getBoundingClientRect().top+window.scrollY-50));
   const before={row:row.getBoundingClientRect().top,header:header.getBoundingClientRect().bottom};
   S.cur=1;markCur(); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   return {before,row:row.getBoundingClientRect().top,header:header.getBoundingClientRect().bottom};
 });
 assert.ok(visible.before.row<visible.before.header&&visible.row>=visible.header-2,`현재 답란이 고정 시계에 가려짐: ${JSON.stringify(visible)}`);
 await p.click('#watch-size');
 const expandedVisibility=await p.evaluate(async()=>{
   const row=document.querySelector('#omr [data-q="1"]').closest('.r'),header=document.querySelector('.examtop');
   const {S}=await import('/js/core/state.js'),{markCur}=await import('/js/exam/omr.js');
   window.scrollTo(0,Math.max(0,row.getBoundingClientRect().top+window.scrollY-50));
   S.cur=1;markCur();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   return {row:row.getBoundingClientRect().top,header:header.getBoundingClientRect().bottom,overflow:document.documentElement.scrollWidth-innerWidth};
 });
 assert.ok(expandedVisibility.row>=expandedVisibility.header-2&&expandedVisibility.overflow<=1,`확대 시계가 답란을 가림: ${JSON.stringify(expandedVisibility)}`);
 await p.click('#watch-size');
 await p.setViewportSize({width:1920,height:1080});
 const controls=await p.evaluate(()=>[...document.querySelectorAll('.examctl button')].map(b=>{const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
 assert.ok(controls.length===4&&Math.abs(controls[0].y-controls[1].y)<2&&Math.abs(controls[2].y-controls[3].y)<2&&controls[2].y>controls[0].y&&controls.every(b=>Math.abs(b.w-controls[0].w)<2),`넓은 화면의 시계 제어단추 정렬: ${JSON.stringify(controls)}`);
 await p.setViewportSize({width:1280,height:800});
 // 제출 전 점검을 취소하면 열기 직전의 포커스가 사라지지 않습니다.
 await p.locator('#submit').press('Enter');await p.locator('.required').waitFor();await p.keyboard.press('Escape');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'submit');assert.equal(await p.locator('.precheck').count(),0);
 await p.locator('#submit').press('Enter');await p.locator('.required').waitFor();await p.click('.precheck [data-a="0"]');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'submit');assert.equal(await p.locator('.precheck').count(),0);
 await p.locator('#submit').press('Enter');await p.locator('.required').waitFor();assert.equal(await p.locator('.dlg [data-a="1"]').count(),0);
 await p.locator('.dlg [data-field="nm"]').click();assert.equal(await p.evaluate(()=>document.activeElement.id),'nm');
 // 선택 자모 연습에서 혼합 성명 및 네 글자 뒤의 성명을 지우지 않습니다.
 await p.fill('#nm','김A민홍길동');await p.click('.omr-name-assist summary');
 const jamo=(c,part,k)=>p.locator(`#omr .ngrid i[data-c="${c}"][data-p="${part}"][data-k="${k}"]`);
 await jamo(0,0,7).click();assert.equal(await p.locator('#nm').inputValue(),'빔A민홍길동');
 assert.deepEqual(await p.locator('.name-assist-grid .ngw b').allTextContents(),['빔','A','민','홍']);
 await p.keyboard.press('ArrowDown');
 assert.equal(await p.locator('#omr .ngrid i[data-c="0"][data-p="0"][tabindex="0"]').count(),1);
 assert.equal(await p.evaluate(()=>document.activeElement.dataset.k),'8');
 await p.fill('#nm','가나다라마바사');await jamo(0,0,0).click();await jamo(0,1,0).click();
 assert.equal(await p.locator('#nm').inputValue(),'나다라마바사');
 await jamo(0,0,0).click();await jamo(0,1,0).click();
 assert.equal(await p.locator('#nm').inputValue(),'가나다라마바사');
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].name),'가나다라마바사');
 for(const width of [195,320,390,1024]){
   await p.setViewportSize({width,height:width===195?422:800});
   assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.name-assist-grid .ngj i')].every(e=>{const r=e.getBoundingClientRect();return r.width>=24&&r.height>=24})&&document.documentElement.scrollWidth<=innerWidth+1),'성명 자모 선택 칸이 너무 작거나 페이지가 넘침: '+width);
 }
 await p.setViewportSize({width:1280,height:800});
 await p.click('.omr-name-assist summary');
 await fillCandidate(p);
 const pasteId=(i,t)=>p.evaluate(({i,t})=>{const data=new DataTransfer();data.setData('text/plain',t);document.querySelector('#wid'+i).dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));},{i,t});
 const readId=()=>p.evaluate(()=>[...document.querySelectorAll('#omr [data-id-text]')].map(e=>e.value).join(''));
 await p.fill('#wid0','9');await p.fill('#wid0','X');assert.equal(await p.locator('#wid0').inputValue(),'9','숫자가 아닌 입력이 기존 번호를 지움');
 await pasteId(4,'１２３４-５６７８');assert.equal(await readId(),'12345678','중간 칸에서 8자리 전체 붙여넣기 실패');
 await pasteId(0,'2028학년도 수험번호 12345678');assert.equal(await readId(),'12345678','넘치는 숫자를 잘못 잘라 붙임');
 assert.match(await p.locator('#exam-notice').textContent(),/수험번호는 8자리/);
 assert.equal(await p.locator('#omr .b[data-q="id0"][data-v="1"]').getAttribute('aria-pressed'),'true','기재 번호 붙여넣기가 마킹 번호를 변경');
 await p.locator('#wid7').fill('9');await p.locator('#submit').click();await p.locator('.required').waitFor();assert.match(await p.locator('.required').innerText(),/다릅니다/);
 await p.locator('.dlg [data-field="wid7"]').click();await p.locator('#wid7').fill('8');
 // 개인정보가 점수 기록에 들어가지 않는지와 필수 입력이 실제로 제출을 막는지 확인합니다.
 await p.locator('#submit').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('#paste');
 await p.fill('#paste','1'.repeat(45));await p.click('#grade-btn');await p.waitForSelector('#next');
 const record=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))[0]);
 assert.ok(record);assert.ok(!JSON.stringify(record).includes('가상수험생')&&!JSON.stringify(record).includes('12345678'));
 // 실물 비율 기본값과 필요할 때의 큰 마킹 모드. 같은 DOM·답안·복원 상태를 확인합니다.
 await p.setViewportSize({width:1024,height:768});await start('math','y28','sample28');await p.waitForSelector('#omr-size');
 const autoZoom=p.locator('#omr-size');
 assert.equal(await autoZoom.getAttribute('aria-pressed'),'true','작은 데스크톱 자동 확대');
 assert.match(await p.textContent('#omr-size-hint'),/확대 중/);
 await autoZoom.click();
 const norm=await p.locator('#omr .omr.sheet').boundingBox();
 await p.fill('#nm','확대 연습');await p.fill('#wid0','1');
 await p.locator('#omr .b[data-q="id0"][data-v="1"]').click();
 await p.locator('#omr .b[data-q="1"][data-v="2"]').click();
 const zoom=p.locator('#omr-size');
 assert.equal(await zoom.getAttribute('aria-pressed'),'false');await zoom.press('Enter');
 assert.equal(await zoom.getAttribute('aria-pressed'),'true');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'omr-size');
 await p.waitForSelector('#omr-right');assert.equal(await p.locator('#omr-left').isDisabled(),true);
 await p.click('#omr-right');assert.ok(await p.evaluate(()=>document.querySelector('#exam-sheet-scroll').scrollLeft>0));assert.equal(await p.locator('#omr-right').isDisabled(),true);
 await p.click('#omr-left');assert.equal(await p.evaluate(()=>document.querySelector('#exam-sheet-scroll').scrollLeft),0);assert.equal(await p.locator('#omr-left').isDisabled(),true);

 const big=await p.locator('#omr .omr.sheet').boundingBox();
 assert.ok(big.width>=1280&&big.width>norm.width&&Math.abs(big.width/big.height-norm.width/norm.height)<0.01);
 assert.ok(await p.evaluate(()=>{const sc=document.querySelector('#exam-sheet-scroll');return sc.scrollWidth>sc.clientWidth&&document.documentElement.scrollWidth<=innerWidth+1;}));
 // Tab으로 앞 문항 열로 옮겼을 때 고정 시계 뒤에 가려져 있던 실제 회귀.
 const focusVisibility=await p.evaluate(async()=>{
   const b=document.querySelector('#omr .b[data-q="1"][data-v="1"]'),h=document.querySelector('.examtop');
   window.scrollTo(0,b.getBoundingClientRect().top+window.scrollY-30);
   const before=b.getBoundingClientRect().bottom<h.getBoundingClientRect().bottom;
   b.focus({preventScroll:true});
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   return {before,visible:b.getBoundingClientRect().top>=h.getBoundingClientRect().bottom-1,focus:document.activeElement===b};
 });
 assert.deepEqual(focusVisibility,{before:true,visible:true,focus:true});

 await p.locator('#omr .b[data-q="30_2"][data-v="9"]').click();
 assert.equal(await p.locator('#omr .b[data-q="30_2"][data-v="9"]').getAttribute('aria-pressed'),'true');
 await p.reload();await p.waitForSelector('#omr-size');
 assert.equal(await zoom.getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#nm').inputValue(),'확대 연습');
 assert.equal(await p.locator('#wid0').inputValue(),'1');assert.equal(await p.locator('#omr .b[data-q="id0"][data-v="1"]').getAttribute('aria-pressed'),'true');
 assert.equal(await p.locator('#omr .b[data-q="1"][data-v="2"]').getAttribute('aria-pressed'),'true');
 assert.equal(await p.locator('#omr .b[data-q="30_2"][data-v="9"]').getAttribute('aria-pressed'),'true');
 await p.setViewportSize({width:390,height:844});assert.equal(await zoom.isVisible(),false);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.setViewportSize({width:1024,height:768});assert.equal(await zoom.getAttribute('aria-pressed'),'true');
 await zoom.click();assert.equal(await zoom.getAttribute('aria-pressed'),'false');
 assert.ok(Math.abs((await p.locator('#omr .omr.sheet').boundingBox()).width-norm.width)<1);
 assert.equal(await p.locator('#omr .b[data-q="30_2"][data-v="9"]').getAttribute('aria-pressed'),'true');
 await p.setViewportSize({width:1600,height:1000});await start('kor','y27','practice');await fillCandidate(p);
 if(process.env.OMR_SHOT) await p.screenshot({path:process.env.OMR_SHOT});
 await p.setViewportSize({width:390,height:844});await p.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js'); startRun('suneung',{sys:'y28',scope:'one',subject:'kor',omr:'paper',prep:'0',voice:'off',noise:'off'});});
 if(process.env.WATCH_SHOT)await p.screenshot({path:process.env.WATCH_SHOT});
 const hands=await p.evaluate(async()=>{const {setHands}=await import('/js/exam/guard.js');setHands(8*3600+40*60+30);return ['hh','mh','sh'].map(id=>document.querySelector('#'+id).getAttribute('transform'));});
 assert.deepEqual(hands,['rotate(260.3 50 50)','rotate(243 50 50)','rotate(180 50 50)']);

 await p.setViewportSize({width:320,height:640});await start('kor','y27','practice');await p.waitForTimeout(350);
 const landing=await p.evaluate(()=>({y:window.scrollY,name:document.querySelector('#nm').getBoundingClientRect().top,top:document.querySelector('.examtop').getBoundingClientRect().bottom}));
 assert.ok(landing.y<10&&landing.name>=landing.top,`인적사항을 건너뛰는 첫 화면: ${JSON.stringify(landing)}`);
 const small=(await p.locator('.clock.ana,.clock .ana').boundingBox()).width;
 await p.click('#watch-size');assert.equal(await p.locator('#watch-size').getAttribute('aria-expanded'),'true');
 assert.ok((await p.locator('.clock .ana').boundingBox()).width>small*2);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'시계 확대 가로 넘침');
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const violations=await p.evaluate(async()=>(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id));assert.deepEqual(violations,[]);}
 if(process.env.EXPANDED_WATCH_SHOT)await p.screenshot({path:process.env.EXPANDED_WATCH_SHOT});

 await p.locator('#watch-size').press('Enter');assert.equal(await p.locator('#watch-size').getAttribute('aria-expanded'),'false');
 assert.equal(await p.locator('#omr .r .b.on').count(),0,'시계 확대 시 답안을 바꿨습니다');
 // 옮겨 적기 모드도 본령 전 인적사항을 작성할 수 있으며, 실제 문항 답란은 아직 없어야 합니다.
 await p.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys:'y28',scope:'one',subject:'math',mathLayout:'sample28',omr:'transfer',prep:'60',voice:'off',noise:'off'});});
 await p.waitForSelector('#omr .identity-only');assert.equal(await p.locator('#omr .r,#omr .sq').count(),0);assert.equal(await p.locator('#omr-size').count(),0);
 assert.equal(await p.locator('#omr .b[data-q^="id"]').count(),80);assert.equal(await p.locator('#tstart').isDisabled(),true);
 await fillCandidate(p);
 assert.ok(await p.evaluate(()=>document.body.classList.contains('locked')),'인적사항 마킹만으로 시험이 시작됐습니다');
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'인적사항 가로 넘침');
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const violations=await p.evaluate(async()=>(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id));assert.deepEqual(violations,[]);}
 await p.reload();await p.waitForSelector('#omr .identity-only');assert.equal(await p.locator('#nm').inputValue(),'가상수험생');
 assert.equal(await p.locator('#omr .b.on[data-q^="id"]').count(),8);
 await p.click('#nowstart');await p.locator('#strip .si[data-q="22"]').fill('９a');
 assert.equal(await p.locator('#strip .si[data-q="22"]').inputValue(),'9');
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].strip[22]),'9','시험지 답안 즉시 저장 누락');
 await p.click('#tstart');await p.waitForSelector('#omr .sq');
 await p.setViewportSize({width:1024,height:768});await p.waitForFunction(()=>document.querySelector('#omr-size').getAttribute('aria-pressed')==='true');
 await p.setViewportSize({width:320,height:640});
 assert.ok(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].tx),'옮기기 시작 상태 즉시 저장 누락');
 assert.equal(await p.locator('#omr .identity-only').count(),0);assert.equal(await p.locator('#omr .b.on[data-q^="id"]').count(),8);
 assert.equal(await p.locator('#h22').textContent(),'9');
 await p.locator('#strip .si[data-q="22"]').fill('3');assert.equal(await p.locator('#h22').textContent(),'3','단답형은 동그라미 번호가 아니라 숫자로 표시');


 const noticeFocus=await p.evaluate(async()=>{
   const b=document.querySelector('#omr .b[data-q="15"][data-v="2"]'),h=document.querySelector('.examtop'),n=document.querySelector('#exam-notice');
   n.hidden=true;b.scrollIntoView({block:'center',behavior:'instant'});b.focus({preventScroll:true});
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   window.scrollBy({top:b.getBoundingClientRect().top-h.getBoundingClientRect().bottom-8,behavior:'instant'});
   const before=b.getBoundingClientRect().top>=h.getBoundingClientRect().bottom;
   const {toast}=await import('/js/core/ui.js');toast('가상 방송 오류에 대한 안내입니다. 시험 중 원본 녹음이 없는 경우 화면으로 안내하며 기록 저장 상태도 확인할 수 있습니다.');
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   return {before,after:b.getBoundingClientRect().top>=h.getBoundingClientRect().bottom,focus:document.activeElement===b};
 });
 assert.deepEqual(noticeFocus,{before:true,after:true,focus:true},'알림으로 커진 고정 시계가 입력 초점을 가림');
 await p.evaluate(async()=>{const {toast}=await import('/js/core/ui.js');toast('가상 알림 1');toast('가상 알림 2');});
 assert.equal(await p.locator('.toast').count(),0);assert.equal(await p.locator('#exam-notice').textContent(),'가상 알림 2');
 assert.ok(await p.evaluate(()=>document.querySelector('.examtop').contains(document.querySelector('#exam-notice'))),'알림이 답란 위에 겹칩니다');
 await p.evaluate(async()=>{const {toast}=await import('/js/core/ui.js');toast('시험을 임시 저장할 수 없습니다.');toast('중요하지 않은 알림');});
 assert.match(await p.locator('#exam-notice').textContent(),/임시 저장/);
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const violations=await p.evaluate(async()=>(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id));assert.deepEqual(violations,[]);}
 if(process.env.NOTICE_SHOT)await p.screenshot({path:process.env.NOTICE_SHOT});

 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 // 잘못된 주소 조각이 기본 객체 속성과 같아도 앱 페이지로 해석하거나 멈추면 안 됩니다.
 for(const invalid of ['__proto__','constructor','toString']){
   await p.goto('http://localhost/#'+invalid);
   await p.reload({waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>!!document.body.dataset.view);
   assert.equal(await p.getAttribute('body','data-view'),'home',`잘못된 화면 주소 ${invalid} 복구 실패`);
   assert.ok(await p.locator('#app > *').count());
 }
 assert.deepEqual(errors,[]);console.log('OMR LAYOUT OK: 14 subject/year combinations, 4 viewports, identity gate and private record');
} finally { await browser.close(); }
