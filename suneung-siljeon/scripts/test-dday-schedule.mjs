// 학습 도구 회귀 테스트: 오답 복습 14일 단계, 오답 정리 수, 백지 복습 묶음, 뽀모도로 이중 기록, 계획표 저장
// 바깥 요청은 모두 막아요. 실행: suneung-siljeon/ 에서 `node scripts/test-studytools.mjs`
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const { localMode } = await import('./mobile.mjs');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();
const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
let failed = 0;
async function check(name, data, fn) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await localMode(ctx);
    await ctx.addInitScript(s => { if (sessionStorage.getItem('seeded')) return; for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); sessionStorage.setItem('seeded', '1'); }, { seenWelcome: true, mig: 1, ...data });
    const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(3000); p.on('pageerror', e => errs.push(e.message));
    // CI의 병렬 브라우저 준비는 느릴 수 있으므로 최초 앱 진입에만 별도 시간을 허용합니다. 실제 조작 검사는 3초 그대로.
    await p.goto(base + '#home', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await p.waitForSelector('body[data-view] #app > *', { timeout: 10000 });
    p.nav = async v => { for (const h of ['home', v]) { await p.evaluate(h => { location.hash = h; }, h); await p.waitForFunction(h => document.body.dataset.view === h, h); } };
    p.ls = k => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k);
    p.put = (k, v) => p.evaluate(([k, v]) => localStorage.setItem('md.' + k, JSON.stringify(v)), [k, v]);
    await fn(p); assert.deepEqual(errs, []); console.log(`  ok   ${name}`);
  } catch (e) { failed++; console.log(`  FAIL ${name}: ${e.message.split('\n').slice(0, 4).join(' ')}`); } finally { await ctx.close(); }
}
const time = (h,m) => new Date(2026,11,25,h,m);
await check('체크리스트 저장 후 연도를 바꾸면 예시 시간표도 바뀜', {cfg:{sys:'y27'}}, async p=>{
  await p.clock.setFixedTime(time(16,0));
  await p.nav('ex-dday');
  await p.click('[data-ci="0"]');
  await p.put('cfg',{sys:'y28'});
  await p.nav('ex-dday');
  await p.click('[data-dt="tt"]');
  assert.match(await p.locator('.ex-nextc').innerText(),/16:30 4교시 통합과학/);
  await p.put('cfg',{sys:'y27'});
  await p.nav('ex-dday');
  assert.match(await p.locator('.ex-nextc').innerText(),/오늘 일정이 모두 지났습니다/);
  assert.equal(await p.locator('[value="4교시 통합과학"]').count(),0);
});
await check('시간표 실시간 갱신은 수정 중인 입력과 초점을 보존', {cfg:{sys:'y28'}}, async p=>{
  await p.clock.setFixedTime(time(16,0));
  await p.nav('ex-dday');
  await p.click('[data-dt="tt"]');
  const field=p.locator('[data-tf="label"]').first();
  await field.fill('직접 고치는 중');
  await p.clock.setFixedTime(time(16,31));
  await p.waitForFunction(()=>document.querySelector('.ex-nextc')?.textContent.includes('오늘 일정이 모두 지났습니다'));
  assert.equal(await field.inputValue(),'직접 고치는 중');
  assert.equal(await field.evaluate(e=>document.activeElement===e),true);
  await field.blur();
  await p.put('cfg',{sys:'y27'});
  await p.nav('ex-dday');
  assert.equal(await field.inputValue(),'직접 고치는 중');
  assert.match(await p.locator('#app').innerText(),/직접 수정한 시간표/);
});
await browser.close(); srv.close(); if(failed)process.exit(1);
console.log('DDAY SCHEDULE OK');
