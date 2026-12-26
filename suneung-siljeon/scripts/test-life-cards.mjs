// 암기 카드 찾기 · 생활 리듬 · 성장 카드 회귀 테스트
// 로컬 모드로 돌리고 바깥 요청은 모두 막아요. 실행: suneung-siljeon/ 에서 `node scripts/test-life-cards.mjs`
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { localMode } from './mobile.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();
let fail = 0;
const day = n => { const d = new Date(2026, 11, 23 - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

async function run(name, data, time, view, fn) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await localMode(ctx);
    await ctx.addInitScript(s => { for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, { seenWelcome: true, mig: 1, ...data });
    const p = await ctx.newPage(), errs = []; p.setDefaultTimeout(3000); p.on('pageerror', e => errs.push(e.message));
    await p.clock.setFixedTime(new Date(time));
    await p.goto(base + '#' + view); await p.waitForSelector(`body[data-view="${view}"] #app > *`);
    await fn(p); assert.deepEqual(errs, []); console.log(`  ok   ${name}`);
  } catch (e) { fail++; console.log(`  FAIL ${name}: ${e.message.split('\n').slice(0, 6).join(' ')}`); } finally { await ctx.close(); }
}
const ls = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem('md.' + k)), k);

try {
  const cards = Array.from({ length: 10 }, (_, i) => ({ id: 'c' + i, deck: '', front: 'word' + i, back: i ? '뜻' + i : '갑옷', due: day(0) }));
  await run('카드 찾기: 한글 조합·적던 글 유지, 거른 뒤 고치기·지우기', { cards: { decks: [], cards } }, `${day(0)}T10:00:00`, 'cards', async p => {
    await p.click('[data-ft=manage]'); await p.fill('#fcadd [name=front]', '적던 앞면'); await p.focus('#fcfind');
    const c = await p.context().newCDPSession(p);
    for (const t of ['ㄱ', '가', '갑']) await c.send('Input.imeSetComposition', { text: t, selectionStart: 1, selectionEnd: 1 });
    await c.send('Input.insertText', { text: '갑' });
    assert.equal(await p.inputValue('#fcfind'), '갑'); assert.equal(await p.inputValue('#fcadd [name=front]'), '적던 앞면');
    assert.equal(await p.locator('.fclist li').count(), 1);
    await p.click('[data-ed]'); await p.fill('[data-sv] [name=front]', '고치는 중');
    await p.fill('#fcfind', 'word3'); // 고치던 칸은 거른 뒤에도 남아요
    assert.equal(await p.inputValue('[data-sv] [name=front]'), '고치는 중');
    await p.click('[data-sv] .btn.pri'); assert.equal((await ls(p, 'cards')).cards[0].front, '고치는 중');
    await p.click('[data-del]'); await p.click('.dlg [data-a="1"]'); await p.waitForFunction(() => !document.querySelector('.dlg'));
    assert.deepEqual((await ls(p, 'cards')).cards.map(x => x.id), cards.filter(x => x.id !== 'c3').map(x => x.id));
    await p.fill('#fcfind', ''); assert.equal(await p.locator('.fclist li').count(), 9);
    await p.fill('#fcfind', 'word5'); await p.click('[data-ed]'); await p.click('[data-cx]'); assert.equal(await p.locator('[data-sv]').count(), 0);
  });

  await run('생활 리듬: 자정을 넘기면 새 날짜로 저장', {}, `${day(1)}T23:30:00`, 'lf-sleep', async p => {
    await p.clock.setFixedTime(new Date(`${day(0)}T06:20:00`)); await p.click('#lfsWakeNow');
    assert.deepEqual((await ls(p, 'lf.sleep')).log, { [day(0)]: { wake: '06:20' } });
  });
  await run('생활 리듬: 화면으로 돌아오면 날짜를 바꾸고 적던 목표는 유지', {}, `${day(1)}T23:30:00`, 'lf-sleep', async p => {
    await p.fill('#lfsTWake', '07:10');
    await p.clock.setFixedTime(new Date(`${day(0)}T06:20:00`)); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    assert.match(await p.textContent('#app .ch h3'), /12월 23일/); assert.equal(await p.inputValue('#lfsTWake'), '07:10');
  });

  const log = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [day(i), { wake: '06:20' }]));
  await run('생활 리듬: 20일 연속', { 'lf.sleep': { wake: '06:30', bed: '23:30', tol: 15, log } }, `${day(0)}T10:00:00`, 'lf-sleep', async p => {
    assert.match((await p.textContent('.lf-tiles')).replace(/\s+/g, ''), /연속으로지킨날20일/);
  });

  const pomo = [0, 1].map(n => ({ id: 'p' + n, date: day(n), subject: '수학', sec: 5400 }));
  await run('성장 카드: 뽀모도로 기록 포함', { 'st.pomo': pomo }, `${day(0)}T10:00:00`, 'home', async p => {
    await p.evaluate(() => { window.__t = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, ...a) { window.__t.push(String(s)); return f.call(this, s, ...a); }; location.hash = 'lf-share'; });
    await p.waitForSelector('#lfCv');
    const t = await p.evaluate(() => window.__t), after = k => t[t.indexOf(k) + 1];
    assert.equal(after('최근 7일 공부'), '3시간'); assert.equal(after('연속 공부'), '2');
  });
} finally { await browser.close(); srv.close(); }
if (fail) { console.log(`LIFECARDS FAIL (${fail})`); process.exit(1); }
console.log('LIFECARDS OK');
