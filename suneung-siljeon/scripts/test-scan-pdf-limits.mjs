// Synthetic local files only; no provider, account or external network.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { badScan, SCAN_BIG } from '../api/_scan.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public/', import.meta.url));
const pdf = size => { const b = Buffer.alloc(size, 32); b.write('%PDF-1.4\n'); return { mime:'application/pdf', data:b.toString('base64') }; };
for (const n of [2_625_001, 2_800_000, 2_999_999]) assert.equal(badScan({files:[pdf(n)]}), '', String(n));
assert.equal(badScan({files:[pdf(3_000_000)]}), SCAN_BIG);
assert.equal(badScan({files:[pdf(2_800_000),{mime:'image/jpeg',data:'/9j/'}]}), SCAN_BIG);
assert.equal(badScan({files:[pdf(2_000_000),{mime:'image/jpeg',data:'/9j/'}]}), '');
const browser = await chromium.launch({args:['--mute-audio']});
try {
  const page = await browser.newPage({serviceWorkers:'block'});
  await page.route('**/*',r=>{
    const u = new URL(r.request().url());
    if (u.origin !== 'http://localhost') return r.abort();
    if (u.pathname === '/js/config.js') return r.fulfill({contentType:'text/javascript',body:'export const CONFIG={};'});
    const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
    return f.startsWith(root) ? r.fulfill({path:f}).catch(()=>r.fulfill({status:404,body:''})) : r.abort();
  });
  await page.goto('http://localhost/#omrscan');
  const result=await page.evaluate(async()=>{
    const {packScan}=await import('/js/exam/scan.js');
    const pdf=n=>{const b=new Uint8Array(n);b.set(new TextEncoder().encode('%PDF-1.4\n'));return new File([b],'synthetic.pdf',{type:'application/pdf'});};
    const out=[];
    for(const n of [2_625_001,2_800_000,2_999_999,3_000_000]){
      try {const a=await packScan([pdf(n)]);out.push([n,a[0].data.length]);} catch {out.push([n,'rejected']);}
    }
    return out;
  });
  assert.deepEqual(result,[[2_625_001,3_500_004],[2_800_000,3_733_336],[2_999_999,4_000_000],[3_000_000,'rejected']]);
}finally{await browser.close();}
console.log('Synthetic standalone PDF under 3MB accepted in actual browser and API; mixed limit remains');
