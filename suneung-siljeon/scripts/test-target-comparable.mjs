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
const math = (id,date,score,sys,type='suneung',mathLayout='sample28') => ({id,date,score,sys,type,mathLayout,subject:'수학',title:'수학 시험',max:100,total:30,right:10,wrong:[],used:6000});
await check('목표 역산: 서로 다른 시행 방식의 만점을 평균으로 섞지 않음', {
  records:[math('a','2026-12-23',100,'y27','suneung',''),math('b','2026-12-24',100,'','naesin',''),math('c','2026-12-25',40,'y28')],
  'ex.target':{basis:'avg3',goals:{'수학':80}}
}, async p=>{
  await p.nav('ex-target');
  const row=p.locator('.ex-trow').filter({hasText:'수학'});
  assert.match(await row.innerText(),/최근 1회 평균 40\/100점/);
  assert.doesNotMatch(await row.innerText(),/목표 도달/);
  assert.match(await p.locator('#ext-pri').innerText(),/14문항/);
});
await check('목표 역산: 불가능한 목표가 하나라도 있으면 모두 달성으로 표시하지 않음', {
  records:[math('m','2026-12-25',95,'y28'),{id:'h',date:'2026-12-25',score:40,sys:'y28',type:'suneung',subject:'한국사',title:'한국사',max:50,total:20,right:15,wrong:[],used:1800}],
  'ex.target':{basis:'last',goals:{'수학':90,'한국사':60}}
}, async p=>{
  await p.nav('ex-target');
  assert.match(await p.locator('#ext-pri').innerText(),/만점보다 높은 목표/);
  assert.doesNotMatch(await p.locator('#ext-pri').innerText(),/모두 넘었습니다/);
  assert.match(await p.locator('.ex-trow').filter({hasText:'한국사'}).innerText(),/만점\(50점\)보다 높습니다/);
});
await browser.close(); srv.close(); if(failed)process.exit(1);
console.log('TARGET COMPARABLE OK');
