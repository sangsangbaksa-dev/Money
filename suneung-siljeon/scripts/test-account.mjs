import { waitForResolved } from './wait-resolved.mjs';
// 로그인 모드 흐름 테스트: 가입 → 기기 기록 옮기기 → 로그아웃 안내 → 다시 로그인. 가짜 계정 서버만 쓰고 바깥 요청은 모두 막아요
// 실행: suneung-siljeon/ 에서 `node scripts/test-account.mjs`
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [];
let pass = 0; const ok = (name, v, more = '') => { assert.ok(v, name + ' ' + more); pass++; console.log(`  ok   ${name}`); };
const FAKE = `
const L = (k, d) => { try { return JSON.parse(localStorage.getItem('fake.' + k)) ?? d; } catch { return d; } }, W = (k, v) => localStorage.setItem('fake.' + k, JSON.stringify(v));
const cbs = []; const TK = 'sb-fake-auth-token';
const sess = () => { const u = L('user', null); return u && localStorage.getItem(TK) ? { user: u, access_token: 'x' } : null; };
const fire = e => cbs.forEach(f => f(e, sess()));
const login = u => { W('user', u); localStorage.setItem(TK, JSON.stringify({ user: u, access_token: 'x' })); setTimeout(() => fire('SIGNED_IN'), 0); };
const q = t => { let one = false; const o = { select: () => o, order: () => o, eq: () => o, in: () => o, gte: () => o, limit: () => o, delete: () => o, insert: () => o, update: () => o, maybeSingle: async () => ({ data: null, error: null }), single: async () => ({ data: null, error: null }),
  range: async (a, b) => { if (window.__down) throw new Error('Failed to fetch'); return { data: L('t.' + t, []).slice(a, b + 1), error: null }; },
  upsert: (l, opts = {}) => { const job = (async () => { if (window.__down) throw new Error('Failed to fetch'); const k = t === 'records' ? 'id' : 'key', d = L('t.' + t, []), data = []; for (const x of [].concat(l)) { const i = d.findIndex(r => r[k] === x[k]); if (i < 0) d.push({ deleted: false, ...x }); else if (opts.ignoreDuplicates) continue; else d[i] = { ...d[i], ...x }; data.push({ [k]: x[k] }); } W('t.' + t, d); return { error: null, data }; })(); return { then: (a,b) => job.then(a,b), select: () => job }; },
  update: v => { const f = {}, x = { eq: (k,v) => { f[k] = v; return x; }, select: async () => { if (window.__down) throw new Error('Failed to fetch'); const d = L('t.' + t, []), r = d.find(y => Object.entries(f).every(([k,v]) => y[k] === v)); if (!r) return { data: [], error: null }; Object.assign(r, v); W('t.' + t, d); const k=t==='records'?'id':'key'; return { data: [{ [k]: r[k] }], error: null }; } }; return x; }, then: r => r({ data: [], error: null }) }; return o; };
export const createClient = () => ({ from: q, rpc: async () => ({ data: null, error: null }), channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  auth: { onAuthStateChange: f => { cbs.push(f); return { data: { subscription: { unsubscribe() {} } } }; }, getSession: async () => ({ data: { session: sess() } }),
    signUp: async ({ email, password, options }) => { const u = { id: 'u-' + email, email, identities: [1], user_metadata: options.data }; W('pw.' + email, { password, u }); login(u); return { data: { user: u, session: {} }, error: null }; },
    signInWithPassword: async ({ email, password }) => { const a = L('pw.' + email, null); if (!a || a.password !== password) return { error: new Error('Invalid login credentials') }; login(a.u); return { error: null }; },
    updateUser: async ({ data }) => { const u = L('user', null); if (data) Object.assign(u.user_metadata, data); login(u); return { data: { user: u }, error: null }; }, resetPasswordForEmail: async () => ({ error: null }),
    signOut: async () => { localStorage.removeItem(TK); fire('SIGNED_OUT'); return {}; } } });`;

