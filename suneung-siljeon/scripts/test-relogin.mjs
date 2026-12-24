import { fillCandidate } from './candidate-fixture.mjs';
// node scripts/test-relogin.mjs
// 시험 중이나 채점 전에 로그인이 풀렸다가 같은 계정으로 다시 들어와도 답안이 남아 있는지 (가짜 계정 서버만 사용)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { FAKE } from './fake-account.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [];
let n = 0; const ok = (name, v, more = '') => { assert.ok(v, `${name} ${more}`); n++; console.log('  ok  ', name); };
const DATA = { seenWelcome: true, mig: 1, cfg: { sys: 'y28', scope: 'one', subject: 'kor', omr: 'digital', noise: 'off', voice: 'off', prep: '0', clock: 'remain', coach: 'off', events: 'off' } };
async function flow(name, grading) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => (/esm\.sh/.test(r.request().url()) ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }) : r.abort()));
  await ctx.route(/\/js\/config\.js$/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/(SUPABASE_URL:\s*)'[^']*'/, "$1'https://fake.supabase.co'").replace(/(SUPABASE_ANON_KEY:\s*)'[^']*'/, "$1'k'") }); });
  await ctx.addInitScript(s => { if (localStorage.getItem('fake.on')) return; localStorage.setItem('fake.on', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, DATA);
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message));
  const view = v => p.waitForFunction(v => document.body.dataset.view === v, v), run = () => p.evaluate(() => JSON.parse(localStorage.getItem('md.examRun') || 'null')?.run), out = () => p.waitForFunction(() => document.body.dataset.view !== 'account');
  const go = async v => { await p.evaluate(v => { location.hash = v; }, v); await view(v); };
  await p.goto(base + '#account'); await view('account'); await p.click('[data-mode=up]');
  for (const [k, v] of [['email', 'a@b.kr'], ['pw', 'abcd1234'], ['pw2', 'abcd1234']]) await p.fill(`[name=${k}]`, v);
  await p.check('[name=agree]'); await p.click('#auth button[type=submit]'); await out();
  await go('setup'); await p.click('#f button[type=submit]'); await p.waitForSelector('#omr .r .b'); await p.click('#omr .b[data-q="1"][data-v="3"]');
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('md.examRun') || 'null')?.run.queue[0].marks?.[1]);
  if (grading) { await fillCandidate(p); await p.click('#submit'); await p.click('.dlg [data-a="1"]'); await p.waitForSelector('#grade-btn'); }
  // 로그아웃 단추를 누른 것이 아니라 로그인 기간이 끝난 경우
  await p.evaluate(() => import('https://esm.sh/@supabase/supabase-js@2').then(m => m.createClient().auth.signOut())); await view('account');
  await p.click('[data-mode=in]'); await p.fill('[name=email]', 'a@b.kr'); await p.fill('[name=pw]', 'abcd1234'); await p.click('#auth button[type=submit]'); await out();
  await go('setup'); const card = await p.locator('.resumerun').textContent().catch(() => '');
  ok(`${name}: 다시 로그인하면 이어보기 카드가 있음`, grading ? /채점하지 않은 답안/.test(card) : /보던 시험/.test(card), card);
  await p.click('#f button[type=submit]'); await p.waitForSelector('.dlg'); ok(`${name}: 새 시험을 시작하기 전에 물어봄`, /채점하지 않은 답안이 사라집니다/.test(await p.textContent('.dlg')));
  await p.click('.dlg [data-a="0"]'); const r = await run(); ok(`${name}: 마킹한 답이 그대로`, (r.done[0] || r.queue[0]).marks[1] == 3, JSON.stringify(r.queue[0].marks));
  await p.click('#resume'); await view(grading ? 'score' : 'exam'); ok(`${name}: 카드로 돌아가짐`, true);
  if (!grading) {
    await go('ai-mental'); await p.fill('#mtext', '앞사람 걱정'); await go('goals'); await go('ai-mental'); ok('적던 상담 글은 다른 화면에 다녀와도 남음', await p.inputValue('#mtext') === '앞사람 걱정');
    await p.evaluate(() => dispatchEvent(new Event('md-user'))); await go('goals'); await go('ai-mental'); ok('계정이 바뀌면 적던 상담 글을 비움', await p.inputValue('#mtext') === '');
    // 다른 기기에서 바뀐 것을 받아도 적다 만 칸이 있으면 화면을 다시 그리지 않아요
    const pull = t => p.evaluate(async t => { const k = 'fake.t.user_data', l = JSON.parse(localStorage.getItem(k) || '[]').filter(x => x.key !== 'todos'); l.push({ key: 'todos', value: { '2026-01-01': [{ t, done: false }] }, updated_at: new Date(Date.now() + 5000).toISOString(), deleted: false }); localStorage.setItem(k, JSON.stringify(l)); await (await import('/js/core/store.js')).runSync(); return localStorage.getItem('md.todos') || ''; }, t);
    await go('goals'); await p.evaluate(() => { const el = document.querySelector('[name=label]'); el.value = '6월 모의평가'; el.blur(); document.querySelector('#app').dataset.mark = '1'; document.querySelector('#app form').dataset.old = '1'; });
    const got = await pull('다른 기기 할 일'); ok('다른 기기에서 온 값은 저장됨', got.includes('다른 기기 할 일'), got);
    ok('적다 만 글은 그대로', await p.inputValue('[name=label]') === '6월 모의평가' && await p.locator('form[data-old]').count() === 1);
    await p.evaluate(() => { const el = document.querySelector('[name=label]'); el.value = el.defaultValue; }); await pull('또 다른 할 일'); ok('적던 것이 없으면 새로 그림', await p.locator('form[data-old]').count() === 0);
  }
  await ctx.close();
}
try {
  await Promise.all([flow('시험 중', false), flow('채점 전', true)]);
  assert.deepEqual(errs, []); console.log(`RELOGIN OK (${n})`);
} catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
