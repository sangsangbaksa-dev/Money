// 평가원 견본을 참고한 연습 답안지의 후보자 필수 입력·좌표·모바일 조작 회귀 검사.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { candidateIssues, hasForm } from '../public/js/exam/candidate.js';
import { fillCandidate } from './candidate-fixture.mjs';
const m = { name:'가상수험생',hw:'연습 문구',idText:[...'12345618'],marks:Object.fromEntries([...'12345618'].map((d,i)=>['id'+i,[+d]])) };
assert.deepEqual(candidateIssues(m),[]);assert.equal(candidateIssues({...m,name:''}).length,1);
assert.ok(candidateIssues({...m,idText:[...'12345619']}).some(i=>i.text.includes('다릅니다')));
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
 // 실제 사용 화면은 닫힌 shadow root를 유지합니다. 테스트에서만 축소본을 원본과 대조합니다.
 await p.addInitScript(()=>{
   const attach=Element.prototype.attachShadow;
   Element.prototype.attachShadow=function(options){
     const root=attach.call(this,options);
     if(this.parentElement?.classList.contains('omr-map'))window.mini=root;
     return root;
   };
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
  assert.equal(result.ids,8);assert.equal(result.mark,68,`${sys}/${subject}: 수험번호 자리마다 인쇄된 숫자`);assert.equal(await p.locator('#omr .fl').count(),0);
  assert.equal(await p.locator('.clock.analog .ana image').getAttribute('href'),'img/exam-watch.webp');
  const bar=await p.locator('.countdown .prog').boundingBox(), remaining=await p.locator('#remain').boundingBox();
  assert.ok(bar.width>30 && bar.height>=4 && remaining.width>24 && remaining.y>=bar.y+bar.height,'잔여 막대 아래에 숫자 표시');
  assert.equal(result.form,['kor','math','eng','hist'].includes(subject));
  assert.deepEqual(result.overlaps,[],`${sys}/${subject}: 겹침`);assert.deepEqual(result.outside,[],`${sys}/${subject}: 잘림`);
 }
 await start('kor','y28','practice');
 // 어느 화면에서도 답안지는 한 장의 배치 그대로입니다. 좁은 화면은 전체 모습을 위에 두고 크게 본 답안지를 밀어 봅니다.
 const layout=()=>p.evaluate(()=>{const s=document.querySelector('#omr .omr.sheet').getBoundingClientRect(),k=1382/s.width;return ['.hwbox','.namebox','.idbox','.forms','.col','.b[data-q="1"][data-v="5"]','.b[data-q="45"][data-v="5"]'].map(q=>{const r=document.querySelector('#omr .omr.sheet '+q).getBoundingClientRect();return [(r.left-s.left)*k,(r.top-s.top)*k].map(Math.round);});});
 let paper;
 for(const [width,height] of [[1280,800],[390,844],[320,568],[768,1024],[844,390]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(80);
  const loupe=width<1000,now=await layout();paper??=now;
  now.flat().forEach((v,i)=>assert.ok(Math.abs(v-paper.flat()[i])<=3,`${width}: 답안지 배치가 달라짐 ${JSON.stringify([now,paper])}`));
  assert.equal(await p.evaluate(()=>document.body.classList.contains('loupe')),loupe,`${width}: 크게 보기`);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}: 가로 넘침`);
  const low=await p.evaluate(()=>document.querySelector('#submit').getBoundingClientRect().bottom+scrollY);assert.ok(low<=height+1,`${width}: 답안지와 제출 단추가 한 화면에 들어오지 않음 ${low}`);
  const seen=sel=>p.evaluate(s=>{const r=document.querySelector(s).getBoundingClientRect(),v=document.querySelector('#exam-sheet-scroll').getBoundingClientRect();return r.left>=v.left-1&&r.right<=v.right+1&&r.top>=v.top-1&&r.bottom<=v.bottom+1;},sel);
  if(!loupe){assert.ok(await seen('#nm')&&await seen('#omr .b[data-q="1"][data-v="5"]')&&await seen('#omr .b[data-q="45"][data-v="5"]'),`${width}: 한 장이 다 보이지 않음`);continue;}
  assert.ok(await p.locator('.omr-map').isVisible(),`${width}: 전체 모습`);
  const target=await p.locator('#omr .b[data-q="1"][data-v="1"]').evaluate(b=>{const r=b.getBoundingClientRect(),g=b.nextElementSibling.getBoundingClientRect();return [g.left-r.left,b.closest('.r').getBoundingClientRect().height];});
  assert.ok(target[0]>=24&&target[1]>=40,`${width}: 마킹 간격이 좁음 ${target}`);
  await p.click('[data-jump=id]');await p.waitForTimeout(60);assert.ok(await p.evaluate(()=>{const r=document.querySelector('.hwbox').getBoundingClientRect(),v=document.querySelector('#exam-sheet-scroll').getBoundingClientRect();return r.left>=v.left-1&&r.top>=v.top-1&&r.top+30<v.bottom;}),`${width}: 수험생 정보로 이동`);
  await p.locator('[data-jump]').nth(1).click();await p.waitForTimeout(60);assert.ok(await seen('#omr .b[data-q="1"][data-v="5"]'),`${width}: 1번으로 이동`);
 }
 // 휴대폰에서 한 단을 끝까지 마킹하면 다음 문항이 따라옵니다.
 await p.setViewportSize({width:390,height:844});
 await p.waitForFunction(()=>window.mini?.host.isConnected&&mini.querySelector('.sheet'));
 const firstMini=await p.evaluateHandle(()=>mini.querySelector('.sheet'));
 for(let q=1;q<=12;q++)await p.click(`#omr .b[data-q="${q}"][data-v="${q%5+1}"]`);
 assert.equal(await p.locator('#omr .r .b.on').count(),12);
 await p.waitForFunction(()=>mini.querySelectorAll('.r .b.on').length===12);
 assert.equal(await firstMini.evaluate(node=>node===mini.querySelector('.sheet')),true,'마킹하는 동안 축소본을 통째로 교체함');
 await firstMini.dispose();
 assert.equal(await p.evaluate(()=>{
   const marks=sheet=>[...sheet.querySelectorAll('.r .b.on')].map(b=>b.dataset.q+'='+b.dataset.v).join();
   return !mini.querySelector('[id],.cur')&&marks(mini)===marks(document.querySelector('#omr .sheet'));
 }),true,'실제 답안과 축소본이 다르거나 원본 초점·ID를 복사함');
 // 성명·필적란에 손이나 펜으로 씁니다. 획은 진행 중인 답안에만 남습니다.
 await p.click('[data-jump=id]');await p.click('#omr-pen');
 // 실제 알림이 닫힐 때 시계 높이가 바뀌고, 좌표를 먼저 읽은 마우스는 다른
 // 입력칸에 내려갈 수 있습니다. 알림 종료 및 SVG의 안정된 실제 히트 영역을 기다려요.
 const inkPoint=async k=>{
   await p.locator('#exam-notice').waitFor({state:'hidden'});
   const handle=await p.waitForFunction(async k=>{
     const svg=document.querySelector(`[data-ink=${k}] .ink-layer`);
     if(!svg||!document.querySelector('#omr')?.hasAttribute('data-pen'))return false;
     const get=()=>{const r=svg.getBoundingClientRect(),x=r.x+r.width*.2,y=r.y+r.height*.5;
       return svg.contains(document.elementFromPoint(x,y))?{x:r.x,y:r.y,width:r.width,height:r.height}:null;};
     const a=get();if(!a)return false;
     await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
     const b=get();
     return b&&Object.keys(a).every(key=>Math.abs(a[key]-b[key])<.5)?b:false;
   },k);
   try{return await handle.jsonValue();}finally{await handle.dispose();}
 };
 for(const k of ['hw','nm']){
   const r=await inkPoint(k);
   await p.mouse.move(r.x+r.width*.2,r.y+r.height*.5);await p.mouse.down();
   for(let i=1;i<12;i++)await p.mouse.move(r.x+r.width*(.2+i*.03),r.y+r.height*(.5+(i%2?.15:-.15)));
   await p.mouse.up();
   assert.equal(await p.locator(`[data-ink=${k}] .ink-layer path`).count(),1,`${k}: 손글씨가 답안지에 남지 않음`);
   await p.waitForFunction(k=>{
     const sel='[data-ink='+k+'] .ink-layer path';
     return mini.querySelector(sel)?.getAttribute('d')===document.querySelector(sel).getAttribute('d');
   },k);
   const points=await p.evaluate(async k=>{const {S}=await import('/js/core/state.js');const raw=JSON.parse(localStorage.getItem('md.examRun'));return [S.curSess.idInk?.[k]?.[0],raw.run.queue[raw.run.i].idInk?.[k]?.[0]];},k);
   assert.ok(points[0]?.length>=4,`${k}: 한 점이 아니라 실제 획이 남아야 합니다`);
   assert.deepEqual(points[1],points[0],`${k}: 저장된 획이 화면에서 그린 획과 다름`);
 }
 assert.equal(await p.locator('.ink-layer path').count(),2,'손글씨가 답안지에 남지 않음');
 assert.deepEqual(await p.evaluate(async()=>{const {S}=await import('/js/core/state.js'),{identityGaps}=await import('/js/exam/candidate.js');return [Object.keys(S.curSess.idInk).sort(),identityGaps(S.curSess)];}),[['hw','nm'],'수험번호, 수험번호 마킹, 문형']);
 assert.equal(await p.evaluate(async()=>(await import('/js/core/state.js')).S.curSess.ink),undefined,'시험지 필기와 같은 자리에 저장하면 안 됨');
 await p.click('#omr-wipe');assert.equal(await p.locator('.ink-layer path').count(),0);await p.click('#omr-pen');
 // 맞춤 시험의 긴 영문 이름은 컴퓨터 답안지의 표제 안에서 줄바꿈됩니다.
 await p.setViewportSize({width:1280,height:800});
 await p.evaluate(async()=>{const {startRun}=await import('/js/exam/session.js');startRun('naesin',{sys:'y28',ce:{id:'fixture',name:'ABCDEFGHIJKLMNOPQRST',min:50,q:10,short:[],nch:{},pts:{},key:{},at:Date.now()},prep:'0',omr:'digital',noise:'off',voice:'off'});});
 await p.waitForSelector('#omr .sheet');
 const longTitle=await p.evaluate(()=>{const sheet=document.querySelector('#omr .sheet').getBoundingClientRect(),title=document.querySelector('#omr .sh1 .stt'),r=title.getBoundingClientRect();return {text:title.textContent,right:r.right,sheetRight:sheet.right,overflow:title.scrollWidth-title.clientWidth};});
 assert.ok(longTitle.text==='ABCDEFGHIJKLMNOPQRST'&&longTitle.right<=longTitle.sheetRight+1&&longTitle.overflow<=1,JSON.stringify(longTitle));
 await start('kor','y28','practice');
 // 작은 노트북에서도 시계 패널이 답안 폭을 빼앗아 마킹 칸이 지나치게 작아지면 안 됩니다.
 await p.setViewportSize({width:1024,height:768});
 const laptop=await p.evaluate(()=>{const sheet=document.querySelector('#omr .sheet').getBoundingClientRect(),top=document.querySelector('.examtop').getBoundingClientRect();return {sheet:sheet.width,scroll:document.querySelector('#exam-sheet-scroll').clientWidth,top:top.width,height:top.height,overflow:document.documentElement.scrollWidth-innerWidth};});
 assert.ok(laptop.sheet>=720&&laptop.sheet<=laptop.scroll+1&&laptop.top<=210&&laptop.overflow<=1,`1024px 화면의 작은 답란 또는 과도한 시계 패널: ${JSON.stringify(laptop)}`);
 // 휴대폰에서 시계를 키우거나 문항으로 이동해도 답란이 시계 아래에 숨으면 안 됩니다.
 await p.setViewportSize({width:390,height:844});
 for(const big of [false,true]){
  if(big)await p.click('#watch-size');
  const now=await p.evaluate(async()=>{const {jumpTo}=await import('/js/exam/omr.js');jumpTo(30);await new Promise(r=>setTimeout(r,250));jumpTo(1);await new Promise(r=>setTimeout(r,250));
   const row=document.querySelector('#omr [data-q="1"]').closest('.r').getBoundingClientRect(),h=document.querySelector('.examtop').getBoundingClientRect();return {row:row.top,header:h.bottom,overflow:document.documentElement.scrollWidth-innerWidth};});
  assert.ok(now.row>=now.header-2&&now.overflow<=1,`시계가 답란을 가림: ${JSON.stringify({big,...now})}`);
 }
 await p.click('#watch-size');
 await p.setViewportSize({width:1920,height:1080});
 const controls=await p.evaluate(()=>[...document.querySelectorAll('.examctl button')].map(b=>{const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
 assert.ok(controls.length===4&&Math.abs(controls[0].y-controls[1].y)<2&&Math.abs(controls[2].y-controls[3].y)<2&&controls[2].y>controls[0].y&&controls.every(b=>Math.abs(b.w-controls[0].w)<2),`넓은 화면의 시계 제어단추 정렬: ${JSON.stringify(controls)}`);
 await p.setViewportSize({width:1280,height:800});
 // 제출 전 점검을 취소하면 열기 직전의 포커스가 사라지지 않습니다.
 // 성명만 적으면 빠진 칸은 알려 주되 제출은 막지 않아요.
 await p.fill('#nm','가상');
 await p.locator('#submit').press('Enter');await p.waitForSelector('#askm');
 assert.equal(await p.locator('#askm').innerText(),'답안지에 빈칸이 있습니다: 수험번호, 수험번호 마킹, 문형, 필적 확인란. 자동 기입을 원하십니까?');await p.click('.dlg [data-a="0"]');await p.locator('.precheck .optional').waitFor();await p.keyboard.press('Escape');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'submit');assert.equal(await p.locator('.precheck').count(),0);
 await p.locator('#submit').press('Enter');await p.locator('.precheck .optional').waitFor();await p.click('.precheck [data-a="0"]');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'submit');assert.equal(await p.locator('.precheck').count(),0);
 await p.locator('#submit').press('Enter');await p.locator('.precheck .optional').waitFor();assert.equal(await p.locator('.dlg [data-a="1"]').count(),1);
 await p.locator('.dlg [data-field="hw"]').click();assert.equal(await p.evaluate(()=>document.activeElement.id),'hw');
 await fillCandidate(p);
 const pasteId=(i,t)=>p.evaluate(({i,t})=>{const data=new DataTransfer();data.setData('text/plain',t);document.querySelector('#wid'+i).dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));},{i,t});
 const readId=()=>p.evaluate(()=>[...document.querySelectorAll('#omr [data-id-text]')].map(e=>e.value).join(''));
 await p.fill('#wid0','9');await p.fill('#wid0','X');assert.equal(await p.locator('#wid0').inputValue(),'9','숫자가 아닌 입력이 기존 번호를 지움');
 await pasteId(4,'１２３４-５６１８');assert.equal(await readId(),'12345618','중간 칸에서 8자리 전체 붙여넣기 실패');
 await pasteId(0,'2028학년도 수험번호 12345618');assert.equal(await readId(),'12345618','넘치는 숫자를 잘못 잘라 붙임');
 assert.match(await p.locator('#exam-notice').textContent(),/수험번호는 8자리/);
 assert.equal(await p.locator('#omr .b[data-q="id0"][data-v="1"]').getAttribute('aria-pressed'),'true','기재 번호 붙여넣기가 마킹 번호를 변경');
 await p.locator('#wid7').fill('9');await p.locator('#submit').click();await p.locator('.precheck .optional').waitFor();assert.match(await p.locator('.precheck .optional').innerText(),/다릅니다/);
 await p.locator('.dlg [data-field="wid7"]').click();await p.locator('#wid7').fill('8');
 // 개인정보가 점수 기록에 들어가지 않는지와 답만으로 제출되는지 확인합니다.
 await p.locator('#submit').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('#paste');
 await p.fill('#paste','1'.repeat(45));await p.click('#grade-btn');await p.waitForSelector('#next');
 const record=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))[0]);
 assert.ok(record);assert.ok(!JSON.stringify(record).includes('가상수험생')&&!JSON.stringify(record).includes('12345618'));
 // 실물 비율 기본값과 필요할 때의 큰 마킹 모드. 같은 DOM·답안·복원 상태를 확인합니다.
 await p.setViewportSize({width:1024,height:768});await start('math','y28','sample28');await p.waitForSelector('#omr-size');
 assert.equal(await p.getAttribute('#omr-size','aria-pressed'),'false','처음에는 답안지 전체를 보여야 합니다');
 const norm=await p.locator('#omr .omr.sheet').boundingBox();
 await p.fill('#nm','확대 연습');await p.fill('#wid0','1');
 await p.locator('#omr .b[data-q="id0"][data-v="1"]').click();
 await p.locator('#omr .b[data-q="1"][data-v="2"]').click();
 const zoom=p.locator('#omr-size');
 assert.equal(await zoom.getAttribute('aria-pressed'),'false');await zoom.press('Enter');
 assert.equal(await zoom.getAttribute('aria-pressed'),'true');
 assert.equal(await p.evaluate(()=>document.activeElement.id),'omr-size');
 await p.waitForSelector('#omr-right');assert.equal(await p.locator('#omr-left').isDisabled(),true);
 await p.click('#omr-right');assert.ok(await p.evaluate(()=>document.querySelector('#exam-sheet-scroll').scrollLeft>0));for(let i=0;i<4&&!await p.locator('#omr-right').isDisabled();i++){await p.click('#omr-right');await p.waitForTimeout(60);}assert.equal(await p.locator('#omr-right').isDisabled(),true);
 for(let i=0;i<4&&!await p.locator('#omr-left').isDisabled();i++){await p.click('#omr-left');await p.waitForTimeout(60);}assert.equal(await p.evaluate(()=>document.querySelector('#exam-sheet-scroll').scrollLeft),0);assert.equal(await p.locator('#omr-left').isDisabled(),true);

 const big=await p.locator('#omr .omr.sheet').boundingBox();
 assert.ok(big.width>=1280&&big.width>norm.width&&Math.abs(big.width/big.height-norm.width/norm.height)<0.01);
 assert.ok(await p.evaluate(()=>{const sc=document.querySelector('#exam-sheet-scroll');return sc.scrollWidth>sc.clientWidth&&document.documentElement.scrollWidth<=innerWidth+1;}));
 await p.locator('#omr .b[data-q="30_2"][data-v="9"]').click();
 assert.equal(await p.locator('#omr .b[data-q="30_2"][data-v="9"]').getAttribute('aria-pressed'),'true');
 await p.reload();await p.waitForSelector('#omr-size');
 assert.equal(await zoom.getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#nm').inputValue(),'확대 연습');
 assert.equal(await p.locator('#wid0').inputValue(),'1');assert.equal(await p.locator('#omr .b[data-q="id0"][data-v="1"]').getAttribute('aria-pressed'),'true');
 assert.equal(await p.locator('#omr .b[data-q="1"][data-v="2"]').getAttribute('aria-pressed'),'true');
 assert.equal(await p.locator('#omr .b[data-q="30_2"][data-v="9"]').getAttribute('aria-pressed'),'true');
 await p.setViewportSize({width:390,height:844});await zoom.waitFor({state:'hidden'});assert.equal(await zoom.isVisible(),false);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.setViewportSize({width:1024,height:768});
 // Viewport changes dispatch resize separately from the Playwright command.
 // Wait for the persisted zoom to be reapplied by the actual resize handler.
 await p.waitForFunction(()=>{const b=document.querySelector('#omr-size');return b?.getAttribute('aria-pressed')==='true'&&b.getClientRects().length>0;});
 assert.equal(await zoom.getAttribute('aria-pressed'),'true');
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
 const landing=await p.evaluate(()=>({y:window.scrollY,first:document.querySelector('#omr .b[data-q="1"]').getBoundingClientRect().top,top:document.querySelector('.examtop').getBoundingClientRect().bottom}));
 assert.ok(landing.y<10&&landing.first>=landing.top,`1번을 건너뛰는 첫 화면: ${JSON.stringify(landing)}`);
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
 assert.equal(await p.locator('#omr .b[data-q^="id"]').count(),68);assert.equal(await p.locator('#tstart').isDisabled(),true);
 await fillCandidate(p);
 assert.ok(await p.evaluate(()=>document.body.classList.contains('locked')),'인적사항 마킹만으로 시험이 시작됐습니다');
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'인적사항 가로 넘침');
 if(process.env.AXE_FILE){await p.addScriptTag({path:process.env.AXE_FILE});const violations=await p.evaluate(async()=>(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id));assert.deepEqual(violations,[]);}
 await p.reload();await p.waitForSelector('#omr .identity-only');assert.equal(await p.locator('#nm').inputValue(),'가상수험생');
 assert.equal(await p.locator('#omr .b.on[data-q^="id"]').count(),8);
 await p.click('#nowstart');await p.locator('#strip .si[data-q="22"]').fill('９a');
 assert.equal(await p.locator('#strip .si[data-q="22"]').inputValue(),'','혼합 단답형을 숫자로 바꾸면 안 됨');
 await p.locator('#strip .si[data-q="22"]').fill('９');
 assert.equal(await p.locator('#strip .si[data-q="22"]').inputValue(),'9');
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].strip[22]),'9','시험지 답안 즉시 저장 누락');
 await p.click('#tstart');await p.waitForSelector('#omr .sq');
 await p.setViewportSize({width:1024,height:768});assert.equal(await p.getAttribute('#omr-size','aria-pressed'),'false');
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
