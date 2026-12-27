// Retired drills are not shipped or cached. Public plan-image sharing remains available offline.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {createServer} from 'node:http';import {access,readFile} from 'node:fs/promises';import {fileURLToPath} from 'node:url';import {buffer} from 'node:stream/consumers';import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright'),root=path.resolve(fileURLToPath(new URL('../public/',import.meta.url)));
const retired=['intro/trial.js','intro/trial-view.js','intro/trial-image.js','intro/trial.css','intro/studio.js','intro/studio.css','intro/invite.css','intro/friends.css','js/views/replay.js','intro/classroom.js','css/classroom.css','intro/30s-omr.pdf'];
const sw=await readFile(path.join(root,'sw.js'),'utf8');
for(const f of retired){await assert.rejects(access(path.join(root,f)),{code:'ENOENT'});assert.ok(!sw.includes("'"+f+"'"),f+' still cached');}
assert.ok(sw.includes("'intro/art-save.js'"));
const text=async p=>readFile(path.join(root,p),'utf8');
assert.match(await text('classroom.html'),/url=intro\.html/);
assert.match(await text('js/core/router.js'),/drill: 'setup'/);
assert.doesNotMatch(await text('styles.css'),/\.drillintro\b/);
assert.doesNotMatch(await text('css/learn-home.css'),/\.drillintro\b|\[data-view=drill\]/);
for(const f of ['GROWTH.md','MARKETING-2028.md'])assert.match(await text('../docs/'+f),/보존용 과거 기획 \(현행 아님/);
assert.match(await text('../docs/PRODUCT-2028.md'),/고3 수험생/);
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.mp3':'audio/mpeg','.webmanifest':'application/manifest+json','.pdf':'application/pdf','.mjs':'application/javascript'};
const srv=createServer(async(req,res)=>{try{
 const name=decodeURIComponent(new URL(req.url,'http://local').pathname),f=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!f.startsWith(root+path.sep))throw Error('outside');
 const body=name==='/js/config.js'?'export const CONFIG={};':await readFile(f);res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(body);
}catch{res.writeHead(404);res.end();}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port+'/';
const browser=await chromium.launch({args:['--mute-audio']});
try{
 const ctx=await browser.newContext({serviceWorkers:'allow',viewport:{width:390,height:844},acceptDownloads:true});
 await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'#setup');await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 const keys=await p.evaluate(async()=>{const all=await caches.keys();const core=all.find(k=>k.endsWith('-core'));return (await (await caches.open(core)).keys()).map(req=>new URL(req.url).pathname.slice(1));});
 assert.ok(keys.includes('intro/art-save.js'));for(const f of retired){assert.ok(!keys.includes(f));assert.equal(await p.evaluate(async f=>(await fetch(f)).status,f),404);}
 await ctx.unrouteAll({behavior:'wait'});await ctx.setOffline(true);
 await p.goto(base+'2028.html?range=fourth&start=19%3A00');await p.waitForSelector('#day-save');
 assert.equal(await p.locator('#plan-end').textContent(),'21:20');
 const [download]=await Promise.all([p.waitForEvent('download'),p.locator('#day-save').click()]);
 assert.equal(download.suggestedFilename(),'suneungsiljeon-2028-fourth-1900.png');
 const png=await buffer(await download.createReadStream());assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.deepEqual(errors,[]);console.log('RETIRED MARKING ASSETS OK · no old files/cache, offline plan image works');
}finally{await browser.close();srv.close();}
