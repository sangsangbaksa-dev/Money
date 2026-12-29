import { fillCandidate } from './candidate-fixture.mjs';
import { checkMobile, checkPublicOffline, checkTablet, localMode } from './mobile.mjs';
import { checkSoundLayout } from './test-sound-layout.mjs';
// 스모크 테스트: 모든 화면을 열고 시험 한 번을 끝까지 돌려 콘솔 오류가 없는지 본다.
// 쓰는 법: node suneung-siljeon/scripts/smoke.mjs   (서버를 알아서 띄우고 끝나면 닫음. 실패 시 exit 1)
import { createRequire } from 'module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
// 같은 프로세스에서 임시 포트를 열어 Python 실행 경로와 서버 시작 시간에 의존하지 않습니다.
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const f = path.resolve(root, '.' + (url === '/' ? '/index.html' : url));
    if (!f.startsWith(root + path.sep)) throw Error();
    const bytes = await readFile(f);
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    res.end(bytes);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${srv.address().port}/`;
const BUSY = ['exam', 'score']; // 시험을 시작해야 열리는 화면. 아래 checkExam이 따로 봐요
const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
const seed = { seenWelcome: true, mig: 1, records: [{ id: 'r0', date: d(3), type: 'suneung', title: '국어', subject: '국어', score: 72, max: 100, right: 35, total: 45, wrong: [{ q: 7, a: '2', k: '4' }], used: 4500 }], cfg: { sys: 'y28', scope: 'day', subject: 'kor', omr: 'digital', noise: 'off', prep: '0', clock: 'remain', coach: 'off', events: 'off' } };
const errs = [];
let ok = false;
try {
  const browser = await chromium.launch();
  // 화면 열기(세 묶음)·시험 한 번·휴대폰 흐름은 서로 상관없어서 따로 열고 동시에 돌려요
  const open = async () => {
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    await ctx.route(/supabase|googleapis|gstatic|jsdelivr|esm\.sh/, r => r.abort());
    // AI 서버는 로컬에 없으니 가짜 응답 (코치 흐름 확인용)
    await localMode(ctx);
    await ctx.route(/\/api\/ai/, r => r.request().method()==='HEAD' ? r.fulfill({ status:204,headers:{'X-MD-AI':'openai-v1'} }) : r.fulfill({ json:{ text:'1. 진단: 스모크 테스트 코칭이에요.' } }));
    await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); sessionStorage.setItem('seeded', '1'); } }, seed);
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('response', r => { if (r.url().startsWith(base) && r.status() >= 400) errs.push(`${r.status()} ${r.url().slice(base.length)}`); });
    page.on('console', m => { if (m.type() === 'warning' && /^feature/.test(m.text())) errs.push('기능 모듈 등록 실패: ' + m.text()); if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push('console: ' + m.text()); });
    await page.goto(base + '#home', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForSelector('body[data-view] #app > *', { timeout: 60000 });
    return page;
  };
  // 화면 목록은 앱에 등록된 것을 그대로 읽어요. 새 화면을 더하면 저절로 검사에 들어가요
  const checkViews = async (part, of) => {
    const page = await open(), all = (await page.evaluate(async () => (await import('/js/core/router.js')).viewNames())).filter(v => !BUSY.includes(v));
    if (all.length < 40) errs.push(`등록된 화면이 ${all.length}개뿐`);
    for (const v of all.filter((_, i) => i % of === part)) {
      await page.evaluate(v => { location.hash = v; }, v); await page.waitForTimeout(250);
      // 학원 화면은 열 때 모듈을 받아요. 다 그려졌는지, 불러오기 실패 안내가 뜨지 않았는지 봐요
      if (/^ac/.test(v)) { await page.waitForFunction(() => !document.querySelector('#app .acload'), null, { timeout: 15000 }).catch(() => {}); if (await page.$('#app .acload, #lazyre')) errs.push(`view ${v}: 학원 화면 모듈을 불러오지 못함`); }
      const got = await page.evaluate(() => document.body.dataset.view);
      const filled = await page.evaluate(() => document.querySelector('#app').children.length);
      if (!filled) errs.push(`view ${v}: #app 비어 있음`);
      const odd = await page.evaluate(() => document.querySelector('#app').innerText.match(/.{0,18}(NaN|undefined|\[object|Invalid Date).{0,12}/)?.[0] || (document.documentElement.scrollWidth > innerWidth ? '가로 넘침' : ''));
      if (odd) errs.push(`view ${v}: ${odd}`);
      if (got !== v) console.log(`note: #${v} → ${got}`);
    }
  };
  const checkExam = async () => {
    const page = await open();
    // 소리 파일 경로 확인 (모듈 위치 기준 URL이 맞는지)
    await page.evaluate(async () => { const m = await import('./js/lib/noise.js'); try { m.previewSound?.('pencil'); } catch {} });
    await page.waitForTimeout(500);
    // 시험 한 번: 설정 → 마킹 → 제출 → 채점
    await page.evaluate(() => { location.hash = 'setup'; }); await page.waitForTimeout(300);
    await page.click('#f button[type=submit]'); await page.waitForTimeout(800);
    for (const q of [1, 2, 3]) { const b = await page.$(`#omr .b[data-q="${q}"]`); if (b) await b.click().catch(() => {}); }
    // 시험 중에 새로고침돼도 바로 시험으로 돌아오고 마킹이 남아 있어야 해요
    const on = () => page.$$eval('#omr .r .b.on', l => l.map(b => b.dataset.q + b.dataset.v).join()), was = await on();
    await page.reload(); await page.waitForSelector('#omr .r .b', { timeout: 8000 }).catch(() => {});
    if (!was || (await on()) !== was) errs.push(`시험 중 새로고침 뒤 마킹이 다름 (${was} → ${await on()})`);
    await fillCandidate(page); await page.click('#submit'); await page.waitForTimeout(400);
    await page.click('.dlg [data-a="1"]'); await page.waitForTimeout(600);
    if (await page.$('#stop')) { await page.click('#stop'); await page.waitForTimeout(400); if (await page.$('.dlg [data-a="1"]')) { await page.click('.dlg [data-a="1"]'); await page.waitForTimeout(600); } }
    // 채점하던 도중 새 버전을 받거나 탭을 닫아도 답안과 적던 정답을 잃지 않아야 해요
    await page.fill('#ttl', '채점 이어하기 검사');
    await page.fill('#paste', '13524135241352413524135241352413524135241352413524');
    const draft = await page.evaluate(() => { navigator.serviceWorker?.dispatchEvent(new MessageEvent('message', { data: { type: 'md-updated' } })); return JSON.parse(localStorage.getItem('md.examRun'))?.run; });
    if (!draft?.done[0]?.gradeDraft?.key?.[1]) errs.push('채점 임시 저장 누락');
    if (await page.evaluate(() => !!sessionStorage.getItem('md.reloadAt'))) errs.push('채점 중 업데이트 강제 적용');
    await page.reload(); await page.waitForSelector('#grade-btn', { timeout: 8000 });
    const back = await page.evaluate(async () => { const { S } = await import('./js/core/state.js'), s = S.run.done[0]; return [document.querySelector('#ttl').value, S.run.done.length, s?.gradeDraft?.key?.[1], Object.keys(s?.marks || {}).length]; });
    if (back[0] !== '채점 이어하기 검사' || back[1] !== 1 || back[2] !== '1' || back[3] < 3) errs.push('채점 도중 복원 오류 ' + JSON.stringify(back));
    if (!(await page.$$eval('#kt .mine', l => l.some(x => /[①-⑤]/.test(x.textContent))))) errs.push('새로고침 뒤 채점 전 답안이 사라짐');
    await page.click('#grade-btn'); await page.waitForTimeout(400);
    if (await page.$('.dlg [data-a="1"]')) { await page.click('.dlg [data-a="1"]'); await page.waitForTimeout(500); }
    const recs = await page.evaluate(() => JSON.parse(localStorage.getItem('md.records')).length);
    if (recs < 2) errs.push('채점 후 기록이 저장되지 않음');
    if (await page.evaluate(() => !!JSON.parse(localStorage.getItem('md.examRun')))) errs.push('채점 완료 후 임시 저장 잔류');
    // AI 시험 코치: 결과 화면에서 코칭 받기 → 표시·기록 저장
    if (!(await page.$('#aicoach'))) errs.push('결과 화면에 AI 시험 코치 버튼이 없음');
    else {
      await page.click('#aicoach');
      await page.check('.ai-transfer input');
      await page.click('.ai-transfer [data-send]');
      await page.waitForSelector('#coachout:not([hidden])', { timeout: 8000 }).catch(() => {});
      const shown = await page.evaluate(() => (document.querySelector('#coachout')?.textContent || '').includes('스모크 테스트 코칭'));
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('md.records')).some(r => r.coach));
      if (!shown || !saved) errs.push(`AI 시험 코치 동작 이상 (표시 ${shown}, 저장 ${saved})`);
    }
  };
  const parts = await Promise.allSettled([...[0, 1, 2, 3].map(i => checkViews(i, 4)), checkExam(), checkMobile(browser, base), checkTablet(browser, base, [820, 1180]), checkTablet(browser, base, [1024, 768]), checkSoundLayout(browser, base), checkPublicOffline(browser, base)]);
  for (const p of parts) if (p.status === 'rejected') errs.push('runner: ' + p.reason.message);
  await browser.close();
  ok = !errs.length;
} catch (e) { errs.push('runner: ' + e.message); } finally { srv.close(); }
errs.forEach(e => console.log('FAIL', e));
console.log(ok ? 'SMOKE OK' : 'SMOKE FAILED');
process.exit(ok ? 0 : 1);
