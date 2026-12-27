// Synthetic browser: a stale goals form must not erase a newer edit from another tab.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--disable-background-networking','--mute-audio']});
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.origin!=='http://localhost'||/\.(mp3|wav|ogg)$/i.test(u.pathname))return r.abort();
   if(u.pathname==='/js/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});
   const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
   return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();
 });
 const a=await ctx.newPage(),b=await ctx.newPage(),errors=[];
 for(const p of [a,b])p.on('pageerror',e=>errors.push(e.message));
 const go=async p=>{await p.goto('http://localhost/#goals');await p.waitForSelector('#gf');};
 const read=()=>a.evaluate(()=>JSON.parse(localStorage.getItem('md.goals')));
 const save=async p=>{await p.locator('#gf [type=submit]').click();await p.waitForSelector('body[data-view=home]');};
 const target=(p,s)=>p.locator('[name="t:'+s+'"]');
 await go(a);
 await a.evaluate(()=>localStorage.setItem('md.goals',JSON.stringify({dday:{label:'모의고사',date:'2027-06-01'},targets:{국어:85,수학:80}})));
 await a.reload();await a.waitForSelector('#gf');await go(b);
 // B edits a score, A edits an independent target and the date using its earlier view.
 await target(b,'수학').fill('91');await save(b);
 await target(a,'국어').fill('93');await a.fill('[name=date]','2027-06-03');await save(a);
 assert.deepEqual(await read(),{dday:{label:'모의고사',date:'2027-06-03'},targets:{국어:93,수학:91}},'independent changes survive');
 // Conflicting edits need explicit confirmation; cancel leaves both the newer value and typed draft.
 await go(a);await go(b);await target(a,'수학').fill('94');await target(b,'수학').fill('96');await save(b);
 await a.locator('#gf [type=submit]').click();await a.waitForSelector('.dlg');
 await a.locator('.dlg [data-a="0"]').click();assert.equal((await read()).targets.수학,96);assert.equal(await target(a,'수학').inputValue(),'94');
 // A third edit while confirmation is open is never overwritten.
 await a.locator('#gf [type=submit]').click();await a.waitForSelector('.dlg');
 await go(b);await target(b,'수학').fill('97');await save(b);
 await a.locator('.dlg [data-a="1"]').click();await a.locator('.toast').filter({hasText:'다시 바뀌었습니다'}).waitFor();
 assert.equal((await read()).targets.수학,97);assert.equal(await target(a,'수학').inputValue(),'94');
 // Confirm against a stable newer value; unrelated changes made while waiting are kept.
 await a.locator('#gf [type=submit]').click();await a.waitForSelector('.dlg');
 await go(b);await target(b,'영어').fill('88');await save(b);
 await a.locator('.dlg [data-a="1"]').click();await a.waitForSelector('body[data-view=home]');
 assert.deepEqual((await read()).targets,{국어:93,수학:94,영어:88});
 // Changing only the target from an older form must not undo a new D-day.
 await go(a);await go(b);await b.fill('[name=date]','2027-07-01');await b.fill('[name=label]','7월 모의');await save(b);
 await target(a,'영어').fill('');await save(a);
 assert.deepEqual(await read(),{dday:{label:'7월 모의',date:'2027-07-01'},targets:{국어:93,수학:94}});
 // Name/date are a paired intent: another tab's date change needs confirmation before replacing it.
 await go(a);await go(b);await a.fill('[name=label]','다음 시험');await b.fill('[name=date]','2027-07-02');await save(b);
 await a.locator('#gf [type=submit]').click();await a.waitForSelector('.dlg');assert.match(await a.textContent('.dlg'),/D-day/);
 await a.locator('.dlg [data-a="0"]').click();assert.deepEqual((await read()).dday,{label:'7월 모의',date:'2027-07-02'});
 // Storage-full: keep unsaved input visible, and allow retry.
 await a.reload();await a.waitForSelector('#gf');await target(a,'국어').fill('95');
 await a.evaluate(()=>{const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.blockGoal&&k==='md.goals')throw new DOMException('full','QuotaExceededError');return real.call(this,k,v);};window.blockGoal=true;});
 await a.locator('#gf [type=submit]').click();await a.locator('.toast').filter({hasText:'목표를 저장하지 못했습니다'}).waitFor();
 assert.equal(await target(a,'국어').inputValue(),'95');assert.equal((await read()).targets.국어,93);
 await a.evaluate(()=>window.blockGoal=false);await save(a);assert.equal((await read()).targets.국어,95);
 // The default D-day is not lost on the very first save, unless the student explicitly cleared it.
 await a.evaluate(()=>localStorage.removeItem('md.goals'));await go(a);
 const defaultDate=await a.inputValue('[name=date]');const defaultLabel=await a.inputValue('[name=label]');
 await target(a,'수학').fill('90');await save(a);assert.deepEqual((await read()).dday,{label:defaultLabel,date:defaultDate});
 await go(a);await a.fill('[name=date]','');await save(a);assert.equal((await read()).dday.date,'');
 // Synthetic owner change while form is open: do not save a stale form to the newly selected owner.
 await go(a);await target(a,'수학').fill('98');
 await b.evaluate(()=>localStorage.setItem('md.owner','synthetic-new-owner'));
 await a.locator('#gf [type=submit]').click();await a.locator('.toast').filter({hasText:'계정이 바뀌었습니다'}).waitFor();assert.equal((await read()).targets.수학,90);
 assert.equal(await target(a,'수학').inputValue(),'98');
 assert.deepEqual(errors,[]);
 console.log('GOALS CONCURRENT EDIT OK');
}finally{await browser.close();}
