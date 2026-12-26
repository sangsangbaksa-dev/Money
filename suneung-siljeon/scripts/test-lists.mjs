// node scripts/test-lists.mjs
// 기록이 많이 쌓였을 때: 오답노트 나눠 보기, 분석 화면 등급컷 칸, 사진 풀이 가득 참
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { localMode } from './mobile.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [];
let n = 0; const ok = (name, v, more = '') => { assert.ok(v, `${name} ${more}`); n++; console.log('  ok  ', name); };
const day = k => { const x = new Date(); x.setDate(x.getDate() - k); return x.toLocaleDateString('sv'); };
const records = Array.from({ length: 20 }, (_, i) => ({ id: 'r' + i, date: day(30 - i), type: 'suneung', title: '국어 ' + i, subject: i % 2 ? '수학' : '국어', score: 84, max: 100, right: 20, total: 30, used: 3000, wrong: [1, 5, 9, 14].map(q => ({ q, a: '2', k: '4' })) }));
const ph = (i, status) => ({ id: 'p' + i, date: day(50), due: day(49), status, tries: 0, title: '문제 ' + i, subject: '사진 문제', k: '3', mc: true, ai: '풀이', memo: '' });
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await localMode(ctx);
  await ctx.addInitScript(s => { if (sessionStorage.getItem('on')) return; sessionStorage.setItem('on', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, { seenWelcome: true, mig: 1, records });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message));
  const go = async v => { await p.evaluate(v => { location.hash = v; }, v); await p.waitForFunction(v => document.body.dataset.view === v, v); }, cards = () => p.locator('.nlist .note').count();
  await p.goto(base + '#home'); await p.waitForSelector('body[data-view] #app > *');
  await go('notes'); ok('오답 80개 중 30개만 먼저 그림', await cards() === 30 && /30개 더 보기 · 남은 50개/.test(await p.textContent('#nmore')));
  await p.click('#nmore'); ok('더 보기를 누르면 이어서 나오고 초점이 새 카드로 감', await cards() === 60 && await p.evaluate(() => [...document.querySelectorAll('.nlist .note')].indexOf(document.activeElement.closest('.note')) === 30));
  await p.locator('.nlist .note').nth(40).locator('details.more > summary').click(); await p.locator('.nlist .note').nth(40).locator('[data-toggle]').click(); ok('해결해도 펼친 수가 그대로', await cards() === 60);
  await p.click('[data-s="수학"]'); ok('과목을 바꾸면 처음부터', await cards() === 30);
  await p.click('#nmore'); ok('다 나오면 단추가 없음', (await cards()) >= 39 && !(await p.$('#nmore')));
  await go('records'); ok('등급컷 칸은 펼치기 전에는 없음', !(await p.$('.cutf')));
  await p.locator('details.rec summary').first().click(); await p.waitForSelector('.cutf'); await p.fill('.cutf [name=c1]', '80'); await p.click('.cutf [type=submit]');
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('md.records')).some(r => r.grade === 1)); ok('펼친 뒤 등급컷 저장', true);
  await p.evaluate(() => { const R = JSON.parse(localStorage.getItem('md.records')); localStorage.setItem('md.records', JSON.stringify([...R, ...Array.from({ length: 30 }, (_, i) => ({ ...R[0], id: 'x' + i, wrong: [] }))])); }); await go('home'); await go('records'); await p.click('[data-s="국어"]');
  const recs = () => p.locator('details.rec').count(); ok('시험 기록은 20개씩', await recs() === 20 && /20개 더 보기 · 남은 20개/.test(await p.textContent('#rmore')));
  await p.click('#rmore'); ok('더 보면 이어지고 단추가 없어짐', await recs() === 40 && !(await p.$('#rmore')) && await p.evaluate(() => [...document.querySelectorAll('details.rec')].indexOf(document.activeElement.parentElement) === 20));
  const add = list => p.evaluate(async l => { localStorage.setItem('md.photoNotes', JSON.stringify(l)); const M = await import('/js/domain/model.js'); const id = M.addPhotoNote({ subject: '사진 문제', title: '새 문제', k: '1', mc: true, ai: '풀이' }); return { id, list: M.photoNotes().map(x => [x.id, x.status]) }; }, list);
  const a = await add([ph(0, 'open'), ph(1, 'done'), ...Array.from({ length: 98 }, (_, i) => ph(i + 2, i % 2 ? 'done' : 'open'))]);
  ok('사진 풀이가 가득 차면 못 푼 문제는 두고 해결한 것부터 뺌', a.id && a.list.length === 100 && a.list.some(x => x[0] === 'p0') && !a.list.some(x => x[0] === 'p1'));
  const b = await add(Array.from({ length: 100 }, (_, i) => ph(i, 'open'))); ok('모두 못 푼 문제면 지우지 않고 저장하지 않음', b.id === '' && b.list.length === 100 && b.list[0][0] === 'p0');
  assert.deepEqual(errs, []); console.log(`LISTS OK (${n})`);
} catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
