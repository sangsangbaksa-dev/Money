import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','hist');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').tap();await p.waitForSelector('#submit');await p.locator('#submit').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForSelector('#paste');
 const answers=[2,1,1,3,4,1,1,1,5,2,2,2,2,3,2,5,2,3,5,3];
 const text=answers.map((a,i)=>[i+1,i%2+2,a].join('\t')).join('\n');
 const paste=async(id,text)=>p.evaluate(({id,text})=>{const el=document.getElementById(id);el.focus();const dt=new DataTransfer();dt.setData('text/plain',text);el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));},{id,text});
 await p.fill('#mine',answers.join(''));await paste('paste',text);
 assert.match(await p.locator('#keymsg').innerText(),/열 순서를 구분할 수 없어/);
 assert.equal(await p.locator('#kt [data-k].on').count(),0,'ambiguous key populated');
 await p.reload();await p.waitForSelector('#paste');assert.match(await p.locator('#keymsg').innerText(),/열 순서를 구분할 수 없어/);assert.equal(await p.locator('#kt [data-k].on').count(),0);
 await paste('paste','번호 배점 정답\n'+text);
 assert.equal(await p.locator('#kt [data-k].on').evaluateAll(bs=>bs.map(b=>b.dataset.v).join('')),answers.join(''));
 await p.locator('#grade-btn').tap();await p.waitForSelector('.scorebig');
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')).map(r=>({subject:r.subject,score:r.score,max:r.max,right:r.right}))),[{subject:'한국사',score:50,max:50,right:20}]);
 assert.deepEqual(errors,[]);console.log('AMBIGUOUS ANSWER TABLE OK · warning persists, explicit header grades 50/50 instead of 22');
}finally{await browser.close();}
