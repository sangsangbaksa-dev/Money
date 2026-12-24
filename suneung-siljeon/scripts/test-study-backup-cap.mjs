// 가상 순공 기록만 사용합니다. 과거 백업을 합쳐도 실제 최근 기록이 한도 때문에 빠지지 않습니다.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch();
try{
 const page=await browser.newPage({serviceWorkers:'block'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
 await page.goto('http://localhost/#records');await page.waitForSelector('#imp',{state:'attached'});
 await page.evaluate(async()=>{const {store}=await import('/core/store.js');store.set('study',Array.from({length:2000},(_,i)=>({id:'current-'+i,date:'2026-12-23',subject:'수학',sec:60})));});
 await page.setInputFiles('#imp',{name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[],study:[{id:'old-import',date:'2020-01-01',subject:'국어',sec:60}]}))});
 await page.locator('.toast').filter({hasText:'불러왔습니다'}).waitFor();
 const r=await page.evaluate(()=>{const l=JSON.parse(localStorage.getItem('md.study'));return {count:l.length,current:l.filter(x=>x.id.startsWith('current-')).length,old:l.some(x=>x.id==='old-import'),notice:[...document.querySelectorAll('.toast')].map(x=>x.textContent)};});
 assert.equal(r.count,2000);assert.equal(r.current,2000);assert.equal(r.old,false);assert.match(r.notice.join(' '),/오래된 순공 기록 1개/);
 await page.setInputFiles('#imp',{name:'new.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({v:2,records:[],study:[{id:'new-import',date:'2026-12-24',subject:'영어',sec:60},{id:'very-old',date:'2020-01-01',subject:'국어',sec:60}]}))});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('md.study')).some(x=>x.id==='new-import'));
 const newer=await page.evaluate(()=>{const l=JSON.parse(localStorage.getItem('md.study'));return {count:l.length,first:l[0].id,last:l.at(-1).id,old:l.some(x=>x.id==='very-old')};});
 assert.deepEqual(newer,{count:2000,first:'current-1',last:'new-import',old:false});assert.deepEqual(errors,[]);
 console.log('STUDY BACKUP CAP OK · 과거 기록 때문에 최신 기록을 잃지 않음');
}finally{await browser.close()}
