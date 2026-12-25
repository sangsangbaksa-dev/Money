import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/js/config.js')return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/#setup');await p.waitForSelector('#f');await p.selectOption('[name=scope]','one');await p.selectOption('[name=subject]','math');await p.selectOption('[name=omr]','paper');await p.selectOption('[name=noise]','off');await p.selectOption('[name=voice]','off');await p.locator('#f [type=submit]').tap();await p.waitForSelector('#submit');await p.locator('#submit').tap();await p.locator('.dlg [data-a="1"]').tap();await p.waitForSelector('#mine');
 const answers=[5,2,5,2,4,1,4,2,5,4,4,2,1,5,3,2,4,4,1,4,2,979,805,'','',137,211,805,479,825],key=answers.slice();key[23]=25;key[24]=10;
 const body='문항번호 정답\n'+answers.map((v,i)=>[i+1,v].join('\t')).join('\n');
 const paste=async(id,text)=>p.evaluate(({id,text})=>{const el=document.getElementById(id);el.focus();const dt=new DataTransfer();dt.setData('text/plain',text);el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));},{id,text});
 await p.fill('#paste',key.join(' '));await paste('mine',body);
 assert.equal(await p.locator('#kt [data-m="24"]').inputValue(),'');assert.equal(await p.locator('#kt [data-m="25"]').inputValue(),'');assert.equal(await p.locator('#kt [data-m="26"]').inputValue(),'137');
 assert.match(await p.locator('#minemsg').innerText(),/28문항 입력 · 미응답 2칸/);
 const points=await p.locator('#kt [data-p]').evaluateAll(e=>e.map(x=>+x.value));assert.equal(points.length,30);
 await p.reload();await p.waitForSelector('#mine');assert.equal(await p.locator('#kt [data-m="24"]').inputValue(),'');assert.equal(await p.locator('#kt [data-m="25"]').inputValue(),'');
 await p.locator('#grade-btn').tap();await p.locator('.scorebig').waitFor();
 const result=await p.evaluate(()=>JSON.parse(localStorage.getItem('md.records'))[0]);
 assert.equal(result.max,100);assert.equal(result.right,28);assert.equal(result.score,100-points[23]-points[24]);assert.deepEqual(result.wrong.map(x=>[x.q,x.a]),[[24,'-'],[25,'-']]);assert.deepEqual(errors,[]);
 console.log('NUMBERED EMPTY ANSWER OK · 2028 math blanks 24/25 stay unmarked and no accidental points');
}finally{await browser.close();}
