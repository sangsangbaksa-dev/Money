// 실제 브라우저 가상 자료: 복원 확인 도중 동기화와 기기 지우기 경쟁 보호.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch();
try{
 const page=await browser.newPage({serviceWorkers:'block'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
 await page.goto('http://localhost/#lf-backup');await page.waitForSelector('#lfbExport');
 await page.evaluate(async()=>{const {store}=await import('/core/store.js');store.set('records',[{id:'keep',date:'2026-12-23',subject:'수학',score:90,max:100,total:30,wrong:[]}]);});
 await page.uncheck('#lfbSafe');
 const d={app:'markingday',version:1,data:{'md.records':JSON.stringify([{id:'replacement',date:'2026-12-23',subject:'수학',score:10,max:100,total:30,wrong:[]}])}};
 await page.setInputFiles('#lfbFile',{name:'valid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))});
 await page.locator('.dlg [data-a="1"]').waitFor();
 await page.evaluate(async()=>{const {store}=await import('/core/store.js');store.set('records',[{id:'new-sync',date:'2026-12-24',subject:'영어',score:100,max:100,total:45,wrong:[]}]);});
 await page.click('.dlg [data-a="1"]');await page.waitForTimeout(150);
 const r=await page.evaluate(()=>({saved:JSON.parse(localStorage.getItem('md.records')).map(x=>x.id),message:document.querySelector('#lfbMsg')?.textContent,toast:[...document.querySelectorAll('.toast')].map(x=>x.textContent)}));
 assert.deepEqual(r.saved,['new-sync']);assert.match(r.message,/바뀌/);assert.deepEqual(errors,[]);

 // 같은 계정 표시값(null)이 유지되어도, 지우기 이벤트 뒤 늦은 복원은 되살아나지 않습니다.
 await page.evaluate(()=>localStorage.removeItem('md.owner'));
 await page.setInputFiles('#lfbFile',{name:'valid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))});
 await page.locator('.dlg [data-a="1"]').waitFor();
 await page.evaluate(async()=>{const {wipeLocal}=await import('/lib/account.js');await wipeLocal();});
 await page.click('.dlg [data-a="1"]');await page.locator('.toast').filter({hasText:'복원을 중단'}).waitFor();
 assert.ok(!(await page.evaluate(()=>localStorage.getItem('md.records')||'')).includes('replacement'));
 // 간단 백업도 파일 읽기 중 지워진 자료를 다시 넣지 않습니다.
 await page.evaluate(()=>location.hash='records');await page.waitForSelector('#imp',{state:'attached'});
 await page.evaluate(()=>{const text=File.prototype.text;File.prototype.text=function(){const f=this;return new Promise(r=>{window.releaseBackup=()=>{File.prototype.text=text;text.call(f).then(r);};});};});
 await page.setInputFiles('#imp',{name:'late.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([{id:'late-wiped',date:'2026-12-23',subject:'수학',score:80,max:100,total:30,wrong:[]}]))});
 await page.waitForFunction(()=>!!window.releaseBackup);
 await page.evaluate(async()=>{const {wipeLocal}=await import('/lib/account.js');await wipeLocal();window.releaseBackup();});
 await page.locator('.toast').filter({hasText:'불러오기를 중단'}).waitFor();
 assert.ok(!(await page.evaluate(()=>localStorage.getItem('md.records')||'')).includes('late-wiped'));assert.deepEqual(errors,[]);
 console.log('BACKUP GUARD OK · 동기화 후 낡은 확인과 계정 지우기 후 늦은 파일 읽기 차단');

}finally{await browser.close()}
