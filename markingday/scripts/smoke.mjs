import { checkMobile, localMode } from './mobile.mjs';
// 스모크 테스트: 모든 화면을 열고 시험 한 번을 끝까지 돌려 콘솔 오류가 없는지 본다.
// 쓰는 법: node markingday/scripts/smoke.mjs   (서버를 알아서 띄우고 끝나면 닫음. 실패 시 exit 1)
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const PORT = 8000 + Math.floor(Math.random() * 900);
const srv = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: root, stdio: 'ignore' });
const base = `http://localhost:${PORT}/`;
const VIEWS = ['welcome', 'home', 'setup', 'records', 'notes', 'study', 'cards', 'noise', 'print', 'goals', 'exams', 'account', 'plus', 'report', 'ai', 'omrscan', 'course', 'room', 'challenge', 'acdemo'];
const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
const seed = { seenWelcome: true, mig: 1, records: [{ id: 'r0', date: d(3), type: 'suneung', title: '국어', subject: '국어', score: 72, max: 100, right: 35, total: 45, wrong: [{ q: 7, a: '2', k: '4' }], used: 4500 }], cfg: { sys: 'y28', scope: 'day', subject: 'kor', omr: 'digital', noise: 'off', prep: '0', clock: 'remain', coach: 'off', events: 'off' } };
const errs = [];
let ok = false;
try {
  await new Promise(r => setTimeout(r, 700));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route(/supabase|googleapis|gstatic|jsdelivr|esm\.sh/, r => r.abort());
  // AI 서버는 로컬에 없으니 가짜 응답 (코치 흐름 확인용)
  await localMode(ctx);
  await ctx.route(/\/api\/ai/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ text: '1. 진단: 스모크 테스트 코칭이에요.' }) }));
  await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); sessionStorage.setItem('seeded', '1'); } }, seed);
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('response', r => { if (r.url().startsWith(base) && r.status() >= 400) errs.push(`${r.status()} ${r.url().slice(base.length)}`); });
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.goto(base + '#home', { waitUntil: 'load' }); await page.waitForTimeout(800);
  for (const v of VIEWS) {
    await page.evaluate(v => { location.hash = v; }, v); await page.waitForTimeout(250);
    const got = await page.evaluate(() => document.body.dataset.view);
    const filled = await page.evaluate(() => document.querySelector('#app').children.length);
    if (!filled) errs.push(`view ${v}: #app 비어 있음`);
    if (got !== v) console.log(`note: #${v} → ${got}`);
  }
  // 소리 파일 경로 확인 (모듈 위치 기준 URL이 맞는지)
  await page.evaluate(async () => { const m = await import('./js/lib/noise.js'); try { m.previewSound?.('pencil'); } catch {} });
  await page.waitForTimeout(500);
  // 시험 한 번: 설정 → 마킹 → 제출 → 채점
  await page.evaluate(() => { location.hash = 'setup'; }); await page.waitForTimeout(300);
  await page.click('#f button[type=submit]'); await page.waitForTimeout(800);
  for (const q of [1, 2, 3]) { const b = await page.$(`#omr .b[data-q="${q}"]`); if (b) await b.click().catch(() => {}); }
  await page.click('#submit'); await page.waitForTimeout(400);
  await page.click('.dlg [data-a="1"]'); await page.waitForTimeout(600);
  if (await page.$('#stop')) { await page.click('#stop'); await page.waitForTimeout(400); if (await page.$('.dlg [data-a="1"]')) { await page.click('.dlg [data-a="1"]'); await page.waitForTimeout(600); } }
  await page.fill('#paste', '13524135241352413524135241352413524135241352413524'); await page.dispatchEvent('#paste', 'change');
  await page.click('#grade-btn'); await page.waitForTimeout(400);
  if (await page.$('.dlg [data-a="1"]')) { await page.click('.dlg [data-a="1"]'); await page.waitForTimeout(500); }
  const recs = await page.evaluate(() => JSON.parse(localStorage.getItem('md.records')).length);
  if (recs < 2) errs.push('채점 후 기록이 저장되지 않음');
  // AI 시험 코치: 결과 화면에서 코칭 받기 → 표시·기록 저장
  if (!(await page.$('#aicoach'))) errs.push('결과 화면에 AI 시험 코치 버튼이 없음');
  else {
    await page.click('#aicoach'); await page.waitForSelector('#coachout:not([hidden])', { timeout: 8000 }).catch(() => {});
    const shown = await page.evaluate(() => (document.querySelector('#coachout')?.textContent || '').includes('스모크 테스트 코칭'));
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('md.records')).some(r => r.coach));
    if (!shown || !saved) errs.push(`AI 시험 코치 동작 이상 (표시 ${shown}, 저장 ${saved})`);
  }
  await checkMobile(browser, base);
  await browser.close();
  ok = !errs.length;
} catch (e) { errs.push('runner: ' + e.message); } finally { srv.kill(); }
errs.forEach(e => console.log('FAIL', e));
console.log(ok ? 'SMOKE OK' : 'SMOKE FAILED');
process.exit(ok ? 0 : 1);
