import { fillCandidate } from './candidate-fixture.mjs';
// 선택 정밀 검사: 앱의 설치 의존성은 바꾸지 않고 별도로 설치한 axe-core를 사용합니다.
// AXE_FILE=/path/to/axe.min.js node scripts/check-accessibility.mjs
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const axe=process.env.AXE_FILE;
if(!axe){console.error('AXE_FILE에 axe.min.js 경로를 지정하세요.');process.exit(2);}
const {chromium}=createRequire(import.meta.url)('playwright'), root=path.resolve(fileURLToPath(new URL('../public/',import.meta.url)));
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.mp3':'audio/mpeg','.webmanifest':'application/manifest+json'};
const srv=createServer(async(req,res)=>{try{
 const name=decodeURIComponent(new URL(req.url,'http://local').pathname),f=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!f.startsWith(root+path.sep))throw Error('outside');
 let b=await readFile(f);if(name==='/js/config.js')b=b.toString().replace(/(SUPABASE_(?:URL|ANON_KEY):\s*)'[^']*'/g,"$1''");
 res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(b);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${srv.address().port}/`;
const browser=await chromium.launch(), results=[];
const shots=process.env.AUDIT_SHOTS;if(shots)await mkdir(shots,{recursive:true});
const width=Number(process.env.AUDIT_WIDTH)||390,height=Number(process.env.AUDIT_HEIGHT)||844;
try{
 for(const colorScheme of ['light','dark']){
  const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce',colorScheme,serviceWorkers:'block'});
  await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await ctx.addInitScript(()=>{if(!sessionStorage.getItem('ready')){sessionStorage.setItem('ready','1');localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');}});
  let p=await ctx.newPage();p.setDefaultTimeout(10000);
  async function fresh(page){await p.evaluate(()=>{localStorage.clear();sessionStorage.clear();});await p.close();p=await ctx.newPage();p.setDefaultTimeout(10000);await p.goto(base+page);}
  async function inspect(page){
   if(process.env.AUDIT_OMR_ZOOM==='1'){
    const zoom=p.locator('#omr-size');
    if(await zoom.isVisible()&&await zoom.getAttribute('aria-pressed')==='false')await zoom.click();
   }
   await p.addScriptTag({path:axe});const violations=await p.evaluate(async(wcag22)=>{
    const r=await axe.run(document,{runOnly:{type:'tag',values:wcag22?['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
    return r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}));
   },process.env.AUDIT_WCAG22==='1');
   const layout=await p.evaluate(()=>{const overflow=Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth;return {overflow, ...(overflow>1?{elements:[...document.querySelectorAll('body *')].filter(x=>{const b=x.getBoundingClientRect();return b.width>0&&b.right>innerWidth+2&&!x.closest('.omrscroll,.chartscroll,.tablewrap,.scroll')}).slice(0,8).map(x=>x.tagName+'.'+(typeof x.className==='string'?x.className.slice(0,80):''))}: {})};});
   const r={width,height,colorScheme,page,actual:await p.evaluate(()=>document.body.dataset.view||location.pathname),layout,violations};results.push(r); console.log(JSON.stringify(r));
   if(shots&&['seed-home','seed-notes','seed-records','seed-cards','exam-math','#setup','trial-running','invite.html'].includes(page))await p.screenshot({path:path.join(shots,colorScheme+'-'+page.replace(/[^a-z0-9-]/g,'')+'.png')});
  }
  for(const page of ['#home','#setup','#study','#notes','#records','#report','#cards','#goals','#noise','#course','#account','#drill','#print','intro.html','2028.html','invite.html']){
   await p.goto(base+page);await p.waitForLoadState('domcontentloaded');
   if(page.startsWith('#'))await p.waitForFunction(()=>document.body.dataset.view&&document.querySelector('#app > *'));
   await inspect(page);
  }
  await fresh('#home');await p.waitForSelector('#app h1');
  // 실제 계정이나 기록을 읽지 않고, 모든 입력을 검사할 수 있는 가상 학습 기록을 만듭니다.
  await p.evaluate(()=>{
   const day=n=>new Date(Date.now()-n*864e5).toLocaleDateString('sv'),T=day(0);
   const records=Array.from({length:10},(_,i)=>({id:'audit'+i,date:day(i),type:'suneung',title:'가상 모의평가 '+(i+1),subject:i%2?'수학':'국어',score:70+i*2,max:100,right:23+i,total:45,used:3000,grade:i%3+1,wrong:[1,5,9].map(q=>({q,a:'2',k:'4'}))}));
   const data={records,goals:{dday:{label:'수능',date:day(-100)},targets:{수학:95,국어:90}},study:Array.from({length:8},(_,i)=>({id:'s'+i,date:day(i),subject:i%2?'수학':'국어',sec:(30+i)*60})),todos:{[T]:[{t:'가상 수학 복습',done:false},{t:'가상 영어 단어',done:true}]},photoNotes:[{id:'p1',date:T,due:T,status:'open',subject:'사진 문제',title:'가상 사진 문제',k:'3',mc:true,ai:'가상 풀이',memo:''}],cards:{decks:[{id:'d',name:'영어'}],cards:Array.from({length:8},(_,i)=>({id:'c'+i,deck:'d',front:'Sample word '+i,back:'가상 단어 '+i,due:T,ease:2.5,ivl:0,reps:0,lapses:0}))}};
   for(const [k,v] of Object.entries(data))localStorage.setItem('md.'+k,JSON.stringify(v));
  });await p.reload();await p.waitForSelector('#app h1');
  for(const view of ['home','notes','records','report','study','goals','cards']){await p.goto(base+'#'+view);await p.waitForFunction(v=>document.body.dataset.view===v,view);await inspect('seed-'+view);}
  await p.locator('#fcflip').click();await inspect('cards-flipped');await p.locator('[data-ft="manage"]').click();await inspect('cards-manage');
  await p.locator('[data-ft="ai"]').click();await inspect('cards-ai');
  await fresh('#drill');await p.locator('[data-dn]').first().click();await inspect('drill-running');
  await p.goto(base+'#setup');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','math');
  await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').click();
  await p.waitForSelector('#omr');await inspect('exam-math');
  await p.locator('.omr-name-assist summary').click();await inspect('exam-name-assist');await p.locator('.omr-name-assist summary').click();
  await fillCandidate(p); await p.locator('#submit').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('#paste');await inspect('exam-score');
  for(const subject of ['kor','eng','hist','tam1','tam2','lang2']){
   await fresh('#setup');
   await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]',subject);
   await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').click();
   await p.waitForSelector('#omr');await inspect('exam-'+subject);
   await fillCandidate(p); await p.locator('#submit').click();await p.locator('.dlg [data-a="1"]').click();await p.waitForSelector('#paste');
  }
  await fresh('#setup');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','math');await p.selectOption('[name=omr]','transfer');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');
  await p.locator('#f [type=submit]').click();await p.waitForSelector('#omr .identity-only');await inspect('exam-transfer-identity');
  await p.locator('#tstart').click();await p.waitForSelector('#omr .sq');await inspect('exam-transfer-open');
  await fresh('intro.html#trial');await p.waitForSelector('#md-trial[open]');await inspect('trial-setup');
  await p.locator('[data-act="sound"]').click();await p.locator('[data-act="start"]').click();await inspect('trial-running');
  for(let i=0;i<10;i++)await p.keyboard.press('2');
  await p.locator('[data-act="finish"]').click();await inspect('trial-result');
  await ctx.close();
 }
 const total=results.reduce((n,r)=>n+r.violations.reduce((m,v)=>m+v.nodes.length,0),0);
 console.log(`AXE AUDIT: ${results.length} screens, ${total} flagged elements`);
 const overflow=results.filter(r=>r.layout.overflow>1); console.log(`LAYOUT AUDIT: ${overflow.length} overflowing screens`);
 if(total||overflow.length)process.exitCode=1;
}finally{await browser.close();srv.close();}
