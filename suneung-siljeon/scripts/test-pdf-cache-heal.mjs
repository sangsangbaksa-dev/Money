// Actual Chromium service worker using a local synthetic asset server.
// No exam PDFs, accounts, audio or external network are used.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
const {chromium}=createRequire(import.meta.url)('playwright');
const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
const webp=readFileSync(new URL('../public/img/mascot/think-128.webp',import.meta.url));
const pdf='/vendor/pdfjs/',main=pdf+'pdf.min.mjs',worker=pdf+'pdf.worker.min.mjs',wasm=pdf+'wasm/openjpeg.wasm',font=pdf+'standard_fonts/Test.ttf',cmap=pdf+'cmaps/UniKS-UCS2-H.bcmap';
const requests=new Map(),bad=new Set([main,cmap,wasm]);let serverDown=false;
const srv=createServer((req,res)=>{
 const path=new URL(req.url,'http://local').pathname;requests.set(path,(requests.get(path)||0)+1);
 if(serverDown){res.writeHead(503);res.end('temporary offline');return;}
 if(path==='/sw.js'){res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'no-store'});res.end(sw);return;}
 if(path.endsWith('.webp')){res.writeHead(200,{'Content-Type':'image/webp'});res.end(webp);return;}
 const type=bad.has(path)?'text/html':/\.m?js$/.test(path)?'application/javascript':path.endsWith('.wasm')?'application/wasm':path.endsWith('.ttf')?'font/ttf':path.endsWith('.mp3')?'audio/mpeg':path.endsWith('.css')?'text/css':path.endsWith('.html')||path==='/'?'text/html':'application/octet-stream';
 res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});
 res.end(bad.has(path)?'<html>temporary error</html>':path==='/'?'<!doctype html><title>SW fixture</title>':path);
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+srv.address().port;
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const p=await browser.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(origin+'/');await p.evaluate(()=>navigator.serviceWorker.register('/sw.js'));
 await p.waitForFunction(()=>navigator.serviceWorker.controller);
 const cacheType=asset=>p.evaluate(async asset=>{const names=await caches.keys(),cache=await caches.open(names.find(n=>n.includes('-pdfjs-')));return (await cache.match(asset))?.headers.get('content-type')??null;},asset);
 const fetchType=asset=>p.evaluate(async asset=>(await fetch(asset)).headers.get('content-type'),asset);
 const cacheReady=async(asset,type)=>p.waitForFunction(async({asset,type})=>{const names=await caches.keys(),c=await caches.open(names.find(n=>n.includes('-pdfjs-')));return (await c.match(asset))?.headers.get('content-type')===type;},{asset,type});
 assert.equal(await cacheType(main),null,'prefetch error HTML must not become a module');
 assert.equal(await cacheType(cmap),null,'bad binary prefetch must not be cached');
 assert.equal(await cacheType(worker),'application/javascript');
 assert.equal(await fetchType(wasm),'text/html');assert.equal(await cacheType(wasm),null,'runtime error page must not be cached');
 bad.clear();
 assert.equal(await fetchType(main),'application/javascript');await cacheReady(main,'application/javascript');
 assert.equal(await fetchType(cmap),'application/octet-stream');await cacheReady(cmap,'application/octet-stream');
 assert.equal(await fetchType(wasm),'application/wasm');await cacheReady(wasm,'application/wasm');
 // Recreate contamination from an older service worker and allow recovery.
 await p.evaluate(async asset=>{const n=(await caches.keys()).find(n=>n.includes('-pdfjs-'));await (await caches.open(n)).put(asset,new Response('<html>old error</html>',{headers:{'content-type':'text/html'}}));},worker);
 const before=requests.get(worker);assert.equal(await fetchType(worker),'application/javascript');await cacheReady(worker,'application/javascript');assert.equal(requests.get(worker),before+1);
 assert.equal(await fetchType(font),'font/ttf');await cacheReady(font,'font/ttf');
 // Working offline from the fixed cache must not hit the server.
 const tally=new Map(requests);serverDown=true;
 for(const [asset,type] of [[main,'application/javascript'],[worker,'application/javascript'],[cmap,'application/octet-stream'],[wasm,'application/wasm'],[font,'font/ttf']])assert.equal(await fetchType(asset),type);
 for(const asset of [main,worker,cmap,wasm,font])assert.equal(requests.get(asset),tally.get(asset));
 assert.deepEqual(errors,[]);console.log('PDF CACHE HEAL OK · actual worker avoids 200 HTML prefetch/runtime, repairs old cache and works offline');
}finally{await browser.close();await new Promise(r=>srv.close(r));}
