// 화면 정리: 넓은 화면의 도구 메뉴, 기능 찾기, 통계에서 빼기, 직접 입력한 등급 표시, 합계 줄
import assert from 'node:assert/strict'; import { createRequire } from 'module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'path'; import { fileURLToPath } from 'url'; import { localMode } from './mobile.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = createServer(async (q, r) => { try { const u = new URL(q.url, 'http://x').pathname, b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': types[path.extname(u === '/' ? 'a.html' : u)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch();
let n = 0; const ok = (name, v) => { assert.ok(v, name); n++; }, errs = [];
const rec = (id, date, subject, score, used, more = {}) => ({ id, date, type: 'suneung', sys: 'y28', title: subject, subject, score, max: 100, right: 1, total: subject === '수학' ? 30 : 45, used, wrong: [{ q: 7, a: '1', k: '2' }], ...more });
const open = async (width, view, records) => {
  const c = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' }); await c.route(/^https:/, r => r.abort()); await localMode(c);
  await c.addInitScript(R => { if (!sessionStorage.s) { localStorage.setItem('md.records', JSON.stringify(R)); localStorage.setItem('md.seenWelcome', 'true'); sessionStorage.s = 1; } }, records);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '#' + view); await p.waitForSelector('body[data-view] #app > *'); return p;
};
const R = [rec('a', '2026-12-01', '국어', 70, 4000), rec('b', '2026-12-08', '국어', 80, 4000), rec('c', '2026-12-15', '국어', 84, 4000), rec('z', '2026-12-26', '국어', 0, 185, { grade: 2 })];
try {
  for (const [w, count] of [[390, 0], [820, 2], [1366, 4]]) {
    const p = await open(w, 'tools', R); ok(`${w}px 메뉴의 도구 ${count}개`, await p.locator('#tabs a.side:visible').count() === count);
    ok(`${w}px 고른 메뉴 하나`, await p.locator('#tabs a[aria-current]').evaluateAll(l => l.map(a => a.dataset.go).join()) === (count ? 'tools' : 'home')); await p.context().close();
  }
  const t = await open(390, 'tools', R); await t.fill('#toolq', '채점');
  ok('기능 찾기', await t.locator('#toolall').isHidden() && (await t.locator('#toolhits .qa').allTextContents()).some(x => x.includes('시험지로 OMR')));
  await t.fill('#toolq', '없는기능이름'); ok('없으면 안내', /찾는 기능이 없습니다/.test(await t.textContent('#toolhits h2')));
  await t.fill('#toolq', ''); ok('지우면 전체 목록', await t.locator('#toolall').isVisible());
  await t.fill('#toolq', '오답노트'); await t.press('#toolq', 'Enter'); await t.waitForFunction(() => document.body.dataset.view === 'notes'); ok('엔터로 첫 기능 열기', true); await t.context().close();

  const p = await open(1366, 'records', R), latest = () => p.locator('.flownow b').textContent();
  ok('짧게 끝난 시험 안내', /3분 5초 만에/.test(await p.textContent('.early')) && (await latest()).trim() === '0');
  ok('직접 입력한 등급 표시', /직접 입력/.test(await p.textContent('.rctbl')));
  ok('한 과목이면 합계 줄 없음', await p.locator('.rctbl tfoot').count() === 0);
  await p.click('.early [data-skip]'); ok('빼면 통계가 바뀌고 기록은 남음', (await latest()).trim() === '84' && await p.locator('details.rec').count() === 4 && !(await p.$('.early')));
  ok('빼기는 기록을 건드리지 않음', await p.evaluate(() => JSON.parse(localStorage.getItem('md.records')).length === 4 && JSON.parse(localStorage.getItem('md.statSkip')).z === true));
  await p.locator('details.rec summary').first().click();
  const excluded = p.locator('details.rec').filter({has:p.locator('[data-skip="z"]')});
  ok('통계 제외 기록의 복기 단추가 연결됨', await excluded.locator('[data-reflect]').evaluate(b=>typeof b.onclick==='function'));
  await excluded.locator('.cutf').waitFor({state:'visible',timeout:3000});
  await excluded.locator('[name=c1]').fill('90');
  await excluded.locator('[name=c2]').fill('80');
  await excluded.locator('.cutf [type=submit]').click();
  ok('통계 제외 기록에도 등급컷 저장', await p.evaluate(()=>JSON.parse(localStorage.getItem('md.cuts')).z.slice(0,2).join() === '90,80' && JSON.parse(localStorage.getItem('md.statSkip')).z===true));
  await excluded.locator('[data-renote]').click();
  await p.waitForSelector('body[data-view=notes]');
  ok('통계 제외 기록도 오답 다시 풀기', await p.locator('#nf-r').isVisible() && await p.locator('.note').count()===1 && await p.locator('.note').getAttribute('data-id')==='z:7');
  await p.goto(base+'#records');
  await p.waitForSelector('body[data-view=records] details.rec');
  await p.locator('details.rec summary').first().click(); await p.locator('details.rec [data-skip]').first().click(); ok('다시 넣기', (await latest()).trim() === '0' && await p.evaluate(() => !JSON.parse(localStorage.getItem('md.statSkip')).z)); await p.context().close();
  const one = await open(390, 'records', [R[3]]); await one.click('.early [data-skip]'); ok('모두 빼도 화면이 열림', /모두 통계에서 뺐습니다/.test(await one.textContent('#app'))); await one.context().close();
  const all = await open(1366, 'records', [rec('k', '2026-12-26', '국어', 80, 4000), rec('m', '2026-12-26', '수학', 80, 5000), rec('t', '2026-12-26', '통합사회', 40, 2000, { max: 50, total: 25 })]);
  ok('세 영역이면 국수탐 합', /국수탐 합/.test(await all.textContent('.rctbl'))); await all.context().close();
  assert.deepEqual(errs, []); console.log(`TIDY OK (${n})`);
} catch (e) { console.log('FAIL', e.message, errs); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
