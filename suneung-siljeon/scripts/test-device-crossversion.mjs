import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url)),{chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({args:['--mute-audio']});
try {
 for(const [suffix,store] of [['','papers'],['-exam-audio','clips']]){
  const ctx=await browser.newContext({serviceWorkers:'block'});
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!=='http://localhost')return r.abort();if(u.pathname==='/probe')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixture</title>'});const f=path.resolve(root,'.'+u.pathname);if(!f.startsWith(root))return r.abort();return r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''}));});
  const old=await ctx.newPage(),cur=await ctx.newPage();
  for(const p of [old,cur]) {
   await p.goto('http://localhost/probe');
   await p.evaluate(()=>{
    window.put=async(name,store,id)=>new Promise((ok,no)=>{const q=indexedDB.open(name,1);q.onupgradeneeded=()=>q.result.createObjectStore(store);q.onerror=()=>no(q.error);q.onsuccess=()=>{const db=q.result,tx=db.transaction(store,'readwrite');tx.objectStore(store).put({fixture:id},id);tx.oncomplete=()=>{db.close();ok();};tx.onabort=()=>{db.close();no(tx.error);};};});
   });
  }
  const selection=await cur.evaluate(async({suffix,store})=>{const {deviceDatabase}=await import('/js/lib/device-db.js');const name=await deviceDatabase(suffix);await put(name,store,'new-fixture');return name;},{suffix,store});
  await old.evaluate(async({suffix,store})=>put('markingday'+suffix,store,'old-fixture'),{suffix,store});
  await cur.reload();
  const result=await cur.evaluate(async({suffix,store})=>{const {deviceDatabase}=await import('/js/lib/device-db.js');const name=await deviceDatabase(suffix);return new Promise((ok,no)=>{const q=indexedDB.open(name,1);q.onerror=()=>no(q.error);q.onsuccess=()=>{const db=q.result,tx=db.transaction(store),keys=tx.objectStore(store).getAllKeys();tx.oncomplete=()=>{db.close();ok({name,keys:keys.result});};tx.onabort=()=>{db.close();no(tx.error);};};});},{suffix,store});
  console.log({store,selection,result});
  assert.deepEqual(result.keys,['new-fixture','old-fixture'],'data written by either tab must be visible after reload');
  assert.equal(selection,'markingday'+suffix);
  await ctx.close();
 }
 console.log('FRESH DEVICE CROSS-VERSION STORAGE OK');
}finally{await browser.close();}
