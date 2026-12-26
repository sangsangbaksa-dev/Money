// 실제 오답노트와 성적 통계가 이전 백업의 문항 ID를 같은 방식으로 해석하는지 확인.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch();
try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const saved={
  records:[{id:'legacy:exam',date:'2026-12-24',title:'가상 수학',subject:'수학',score:80,max:100,total:10,wrong:[{q:'01',a:'1',k:'2'},{q:1,a:'1',k:'2'},{q:'02',a:'2',k:'3'},{q:3,a:'1',k:'5'},{q:'03',a:'1',k:'5'},{q:11,a:'1',k:'2'}]}],
  notes:{
   'legacy:exam:01':{status:'done',tries:5,unit:'미적분',memo:'기존 메모',due:'2027-01-01',solved:'2026-12-25',tags:['계산 실수']},
   'legacy:exam:02':{status:'done',tries:3,unit:'수열',memo:'기존 2번',due:'2027-01-02',tags:['시간 부족']},
   'legacy:exam:03':{status:'done',memo:'구형 3번',tags:['찍음']},
   'legacy:exam:3':{status:'open',memo:'최신 3번',tags:['개념 부족']},
   'legacy:exam:9':{tags:['찍음']},'legacy:exam:11':{tags:['문제 잘못 읽음']},
  }
 };
 await p.addInitScript(saved=>{if(sessionStorage.getItem('legacy-test-ready'))return;sessionStorage.setItem('legacy-test-ready','1');for(const [k,v] of Object.entries({...saved,seenWelcome:true,mig:1}))localStorage.setItem('md.'+k,JSON.stringify(v));},saved);
 await p.goto('http://localhost/#notes');await p.waitForSelector('[data-st=done]');await p.click('[data-st=done]');
 const one=p.locator('.note[data-id="legacy:exam:1"]'),two=p.locator('.note[data-id="legacy:exam:2"]');
 assert.equal(await one.locator('[name=unit]').inputValue(),'미적분');
 assert.equal(await two.locator('[name=memo]').inputValue(),'기존 2번');
 const stats=()=>p.evaluate(async()=>{const {wrongSummary,wrongItems}=await import('/js/domain/model.js'),{tagCounts}=await import('/js/widgets/stats.js');return {summary:wrongSummary(),items:wrongItems().map(({id,status,unit,memo,tries,due,tags})=>({id,status,unit,memo,tries,due,tags})),tags:tagCounts('수학')};});
 const original=await stats();
 assert.deepEqual([original.summary.total,original.summary.done,original.summary.open],[3,2,1]);
 assert.equal(original.tags.notes,3);assert.equal(original.tags.counts['찍음'],0);assert.equal(original.tags.counts['문제 잘못 읽음'],0);
 await one.locator('summary').click();await one.locator('[name=memo]').fill('새 메모');
 await two.locator("summary").click();await two.locator('[data-tag="계산 실수"]').click();
 const after=await stats();
 assert.deepEqual(after.summary,original.summary);
 assert.deepEqual(after.items[0],{...original.items[0],memo:'새 메모'});
 assert.deepEqual(after.items[1],{...original.items[1],tags:['시간 부족','계산 실수']});
 assert.deepEqual(after.items[2],original.items[2]);
 assert.equal(after.tags.notes,3);assert.equal(after.tags.counts['계산 실수'],2);assert.equal(after.tags.counts['개념 부족'],1);assert.equal(after.tags.counts['찍음'],0);
 // Existing canonical note remains authoritative when both forms exist.
 await p.reload();await p.waitForSelector('[data-st=done]');await p.click('[data-st=done]');
 assert.equal(await p.locator('.note[data-id="legacy:exam:1"] [name=memo]').inputValue(),'새 메모');
 assert.deepEqual(await stats(),after);assert.deepEqual(errors,[]);
 console.log('LEGACY NOTE CANONICAL OK · resolution, tags, due dates, valid wrong questions');
}finally{await browser.close();}
