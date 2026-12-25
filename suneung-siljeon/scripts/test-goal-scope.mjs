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
const old=math('old','2026-12-23',100,'y27'),a=math('a','2026-12-24',60,'y28'),b=math('b','2026-12-25',40,'y28'),c=math('c','2026-12-26',100,'','naesin','');
const goals={dday:{label:'2028 수능',date:'2027-11-18'},targets:{'수학':80}};
await check('홈·목표와 연습 연결에서 내신/2027 기록이 2028 수능 목표를 충족하지 않음', {cfg:{sys:'y28'},goals,records:[old,a,b,c]}, async p=>{
  assert.match(await p.locator('#learn-next').innerText(),/목표까지 40점/);
  assert.match(await p.locator('.goalrow').filter({hasText:'수학'}).innerText(),/40\/80/);
  await p.click('#now-go'); await p.waitForSelector('#f');
  assert.equal(await p.inputValue('select[name=subject]'),'math');
  await p.nav('goals');
  assert.match(await p.locator('label').filter({has:p.locator('[name="t:수학"]')}).innerText(),/최근 40\/100 · 최고 60\/100/);
});
await check('명시적 수능 목표에 현재 체제 기록이 없으면 다른 연도나 내신으로 대체하지 않음', {cfg:{sys:'y28'},goals,records:[old,c]}, async p=>{
  assert.match(await p.locator('.goalrow').filter({hasText:'수학'}).innerText(),/-\/80/);
  assert.doesNotMatch(await p.locator('#learn-next').innerText(),/목표까지/);
  await p.nav('goals');
  assert.equal(await p.locator('label').filter({has:p.locator('[name="t:수학"]')}).locator('.gnow').count(),0);
});
await check('범용 내신 목표는 가장 최근의 비교 가능한 시험을 사용', {cfg:{sys:'y28'},goals:{...goals,dday:{label:'학교 시험',date:'2027-01-05'}},records:[old,a,b,c]}, async p=>{
  assert.match(await p.locator('.goalrow').filter({hasText:'수학'}).innerText(),/100\/80/);
});
await browser.close(); srv.close(); if(failed)process.exit(1);
console.log('GOAL SCOPE OK');
