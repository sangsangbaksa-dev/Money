// 폐지된 공개 체험 주소로 들어가도 수능실전 소개만 열립니다.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage({serviceWorkers:'block'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)?r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})):r.abort();});
 await p.goto('http://localhost/intro.html?set=2028&subject=kor#trial');
 await p.waitForFunction(()=>location.pathname==='/intro.html'&&location.hash==='');
 assert.equal(await p.locator('#guides').isVisible(),false);
 await p.waitForSelector('.subject-list a[href*="practice=kor"]');
 assert.equal(await p.locator('#ss-trial,[data-trial],#crows,#together').count(),0);
 assert.doesNotMatch(await p.locator('main').innerText(),/30초 마킹|10문항 마킹|친구 초대/);
 assert.ok(await p.locator('a[href="./#setup"]').count());
 await p.click('.guide-links a[href="#day"]');
 await p.waitForSelector('#periods a');
 assert.deepEqual(errors,[]);
 console.log('RETIRED PUBLIC ENTRY OK');
}finally{await browser.close();}