const day = new Date().toLocaleDateString('sv'), rec = i => ({ id: 'r' + i, date: day, at: Date.now() - i, type: 'suneung', title: '국어', subject: '국어', score: 80, max: 100, right: 40, total: 45, wrong: [{ q: 7, a: '2', k: '4' }], used: 4000 });
const DATA = { seenWelcome: true, mig: 1, records: [rec(1), rec(2)], study: [{ id: 's', date: day, subject: '국어', sec: 600 }], 'ai2.mental': [{ id: 'm', at: Date.now(), text: '비밀 글', reply: '답' }], cfg: { sys: 'y28', scope: 'one', subject: 'kor', omr: 'digital', noise: 'off', voice: 'off', prep: '0', coach: 'off', events: 'off' } };
try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => (/esm\.sh/.test(r.request().url()) ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }) : r.abort()));
  await ctx.route(/\/js\/config\.js$/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/(SUPABASE_URL:\s*)'[^']*'/, "$1'https://fake.supabase.co'").replace(/(SUPABASE_ANON_KEY:\s*)'[^']*'/, "$1'k'") }); });
  await ctx.addInitScript(s => { if (localStorage.getItem('fake.on')) return; localStorage.setItem('fake.on', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, DATA);
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  const view = v => p.waitForFunction(v => document.body.dataset.view === v, v, { timeout: 8000 }), go = async v => { await p.evaluate(v => { location.hash = v; }, v); await view(v); };
  const ls = k => p.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), k);
  await p.goto(base + '#records'); await view('account'); ok('로그인 전에는 계정 화면만 열림', true);
  await p.click('[data-mode=in]'); await p.fill('[name=email]', 'a@b.kr'); await p.fill('[name=pw]', 'wrongpass'); await p.click('#auth button[type=submit]');
  await p.waitForSelector('#autherr:not([hidden])'); ok('틀린 비밀번호는 한국어로 안내', /맞지 않습니다/.test(await p.textContent('#autherr')));
  await p.click('[data-mode=up]'); for (const [n, v] of [['email', 'a@b.kr'], ['pw', 'abcd1234'], ['pw2', 'abcd1234']]) await p.fill(`[name=${n}]`, v);
  await p.check('[name=agree]'); await p.click('#auth button[type=submit]'); await p.waitForFunction(() => document.body.dataset.view !== 'account', null, { timeout: 8000 });
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem('fake.t.user_data') || '[]')).length > 0, null, { timeout: 8000 });
  ok('가입하면 기기 기록이 계정으로 올라감', (await ls('fake.t.records')).length === 2);
  await go('account'); await p.click('#logout'); await p.waitForSelector('.dlg [data-a="1"]'); const m1 = await p.textContent('.dlg');
  ok('상담 글은 계정에 올라가지 않음', !JSON.stringify(await ls('fake.t.user_data')).includes('비밀 글')); ok('로그아웃 전에 상담 기록이 지워진다고 알림', /이 기기에만 있는 시험 불안 상담 기록도 지워지며/.test(m1), m1);
  // 확인 창을 연 뒤에 도착한 답변은 원문을 보여 주지 않고 한 번 더 알립니다.
  await p.evaluate(() => localStorage.setItem('md.lastAsk', JSON.stringify('늦게 도착한 가상 답변')));
  await p.click('.dlg [data-a="1"]'); await p.waitForSelector('.dlg [data-a="0"]');
  const late = await p.textContent('.dlg');
  await p.keyboard.press('Escape');
  const returned = await p.evaluate(() => document.activeElement.id === 'logout');
  ok('로그아웃 확인 중 도착한 답변과 키보드 초점을 취소 후 유지', returned && late.includes('실전쌤') && !late.includes('늦게 도착한 가상 답변') && await ls('md.lastAsk') === '늦게 도착한 가상 답변');
  // 이 기기에만 있는 글과 시험지 파일: 새로고침하거나 로그인이 끊겼다가 같은 사람이 다시 들어올 때는 남고, 로그아웃할 때만 지워져요
  const LEFT = { 'ai2.essayDraft': { answer: '쓰던 글' }, fcDraft: '쓰던 카드', lastAsk: '받은 답' }, STAY = { theme: 'light', plusTrialUsed: true, coachFree: day };
  const putFile = () => p.evaluate(async () => (await import('/js/lib/paper.js')).savePaper('t1', { kind: 'img', name: '시험지', imgs: [], pages: 0, at: 1 })), hasFile = () => p.evaluate(async () => !!(await (await import('/js/lib/paper.js')).loadPaper('t1')));
  const kept = async () => (await hasFile()) && (await ls('md.ai2.essayDraft'))?.answer === '쓰던 글' && (await ls('md.records')).length === 2 && (await ls('md.ai2.mental')).length === 1;
  await p.evaluate(o => { for (const [k, v] of Object.entries(o)) localStorage.setItem('md.' + k, JSON.stringify(v)); }, { ...LEFT, ...STAY }); await putFile();
  await p.evaluate(() => localStorage.removeItem('md.owner')); await p.reload(); await p.waitForFunction(() => localStorage.getItem('md.owner'), null, { timeout: 8000 }); ok('주인 표시가 없던 예전 버전에서 넘어와 새로고침해도 그대로', await kept());
  await p.evaluate(() => localStorage.removeItem('sb-fake-auth-token')); await p.reload(); await p.waitForSelector('#auth'); await p.click('[data-mode=in]'); await p.fill('[name=email]', 'a@b.kr'); await p.fill('[name=pw]', 'abcd1234'); await p.click('#auth button[type=submit]');
  await p.waitForFunction(() => document.body.dataset.view !== 'account', null, { timeout: 8000 }); ok('로그인이 끊겼다가 같은 사람이 다시 들어와도 그대로', await kept());
  await go('setup'); await p.click('#f button[type=submit]'); await p.waitForSelector('#omr .r .b'); await p.click('#omr .b[data-q="1"][data-v="3"]');
  await go('account').catch(() => {}); if (await p.$('.dlg [data-a="1"]')) await p.click('.dlg [data-a="1"]'); await view('account');
  await putFile(); await p.click('#logout'); await p.waitForSelector('.dlg [data-a="1"]'); const m2 = await p.textContent('.dlg'); ok('보던 시험·쓰던 글·시험지 파일이 있으면 함께 알림', /이 기기에만 있는 보던 시험, 쓰던 글, 넣어 둔 시험지 파일, 시험 불안 상담 기록도/.test(m2), m2);
  ok('실전쌤 마지막 답변이 있을 때만 원문 없이 삭제 안내', !m1.includes('실전쌤 마지막 답변') && m2.includes('실전쌤 마지막 답변은 계정에 저장되지 않아 로그아웃하면 지워집니다') && !m2.includes(LEFT.lastAsk), m2);
  // 하루 돌아보기·한 줄 회고에 적다 만 글만 있어도 알려요. 날짜만 남은 빈 초안은 세지 않아요
  for (const [k, v, has] of [['reflectDraft', { d: day, learn: '적던 글', stuck: '', next: '', base: '["","",""]', old: [] }, true], ['diaryDraft', { [day]: { p: '', r: '적던 회고', base: '["",""]' } }, true], ['reflectDraft', { d: day, learn: '', stuck: '', next: '', base: '["a","",""]', old: [] }, false]]) {
    await p.click('.dlg [data-a="0"]'); await p.waitForSelector('.dlg', { state: 'detached' });
    await p.evaluate(([k, v]) => { for (const x of ['ai2.essayDraft', 'fcDraft', 'reflectDraft', 'diaryDraft']) localStorage.removeItem('md.' + x); localStorage.setItem('md.' + k, JSON.stringify(v)); }, [k, v]);
    await p.click('#logout'); await p.waitForSelector('.dlg [data-a="1"]'); const m = await p.textContent('.dlg'); ok(`${k} ${has ? '있음' : '빈 칸'}`, m.includes('쓰던 글') === has, m);
  }
  await p.click('.dlg [data-a="1"]'); await p.waitForSelector('#auth'); ok('로그아웃하면 기기에서 지워짐', !(await ls('md.records')) && !(await ls('md.ai2.mental')) && !(await ls('md.examRun')));
  await waitForResolved(p, async () => !(await (await import('/js/lib/paper.js')).loadPaper('t1')), null, { timeout: 5000 }); ok('로그아웃하면 시험지 파일도 지워짐', !(await hasFile()));
  const rest = await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('md.')).map(k => k.slice(3))); ok('쓰던 글은 지워지고 화면 설정과 이 기기의 체험 날짜만 남음', Object.keys(LEFT).every(k => !rest.includes(k)) && Object.keys(STAY).every(k => rest.includes(k)), rest.join());
  await p.click('[data-mode=in]'); await p.fill('[name=email]', 'a@b.kr'); await p.fill('[name=pw]', 'abcd1234'); await p.click('#auth button[type=submit]');
  await p.waitForFunction(() => (JSON.parse(localStorage.getItem('md.records') || '[]')).length === 2, null, { timeout: 8000 }); ok('다시 로그인하면 기록이 돌아옴', true);
  assert.deepEqual(errs, []); console.log(`ACCOUNT OK (${pass})`);
} finally { await browser.close(); srv.close(); }
