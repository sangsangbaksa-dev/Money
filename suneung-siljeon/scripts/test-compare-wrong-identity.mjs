// Actual 390px local comparison: use the same valid question numbers as notes.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/js/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright'),browser=await chromium.launch(),p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];p.on('pageerror',e=>errors.push(e.message));
try{
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><nav id="tabs"></nav><main id="app"></main><script type="module" src="/main.js"></script>'});if(u.pathname==='/config.js')return r.fulfill({contentType:'application/javascript',body:'export const CONFIG={};'});const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root)&&f.endsWith('.js')?r.fulfill({path:f,contentType:'application/javascript'}):r.abort();});
 const base={type:'suneung',sys:'y28',subject:'수학',mathLayout:'sample28',total:30,max:100,score:97,right:29,used:6000},w=q=>({q,a:'1',k:'2'}),A={...base,id:'a',date:'2026-12-25',title:'A 시험',wrong:[w('07'),w('07'),w(999)]},B={...base,id:'b',date:'2026-12-26',title:'B 시험',wrong:[w(7)]};
 await p.addInitScript(rows=>{if(!sessionStorage.getItem('compare-seeded')){sessionStorage.setItem('compare-seeded','1');localStorage.setItem('md.records',JSON.stringify(rows));localStorage.setItem('md.seenWelcome','true');}},[A,B]);
 const count=()=>p.locator('.ex-cmp tr').filter({hasText:'틀린 수'}).innerText(),overlap=()=>p.locator('.ex-ov').innerText(),foot=()=>p.locator('.ex-foot').innerText(),raw=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('md.records')));
 const redraw=async rows=>{await p.evaluate(rows=>{localStorage.setItem('md.records',JSON.stringify(rows));location.hash='home';},rows);await p.waitForSelector('#quick-go');await p.evaluate(()=>location.hash='ex-compare');await p.waitForSelector('.ex-cmp');};
 await p.goto('http://localhost/#ex-compare');await p.waitForSelector('.ex-cmp');
 assert.match(await count(),/틀린 수\s+1\s+1\s+±0/);assert.match(await overlap(),/둘 다 틀림 1.*7.*A에서만 0.*B에서만 0/s);assert.doesNotMatch(await overlap(),/999|07/);assert.match(await foot(),/중복되거나 범위를 벗어난 번호는 제외/);
 const canon=await p.evaluate(async()=>{const {recs,wrongItems}=await import('/domain/model.js');return recs().map(r=>({id:r.id,questions:wrongItems([r]).map(x=>x.q)}));});assert.deepEqual(canon,[{id:'a',questions:[7]},{id:'b',questions:[7]}]);assert.deepEqual(await raw(),[A,B]);
 // Valid unique differences still compare normally, leading zeros canonicalize.
 const normalA={...A,wrong:[w('07'),w(9)]},normalB={...B,wrong:[w(7),w(8),w(10)]};
 await redraw([normalA,normalB]);assert.match(await count(),/틀린 수\s+2\s+3\s+\+1/);assert.match(await overlap(),/둘 다 틀림 1.*7.*A에서만 1.*9.*B에서만 2.*8.*10/s);assert.doesNotMatch(await foot(),/번호는 제외/);
 // Different structures remain manually selectable, but counts don't imply
 // improvement and original pace range matching remains intact.
 const mixedA={...normalA,total:45,pace:[{s:1,e:10,sec:600},{s:21,e:30,sec:1000}]},mixedB={...normalB,total:25,pace:[{s:1,e:10,sec:700},{s:21,e:25,sec:400}]};
 await redraw([mixedA,mixedB]);assert.match(await count(),/틀린 수\s+2\s+3\s+-/);assert.match(await foot(),/번호 겹침은 단순 참고/);assert.deepEqual(await p.locator('.ex-table:not(.ex-cmp) tbody tr').allTextContents(),['1~10번10:0011:40','21~30번16:40-']);await p.click('#exc-swap');assert.match(await count(),/틀린 수\s+3\s+2\s+-/);await p.click('#exc-swap');
 // Legacy missing question denominator has bounded 1..200 evidence only.
 const legacyA={...A,total:undefined,wrong:[w(7),w(200),w(201),w('00')]};
 await redraw([legacyA,B]);assert.match(await count(),/틀린 수\s+2\s+1\s+-/);assert.match(await overlap(),/200/);assert.doesNotMatch(await overlap(),/201|\b00\b/);assert.match(await foot(),/문항 수 미확인 기록은 1~200번/);assert.deepEqual(await raw(),JSON.parse(JSON.stringify([legacyA,B])));
 assert.deepEqual(errors,[]);console.log('COMPARE WRONG IDENTITY OK · alias, duplicates, bounds, same-condition differences, mixed structure and original pace, missing denominator, immutable source');
}finally{await browser.close();}
