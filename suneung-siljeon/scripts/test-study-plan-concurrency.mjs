import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url)),b=await chromium.launch({args:['--mute-audio']});
try{
 const ctx=await b.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Seoul',serviceWorkers:'block'}),errors=[];
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 const seed={t:{0:{수학:60,영어:'30',legacy:'원본'},1:{국어:45}},metadata:'원본 유지'};
 await ctx.addInitScript(seed=>{if(!localStorage.getItem('md.mig'))for(const[k,v]of Object.entries({mig:1,seenWelcome:true,'st.plan':seed}))localStorage.setItem('md.'+k,JSON.stringify(v));},seed);
 const A=await ctx.newPage(),B=await ctx.newPage();
 for(const p of [A,B]){p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-12-26T12:00:00+09:00'));await p.goto('http://localhost/#st-plan');await p.waitForSelector('#st-pf');await p.click('[data-pd="0"]');}
 const settle=p=>p.waitForFunction(()=>document.querySelector('#st-pf')?.getAttribute('aria-busy')!=='true');const get=()=>A.evaluate(()=>JSON.parse(localStorage.getItem('md.st.plan'))),read=(p,s)=>p.locator('#st-pf [name="'+s+'"]').inputValue(),write=(p,s,v)=>p.fill('#st-pf [name="'+s+'"]',v),save=p=>p.click('#st-pf .btn.pri'),choose=async(p,yes)=>{await p.click('.dlg [data-a="'+(+yes)+'"]');await settle(p);},select=async(p,d)=>{await p.click('[data-pd="'+d+'"]');await settle(p);},render=async(p,d)=>{await p.reload();await p.waitForSelector('#st-pf');await select(p,d);};
 await write(B,'영어','90');await save(B);await settle(B);assert.equal((await get()).t[0].영어,90);
 await write(A,'수학','80');await save(A);await settle(A);assert.deepEqual((await get()).t[0],{수학:80,영어:90,legacy:'원본'});assert.deepEqual((await get()).t[1],seed.t[1]);assert.equal((await get()).metadata,'원본 유지');
 // Simultaneous independent changes are serialized and merge into the same day.
 await select(A,2);await select(B,2);await write(A,'수학','50');await write(B,'영어','55');
 await Promise.all([save(A),save(B)]);await Promise.all([settle(A),settle(B)]);assert.deepEqual((await get()).t[2],{수학:50,영어:55});await select(A,0);
 // Same-field conflict cancellation retains typed input; confirmation must
 // not overwrite a newer revision which arrived while the dialog was open.
 await render(B,0);await write(B,'수학','100');await save(B);await settle(B);await write(A,'수학','110');await save(A);await choose(A,false);assert.equal((await get()).t[0].수학,100);assert.equal(await read(A,'수학'),'110');
 await save(A);await write(B,'수학','120');await save(B);await settle(B);await choose(A,true);assert.equal((await get()).t[0].수학,120);assert.equal(await read(A,'수학'),'110');assert.match(await A.locator('#st-plan-status').textContent(),/바뀌/);
 await save(A);await choose(A,true);assert.equal((await get()).t[0].수학,110);assert.equal((await get()).t[0].영어,90);
 // Explicit weekday copy is all-or-nothing when any target changes.
 await render(B,1);await write(A,'수학','130');await A.click('#st-pcopy');await write(B,'국어','70');await save(B);await settle(B);await choose(A,true);
 assert.equal((await get()).t[1].국어,70);assert.equal((await get()).t[0].수학,110);assert.equal(await read(A,'수학'),'130');
 await render(A,0);await write(A,'수학','130');await A.click('#st-pcopy');await choose(A,false);assert.equal((await get()).t[0].수학,110);assert.equal(await read(A,'수학'),'130');
 await A.click('#st-pcopy');await choose(A,true);await A.waitForFunction(()=>JSON.parse(localStorage.getItem('md.st.plan')).t[0].수학===130);for(let d=0;d<5;d++){assert.equal((await get()).t[d].수학,130);assert.equal((await get()).t[d].영어,90);}assert.equal((await get()).t[0].legacy,'원본');
 // Quota failure keeps the editable field and blocks automatic day switch.
 await A.evaluate(()=>{const native=Storage.prototype.setItem;window.unblock=()=>Storage.prototype.setItem=native;Storage.prototype.setItem=function(k,v){if(k==='md.st.plan')throw new DOMException('fixture quota','QuotaExceededError');return native.call(this,k,v);};});
 await write(A,'수학','145');await save(A);await settle(A);assert.equal((await get()).t[0].수학,130);assert.equal(await read(A,'수학'),'145');assert.match(await A.locator('#st-plan-status').textContent(),/저장하지 못/);
 await select(A,1);assert.equal(await A.locator('.st-wd.on').getAttribute('data-pd'),'0');assert.equal(await read(A,'수학'),'145');
 await A.evaluate(()=>window.unblock());await select(A,1);assert.equal((await get()).t[0].수학,145);assert.equal(await A.locator('.st-wd.on').getAttribute('data-pd'),'1');
 // Corrupt original is not an empty plan that can be overwritten.
 await A.evaluate(()=>localStorage.setItem('md.st.plan','{"t":"손상 원본"}'));await render(A,0);await write(A,'수학','60');await save(A);await settle(A);assert.equal(await A.evaluate(()=>localStorage.getItem('md.st.plan')),'{"t":"손상 원본"}');assert.equal(await read(A,'수학'),'60');assert.match(await A.locator('#st-plan-status').textContent(),/원본/);
 // A malformed targeted field is preserved; a different valid field remains editable.
 const damaged={t:{0:{수학:{toString:0},영어:30},1:{국어:45}}};await A.evaluate(v=>localStorage.setItem('md.st.plan',JSON.stringify(v)),damaged);await render(A,0);await write(A,'수학','60');await save(A);await settle(A);assert.deepEqual(await get(),damaged);assert.match(await A.locator('#st-plan-status').textContent(),/원본/);
 await write(A,'수학','');await write(A,'영어','35');await save(A);await settle(A);assert.deepEqual((await get()).t[0],{수학:{toString:0},영어:35});
 // An account change during confirmation must not save into the new owner.
 await A.evaluate(seed=>localStorage.setItem('md.st.plan',JSON.stringify(seed)),seed);await render(A,0);await write(A,'수학','88');await A.click('#st-pcopy');await B.evaluate(()=>localStorage.setItem('md.owner','fixture-other-owner'));await choose(A,true);assert.deepEqual(await get(),seed);
 assert.deepEqual(errors,[]);console.log('STUDY PLAN CONCURRENCY OK');
}finally{await b.close();}
