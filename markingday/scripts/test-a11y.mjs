import { fillCandidate } from './candidate-fixture.mjs';
// node scripts/test-a11y.mjs [스크린샷 폴더]
// 키보드·화면낭독기: 칠한 칸 상태, 화면 제목과 초점, 확인 창, 알림, 어두운 모드 채점표, 크게 확대한 시험 화면
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { localMode } from './mobile.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), shots = process.argv[2], TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [];
let n = 0; const ok = (name, v, more = '') => { assert.ok(v, `${name} ${more}`); n++; console.log('  ok  ', name); };
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', colorScheme: 'dark' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await localMode(ctx);
  await ctx.addInitScript(() => { if (sessionStorage.getItem('on')) return; sessionStorage.setItem('on', '1'); for (const [k, v] of Object.entries({ seenWelcome: true, mig: 1, records: [{ id: 'r1', date: new Date(Date.now() - 2 * 864e5).toLocaleDateString('sv'), type: 'suneung', title: '6월 모의평가', subject: '국어', score: 84, max: 100, right: 40, total: 45, used: 4200, wrong: [1, 5, 9].map(q => ({ q, a: '2', k: '4' })) }] })) localStorage.setItem('md.' + k, JSON.stringify(v)); });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => errs.push(e.message));
  const go = async v => { await p.evaluate(v => { document.activeElement?.blur(); location.hash = v; }, v); await p.waitForFunction(v => document.body.dataset.view === v, v); };
  const act = () => p.evaluate(() => { const a = document.activeElement; return a.tagName + ' ' + (a.id || a.textContent.trim().slice(0, 20)); });
  await p.goto(base + '#home'); await p.waitForSelector('body[data-view] #app > *'); const home = await p.title();
  ok('처음 열 때는 초점을 옮기지 않음', (await act()).startsWith('BODY'));
  await go('goals'); const h1 = await p.textContent('#app h1');
  ok('화면을 옮기면 창 제목이 바뀌고 초점이 제목으로 감', (await p.title()).startsWith(h1.trim()) && (await act()).startsWith('H1'), await p.title() + ' / ' + await act());
  await p.fill('[name=label]', '6월 모의평가'); await p.evaluate(async () => (await import('/js/core/router.js')).render('goals')); ok('같은 화면을 다시 그려도 창 제목이 그대로', (await p.title()).startsWith(h1.trim()));
  const ts = await p.evaluate(async () => { const { toast } = await import('/js/core/ui.js'); document.querySelectorAll('.toast').forEach(x => x.remove()); ['저장하지 못했습니다. 서버에 문제가 있습니다. 잠시 뒤 다시 시도해 주세요.', '등록했습니다.', '등록했습니다.', '셋째 알림입니다.'].forEach(toast); return [...document.querySelectorAll('.toast')].map(t => { const b = t.getBoundingClientRect(); return [b.top, b.bottom]; }); });
  ok('연달아 뜬 알림은 겹치지 않고 같은 글은 하나', ts.length === 3 && ts[0][1] <= ts[1][0] && ts[1][1] <= ts[2][0], JSON.stringify(ts));
  await go('course'); await p.waitForTimeout(700); ok('늦게 한 번 더 그리는 화면도 초점이 제목에 있음', (await act()).startsWith('H1'), await act());
  await go('home'); ok('홈은 앱 이름', await p.title() === home);
  await go('study'); await p.focus('#add'); await p.keyboard.press('Enter'); await p.waitForSelector('.dlg [role=dialog]'); ok('시간 추가 창을 열면 첫 칸에 초점', (await act()).startsWith('SELECT'));
  await p.keyboard.press('Escape'); ok('닫으면 누르던 단추로 돌아감', (await act()).includes('add') && !(await p.$('.dlg')));
  await p.evaluate(async () => { const b = document.querySelector('#add'); b.focus(); const u = await import('/js/core/ui.js'); u.ask('지울까요?'); });
  ok('확인 창에 이름이 있음', await p.evaluate(() => document.getElementById(document.querySelector('.dlgbox').getAttribute('aria-labelledby')).textContent === '지울까요?'));
  await p.keyboard.press('Escape'); ok('확인 창을 닫아도 누르던 단추로', (await act()).includes('add'));
  await p.evaluate(async () => (await import('/js/core/ui.js')).toast('저장했습니다.')); ok('알림을 화면낭독기가 읽음', await p.locator('.toast[role=alert]').count() > 0);
  // 200% 확대(폭 195px): 옆으로 넘치는 화면이 없어야 해요
  await p.setViewportSize({ width: 195, height: 422 }); const wide = [];
  const views = await p.evaluate(async () => (await import('/js/core/router.js')).viewNames()); // 시험·채점과 계정 화면은 따로 봐요
  for (const v of views.filter(v => !['exam', 'score', 'account', 'academy', 'acdemo', 'welcome'].includes(v))) { await p.evaluate(async v => (await import('/js/core/router.js')).go(v), v); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 0) wide.push(v + ' ' + o); }
  ok('200% 확대에서 옆으로 넘치는 화면 없음', !wide.length, wide.join(', ')); await p.setViewportSize({ width: 390, height: 844 });
  // 시험: 칠한 칸의 상태
  await go('setup'); await p.click('#f button[type=submit]'); await p.waitForSelector('body[data-view=exam] .omr .b');
  if (await p.evaluate(() => document.body.classList.contains('locked'))) ok('본령 전에도 답안지가 흐리지 않음', await p.evaluate(() => getComputedStyle(document.querySelector('.omr')).opacity === '1'));
  const st = v => p.getAttribute(`.b[data-q="1"][data-v="${v}"]`, 'aria-pressed');
  await p.locator('.b[data-q="1"][data-v="3"]').click(); ok('칠하면 눌림으로 읽힘', await st(3) === 'true' && await st(2) === 'false');
  await p.locator('.b[data-q="1"][data-v="2"]').click(); ok('다른 칸으로 바꾸면 앞 칸은 풀림', await st(3) === 'false' && await st(2) === 'true');
  ok('시험 화면 창 제목', !(await p.title()).startsWith('마킹데이'), await p.title());
  if (shots) await p.screenshot({ path: shots + '/exam.png' });
  await p.setViewportSize({ width: 195, height: 422 }); ok('200% 확대: 단추가 시계를 덮지 않음', await p.evaluate(() => { const r = [...document.querySelectorAll('.examtop > *')].filter(e => e.offsetParent && getComputedStyle(e).position !== 'absolute').map(e => e.getBoundingClientRect()); return r.every((a, i) => r.every((b, j) => i >= j || a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1)); }));
  await p.setViewportSize({ width: 390, height: 844 });
  // 채점: 정답 칸 이름과 어두운 모드 구분
  await fillCandidate(p); await p.click('#submit'); await p.click('.dlg [data-a="1"]'); await p.waitForTimeout(600); if (await p.$('#stop')) { await p.click('#stop'); await p.click('.dlg [data-a="1"]'); }
  await p.waitForSelector('.kr .b.s'); ok('채점으로 넘어가면 초점이 화면 안에 있음', !(await act()).startsWith('BODY'), await act());
  await p.locator('.kr .b.s[data-k="2"][data-v="4"]').click(); const k = p.locator('.kr .b.s[data-k="2"][data-v="4"]');
  ok('정답 칸 이름과 상태', await k.getAttribute('aria-label') === '4 · 2번 정답' && await k.getAttribute('aria-pressed') === 'true');
  const lum = await k.evaluate(e => { const f = c => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; }; let c = e; while (c && getComputedStyle(c.parentElement).backgroundColor.endsWith(', 0)')) c = c.parentElement; const a = f(getComputedStyle(e).borderTopColor), b = f(getComputedStyle(c.parentElement).backgroundColor); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); });
  ok('어두운 모드에서 고른 정답이 바탕과 구분됨', lum >= 3, lum.toFixed(2)); if (shots) await p.screenshot({ path: shots + '/score.png' });
  // 마우스로 뒷 문항 정답을 골라도 전체 채점표가 교체되어 Tab이 첫 문항으로 튀지 않습니다.
  const later=p.locator('#kt [data-k="15"][data-v="3"]'), handle=await later.elementHandle();
  await later.click();
  ok('마우스 채점 후 같은 정답 칸·포커스 유지',await handle.evaluate(e=>e.isConnected&&e===document.activeElement&&e.getAttribute('aria-pressed')==='true'));
  await p.keyboard.press('Tab');
  ok('채점표 Tab은 같은 문항의 배점으로 이동',await p.evaluate(()=>document.activeElement.dataset.p==='15'));
  await p.keyboard.press('Shift+Tab');
  ok('Shift+Tab은 선택한 정답 칸으로 돌아옴',await handle.evaluate(e=>e===document.activeElement));
  await p.keyboard.press('ArrowRight');await p.keyboard.press('Space');
  ok('키보드 정답 변경 및 Tab 정거장 갱신',await p.evaluate(()=>{const e=document.activeElement;return e.dataset.k==='15'&&e.dataset.v==='4'&&e.tabIndex===0&&e.getAttribute('aria-pressed')==='true'&&document.querySelector('#kt [data-k="15"][data-v="3"]').tabIndex===-1;}));
  assert.deepEqual(errs, []); console.log(`A11Y OK (${n})`);
} catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
