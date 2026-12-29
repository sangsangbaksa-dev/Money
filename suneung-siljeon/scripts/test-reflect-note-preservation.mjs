// Local synthetic reflection responses only; preserve earlier student notes and block stale review cards.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND','--mute-audio']});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),requests=[];
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 const prefix='이 문제를 처음 읽었을 때 어떤 조건을 먼저 확인했나요? ';
 await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.origin!=='http://localhost'||/\.(mp3|wav|ogg)$/i.test(u.pathname))return r.abort();
   if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});
   if(u.pathname==='/api/ai'){requests.push(r.request().postDataJSON());return r.fulfill({status:200,json:{questions:[{q:7,ask:prefix+'그래프'},{q:7,ask:prefix+'선택지'},{q:99,ask:'없는 문항'}]}});}
   const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();
 });
 await ctx.route('**/js/services/ai-notice.js', r => r.fulfill({ contentType:'text/javascript', body:'export const aiNotice = { confirm: async () => true };' }));
 const a=await ctx.newPage(),b=await ctx.newPage(),errors=[];
 for(const p of [a,b])p.on('pageerror',e=>errors.push(e.message));
 const rec={id:'synthetic-reflect',date:'2026-12-26',title:'가상 국어',type:'suneung',sys:'y28',subject:'국어',score:80,max:100,total:45,used:4800,wrong:[{q:'07',a:'1',k:'2'}],editAt:1};
 await a.goto('http://localhost/#records');await a.waitForSelector('body[data-view=records]');
 await a.evaluate(r=>{localStorage.setItem('md.records',JSON.stringify([r]));localStorage.setItem('md.notes',JSON.stringify({[r.id+':07']:{memo:'직접 입력한 문장',tags:['개념 부족'],tries:1}}));},rec);
 const open=async p=>{await p.goto('http://localhost/#records');await p.reload();await p.waitForSelector('.rec summary');await p.click('.rec summary');};
 const memo=()=>a.evaluate(async id=>(await import('/js/domain/model.js')).readNote(id+':7'),rec.id);
 await open(a);await a.evaluate(()=>window.MK_THINK_MS=0);await a.click('[data-reflect]');
 await a.waitForSelector('.rfq');assert.equal(await a.locator('.rfq').count(),2);assert.equal(requests.length,1);assert.equal(requests[0].payload.wrong[0].q,7);assert.match(requests[0].payload.wrong[0].why,/개념 부족/);
 const first=a.locator('.rfq').nth(0),second=a.locator('.rfq').nth(1);
 const save=async (card,value)=>{await card.locator('textarea').fill(value);await card.locator('[data-rsave]').click();};
 await save(first,'기울기');await save(second,'부호');
 let n=await memo();assert.match(n.memo,/직접 입력한 문장/);assert.match(n.memo,/그래프 → 기울기/);assert.match(n.memo,/선택지 → 부호/);assert.deepEqual(n.tags,['개념 부족']);assert.equal(n.tries,1);
 // Replacing one exact question never deletes the other question's response.
 await save(first,'절편');n=await memo();assert.match(n.memo,/그래프 → 절편/);assert.doesNotMatch(n.memo,/그래프 → 기울기/);assert.match(n.memo,/선택지 → 부호/);
 // Storage failure leaves the old memo intact and keeps the new draft editable.
 await a.evaluate(()=>{const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.blockNote&&k==='md.notes')throw new DOMException('full','QuotaExceededError');return real.call(this,k,v);};window.blockNote=true;});
 await save(second,'수정 내용');await a.locator('.toast').filter({hasText:'메모를 저장하지 못했습니다'}).waitFor();assert.deepEqual(await memo(),n);assert.equal(await second.locator('textarea').inputValue(),'수정 내용');
 await a.evaluate(()=>window.blockNote=false);await save(second,'수정 내용');assert.match((await memo()).memo,/선택지 → 수정 내용/);
 // A malformed disk value is recovery evidence, not an empty note book.
 const intact=await a.evaluate(()=>localStorage.getItem('md.notes'));
 await a.evaluate(()=>localStorage.setItem('md.notes','null'));await save(first,'새 답안');
 await a.locator('.toast').filter({hasText:'메모를 저장하지 못했습니다'}).last().waitFor();
 assert.equal(await a.evaluate(()=>localStorage.getItem('md.notes')),'null');assert.equal(await first.locator('textarea').inputValue(),'새 답안');
 await a.evaluate(raw=>localStorage.setItem('md.notes',raw),intact);
 // A different tab deletes the attempt normally; an old reflection card cannot recreate it.
 await open(b);await b.click('[data-del]');await b.locator('.dlg [data-a="1"]').click();await b.waitForSelector('.card.empty');
 const deleted=await a.evaluate(()=>JSON.parse(localStorage.getItem('md.notes')||'{}'));
 await save(first,'남은 메모');await a.locator('.toast').filter({hasText:'시험 기록이 바뀌었습니다'}).waitFor();
 assert.deepEqual(await a.evaluate(()=>JSON.parse(localStorage.getItem('md.notes')||'{}')),deleted);
 assert.equal(await first.locator('textarea').inputValue(),'남은 메모');
 assert.deepEqual(errors,[]);console.log('REFLECT NOTE PRESERVATION OK');
}finally{await browser.close();}
