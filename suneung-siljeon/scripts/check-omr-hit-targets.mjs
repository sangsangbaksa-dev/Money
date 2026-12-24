// 실제 표시된 모든 마킹·기재 칸의 중심 및 주변 4점이 그 칸 자체에 닿는지 확인합니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {resolve} from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch({args:['--mute-audio']});
let targets=0,screens=0;
try{
 for(const width of [195,320,390,1024,1440,1920]){
  const p=await browser.newPage({viewport:{width,height:width===195?422:width===320?640:800},serviceWorkers:'block',reducedMotion:'reduce'});
  await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});return r.fulfill({path:resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname))}).catch(()=>r.fulfill({status:404,body:''}));});
  await p.goto('http://localhost/#setup');await p.waitForSelector('#app');
  const subjects=['kor','math','eng','hist','tam1','tam2','lang2'], cases=['y27','y28'].flatMap(sys=>subjects.map(subject=>[sys,subject,false]));
  if(width===1024)cases.push(...subjects.map(subject=>['y28',subject,true]));
  for(const [sys,subject,zoom] of cases){
   await p.evaluate(async({sys,subject})=>{const {startRun}=await import('/js/exam/session.js');startRun('suneung',{sys,scope:'one',subject,mathLayout:sys==='y28'?'sample28':'practice',korC:0,mathC:0,tam:['생활과 윤리','사회·문화'],prep:'0',omr:'digital',noise:'off',voice:'off'});},{sys,subject});
   await p.waitForSelector('#omr .sheet');
   if(width===1024 && (await p.locator('#omr-size').getAttribute('aria-pressed')==='true')!==zoom) await p.click('#omr-size');
   const result=await p.evaluate(()=>{
    const bad=[],miss=[];let count=0;
    for(const e of document.querySelectorAll('#omr .omr.sheet button.b,#omr .omr.sheet button.chip,#omr .omr.sheet input')){
     e.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
     const r=e.getBoundingClientRect();
     const x=r.x+r.width/2,y=r.y+r.height/2;
     if(!r.width||!r.height||x<0||x>innerWidth||y<0||y>innerHeight){miss.push({q:e.dataset.q,v:e.dataset.v,id:e.id});continue;}
     const hit=(x,y)=>document.elementFromPoint(x,y);
     let keys=[];
     for(const [dx,dy] of [[0,0],[-.28,0],[.28,0],[0,-.28],[0,.28]]){
       const at=hit(x+dx*r.width,y+dy*r.height);
       if(!e.contains(at))keys.push({dx,dy,hit:at?.dataset?.q||at?.id||at?.className,hitValue:at?.dataset?.v});
     }
     count++;
     if(keys.length)bad.push({q:e.dataset.q,v:e.dataset.v,id:e.id,c:e.className,keys});
    }return {count,bad:bad.length,miss:miss.length,overflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth,examples:bad.slice(0,6),missing:miss.slice(0,3)};
   });console.log(width,sys,subject,zoom,JSON.stringify(result));
   assert.ok(result.overflow<=1,`${width}/${sys}/${subject}: 페이지 가로 넘침 ${result.overflow}`);
   assert.equal(result.bad+result.miss,0,`${width}/${sys}/${subject}/${zoom}: 잘린 칸 또는 다른 칸으로 눌림`);targets+=result.count;screens++;
  }
  await p.close();
 }
 console.log(`OMR HIT TARGETS OK: ${screens} screens, ${targets} controls, ${targets*5} sampled points`);
}finally{await browser.close();}
