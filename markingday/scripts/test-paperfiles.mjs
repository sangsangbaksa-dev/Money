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

const failed = [];
try {
  for (const [name, fn] of [['오프라인 스캔본', offline], ['저장 공간 부족', quota], ['깨진 사진·인쇄 오류', photos], ['동시 시험지 교체', replacement]]) {
    try { await fn(); console.log('ok', name); } catch (e) { failed.push(name); console.log('FAIL', name, e.message.split('\n')[0]); }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close(); server.closeAllConnections(); server.close();
}
if (failed.length) process.exit(1);
console.log('PAPERFILES OK');
