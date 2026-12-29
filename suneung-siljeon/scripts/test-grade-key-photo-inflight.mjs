// Synthetic delayed answer-file response; no real account, service or document.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:'reduce'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.addInitScript(()=>{if(!localStorage.getItem('md.mig')){localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');}window.MK_THINK_MS=0;const native=window.fetch;window.requests=[];window.replies=[];window.fetch=(u,o)=>String(u).includes('api/ai')?new Promise(resolve=>{window.requests.push(JSON.parse(o.body));window.replies.push(answer=>resolve(new Response(JSON.stringify({questions:Array.from({length:20},(_,i)=>({n:i+1,type:'mc',choices:5,points:2,answer}))}),{headers:{'content-type':'application/json'}})));}):native(u,o);});
 await p.route('**/js/services/ai-notice.js', r => r.fulfill({ contentType:'text/javascript', body:'export const aiNotice = { confirm: async () => true };' }));
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','hist');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=voice]','off');await p.selectOption('[name=noise]','off');await p.click('#f [type=submit]');await p.waitForSelector('#submit');await p.click('#submit');await p.click('.dlg [data-a="1"]');await p.waitForSelector('#paste');
 const png=Buffer.from((await p.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
 const launch=async n=>{await p.click('[data-src="photo"]');await p.setInputFiles('#keyfile-in',{name:'synthetic.png',mimeType:'image/png',buffer:png});await p.waitForFunction(n=>window.requests.length===n,n);};
 const finish=async answer=>{await p.evaluate(a=>window.replies.shift()(a),answer);await p.waitForFunction(()=>!document.querySelector('#keyfile-in').disabled);};
 const draft=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.done[0].gradeDraft);
 await p.evaluate(async () => {
   const { keySourceMarkup } = await import('./js/exam/score-file.js');
   const text = (key, form) => {
     const div = document.createElement('div');
     div.innerHTML = keySourceMarkup(key, form);
     return div.textContent;
   };
   if (!text('kor', [1]).includes('OMR에 홀수형') || text('kor', [1]).includes('짝수형')) throw Error('홀수형 표시');
   if (!/OMR에 짝수형.*직접 입력/s.test(text('math', [2]))) throw Error('짝수형 따로 올리기');
   if ([[], [1,2], ['2'], {}, [0], null].some(v => text('eng', v).includes('OMR에'))) throw Error('문형 추정 금지');
   if (['naesin', 'lang2', 'soc'].some(k => /홀수형|짝수형/.test(text(k, [2])))) throw Error('문형 없는 과목');
 });
 assert.doesNotMatch(await p.innerText('.keysrc'), /OMR에/);
 for(const method of ['photo','pdf']){
   await p.click('[data-src="'+method+'"]');
   assert.match(await p.innerText('#keyfile-guide'),/짝수형.*직접 입력.*홀수형/);
   assert.equal(await p.getAttribute('#keyfile-in','aria-describedby'),'keyfile-guide keyfile-use');
 }
 await p.click('[data-src="type"]');
 assert.equal(await p.isVisible('#keyfile'),false);
 assert.equal(await p.evaluate(()=>window.requests.length),0);
 await launch(1);
 await p.fill('#paste','1'.repeat(20));await p.fill('#kt [data-p="1"]','3');await p.fill('#mine','2'.repeat(20));
 const before=await draft();
 await finish('5');
 if(process.env.BASELINE_GRADE_PHOTO==='1'){assert.equal((await draft()).key[1],'5');console.log('BASELINE · pending file response overwrote manual key');}
 else{assert.deepEqual(await draft(),before);assert.equal(await p.inputValue('#paste'),'1'.repeat(20));assert.equal(await p.inputValue('#mine'),'2'.repeat(20));assert.equal(await p.locator('#keyread').isVisible(),false);
 // Choose a fresh file of a distinct size; unchanged inputs may still accept the result.
 const otherPng=Buffer.from((await p.evaluate(()=>{const c=document.createElement('canvas');c.width=41;c.height=40;c.getContext('2d').fillRect(0,0,41,40);return c.toDataURL();})).split(',')[1],'base64');
 await p.click('[data-src="photo"]');await p.setInputFiles('#keyfile-in',{name:'synthetic-new.png',mimeType:'image/png',buffer:otherPng});await p.waitForFunction(()=>window.requests.length===2);await finish('4');assert.equal((await draft()).key[1],'4');assert.equal((await draft()).mine[1],'2');assert.ok(await p.locator('#keyread').isVisible());assert.deepEqual(errors,[]);console.log('GRADE PHOTO INFLIGHT OK · manual edits win, fresh unchanged request can fill');}
}finally{await browser.close();}
