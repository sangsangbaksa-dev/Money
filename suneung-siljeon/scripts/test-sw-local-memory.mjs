// A real service worker update must wait for memory-only edits on any open app screen.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {fileURLToPath} from 'node:url';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=path.resolve(fileURLToPath(new URL('../public/',import.meta.url)));
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.mp3':'audio/mpeg','.webmanifest':'application/manifest+json','.pdf':'application/pdf','.mjs':'application/javascript'};
let version='old';
const srv=createServer(async(req,res)=>{try{
 const name=decodeURIComponent(new URL(req.url,'http://local').pathname),f=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!f.startsWith(root+path.sep))throw Error('outside');
 let b=await readFile(f);if(name==='/js/config.js')b='export const CONFIG={};';
 if(name==='/sw.js')b=b.toString().replace(/suneung-siljeon-v\d+/,"suneung-siljeon-memory-fixture-"+version);
 if(name==='/'||name==='/index.html')b=b.toString().replace('<head>','<head><meta name="fixture-release" content="'+version+'">');
 res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(b);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port+'/';
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const ctx=await browser.newContext({serviceWorkers:'allow',viewport:{width:390,height:844},reducedMotion:'reduce'});
 await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 await ctx.addInitScript(()=>{if(!sessionStorage.getItem('ready')){sessionStorage.setItem('ready','1');localStorage.setItem('md.seenWelcome','true');localStorage.setItem('md.mig','1');}});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.dismiss());p.setDefaultTimeout(20000);
 await p.goto(base+'#home');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 const other=await ctx.newPage();other.on('pageerror',e=>errors.push(e.message));await other.goto(base+'#home');await other.waitForFunction(()=>!!navigator.serviceWorker.controller);await p.bringToFront();
 await p.evaluate(async()=>{const {store}=await import('/js/core/store.js');window.oldSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='md.cards')throw Error('fixture quota');return window.oldSet.call(this,k,v);};store.set('cards',[{id:'held',front:'가상 최신 입력',back:'답'}]);window.changes=0;navigator.serviceWorker.addEventListener('controllerchange',()=>window.changes++);});
 assert.ok(await p.locator('#local-save-warning').isVisible());
 version='new';await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()});
 await p.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting);
 // The new worker polls all currently open clients. Even on the home screen, one with unsaved memory must refuse.
 await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();r.waiting?.postMessage({type:'md-check-update'});});
 await p.waitForTimeout(1600);
 const held=await p.evaluate(async()=>({waiting:!!(await navigator.serviceWorker.getRegistration()).waiting,keys:await caches.keys(),changes:window.changes,card:(await import('/js/core/store.js')).store.get('cards',[])[0]?.id,disk:localStorage.getItem('md.cards')}));
 assert.ok(held.waiting&&held.changes===0&&held.keys.includes('suneung-siljeon-memory-fixture-old-core')&&held.card==='held'&&held.disk===null,JSON.stringify(held));
 assert.equal(await other.locator('meta[name=fixture-release]').getAttribute('content'),'old','다른 탭도 같은 이전 버전에 남아야 함');
 await p.evaluate(()=>{Storage.prototype.setItem=window.oldSet;});await p.locator('#local-save-retry').click();
 await p.waitForFunction(()=>document.querySelector('meta[name="fixture-release"]')?.content==='new',null,{timeout:20000});
 await other.waitForFunction(()=>document.querySelector('meta[name=fixture-release]')?.content==='new');
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('md.cards'))[0].front),'가상 최신 입력');
 assert.equal(await p.locator('#local-save-warning').isVisible(),false);assert.deepEqual(errors,[]);
 console.log('SW LOCAL MEMORY OK · actual update waits, retry persists latest edits then reloads');
}finally{await browser.close();srv.close();}
