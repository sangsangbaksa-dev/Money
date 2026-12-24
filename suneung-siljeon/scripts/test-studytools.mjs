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
    await p.goto(base + '#home'); await p.waitForSelector('body[data-view] #app > *');
    p.nav = async v => { for (const h of ['home', v]) { await p.evaluate(h => { location.hash = h; }, h); await p.waitForFunction(h => document.body.dataset.view === h, h); } };
    p.ls = k => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k);
    p.put = (k, v) => p.evaluate(([k, v]) => localStorage.setItem('md.' + k, JSON.stringify(v)), [k, v]);
    await fn(p); assert.deepEqual(errs, []); console.log(`  ok   ${name}`);
  } catch (e) { failed++; console.log(`  FAIL ${name}: ${e.message.split('\n').slice(0, 4).join(' ')}`); } finally { await ctx.close(); }
}
const rec = { id: 'r1', date: d(-20), at: 1, type: 'suneung', title: '국어 실전', subject: '국어', score: 90, max: 100, right: 43, total: 45, wrong: [{ q: 7, a: '2', k: '4' }], used: 4000 };
const tip = p => p.locator('.st-wq > p.muted.st-sm').last().innerText();

await check('오답 복습: 안내한 날짜대로 다시 나오고 14일 뒤에 맞히면 졸업', { records: [rec] }, async p => {
  await p.nav('st-wrongq');
  for (const gap of [1, 3, 7, 14]) {
    assert.match(await tip(p), new RegExp(`${gap}일 뒤`)); await p.waitForTimeout(420); await p.click('#st-wqok');
    const R = await p.ls('st.review'); assert.equal(R['r1:7'].next, d(gap));
    R['r1:7'].next = d(0); await p.put('st.review', R); await p.nav('st-wrongq');
  }
  assert.match(await tip(p), /맞히면 복습을 졸업/); await p.waitForTimeout(420); await p.click('#st-wqok'); assert.equal(await p.locator('#st-wqok').count(), 0);
});
await check('오답 복습: 옛 졸업 기록은 되살아나지 않음', { records: [rec], 'st.review': { 'r1:7': { s: 4, next: d(-1), n: 4, last: d(-15) } } }, async p => {
  await p.nav('st-wrongq'); assert.equal(await p.locator('#st-wqok').count(), 0); assert.match(await p.locator('.grid4').innerText(), /1\s*\/ 1/);
});
await check('주간 리포트: 버튼으로 해결하면 세고, 되돌리면 뺌', { records: [rec], noteF: { st: 'open' } }, async p => {
  const count = async () => { await p.nav('st-report'); return (await p.locator('.st-rtiles .tile').nth(3).locator('b').innerText()).replace(/\s+/g, '').split('개')[0]; };
  await p.nav('notes'); await p.click('[data-toggle]'); assert.equal(await count(), '1');
  await p.nav('notes'); await p.click('[data-st=done]'); await p.click('[data-toggle]'); assert.equal(await count(), '0');
  await p.put('notes', { 'r1:7': { status: 'open', solved: d(0) } }); assert.equal(await count(), '0'); // 예전에 남은 표시
});
await check('백지 복습: 과목이 다르면 같은 주제 이름도 따로', { blank: [{ id: 'a', d: d(-2), subj: '수학', topic: '1단원', score: 30 }, { id: 'b', d: d(-1), subj: '영어', topic: '1단원', score: 40 }] }, async p => {
  await p.nav('st-blank'); const t = await p.locator('section.card:has(h3:text("다시 써 볼 주제")) li').allInnerTexts();
  assert.equal(t.length, 2, t.join());
});
const running = { start: Date.now(), acc: 0, paused: false, subject: '수학' };
await check('뽀모도로: 공부 타이머가 도는 중에는 시작도 이어서도 안 함', { studyRun: running }, async p => {
  await p.nav('st-pomo'); await p.click('#st-pgo'); assert.equal(await p.ls('st.pomoRun'), null);
  assert.match(await p.locator('.toast').last().innerText(), /공부 탭의 타이머가 실행 중/);
  await p.put('st.pomoRun', { phase: 'focus', start: Date.now(), dur: 1500, paused: true, left: 1000, cycle: 1, subject: '수학' });
  await p.nav('st-pomo'); await p.click('#st-ppause'); assert.equal((await p.ls('st.pomoRun')).paused, true);
});
await check('뽀모도로: 자동 시작도 막고, 멈춘 타이머는 상관없음', { studyRun: running, 'st.pomoSet': { auto: true } }, async p => {
  await p.put('st.pomoRun', { phase: 'brk', start: Date.now() - 400000, dur: 300, paused: false, left: 300, cycle: 1, subject: '수학' });
  await p.nav('st-pomo'); assert.equal(await p.ls('st.pomoRun'), null); assert.equal((await p.ls('st.pomoNext')).phase, 'focus');
  await p.put('studyRun', { ...running, paused: true }); await p.click('#st-pgo'); assert.equal((await p.ls('st.pomoRun')).phase, 'focus');
});
await check('뽀모도로: 저장 공간이 부족하면 멈춘 시각을 유지하고 다시 저장', {}, async p => {
  await p.put('st.pomoRun',{phase:'focus',subject:'수학',start:Date.now()-120000,pausedAt:Date.now(),dur:1500,left:1380,days:{[d(0)]:120},paused:true,cycle:1,sid:'hold'});
  await p.nav('st-pomo');
  await p.evaluate(()=>{const put=Storage.prototype.setItem;window.unblockP=()=>Storage.prototype.setItem=put;Storage.prototype.setItem=function(k,v){if(k==='md.st.pomo')throw new DOMException('full','QuotaExceededError');return put.call(this,k,v);};});
  await p.click('#st-pstop'); await p.click('.dlg [data-a="1"]');
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.st.pomoRun')).pendingSave);
  assert.equal(await p.ls('st.pomo'),null);
  assert.match(await p.textContent('#st-pstop'),/다시 저장/);
  assert.equal(await p.isDisabled('#st-ppause'),true);
  await p.evaluate(()=>{window.unblockP();const real=Date.now;Date.now=()=>real()+3600000;});
  await p.click('#st-pstop');
  assert.equal(await p.ls('st.pomoRun'),null);
  const list=await p.ls('st.pomo'); assert.equal(list.length,1); assert.equal(list[0].sec,120); assert.equal(list[0].full,false);
});
await check('뽀모도로: 자동 종료 상태 쓰기만 실패해도 기록은 중복 없이 함께 저장', {}, async p => {
  await p.evaluate(()=>{const put=Storage.prototype.setItem;window.unblockP=()=>Storage.prototype.setItem=put;Storage.prototype.setItem=function(k,v){if(k==='md.st.pomoRun'&&v==='null')throw new DOMException('full','QuotaExceededError');return put.call(this,k,v);};});
  await p.put('st.pomoRun',{phase:'focus',subject:'영어',start:Date.now()-1600000,dur:1500,left:1500,days:{},paused:false,cycle:1,sid:'auto-hold'});
  await p.nav('st-pomo');
  await p.waitForFunction(()=>JSON.parse(localStorage.getItem('md.st.pomoRun')).pendingSave);
  assert.equal(await p.ls('st.pomo'),null);
  await p.evaluate(()=>window.unblockP()); await p.click('#st-pstop');
  assert.equal(await p.ls('st.pomoRun'),null);
  assert.equal((await p.ls('st.pomoNext')).phase,'brk');
  const rows=await p.ls('st.pomo'); assert.equal(rows.reduce((sum,x)=>sum+x.sec,0),1500); assert.equal(rows.filter(x=>x.full).length,1);
});
await check('계획표: 요일이나 주를 바꿔도 적은 목표가 남음', {}, async p => {
  await p.nav('st-plan'); const day = +(await p.locator('.st-wd.on').getAttribute('data-pd')), other = (day + 1) % 7;
  await p.fill('#st-pf [name=국어]', '60'); await p.click(`[data-pd="${other}"]`); assert.equal((await p.ls('st.plan')).t[day].국어, 60);
  await p.fill('#st-pf [name=수학]', '30'); await p.click('#st-wprev'); assert.equal((await p.ls('st.plan')).t[other].수학, 30);
  await p.fill('#st-pf [name=영어]', '950'); await p.click(`[data-pd="${day}"]`); // 받을 수 없는 값이면 물어봐요
  await p.click('.dlg [data-a="0"]'); assert.equal(await p.inputValue('#st-pf [name=영어]'), '950');
  await p.click(`[data-pd="${day}"]`); await p.click('.dlg [data-a="1"]'); assert.equal((await p.ls('st.plan')).t[other].영어, undefined);
  assert.equal(await p.inputValue('#st-pf [name=국어]'), '60');
});
await browser.close(); srv.close();
if (failed) process.exit(1);
console.log('STUDYTOOLS OK');
