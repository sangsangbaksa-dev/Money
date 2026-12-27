// Education Ministry 2028 basic plan fixed raw-score boundaries; synthetic test answers only.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {absoluteGrade28,gradeDetail,gradeText,targetMax,useStore} from '../public/js/widgets/stats.js';
const values={};
useStore({get:(k,d)=>values[k]??d,set:(k,v)=>{values[k]=v;}});
const rules=[
 {subject:'영어',max:100,total:45,key:'eng',cut:[90,80,70,60,50,40,30,20]},
 {subject:'한국사',max:50,total:20,key:'hist',cut:[40,35,30,25,20,15,10,5]},
 {subject:'제2외국어/한문',max:50,total:20,key:'lang2',cut:[45,40,35,30,25,20,15,10]}
];
for(const rule of rules){
 const rec={...rule,type:'suneung',sys:'y28',id:'case',grade:null};
 for(const [i,score] of rule.cut.entries()){
   assert.equal(absoluteGrade28({...rec,score}),i+1);
   assert.equal(absoluteGrade28({...rec,score:score-1}),i+2);
 }
 assert.equal(absoluteGrade28({...rec,score:0}),9);assert.equal(absoluteGrade28({...rec,score:rec.max}),1);
 for(const bad of [{type:'naesin'},{sys:'y27'},{sys:undefined},{total:rec.total-1},{max:rec.max+1},{score:rec.max+1},{score:-1},{score:null},{score:NaN},{score:2.5}]){
   assert.equal(absoluteGrade28({...rec,score:rec.max,...bad}),null);
 }
 assert.equal(gradeText({...rec,score:rec.max}),'환산 1등급');
 assert.deepEqual(gradeDetail({...rec,score:rec.max,grade:3}),{grade:3,kind:'manual'});
 values.cuts={case:[rec.max+10,rec.max-2]};
 assert.deepEqual(gradeDetail({...rec,score:rec.max-1}),{grade:null,kind:'cuts'});
 assert.deepEqual(gradeDetail({...rec,score:rec.max-1,grade:2}),{grade:2,kind:'manual'});
 values.cuts={case:[rec.max,'garbage']};
 assert.deepEqual(gradeDetail({...rec,score:rec.max-1}),{grade:null,kind:'cuts'});
 values.cuts={case:[rec.max,null]};
 assert.deepEqual(gradeDetail({...rec,score:rec.max-1}),{grade:null,kind:'cuts'});
 values.cuts={case:[rec.max,rec.max-2]};
 assert.deepEqual(gradeDetail({...rec,score:rec.max+1}),{grade:null,kind:'cuts'});
 assert.deepEqual(gradeDetail({...rec,score:-1}),{grade:null,kind:'cuts'});
 assert.equal(gradeText({...rec,score:rec.max-1}),'2등급');
 delete values.cuts;
}
assert.equal(absoluteGrade28({type:'suneung',sys:'y28',subject:'수학',score:100,max:100,total:30}),null);
assert.equal(targetMax('제2외국어/한문',[{max:50},{max:100}],45),50);

const {chromium}=createRequire(import.meta.url)('playwright'), root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 for(const rule of rules){
  const p=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();
    if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});
    const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();
  });
  await p.goto('http://localhost/#setup');await p.waitForSelector('#f');
  await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]',rule.key);await p.selectOption('[name=omr]','paper');
  await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').click();
  await p.waitForSelector('#submit');await p.click('#submit');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#paste');
  await p.fill('#paste','1'.repeat(rule.total));await p.fill('#mine','1'.repeat(rule.total));
  await p.click('#grade-btn');await p.waitForSelector('.scorebig');
  assert.match(await p.locator('.pills').innerText(),/환산 1등급/);
  assert.match(await p.locator('#absolute-grade-note').innerText(),/연습 등급/);
  const rec=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))[0]);assert.equal(rec.score,rule.max);assert.equal(rec.grade,null,'환산값이 직접 입력 등급으로 기록됨');
  await p.click('#next');await p.waitForSelector('.rctbl');
  assert.match(await p.locator('.rctbl tbody').innerText(),/1\s*환산/);
  assert.match(await p.locator('.rcnote').innerText(),/환산 등급.*실제 배점/);
  await p.locator('.rec summary').click();assert.match(await p.locator('.rec p.muted').first().innerText(),/환산 1등급/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);await p.close();
 }
 console.log('ABS28 OK: all three subjects and every cut boundary, no relative/custom/legacy estimates, actual scoring and reports');
}finally{await browser.close();}
