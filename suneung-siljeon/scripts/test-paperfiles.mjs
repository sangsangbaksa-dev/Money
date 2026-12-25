import { waitForResolved } from './wait-resolved.mjs';
// node scripts/test-paperfiles.mjs
// 시험지 붙이기: 오프라인 스캔본, 저장 공간 부족, 깨진 사진. 외부 요청은 막고 이 컴퓨터 서버만 써요.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg' };
// 600x800 JPEG2000 그림 한 장(스캔 시험지 대신)
const JP2 = Buffer.from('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', 'base64');

let down = false;
const server = createServer(async (q, r) => {
  if (down) return q.socket.destroy();
  let u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (u === '/') u = '/index.html';
  try {
    let body = await readFile(path.join(root, u));
    if (u === '/js/config.js') body = 'export const CONFIG = {};';
    r.writeHead(200, { 'Content-Type': TYPES[path.extname(u)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(body);
  } catch { r.writeHead(404); r.end(); }
});
await new Promise(f => server.listen(0, '127.0.0.1', f));
const origin = `http://127.0.0.1:${server.address().port}`;

// JPEG2000 그림 하나만 있는 PDF
function scanPdf(pad = 0) {
  const parts = [], off = []; let len = 0;
  const w = x => { const b = Buffer.isBuffer(x) ? x : Buffer.from(x, 'latin1'); parts.push(b); len += b.length; };
  const obj = (i, ...x) => { off[i] = len; w(`${i} 0 obj\n`); x.forEach(w); w('\nendobj\n'); };
  w('%PDF-1.5\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, '<</Type/Pages/Count 1/Kids[3 0 R]>>');
  obj(3, '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Resources<</XObject<</I 5 0 R>>>>/Contents 4 0 R>>');
  const s = 'q 600 0 0 800 0 0 cm /I Do Q';
  obj(4, `<</Length ${s.length}>>\nstream\n${s}\nendstream`);
  obj(5, `<</Type/XObject/Subtype/Image/Width 600/Height 800/ColorSpace/DeviceGray/BitsPerComponent 8/Filter/JPXDecode/Length ${JP2.length}>>\nstream\n`, JP2, '\nendstream');
  obj(6, `<</Length ${pad}>>\nstream\n${'x'.repeat(pad)}\nendstream`);
  const x = len;
  w(`xref\n0 7\n0000000000 65535 f \n${[1, 2, 3, 4, 5, 6].map(i => String(off[i]).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 7/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return Buffer.concat(parts);
}

const ce = { id: 'c1', name: '내 시험지', min: 50, q: 10, short: [], nch: {}, pts: Object.fromEntries([...Array(10)].map((_, i) => [i + 1, 10])), key: Object.fromEntries([...Array(10)].map((_, i) => [i + 1, '1'])), at: Date.now() };
const browser = await chromium.launch({ args: ['--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] });
const errors = [];
async function open(serviceWorkers = 'block') {
  down = false;
  const ctx = await browser.newContext({ serviceWorkers, viewport: { width: 1000, height: 900 } });
  ctx.setDefaultTimeout(8000);
  await ctx.addInitScript(c => { if (localStorage.getItem('__s')) return; localStorage.setItem('__s', '1'); for (const [k, v] of Object.entries({ seenWelcome: true, mig: 1, customExams: [c] })) localStorage.setItem('md.' + k, JSON.stringify(v)); }, ce);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(origin + '/#home');
  await page.waitForSelector('body[data-view="home"] #app > *', { state: 'attached' });
  return { ctx, page };
}
// 화면 안내를 모아 두면서 시험지를 붙여요. 마지막 안내가 맨 위에 보여요.
const attach = (page, files) => page.evaluate(async list => {
  const fs = list.map(f => new File([Uint8Array.from(atob(f.b64), c => c.charCodeAt(0))], f.name, { type: f.type }));
  const { toast } = await import('/js/core/ui.js');
  const ok = await (await import('/js/exam/paperfiles.js')).attachPaper('c1', fs);
  if (ok) toast('시험지가 연결되었습니다');
  await new Promise(r => setTimeout(r, 100));
  return { ok, toasts: [...document.querySelectorAll('.toast')].map(x => x.textContent) };
}, files.map(f => ({ name: f.name, type: f.type, b64: f.buf.toString('base64') })));
const start = page => page.evaluate(async () => {
  const s = await import('/js/exam/scan.js'), x = await import('/js/exam/session.js');
  x.startRun('naesin', { ce: s.customExams()[0], omr: 'digital', noise: 'off', voice: 'off', prep: '0', scope: 'one' });
});
const pdfFile = pad => ({ name: 'a.pdf', type: 'application/pdf', buf: scanPdf(pad) });

async function offline() {
  const { ctx, page } = await open('allow');
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
  assert.equal((await attach(page, [pdfFile()])).ok, true);
  await page.waitForTimeout(300);
  down = true;
  await start(page);
  await page.waitForSelector('.pp .pgc');
  const dark = () => { const c = document.querySelector('.pp .pgc'); if (!c?.width) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] < 80) return true; return false; };
  await page.waitForFunction(dark, null, { timeout: 6000 }).catch(() => assert.fail('오프라인에서 스캔 시험지가 빈 쪽으로 나옴'));
  down = false; await ctx.close();
}

async function quota() {
  const { ctx, page } = await open();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 300000 });
  const r = await attach(page, [pdfFile(3e6)]);
  assert.equal(r.ok, true, '저장 공간이 모자라도 시험은 볼 수 있어야 함');
  assert.match(r.toasts.at(-1), /저장 공간이 부족해 이 탭을 닫으면 시험지가 사라집니다/, '저장 공간 안내가 맨 위에 없음');
  await start(page);
  await page.waitForSelector('.pp .pgc');
  const layout=await page.evaluate(()=>{
    const paper=document.querySelector('.expaper').getBoundingClientRect(),omr=document.querySelector('#omr').getBoundingClientRect(),top=document.querySelector('.examtop').getBoundingClientRect();
    return {paper:paper.width,omr:omr.width,top:top.width,topHeight:top.height,overlap:paper.right>omr.left+2,overflow:document.documentElement.scrollWidth-innerWidth};
  });
  assert.ok(layout.paper>=470&&layout.omr>=320&&layout.top>=layout.paper+layout.omr&&layout.topHeight<180&&!layout.overlap&&layout.overflow<=1,`좁은 노트북 시험지·OMR·시계 겹침 또는 지나친 축소: ${JSON.stringify(layout)}`);
  await ctx.close();
}

async function photos() {
  const { ctx, page } = await open();
  const png = Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(5, 5, 20, 20); return c.toDataURL(); })).split(',')[1], 'base64');
  const good = name => ({ name, type: 'image/png', buf: png });
  const bad = await attach(page, [good('1.png'), { name: '깨진사진.jpg', type: 'image/jpeg', buf: Buffer.from('broken') }, good('3.png')]);
  assert.equal(bad.ok, false, '깨진 사진이 있는데 붙임');
  assert.match(bad.toasts.at(-1), /2번째\(깨진사진\.jpg\)/, '어느 사진인지 안내가 없음');
  assert.equal(await page.evaluate(async () => !!await (await import('/js/lib/paper.js')).loadPaper('c1')), false);
  assert.equal((await attach(page, [good('1.png'), good('2.png')])).ok, true, '정상 사진이 안 붙음');
  // 인쇄가 제한된 앱/브라우저에서 print()가 실패해도 일반 화면으로 회복해야 합니다.
  const recovered=await page.evaluate(async()=>{
    const {go}=await import('/js/core/router.js'),{customExams}=await import('/js/exam/scan.js'),{printSheets}=await import('/js/exam/paperfiles.js');
    go('omrscan'); const ce=customExams()[0],print=window.print;
    try {
      window.print=()=>{throw new Error('print unavailable');};
      await printSheets(ce,{omr:true});
      const failed=document.body.classList.contains('printing');
      let calls=0;window.print=()=>calls++;
      await printSheets(ce,{omr:true});const first=document.querySelector('#printsheet').innerHTML;
      await printSheets({...ce,name:'다른 인쇄용 시험지'},{omr:true});
      if(calls!==1||document.querySelector('#printsheet').innerHTML!==first)throw Error('인쇄 미리보기 덮어쓰기');
      window.dispatchEvent(new Event('afterprint'));
      window.print=()=>window.dispatchEvent(new Event('afterprint'));
      await printSheets(ce,{omr:true});
      return [failed,document.body.classList.contains('printing')];
    } finally {window.print=print;}
  });
  assert.deepEqual(recovered,[false,false],'인쇄 실패 후 일반 화면이 복구되지 않음');

  await ctx.close();
}

// 큰 PDF를 아직 읽는 중 새 사진을 골랐을 때 마지막 선택만 보관합니다.
async function replacement() {
  const { ctx, page } = await open();
  const result = await page.evaluate(async b64 => {
    const { attachPaper } = await import('/js/exam/paperfiles.js');
    const { loadPaper } = await import('/js/lib/paper.js');
    const { customExams } = await import('/js/exam/scan.js');
    const slow = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'old.pdf', { type: 'application/pdf' });
    const original = slow.arrayBuffer.bind(slow);
    let release; const barrier = new Promise(r => { release = r; });
    slow.arrayBuffer = async () => { await barrier; return original(); };
    const c = document.createElement('canvas'); c.width = c.height = 40;
    c.getContext('2d').fillRect(5, 5, 20, 20);
    const photo = new File([await new Promise(r => c.toBlob(r))], 'new.png', { type: 'image/png' });
    const old = attachPaper('c1', [slow]);
    const newest = await attachPaper('c1', [photo]);
    release(); const older = await old;
    const result = { newest, older, file: (await loadPaper('c1'))?.name, meta: customExams()[0]?.paper?.name };
    // 실제 IndexedDB 쓰기 완료 알림만 늦춰, 새 선택과 첫 반영이 겹치게 합니다.
    const transaction = IDBDatabase.prototype.transaction;
    const oncomplete = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
    let complete, notify, finish;
    const started = new Promise(r => { notify = r; }), held = new Promise(r => { finish = r; });
    IDBDatabase.prototype.transaction = function(...args) {
      const tx = transaction.apply(this, args);
      if (args[1] === 'readwrite' && !complete) {
        complete = true;
        Object.defineProperty(tx, 'oncomplete', { set(fn) { oncomplete.set.call(tx, ev => { notify(); held.then(() => fn.call(tx, ev)); }); } });
      }
      return tx;
    };
    try {
      const first = attachPaper('c1', [new File([photo], 'first.png', { type: 'image/png' })]);
      await started;
      const second = attachPaper('c1', [new File([photo], 'second.png', { type: 'image/png' })]);
      finish(); await first; await second;
      result.writeFile = (await loadPaper('c1'))?.name;
      result.writeMeta = customExams()[0]?.paper?.name;
    } finally { finish(); IDBDatabase.prototype.transaction = transaction; }
    // OMR이 삭제된 뒤 이전 읽기가 끝나도 파일이 다시 생기면 안 됩니다.
    const { store } = await import('/js/core/store.js');
    const { delPaper } = await import('/js/lib/paper.js');
    let endRead; const pending = new Promise(r => { endRead = r; });
    slow.arrayBuffer = async () => { await pending; return original(); };
    const removed = attachPaper('c1', [slow]);
    store.set('customExams', []);
    await delPaper('c1');
    endRead(); result.removed = await removed;
    result.orphan = !!await loadPaper('c1');
    return result;
  }, scanPdf().toString('base64'));
  await ctx.close();
  assert.deepEqual(result, { newest: true, older: false, file: 'new.png', meta: 'new.png', writeFile: 'second.png', writeMeta: 'second.png', removed: false, orphan: false });
}

async function inkDot() {
  const { ctx, page } = await open();
  const png = Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillStyle='white';c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL(); })).split(',')[1], 'base64');
  assert.equal((await attach(page, [{ name:'white.png',type:'image/png',buf:png }])).ok,true);
  await start(page);
  await page.waitForSelector('.pp .ink');
  await page.waitForFunction(()=>document.querySelector('.pp .ink').width>300);
  const r=await page.evaluate(async()=>{
    const { S }=await import('/js/core/state.js'), el=document.querySelector('.paperv'), cv=el.querySelector('.ink'), rect=cv.getBoundingClientRect();
    const cx=rect.left+rect.width*.4,cy=rect.top+rect.height*.4;
    const alpha=()=>{const d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return n;};
    const send=(type,x,y)=>cv.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:1,pointerType:'mouse',clientX:x,clientY:y}));
    el.querySelector('[data-t=pen]').click();send('pointerdown',cx,cy);send('pointerup',cx,cy);
    let dot=alpha(), saved=JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].ink?.[0]?.length;
    send('pointerdown',cx,cy+30);send('pointermove',cx+140,cy+30);send('pointerup',cx+140,cy+30);
    const before=alpha();el.querySelector('[data-t=er]').click();send('pointerdown',cx+70,cy+30);send('pointerup',cx+70,cy+30);
    const after = alpha(), ink=S.run?.queue?.[0]?.ink;
    const { loadPaper, paperImages }=await import('/js/lib/paper.js');
    const urls=await paperImages(await loadPaper('c1'),ink);
    const im=new Image(); im.src=urls[0];await im.decode();
    const canvas=document.createElement('canvas');canvas.width=im.naturalWidth;canvas.height=im.naturalHeight;
    const c=canvas.getContext('2d');c.drawImage(im,0,0);
    const data=c.getImageData(Math.floor(canvas.width*.4)-5,Math.floor(canvas.height*.4)-5,11,11).data;
    let printedDot=0;for(let i=0;i<data.length;i+=4)if(data[i]<100)printedDot++;
    urls.forEach(URL.revokeObjectURL);
    return {dot,saved,before,after,printedDot,ink};
  });
  await ctx.close();assert.ok(r.dot>0&&r.saved===1&&r.after<r.before&&r.printedDot>0&&r.ink[0].length===1, JSON.stringify(r));
}

// 지운 획을 되돌렸을 때 다른 획의 위/아래 관계까지 복구되어야 합니다.
async function inkUndo() {
  const {ctx,page}=await open();
  const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillStyle='white';c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
  assert.equal((await attach(page,[{name:'white.png',type:'image/png',buf:png}])).ok,true);
  await start(page);await page.waitForSelector('.pp .ink');await page.waitForFunction(()=>document.querySelector('.pp .ink').width>300);
  const r=await page.evaluate(async()=>{
    const {S}=await import('/js/core/state.js'),el=document.querySelector('.paperv'),cv=el.querySelector('.ink'),rect=cv.getBoundingClientRect();
    const send=(type,x,y)=>cv.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:1,pointerType:'mouse',clientX:rect.left+rect.width*x,clientY:rect.top+rect.width*y}));
    const draw=(x,y,a,b)=>{send('pointerdown',x,y);send('pointermove',a,b);send('pointerup',a,b);};
    const pixel=()=>[...cv.getContext('2d').getImageData(Math.floor(cv.width*.45),Math.floor(cv.width*.45),1,1).data];
    el.querySelector('[data-c="#1d2433"]').click();draw(.2,.45,.7,.45);
    el.querySelector('[data-c="#d63b3b"]').click();draw(.45,.25,.45,.7);
    const before=pixel();
    el.querySelector('[data-t=er]').click();send('pointerdown',.3,.45);send('pointerup',.3,.45);
    el.querySelector('[data-a=undo]').click();const after=pixel();
    const order=S.run.queue[0].ink[0].map(s=>s.c);
    draw(.3,.45,.45,.35); // 한 번의 지우개 동작으로 서로 다른 두 획 지우기
    const erased=S.run.queue[0].ink[0].length;
    el.querySelector('[data-a=undo]').click();const restored=S.run.queue[0].ink[0].map(s=>s.c);
    return {before,after,order,erased,restored};
  });
  await ctx.close();
  assert.deepEqual(r.after,r.before);assert.deepEqual(r.order,['#1d2433','#d63b3b']);assert.equal(r.erased,0);assert.deepEqual(r.restored,r.order);
}

async function inkPrintTall() {
  const {ctx,page}=await open();
  const r=await page.evaluate(async()=>{
    const {paperImages}=await import('/js/lib/paper.js');
    const c=document.createElement('canvas');c.width=1;c.height=100;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,1,100);x.fillStyle='black';x.fillRect(0,20,1,20);
    const blob=await new Promise(r=>c.toBlob(r));
    const urls=await paperImages({kind:'img',name:'long-scan.png',imgs:[blob],pages:1});
    const im=new Image();im.src=urls[0];
    let good=false;try{await im.decode();good=true;}catch{}
    const result={type:urls[0].slice(0,16),good,w:im.naturalWidth,h:im.naturalHeight};urls.forEach(URL.revokeObjectURL);const {attachPaper}=await import('/js/exam/paperfiles.js');result.attached=await attachPaper('c1',[new File([blob],'long-scan.png',{type:'image/png'})]);return result;
  });
  assert.ok(r.attached&&r.good&&r.w>0&&r.h>0&&r.w*r.h<=8e6&&r.h<=8192);
  await start(page);await page.waitForFunction(()=>document.querySelector('.pp .pgc')?.height>1000&&document.querySelector('.pp .ink')?.height>1000);
  const display=await page.evaluate(()=>[...document.querySelectorAll('.pp canvas')].map(c=>({width:c.width,height:c.height})));
  assert.ok(display.every(c=>c.width>0&&c.height>0&&c.width*c.height<=8e6&&c.height<=8192),JSON.stringify(display));
  await ctx.close();
}

// 시험지에만 풀던 시험에서 본령 시각이 손상돼도 새로운 제한 시간을 시작하면 안 됩니다.
async function inkTimeDamage() {
  const {ctx,page}=await open();
  const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillStyle='white';c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
  assert.equal((await attach(page,[{name:'white.png',type:'image/png',buf:png}])).ok,true);
  await start(page);await page.waitForSelector('.pp .ink');await page.waitForFunction(()=>document.querySelector('.pp .ink').width>300);
  const raw=await page.evaluate(()=>{
    const el=document.querySelector('.paperv'),cv=el.querySelector('.ink'),r=cv.getBoundingClientRect();
    el.querySelector('[data-t=pen]').click();for(const type of ['pointerdown','pointerup'])cv.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:1,pointerType:'mouse',clientX:r.left+r.width*.4,clientY:r.top+r.height*.4}));
    const draft=JSON.parse(localStorage.getItem('md.examRun'));if(draft.run.queue[0].ink[0].length!==1)throw Error('fixture ink absent');
    delete draft.run.queue[0].t0;const raw=JSON.stringify(draft);localStorage.setItem('md.examRun',raw);return raw;
  });
  await page.reload();await page.waitForSelector('#app > *',{state:'attached'});
  const r=await page.evaluate(()=>({remain:document.querySelector('#remain')?.textContent,original:localStorage.getItem('md.examRun')}));

  await page.evaluate(()=>location.hash='setup');await page.waitForSelector('#f');
  const blocked=await page.locator('#draft-export').count();
  await ctx.close();assert.equal(r.original,raw);assert.equal(blocked,1);
}

async function badInk() {
  const {ctx,page}=await open();
  const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillStyle='white';c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
  assert.equal((await attach(page,[{name:'white.png',type:'image/png',buf:png}])).ok,true);
  await start(page);await page.waitForSelector('.pp .ink');await page.waitForFunction(()=>document.querySelector('.pp .ink').width>300);
  await page.evaluate(()=>{
    const d=JSON.parse(localStorage.getItem('md.examRun'));
    d.run.queue[0].ink={0:[{t:'pen',c:'#1d2433',w:.0028,p:[.25,.25]}, {t:'pen',c:'#1d2433',w:.0028,p:null}]};
    localStorage.setItem('md.examRun',JSON.stringify(d));
  });
  await page.reload();await page.waitForSelector('.pp .ink');await page.waitForTimeout(400);
  const r=await page.evaluate(async()=>{
    const {S}=await import('/js/core/state.js'),el=document.querySelector('.paperv'),cv=el.querySelector('.ink'),rect=cv.getBoundingClientRect();
    const before=S.run.queue[0].ink[0].length;
    const send=(type)=>cv.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:1,pointerType:'mouse',clientX:rect.left+rect.width*.4,clientY:rect.top+rect.height*.4}));
    el.querySelector('[data-t=pen]').click();send('pointerdown');send('pointerup');
    return {before,after:S.run.queue[0].ink[0].length,valid:S.run.queue[0].ink[0].filter(x=>Array.isArray(x.p)).length,toast:[...document.querySelectorAll('.toast,#exam-notice:not([hidden])')].map(x=>x.textContent)};
  });
  await ctx.close();
  assert.equal(errors.length,0);assert.equal(r.valid,2);assert.equal(r.before,2);assert.equal(r.after,3);assert.ok(r.toast.some(x=>x.includes('손상된 필기')));
}

async function mouseInk() {
  const {ctx,page}=await open();
  const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillStyle='white';c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
  assert.equal((await attach(page,[{name:'white.png',type:'image/png',buf:png}])).ok,true);
  await start(page);await page.waitForSelector('.pp .ink');await page.waitForFunction(()=>document.querySelector('.pp .ink').width>300);
  await page.locator('.paperv [data-t=pen]').click();
  const r=await page.locator('.pp .ink').boundingBox();
  await page.mouse.click(r.x+r.width*.3,r.y+r.height*.2,{button:'right'});
  await page.keyboard.press('Escape');
  await page.mouse.click(r.x+r.width*.4,r.y+r.height*.2,{button:'middle'});
  const before=await page.evaluate(async()=>{const {S}=await import('/js/core/state.js');return S.run.queue[0].ink[0]?.length||0;});
  await page.mouse.click(r.x+r.width*.5,r.y+r.height*.2,{button:'left'});
  const after=await page.evaluate(async()=>{const {S}=await import('/js/core/state.js');return S.run.queue[0].ink[0]?.length||0;});
  await ctx.close();assert.deepEqual([before,after],[0,1]);
}

async function paperStickyFocus() {
 for(const width of [320,390]){
  const {ctx,page}=await open();await page.setViewportSize({width,height:844});
  const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillStyle='white';c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
  assert.equal((await attach(page,[{name:'white.png',type:'image/png',buf:png}])).ok,true);
  await start(page);await page.waitForSelector('.pp .ink');await page.locator('.pvtoggle [data-pane=ans]').click();
  const r=await page.evaluate(async()=>{
    const {toast}=await import('/js/core/ui.js'),h=document.querySelector('.examtop'),t=document.querySelector('.pvtoggle');
    const b=document.querySelector('#omr .b[data-q="1"][data-v="1"]');
    b.focus({preventScroll:true});
    window.scrollBy(0,b.getBoundingClientRect().top-(h.getBoundingClientRect().bottom+t.offsetHeight+12));
    await new Promise(r=>setTimeout(r,300));
    const pos=()=>({header:h.getBoundingClientRect().bottom,toggle:t.getBoundingClientRect().bottom,top:b.getBoundingClientRect().top,bottom:b.getBoundingClientRect().bottom,scroll:scrollY,focused:document.activeElement===b});
    const before=pos();toast('임시 답안 저장을 하지 못했습니다. 지금 시험지와 답안지를 유지하기 위해 저장 공간을 확인한 뒤 다시 시도해 주세요. 계속 풀고 있는 문항은 그대로 유지합니다.');
    await new Promise(r=>setTimeout(r,500));const after=pos();
    const b2=document.querySelector('#omr .b[data-q="1"][data-v="2"]');
    window.scrollBy(0,b2.getBoundingClientRect().top-(t.getBoundingClientRect().bottom-12));
    b2.focus({preventScroll:true});
    await new Promise(r=>setTimeout(r,100));
    const tab={top:b2.getBoundingClientRect().top,toggle:t.getBoundingClientRect().bottom,focused:document.activeElement===b2};
    return {before,after,tab};
  });
  await ctx.close();
  assert.ok(r.before.focused&&r.after.focused&&r.before.top>=r.before.toggle&&r.after.top>=r.after.toggle&&r.tab.focused&&r.tab.top>=r.tab.toggle,JSON.stringify(r));
 }
}

async function unavailablePaper() {
 for(const kind of ['other-device','damaged']){
  const {ctx,page}=await open();await page.setViewportSize({width:390,height:844});
  await page.evaluate(async kind=>{
    const {store}=await import('/js/core/store.js'),{customExams}=await import('/js/exam/scan.js');
    if(kind==='damaged'){const {savePaper}=await import('/js/lib/paper.js');await savePaper('c1',{kind:'pdf',name:'bad.pdf',buf:new Uint8Array([1,2,3]).buffer,pages:1});}
    store.set('customExams',customExams().map(c=>({...c,paper:{kind:'pdf',name:'other-device.pdf',pages:1}})));
  },kind);
  await start(page);await page.waitForFunction(()=>document.querySelector('.pvload')&&!document.querySelector('.pvload').textContent.includes('여는 중'));
  const r=await page.evaluate(()=>({pane:document.querySelector('#app').dataset.pane,answer:getComputedStyle(document.querySelector('#omr')).display!=='none',notice:document.querySelector('#exam-notice').textContent,paper:document.querySelector('.pvload').textContent}));
  assert.ok(r.pane==='ans'&&r.answer&&/시험지/.test(r.notice),JSON.stringify(r));
  await page.locator('.pvtoggle [data-pane=paper]').click();assert.ok(await page.locator('.pvload').isVisible());
  await page.locator('.pvtoggle [data-pane=ans]').click();assert.ok(await page.locator('#omr').isVisible());
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].pane),'ans');
  await ctx.close();
 }
}

async function badInkPage() {
 for (const shape of ['whole','page','mixed']) {
  const {ctx,page}=await open();
  const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillStyle='white';c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
  assert.equal((await attach(page,[{name:'white.png',type:'image/png',buf:png}])).ok,true);
  await start(page);await page.waitForSelector('.pp .ink');await page.waitForFunction(()=>document.querySelector('.pp .ink').width>300);
  await page.evaluate(shape=>{
   const d=JSON.parse(localStorage.getItem('md.examRun')),q=d.run.queue[0];
   q.ink=shape==='whole'?'broken raw':shape==='page'?{0:'broken page'}:{0:[{t:'pen',c:'#1d2433',w:.0028,p:[.25,.25]},{t:'pen',c:'#1d2433',w:.0028,p:null}]};
   localStorage.setItem('md.examRun',JSON.stringify(d));
  },shape);
  await page.reload();await page.waitForSelector('.pp .ink');await page.waitForFunction(()=>document.querySelector('.pp .ink').width>300);
  const r=await page.evaluate(async shape=>{
   const {S}=await import('/js/core/state.js'),{loadPaper,paperImages}=await import('/js/lib/paper.js'),el=document.querySelector('.paperv'),cv=el.querySelector('.ink'),rect=cv.getBoundingClientRect();
   el.querySelector('[data-t=pen]').click();for(const type of ['pointerdown','pointerup'])cv.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:1,pointerType:'mouse',clientX:rect.left+rect.width*.4,clientY:rect.top+rect.height*.4}));
   const q=JSON.parse(localStorage.getItem('md.examRun')).run.queue[0];const urls=await paperImages(await loadPaper('c1'),q.ink);
   const im=new Image();im.src=urls[0];await im.decode();const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const x=c.getContext('2d');x.drawImage(im,0,0);
   const data=x.getImageData(Math.floor(c.width*.4)-4,Math.floor(c.height*.4)-4,9,9).data;let dark=0;for(let i=0;i<data.length;i+=4)if(data[i]<100)dark++;
   urls.forEach(URL.revokeObjectURL);return {shape,raw:q.inkRecovery,marked:q.ink[0].length,valid:q.ink[0].filter(s=>Array.isArray(s.p)).length,dark,notified:q.inkRecoveryNotified};
  },shape);
  await ctx.close();
  assert.ok(r.dark>0&&r.notified&&r.valid===(shape==='mixed'?2:1));
  if(shape==='whole')assert.equal(r.raw.source,'broken raw');if(shape==='page')assert.equal(r.raw['page:0'],'broken page');if(shape==='mixed')assert.equal(r.marked,3);
 }
}

async function customDeleteQuota() {
 const {ctx,page}=await open();
 const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
 assert.equal((await attach(page,[{name:'keep.png',type:'image/png',buf:png}])).ok,true);
 await page.evaluate(async()=>{const {go}=await import('/js/core/router.js'),{store}=await import('/js/core/store.js');store.set('key.custom.c1',{key:{1:'1'}});go('omrscan');window.blockCustom=true;const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.blockCustom&&k==='md.customExams')throw new DOMException('full','QuotaExceededError');return set.call(this,k,v);};});
 await page.click('[data-cdel=c1]');await page.click('.dlg [data-a="1"]');await page.waitForTimeout(200);
 const r=await page.evaluate(async()=>{const {customExams}=await import('/js/exam/scan.js'),{loadPaper}=await import('/js/lib/paper.js');return {raw:JSON.parse(localStorage.getItem('md.customExams')).length,visible:customExams().length,paper:!!await loadPaper('c1'),key:!!localStorage.getItem('md.key.custom.c1'),notice:[...document.querySelectorAll('.toast')].map(x=>x.textContent)};});
 assert.deepEqual([r.raw,r.visible,r.paper,r.key],[1,1,true,true]);assert.match(r.notice.join(' '),/삭제.*못/);
 await page.evaluate(()=>window.blockCustom=false);await page.click('[data-cdel=c1]');await page.click('.dlg [data-a="1"]');
 await waitForResolved(page, async()=>{const {loadPaper}=await import('/js/lib/paper.js');return !(await loadPaper('c1'));});
 assert.deepEqual(await page.evaluate(()=>[JSON.parse(localStorage.getItem('md.customExams')).length,localStorage.getItem('md.key.custom.c1')]),[0,null]);await ctx.close();
}
async function customPruneRace() {
 const {ctx,page}=await open();
 const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
 await page.evaluate(async()=>{const {go}=await import('/js/core/router.js');go('omrscan');const read=File.prototype.arrayBuffer;File.prototype.arrayBuffer=function(){if(this.name==='slow.pdf'){const f=this;return new Promise(r=>{window.releaseSlow=()=>{read.call(f).then(r);};});}return read.call(this);};});
 const create=async(name,file)=>{await page.setInputFiles('#scanq',file);await page.fill('#scann','1');await page.click('#scanman');await page.fill('#scname',name);await page.fill('[data-f=answer]','1');await page.click('#scok');};
 await create('느린 시험 A',{name:'slow.pdf',mimeType:'application/pdf',buffer:scanPdf()});
 await page.waitForFunction(()=>!!window.releaseSlow);
 await create('빠른 시험 B',{name:'fast.png',mimeType:'image/png',buffer:png});
 await waitForResolved(page, async()=>{const {customExams}=await import('/js/exam/scan.js');const b=customExams().find(x=>x.name==='빠른 시험 B');return !!b?.paper;});
 const before=await page.evaluate(async()=>{const {customExams}=await import('/js/exam/scan.js'),{loadPaper}=await import('/js/lib/paper.js');const b=customExams().find(x=>x.name==='빠른 시험 B');return !!await loadPaper(b.id);});
 await page.evaluate(()=>window.releaseSlow());
 await waitForResolved(page, async()=>{const {customExams}=await import('/js/exam/scan.js');return !!customExams().find(x=>x.name==='느린 시험 A')?.paper;});await page.waitForTimeout(350);
 const r=await page.evaluate(async()=>{const {customExams}=await import('/js/exam/scan.js'),{loadPaper}=await import('/js/lib/paper.js');const a=customExams().find(x=>x.name==='느린 시험 A'),b=customExams().find(x=>x.name==='빠른 시험 B');return {count:customExams().length,a:!!await loadPaper(a.id),b:!!await loadPaper(b.id),metaB:!!b.paper};});
 await ctx.close();assert.deepEqual({before,...r},{before:true,count:3,a:true,b:true,metaB:true});
}

async function customCap() {
 const {ctx,page}=await open();
 const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
 await page.evaluate(async()=>{const {store}=await import('/js/core/store.js');const {go}=await import('/js/core/router.js');const base=store.get('customExams',[])[0];store.set('customExams',Array.from({length:30},(_,i)=>({...base,id:'old'+i,name:'가상 이전 '+i,at:i+1})));go('omrscan');});
 await page.evaluate(async b64=>{const {attachPaper}=await import('/js/exam/paperfiles.js');await attachPaper('old0',[new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],'keep.png',{type:'image/png'})]);},png.toString('base64'));
 await page.fill('#scann','1');await page.click('#scanman');await page.fill('#scname','새 OMR');await page.fill('[data-f=answer]','1');await page.click('#scok');await page.waitForTimeout(400);
 const r=await page.evaluate(async()=>{const {customExams}=await import('/js/exam/scan.js'),{loadPaper}=await import('/js/lib/paper.js');return {count:customExams().length,old:customExams().some(x=>x.id==='old0'),added:customExams().some(x=>x.name==='새 OMR'),paper:!!await loadPaper('old0'),draft:document.querySelector('#scname')?.value||'',notice:[...document.querySelectorAll('.toast')].map(x=>x.textContent)};});
 assert.deepEqual([r.count,r.old,r.added,r.paper,r.draft],[30,true,false,true,'새 OMR']);assert.match(r.notice.join(' '),/30개/);
 await page.click('[data-cdel=old0]');await page.click('.dlg [data-a="1"]');await page.waitForSelector('#scname');
 assert.equal(await page.inputValue('#scname'),'새 OMR');await page.click('#scok');
 await waitForResolved(page, async()=>{const {customExams}=await import('/js/exam/scan.js');return customExams().some(x=>x.name==='새 OMR');});
 assert.equal(await page.evaluate(async()=>(await import('/js/exam/scan.js')).customExams().length),30);await ctx.close();
}

async function paperMetadataQuota() {
 const {ctx,page}=await open();
 const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
 const good=name=>({name,type:'image/png',buf:png});
 assert.equal((await attach(page,[good('old.png')])).ok,true);
 await page.evaluate(()=>{window.blockCustom=true;const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.blockCustom&&k==='md.customExams')throw new DOMException('full','QuotaExceededError');return set.call(this,k,v);};});
 const failed=await attach(page,[good('new.png')]);
 const r=await page.evaluate(async()=>{const {loadPaper}=await import('/js/lib/paper.js'),{customExams}=await import('/js/exam/scan.js');return {file:(await loadPaper('c1'))?.name,raw:JSON.parse(localStorage.getItem('md.customExams'))[0].paper?.name,visible:customExams()[0].paper?.name};});
 assert.equal(failed.ok,false);assert.deepEqual(r,{file:'old.png',raw:'old.png',visible:'old.png'});assert.match(failed.toasts.join(' '),/기존 시험지는 유지/);
 await page.evaluate(()=>window.blockCustom=false);
 // 대체 파일 쓰기 자체가 실패해 메모리에만 보관되는 경우(기존 영속 파일은 그대로).
 await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v,...args){if(this.name==='papers'&&v.name==='a.pdf')throw new DOMException('quota','QuotaExceededError');return put.call(this,v,...args);};});
 const temporary=await attach(page,[pdfFile(3e6)]);assert.equal(temporary.ok,true);assert.match(temporary.toasts.join(' '),/이 탭을 닫으면/);
 const temp=await page.evaluate(async()=>{const {loadPaper}=await import('/js/lib/paper.js'),{customExams}=await import('/js/exam/scan.js');return {file:(await loadPaper('c1'))?.name,raw:JSON.parse(localStorage.getItem('md.customExams'))[0].paper?.name,visible:customExams()[0].paper?.name};});
 assert.deepEqual(temp,{file:'a.pdf',raw:'old.png',visible:'a.pdf'});
 await page.reload();await page.waitForSelector('body[data-view="home"] #app > *',{state:'attached'});
 const after=await page.evaluate(async()=>{const {loadPaper}=await import('/js/lib/paper.js'),{customExams}=await import('/js/exam/scan.js');return {file:(await loadPaper('c1'))?.name,raw:JSON.parse(localStorage.getItem('md.customExams'))[0].paper?.name,visible:customExams()[0].paper?.name};});
 assert.deepEqual(after,{file:'old.png',raw:'old.png',visible:'old.png'});
 // 파일 쓰기 성공 알림 후 트랜잭션 자체가 실패할 때도 이전 설명과 파일을 유지합니다.
 await page.evaluate(()=>{const put=IDBObjectStore.prototype.put,desc=Object.getOwnPropertyDescriptor(IDBRequest.prototype,'onsuccess');IDBObjectStore.prototype.put=function(v,...args){const req=put.call(this,v,...args),tx=this.transaction;if(this.name==='papers'&&v.name==='abort.png')Object.defineProperty(req,'onsuccess',{set(fn){desc.set.call(req,ev=>{fn(ev);tx.abort();});}});return req;};});
 const aborted=await attach(page,[good('abort.png')]);assert.equal(aborted.ok,true);assert.match(aborted.toasts.join(' '),/이 탭을 닫으면/);
 const rolled=await page.evaluate(async()=>{const {loadPaper}=await import('/js/lib/paper.js'),{customExams}=await import('/js/exam/scan.js');return {file:(await loadPaper('c1'))?.name,raw:JSON.parse(localStorage.getItem('md.customExams'))[0].paper?.name,visible:customExams()[0].paper?.name};});
 assert.deepEqual(rolled,{file:'abort.png',raw:'old.png',visible:'abort.png'});
 await page.reload();await page.waitForSelector('body[data-view="home"] #app > *',{state:'attached'});
 assert.equal(await page.evaluate(async()=>(await(await import('/js/lib/paper.js')).loadPaper('c1'))?.name),'old.png');
 assert.equal((await attach(page,[good('new.png')])).ok,true);await ctx.close();
}

async function inkLostCapture() {
 const {ctx,page}=await open();
 const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
 assert.equal((await attach(page,[{name:'white.png',type:'image/png',buf:png}])).ok,true);
 await start(page);await page.waitForSelector('.pp .ink');await page.waitForFunction(()=>document.querySelector('.pp .ink').width>300);
 const r=await page.evaluate(async()=>{
  const {S}=await import('/js/core/state.js'),el=document.querySelector('.paperv'),cv=el.querySelector('.ink'),rect=cv.getBoundingClientRect();
  el.querySelector('[data-t=pen]').click();
  const send=(type,id,x)=>cv.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:id,pointerType:'pen',clientX:rect.left+rect.width*x,clientY:rect.top+rect.height*.4}));
  send('pointerdown',1,.2);send('pointermove',1,.3);send('lostpointercapture',1,.3);
  send('pointerdown',2,.5);send('pointerup',2,.5);
  send('pointerdown',3,.6);send('pointermove',3,.7);window.dispatchEvent(new Event('blur'));
  send('pointerdown',4,.8);send('pointerup',4,.8);
  const live=S.run.queue[0].ink[0].length,saved=JSON.parse(localStorage.getItem('md.examRun')).run.queue[0].ink?.[0]?.length||0;
  return {live,saved};
 });
 await ctx.close();assert.deepEqual(r,{live:4,saved:4});
}

async function mismatchedPaper() {
 const {ctx,page}=await open();
 const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillRect(0,0,40,40);return c.toDataURL();})).split(',')[1],'base64');
 assert.equal((await attach(page,[{name:'local-paper.png',type:'image/png',buf:png}])).ok,true);
 await page.evaluate(async()=>{const {store}=await import('/js/core/store.js'),{customExams}=await import('/js/exam/scan.js');store.set('customExams',customExams().map(x=>({...x,paper:{name:'other-device.pdf',kind:'pdf',pages:5}})));});
 await start(page);await page.waitForSelector('.pp .pgc');await page.waitForFunction(()=>document.querySelector('.pp .pgc').width>300);
 const r=await page.evaluate(async()=>{const {S}=await import('/js/core/state.js'),{loadPaper}=await import('/js/lib/paper.js');return {local:(await loadPaper('c1')).name,run:S.run.queue[0].ce.paper.name,notice:document.querySelector('#exam-notice').textContent};});
 assert.equal(r.run,r.local);assert.match(r.notice,/시험지.*확인/);
 assert.equal(await page.evaluate(async()=>(await import('/js/exam/scan.js')).customExams()[0].paper.name),'other-device.pdf');
 await page.evaluate(async()=>{const {go}=await import('/js/core/router.js');go('omrscan');window.__paperPrints=0;window.print=()=>window.__paperPrints++;});
 await page.click('[data-cpr=paper]');await page.waitForSelector('.dlg');assert.match(await page.textContent('.dlg'),/local-paper\.png/);await page.click('.dlg [data-a="0"]');assert.equal(await page.evaluate(()=>window.__paperPrints),0);
 await page.click('[data-cpr=paper]');await page.waitForSelector('.dlg');await page.click('.dlg [data-a="1"]');await page.waitForFunction(()=>window.__paperPrints===1);await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 await ctx.close();
}

async function sameNameRevision() {
 const {ctx,page}=await open();
 const r=await page.evaluate(async()=>{
   const {attachPaper}=await import('/js/exam/paperfiles.js'),{loadPaper,paperInfo,paperInfoState}=await import('/js/lib/paper.js'),{store}=await import('/js/core/store.js'),{customExams}=await import('/js/exam/scan.js');
   const photo=async color=>{const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillStyle=color;c.getContext('2d').fillRect(0,0,40,40);return new File([await new Promise(r=>c.toBlob(r))],'same.png',{type:'image/png'});};
   if(!await attachPaper('c1',[await photo('red')]))throw Error('old attach');
   const first=customExams()[0].paper;
   if(!await attachPaper('c1',[await photo('blue')]))throw Error('new attach');
   const second=customExams()[0].paper,rec=await loadPaper('c1');
   store.set('customExams',customExams().map(x=>({...x,paper:first})));
   return {first,second,actual:paperInfo(rec),different:paperInfoState(first,rec),same:paperInfoState(second,rec),legacy:paperInfoState({kind:second.kind,name:second.name,pages:second.pages},rec)};
 });
 assert.equal(r.first.name,r.second.name);assert.equal(r.first.pages,r.second.pages);assert.notEqual(r.first.revision,r.second.revision);
 assert.equal(r.actual.revision,r.second.revision);assert.deepEqual([r.different,r.same,r.legacy],['different','same','unverified']);
 await start(page);await page.waitForSelector('.pp .pgc');await page.waitForSelector('#paper-identity',{state:'visible'});
 assert.match(await page.textContent('#paper-identity'),/연결 정보.*다릅니다/);
 assert.equal(await page.evaluate(async()=>(await import('/js/core/state.js')).S.run.queue[0].ce.paper.revision),r.second.revision);
 await page.reload();await page.waitForSelector('.pp .pgc');assert.match(await page.textContent('#paper-identity'),/연결 정보.*다릅니다/);
 // Prior strokes from a different revision cannot be drawn over replacement.
 const ink={0:[{t:'pen',c:'#1d2433',w:.004,p:[.1,.1,.3,.3]}]};
 await page.evaluate(async({first,ink})=>{
   const {S}=await import('/js/core/state.js'),{saveRun}=await import('/js/exam/draft.js'),{go}=await import('/js/core/router.js');
   const sess=S.run.queue[0];sess.ce.paper=first;sess.ink=ink;saveRun(true);go('home');go('exam');
 },{first:r.first,ink});
 await page.waitForFunction(()=>document.querySelector('#pv')?.textContent.includes('기존 필기'));
 assert.equal(await page.locator('.pp .ink').count(),0);
 assert.deepEqual(await page.evaluate(async()=>(await import('/js/core/state.js')).S.run.queue[0].ink),ink);
 await ctx.close();
}
async function linkedPaperAccountChange() {
 const {ctx,page}=await open();
 const r=await page.evaluate(async()=>{
   const {attachPaper}=await import('/js/exam/paperfiles.js'),{loadPaper}=await import('/js/lib/paper.js'),{store}=await import('/js/core/store.js'),{customExams}=await import('/js/exam/scan.js'),{wipeLocal}=await import('/js/lib/account.js');
   const base=customExams()[0];localStorage.setItem('md.owner',JSON.stringify('old-owner'));
   const c=document.createElement('canvas');c.width=c.height=40;c.getContext('2d').fillRect(0,0,40,40);const blob=await new Promise(r=>c.toBlob(r)),photo=name=>new File([blob],name,{type:'image/png'});
   if(!await attachPaper('c1',[photo('old.png')]))throw Error('fixture');
   const transaction=IDBDatabase.prototype.transaction,desc=Object.getOwnPropertyDescriptor(IDBTransaction.prototype,'oncomplete');let once=false,notify,release;
   const started=new Promise(r=>notify=r),held=new Promise(r=>release=r);
   IDBDatabase.prototype.transaction=function(...args){const tx=transaction.apply(this,args);if(['markingday','suneung-siljeon'].includes(this.name)&&args[0]==='papers'&&args[1]==='readwrite'&&!once){once=true;Object.defineProperty(tx,'oncomplete',{set(fn){desc.set.call(tx,ev=>{notify();held.then(()=>fn.call(tx,ev));});}});}return tx;};
   try{
     const old=attachPaper('c1',[photo('late-old.png')]);await started;
     await wipeLocal();localStorage.setItem('md.owner',JSON.stringify('new-owner'));store.set('customExams',[{...base,name:'새 계정 가상 시험'}]);
     const newest=await attachPaper('c1',[photo('new-owner.png')]);release();
     const oldOK=await old;return {newest,oldOK,file:(await loadPaper('c1'))?.name,meta:customExams()[0].paper?.name,owner:localStorage.getItem('md.owner')};
   }finally{release();IDBDatabase.prototype.transaction=transaction;}
 });
 await ctx.close();assert.deepEqual(r,{newest:true,oldOK:false,file:'new-owner.png',meta:'new-owner.png',owner:'"new-owner"'});
}

const failed = [];
try {
  for (const [name, fn] of [['오프라인 스캔본', offline], ['저장 공간 부족', quota], ['깨진 사진·인쇄 오류', photos], ['동시 시험지 교체', replacement], ['필기 점·지우개·인쇄', inkDot], ['필기 되돌리기', inkUndo], ['세로로 긴 시험지 인쇄', inkPrintTall], ['필기만 존재하는 손상 시험 시간', inkTimeDamage], ['손상 시험지 필기', badInk], ['마우스 우클릭 필기 방지', mouseInk], ['휴대폰 시험지 답란 초점', paperStickyFocus], ['휴대폰 시험지 없음/손상시 답안지 전환', unavailablePaper], ['손상 전체/쪽별 필기 보존 및 인쇄', badInkPage], ['삭제 저장 실패 시험지 보호', customDeleteQuota], ['동시 맞춤 시험 생성 시험지 보호', customPruneRace], ['OMR 보관 한도 기존 데이터 보호', customCap], ['시험지 저장 설명 쿼터 실패 복구', paperMetadataQuota], ['펜 포인터 캡처 손실 후 계속 쓰기', inkLostCapture], ['다른 기기 시험지 설명 불일치 표시', mismatchedPaper], ['동일 파일명·쪽수 연결 충돌과 기존 필기 보존',sameNameRevision], ['연결 파일 쓰는 중 계정 변경', linkedPaperAccountChange]]) {
    try { await fn(); console.log('ok', name); } catch (e) { failed.push(name); console.log('FAIL', name, e.message.split('\n')[0]); }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close(); server.closeAllConnections(); server.close();
}
if (failed.length) process.exit(1);
console.log('PAPERFILES OK');
