// 적다 만 글(하루 돌아보기·한 줄 회고)과 고쳐 쓰던 계획이 덮이거나 사라지지 않는지
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']}),errors=[];
async function open(view,seed={}){
  const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'}),p=await c.newPage();
  p.on('pageerror',e=>errors.push(e.message));
  await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
  await p.addInitScript(seed=>{if(localStorage.getItem('md.mig'))return;for(const [k,v] of Object.entries({mig:1,seenWelcome:true,...seed}))localStorage.setItem('md.'+k,JSON.stringify(v));},seed);
  await p.goto('http://localhost/#'+view);await p.waitForSelector('#app > *');
  return p;
}
const get=(p,k)=>p.evaluate(k=>JSON.parse(localStorage.getItem('md.'+k)),k);
const go=async(p,v,sel)=>{await p.evaluate(()=>{location.hash='home'});await p.waitForFunction(()=>document.body.dataset.view==='home');await p.evaluate(v=>{location.hash=v},v);await p.waitForSelector(sel);};
const put=async(p,k,v)=>{await p.evaluate(()=>{location.hash='home'});await p.waitForFunction(()=>document.body.dataset.view==='home');await p.evaluate(async([k,v])=>{(await import('/js/core/store.js')).store.set(k,v)},[k,v]);};
const day=n=>{const d=new Date();d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const T=day(0),Y=day(-1);
try{
  await Promise.all([
    (async()=>{ // 과목만 고치고 바로 저장해도 첫 클릭에 새 계획으로 저장돼요
      const plan={id:'p1',name:'국어 시간 배분',subj:'국어',total:80,q:45,buf:10,start:'',parts:2,mode:'even',segs:[{to:20,min:30},{to:45,min:40}]};
      const p=await open('ex-pace',{'ex.pace':{plans:[plan]}});
      await p.click('[data-load="p1"]');await p.click('#exp-subj');await p.keyboard.press('Control+A');await p.keyboard.type('수학');
      await p.click('#exp-save');
      const {plans}=await get(p,'ex.pace');assert.equal(plans.length,2);assert.deepEqual(plans.map(x=>x.subj).sort(),['국어','수학']);
      assert.equal(plans.find(x=>x.subj==='수학').name,'수학 시간 배분');
      await p.click('#exp-subj');await p.keyboard.press('Control+A');await p.keyboard.type('영어');await p.keyboard.press('Tab');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'exp-total','Tab으로 다음 칸에 가요');
    })(),
    (async()=>{ // 돌아보기: 다녀와도 남고, 다른 기기에서 바뀌면 덮지 않아요
      const p=await open('st-reflect');await p.fill('[name=learn]','적던 글');await go(p,'st-reflect','#s2ref');
      assert.equal(await p.inputValue('[name=learn]'),'적던 글');
      await put(p,'reflect',{[T]:{learn:'다른 기기 글',stuck:'',next:''}});await go(p,'st-reflect','#s2left');
      assert.equal(await p.inputValue('[name=learn]'),'다른 기기 글');assert.match(await p.textContent('#s2left'),/적던 글/);
      await p.click('#s2lkeep');assert.equal(await p.inputValue('[name=learn]'),'다른 기기 글\n적던 글');assert.equal(await p.locator('#s2left').count(),0);
      await p.click('#s2ref button.pri');assert.equal((await get(p,'reflect'))[T].learn,'다른 기기 글\n적던 글');assert.equal(await get(p,'reflectDraft'),null);
    })(),
    (async()=>{ // 돌아보기: 어제 적다 만 글을 알리고, 새로 적어도 지우지 않아요
      const p=await open('st-reflect',{reflectDraft:{d:Y,learn:'어제 글',stuck:'',next:'',base:'["","",""]'}});await p.waitForSelector('#s2left');
      assert.equal(await p.inputValue('[name=learn]'),'');await p.fill('[name=learn]','오늘 글');await go(p,'st-reflect','#s2left');
      assert.equal(await p.inputValue('[name=learn]'),'오늘 글');await p.click('#s2lkeep');
      assert.equal((await get(p,'reflect'))[Y].learn,'어제 글');assert.equal(await p.inputValue('[name=learn]'),'오늘 글');
    })(),
    (async()=>{ // 한 줄 회고도 같아요
      const p=await open('lf-diary');await p.fill('#lfdP','적던 다짐');await go(p,'lf-diary','#lfdP');assert.equal(await p.inputValue('#lfdP'),'적던 다짐');
      await put(p,'lf.diary',{[T]:{p:'다른 기기 다짐',r:'',at:1}});await go(p,'lf-diary','#lfdWas');
      assert.equal(await p.inputValue('#lfdP'),'다른 기기 다짐');await p.fill('#lfdR','회고');await go(p,'lf-diary','#lfdWas');
      assert.equal(await p.inputValue('#lfdR'),'회고');await p.click('#lfdWuse');assert.equal(await p.inputValue('#lfdP'),'적던 다짐');
      await p.click('#lfdSave');assert.equal((await get(p,'lf.diary'))[T].p,'적던 다짐');
      const drafts=await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('md.diary.')&&k.endsWith('Draft')).map(k=>JSON.parse(localStorage.getItem(k))));
      assert.equal(drafts.length,1,'selecting a different recovery text must retain the independent unsaved entry');assert.equal(drafts[0].p,'다른 기기 다짐');assert.equal(drafts[0].r,'회고');
    })(),
    (async()=>{ // 한 줄 회고: 어제 적다 만 글로 가는 길
      const p=await open('lf-diary',{diaryDraft:{[Y]:{p:'',r:'어제 회고',base:'["",""]'}}});await p.click('#lfdOther');
      await p.waitForFunction(d=>document.querySelector('#lfdDay').value===d,Y);assert.equal(await p.inputValue('#lfdR'),'어제 회고');
    })(),
    (async()=>{ // 편성표 긴 글, 끝난 시험 주소, 탐구 맞바꾸기, 삭제 되돌리기
      const p=await open('exam');await p.waitForFunction(()=>location.hash==='#home');
      const long='물리학 '.repeat(2000);await p.evaluate(()=>{location.hash='course'});await p.waitForSelector('#cText');await p.fill('#cText',long);await go(p,'course','#cText');
      assert.equal((await p.inputValue('#cText')).length,long.length);
      await put(p,'cfg',{sys:'y27',scope:'day',tam:['생활과 윤리','사회·문화']});await go(p,'setup','[name=tam0]');
      await p.selectOption('[name=tam0]','사회·문화');assert.deepEqual([await p.inputValue('[name=tam0]'),await p.inputValue('[name=tam1]')],['사회·문화','생활과 윤리']);
      await p.selectOption('[name=tam1]','사회·문화');assert.deepEqual([await p.inputValue('[name=tam0]'),await p.inputValue('[name=tam1]')],['생활과 윤리','사회·문화']);
      await go(p,'ex-mistake','[data-mt="list"]');await p.click('[data-mt="list"]');
      for(const x of ['가','나']){await p.fill('#exm-add input',x);await p.keyboard.press('Enter');}
      const items=()=>p.locator('#exm-checks li').allTextContents();
      await p.dblclick('#exm-checks [data-cdel="0"]');assert.deepEqual(await items(),['나'],'두 번 눌러도 하나만');
      await p.waitForTimeout(450);await p.click('.toast button');assert.deepEqual(await items(),['가','나']);
      await go(p,'ex-dday','[data-dt]');await p.click('[data-dt="tt"]');const n=await p.locator('#exd-tt li').count();
      await p.click('#exd-tt [data-tdel] >> nth=0');assert.equal(await p.locator('#exd-tt li').count(),n-1);
      await p.waitForTimeout(450);await p.click('.toast >> nth=-1 >> button');assert.equal(await p.locator('#exd-tt li').count(),n);
    })(),
  ]);
  assert.deepEqual(errors,[]);console.log('DRAFT GUARD OK');
}finally{await browser.close();}
