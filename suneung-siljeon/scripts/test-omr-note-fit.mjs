// Real Chromium: printed OMR instructions cannot paint over any answer column.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio','--disable-background-networking']});
try{
 const p=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');
 const start=(sys,subject)=>p.evaluate(async({sys,subject})=>{const {startRun}=await import('/js/exam/session.js');const {go}=await import('/js/core/router.js');go('home');startRun('suneung',{sys,scope:'one',subject,mathLayout:sys==='y28'?'sample28':'practice',korC:0,mathC:0,tam:['생활과 윤리','사회·문화'],prep:'0',omr:'digital',noise:'off',voice:'off'});},{sys,subject});
 const verify=()=>p.evaluate(()=>{
   const sheet=document.querySelector('#omr .sheet.real'),note=sheet.querySelector('.snote.top'),n=note.getBoundingClientRect();
   const boxes=[...sheet.querySelectorAll('.sx:is(.col,.sq,.sbox)')].map(el=>el.getBoundingClientRect());
   const content=[...note.querySelectorAll('p')].flatMap(el=>{const range=document.createRange();range.selectNodeContents(el);return [...range.getClientRects()].filter(r=>r.width>0&&r.height>0);});
   const overlaps=content.some(a=>boxes.some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));
   const clipped=[...sheet.querySelectorAll('.sx:is(.sbox,.sign,.snote,.fyear,.sh1,.sfoot)')].map(el=>({name:el.className,w:el.scrollWidth-el.clientWidth,h:el.scrollHeight-el.clientHeight})).filter(x=>x.w>2||x.h>2);
   return {content:content.length,overflow:Math.max(...content.map(r=>r.bottom))-n.bottom,horizontal:Math.max(...content.map(r=>r.right))-n.right,overlaps,clipped,text:note.textContent};
 });
 // Font files can resolve after the first layout; use the resolved rendering.
 // A wider system monospace fallback exercises Latin and Hangul glyph metrics
 // different from the development machine's normal sans-serif fallback.
 const fontReady=()=>p.evaluate(()=>document.fonts.ready.then(()=>true));
 // Stress the precise title and supervisor cells with deterministic 120%
 // text advances even when an installed CJK font is absent on a runner.
 const stressMetrics=()=>p.evaluate(()=>{
   const nodes=[...document.querySelectorAll('#omr .fyear,#omr .sign>i,#omr .sign>i small,#omr .sign>span,#omr .sign>p')];
   nodes.forEach(el=>el.style.removeProperty('font-size'));
   const sizes=nodes.map(el=>Number.parseFloat(getComputedStyle(el).fontSize));
   nodes.forEach((el,i)=>el.style.fontSize=(sizes[i]*1.2)+'px');
 });
 const failures=[];
 const assertFit=(t, label)=>{
   if(!(t.content>=2&&t.overflow<=1&&t.horizontal<=1&&!t.overlaps&&!t.clipped.length))failures.push({...label,...t});
 };
 for(const font of ['default','monospace','wide-title-sign']){
   if(font==='monospace')await p.addStyleTag({content:'.omr.sheet.real{--font:monospace}'});
   for(const sys of ['y27','y28'])for(const subject of ['kor','math','eng','hist','tam1','tam2','lang2']){
     await start(sys,subject);await p.waitForSelector('#omr .snote.top');await fontReady();if(font==='wide-title-sign')await stressMetrics();
     const t=await verify();console.log(font,sys,subject,t.overflow.toFixed(2),t.horizontal.toFixed(2),t.overlaps);
     assertFit(t,{font,sys,subject});
   }
   await start('y28','kor');
   for(const [width,height] of [[390,844],[820,1180],[1024,768]]){
     await p.setViewportSize({width,height});await p.waitForTimeout(100);await fontReady();if(font==='wide-title-sign')await stressMetrics();const t=await verify();
     assertFit(t,{font,width});
   }
   await p.setViewportSize({width:1440,height:900});
 }
 assert.ok(!failures.length,JSON.stringify(failures));
 assert.deepEqual(errors,[]);console.log('OMR NOTE FIT OK: 14 configurations and 3 more screen sizes, default, monospace and expanded title/sign metrics');
}finally{await browser.close();}
