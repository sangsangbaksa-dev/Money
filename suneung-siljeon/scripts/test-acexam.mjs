// 학원 시험 화면 테스트: 느린 저장·재채점 실패·문항 수 변경·배점·모두 저장
// 가짜 계정 서버만 쓰고 바깥 요청은 모두 막아요. 실행: suneung-siljeon/ 에서 `node scripts/test-acexam.mjs`
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [];
let pass = 0; const bad = []; const ok = (name, v, more = '') => { if (v) { pass++; console.log(`  ok   ${name}`); } else { bad.push(name); console.log(`  FAIL ${name} ${more}`); } };
const FAKE = `
const L = (k, d) => { try { return JSON.parse(localStorage.getItem('fake.' + k)) ?? d; } catch { return d; } }, W = (k, v) => localStorage.setItem('fake.' + k, JSON.stringify(v));
const user = { id: 'u1', email: 'won@b.kr', user_metadata: { kind: 'academy', name: '원장' } }, id = () => 'x' + Math.random().toString(36).slice(2, 9);
const q = t => { let op = 'select', body, fs = [], ord, one = 0, lim, conf, ret = false, rg; const ex = async () => { window.__calls = (window.__calls || 0) + 1; if (window.__slow) await new Promise(r => setTimeout(r, window.__slow)); if (window.__down) throw new TypeError('Failed to fetch'); if (window.__fail && window.__fail(op, t)) return { data: null, error: { message: 'Internal Server Error', code: '500' } }; let d = L('t.' + t, []); const m = r => fs.every(f => f(r)); let out;
  if (op === 'insert') { const l = [].concat(body).map(x => ({ id: id(), created_at: new Date().toISOString(), ...x })); d.push(...l); W('t.' + t, d); out = l; }
  else if (op === 'upsert') { const ks = (conf || (t === 'user_data' ? 'key' : 'id')).split(','); out = []; for (const x of [].concat(body)) { const i = d.findIndex(r => ks.every(k => r[k] === x[k])); if (i < 0) { const n = { id: id(), ...x }; d.push(n); out.push(n); } else { d[i] = { ...d[i], ...x }; out.push(d[i]); } } W('t.' + t, d); }
  else if (op === 'update') { out = d.filter(m); out.forEach(r => Object.assign(r, body)); W('t.' + t, d); }
  else if (op === 'delete') { out = d.filter(m); W('t.' + t, d.filter(r => !m(r))); }
  else { out = d.filter(m); if (ord) out.sort((a, b) => (a[ord[0]] < b[ord[0]] ? -1 : 1) * (ord[1]?.ascending === false ? -1 : 1)); if (rg) out = out.slice(rg[0], rg[1] + 1); if (lim) out = out.slice(0, lim);
    if (t === 'ac_members') out = out.map(r => ({ ...r, org: L('t.ac_orgs', []).find(o => o.id === r.org_id) })); }
  if (one) return out[0] || one === 2 ? { data: out[0] || null, error: null } : { data: null, error: { message: 'no rows', code: 'PGRST116' } }; return { data: out, error: null }; };
  const o = { select: () => (ret = true, o), insert: b => (op = 'insert', body = b, o), update: b => (op = 'update', body = b, o), delete: () => (op = 'delete', o), upsert: (b, c) => (op = 'upsert', body = b, conf = c?.onConflict, o), eq: (k, v) => (fs.push(r => r[k] === v), o), in: (k, v) => (fs.push(r => v.includes(r[k])), o), gt: (k, v) => (fs.push(r => r[k] > v), o), gte: (k, v) => (fs.push(r => r[k] >= v), o), is: () => o, not: () => o, order: (k, c) => (ord = ord || [k, c], o), limit: n => (lim = n, o), range: (a, b) => (rg = [a, b], o), single: () => (one = 1, o), maybeSingle: () => (one = 2, o), then: (a, b) => ex().then(a, b) }; return { select: o.select, insert: o.insert, update: o.update, delete: o.delete, upsert: o.upsert }; };
export const createClient = () => ({ from: q, rpc: async (n, a) => { if (n === 'ac_create_org') { const o = id(); W('t.ac_orgs', [{ id: o, name: a.p_name, plan: 'free' }]); W('t.ac_members', [{ id: id(), org_id: o, user_id: 'u1', role: 'owner', name: a.p_my_name, created_at: '1' }]); return { data: o, error: null }; } console.log('RPC ' + n); return { data: null, error: null }; }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  auth: { onAuthStateChange: f => { Promise.resolve().then(() => f('INITIAL_SESSION', { user, access_token: 'x' })); return {}; }, getSession: async () => ({ data: { session: { user, access_token: 'x' } } }), signOut: async () => ({}) } });`;


// 가상 학원 자료: 20문항(5점씩) 시험 하나와 학생 다섯
const K = '13524213541352421354';
const X = { id: 'e1', org_id: 'o1', class_id: 'c1', title: '단원평가', subject: '수학', exam_date: '2026-12-20', n: 20, choices: 5, answers: [...K].map(Number), points: Array(20).fill(5), tags: Array(20).fill('') };
const ST = ['강하늘', '나래솔', '도하람', '라온제', '마루한'].map((name, i) => ({ id: 's' + i, org_id: 'o1', class_id: 'c1', name, grade: '중2' }));
const res = (i, ans, score, wrong = []) => ({ id: 'r' + i, org_id: 'o1', exam_id: 'e1', roster_id: 's' + i, answers: [...ans].map(Number), score, max: 100, wrong });
const R = () => [res(0, K, 100), res(1, K, 100), res(2, K, 100)];

async function open(results = [], exam = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => (/esm\.sh/.test(r.request().url()) ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }) : r.abort()));
  await ctx.route(/\/js\/config\.js$/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/(SUPABASE_URL:\s*)'[^']*'/, "$1'https://fake.supabase.co'").replace(/(SUPABASE_ANON_KEY:\s*)'[^']*'/, "$1'k'") }); });
  const seed = { ac_orgs: [{ id: 'o1', name: '가상학원', plan: 'free' }], ac_members: [{ id: 'm1', org_id: 'o1', user_id: 'u1', role: 'owner', name: '김원장', created_at: '1' }], ac_classes: [{ id: 'c1', org_id: 'o1', name: 'A반', grade: '중2', teacher_id: 'u1', created_at: '1' }], ac_roster: ST, ac_exams: [{ ...X, ...exam }], ac_results: results };
  await ctx.addInitScript(seed => { if (localStorage.getItem('fake.seeded')) return; localStorage.setItem('fake.seeded', '1'); localStorage.setItem('md.seenWelcome', 'true'); localStorage.setItem('md.acOrg', '"o1"'); localStorage.setItem('sb-fake-auth-token', JSON.stringify({ user: { id: 'u1', email: 'won@b.kr', user_metadata: { kind: 'academy' } }, access_token: 'x' })); for (const [k, v] of Object.entries(seed)) localStorage.setItem('fake.t.' + k, JSON.stringify(v)); }, seed);
  const p = await ctx.newPage(); p.setDefaultTimeout(4000); p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '#academy'); await p.click('[data-cls=c1]'); await p.click('[data-tab=exams]'); await p.click('[data-x=e1]'); await p.waitForSelector('.acgr input');
  p.db = t => p.evaluate(t => JSON.parse(localStorage.getItem('fake.t.' + t) || '[]'), t);
  p.toasts = () => p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  p.dlg = () => p.evaluate(() => document.querySelector('.dlg')?.innerText || '');
  p.set = (k, v) => p.evaluate(([k, v]) => { window[k] = v; }, [k, v]);
  p.edit = async () => { await p.click('#acedit'); await p.waitForSelector('#acx'); };
  p.saveForm = async () => { await p.click('#acx button.pri'); await p.waitForTimeout(350); };
  p.rows = p.locator('.acgr input');
  return p;
}
const scores = async p => (await p.db('ac_results')).map(r => r.score).join();

const jobs = {
  async '느린 저장 중 다른 칸에 입력'() {
    const p = await open(); await p.set('__slow', 700); await p.rows.nth(0).fill(K); await p.rows.nth(0).press('Enter'); await p.rows.nth(3).click(); await p.keyboard.type(K, { delay: 60 }); await p.waitForTimeout(400);
    const v = await p.rows.evaluateAll(a => a.map(x => x.value));
    ok('저장이 끝나도 커서가 튀지 않음', v[3] === K && v[1] === '', JSON.stringify(v));
  },
  async '재채점 실패 뒤 이어서 고치기'() {
    const p = await open(R()); await p.edit(); await p.fill('#acx [name=a]', '2' + K.slice(1));
    await p.evaluate(() => { let n = 0; window.__fail = (op, t) => op === 'upsert' && t === 'ac_results' && ++n >= 2; }); await p.saveForm();
    ok('실패하면 남은 학생 수를 알림', /2명/.test(await p.toasts()), await p.toasts());
    await p.click('#acback'); await p.waitForTimeout(250); ok('시험은 저장됐으므로 나갈 때 묻지 않음', !(await p.dlg()), await p.dlg());
    if (await p.dlg()) await p.click('.dlg [data-a="1"]');
    await p.set('__fail', null); await p.waitForSelector('#acedit'); await p.edit(); await p.saveForm();
    ok('다시 저장하면 남은 학생도 다시 채점', (await scores(p)) === '95,95,95', await scores(p));
  },
  async '다시 연 시험의 안 맞는 점수'() {
    const p = await open([res(0, K, 100), res(1, K, 40, [1])]);
    const b = p.locator('#acregrade'); ok('점수가 안 맞으면 알려 줌', (await b.count()) === 1);
    if (await b.count()) { await b.click(); await p.waitForTimeout(350); ok('버튼으로 다시 채점', (await scores(p)) === '100,100' && !(await b.count()), await scores(p)); }
  },
  async '다시 채점이 방금 고친 답을 되돌리지 않음'() {
    const p = await open([res(0, K, 40, [1]), res(1, K, 40, [1])]), v = '2' + K.slice(1);
    await p.rows.nth(0).fill(v); await p.rows.nth(1).click(); await p.waitForTimeout(250); await p.click('#acregrade'); await p.waitForTimeout(350);
    const r = await p.db('ac_results'); ok('고친 답은 그대로, 다른 학생만 다시 채점', r[0].answers.join('') === v && r.map(q => q.score).join() === '95,100', r.map(q => q.answers.join('') + q.score).join());
  },
  async '문항 수를 줄였다 되돌리기'() {
    const p = await open(R()); await p.edit(); await p.fill('#acx [name=n]', '2'); await p.saveForm();
    ok('채점 결과가 있으면 줄이기 전에 물어봄', /20문항에서 2문항/.test(await p.dlg()), await p.dlg());
    if (await p.dlg()) { await p.click('.dlg [data-a="0"]'); ok('취소하면 저장하지 않음', (await p.db('ac_exams'))[0].n === 20); await p.saveForm(); await p.click('.dlg [data-a="1"]'); await p.waitForTimeout(350); }
    let r = (await p.db('ac_results'))[0]; ok('줄여도 학생 답은 남음', r.answers.join('') === K && r.max === 100, r.answers.join('') + ' ' + r.max);
    ok('줄인 동안 답 칸은 2문항만', (await p.rows.nth(0).inputValue()) === '13');
    await p.rows.nth(0).fill('23'); await p.rows.nth(0).press('Enter'); await p.waitForTimeout(250);
    ok('답을 고쳐 저장해도 뒤 답은 남음', (await p.db('ac_results'))[0].answers.join('') === '23' + K.slice(2));
    await p.edit(); await p.fill('#acx [name=n]', '20'); await p.fill('#acx [name=a]', K); await p.saveForm();
    ok('되돌리면 답과 점수가 돌아옴', (await scores(p)) === '95,100,100', await scores(p));
  },
  async '균등 배점과 직접 적은 배점'() {
    const p = await open(R()); await p.edit(); await p.fill('#acx [name=n]', '25'); await p.fill('#acx [name=a]', K + '11111'); await p.saveForm();
    const x = (await p.db('ac_exams'))[0]; ok('균등 배점은 100점으로 다시 나눔', x.points.length === 25 && x.points.every(v => v === 4), x.points.join());
    await p.edit(); await p.fill('#acx [name=p]', '5'); await p.fill('#acx [name=n]', '22');
    ok('직접 적은 배점은 그대로', (await p.inputValue('#acx [name=p]')) === '5'); ok('합계가 100이 아니면 보여 줌', /배점 합계 110점/.test(await p.textContent('#acx')));
  },
  async '100점 만점이 아닌 시험'() {
    const p = await open(R(), { points: Array(20).fill(1) }); await p.edit(); await p.fill('#acx [name=n]', '22'); await p.fill('#acx [name=a]', K + '11'); await p.saveForm();
    const x = (await p.db('ac_exams'))[0]; ok('1점짜리 시험은 문항이 늘어도 1점', x.points.length === 22 && x.points.every(v => v === 1), x.points.join());
    ok('학생 점수도 22점 만점', (await p.db('ac_results')).every(r => r.max === 22), await scores(p));
  },
  async '재채점 실패 뒤 문항 수를 다시 적기'() {
    const p = await open(R()); await p.edit(); await p.fill('#acx [name=n]', '25'); await p.fill('#acx [name=a]', K + '11111');
    await p.evaluate(() => { window.__fail = (op, t) => op === 'upsert' && t === 'ac_results'; }); await p.saveForm();
    const v = await p.inputValue('#acx [name=p]'); await p.fill('#acx [name=n]', '2'); await p.fill('#acx [name=n]', '25');
    ok('옛 배점으로 돌아가지 않음', (await p.inputValue('#acx [name=p]')) === v && !/배점 합계 125점/.test(await p.textContent('#acx')), await p.inputValue('#acx [name=p]'));
  },
  async '모두 저장 중에 고친 답'() {
    const p = await open(); await p.set('__slow', 250); for (let j = 0; j < 3; j++) await p.rows.nth(j).fill('1'.repeat(19)); // 다 적은 줄은 자동으로 저장되니 한 문항씩 덜 적어요
    await p.click('#acsaveall'); await p.waitForTimeout(400); await p.rows.nth(0).fill(K); await p.waitForTimeout(900);
    ok('고친 답이 남으면 화면을 넘기지 않음', (await p.rows.count()) === 5 && (await p.rows.nth(0).inputValue()) === K, await p.toasts());
    ok('모두 저장되었다고 하지 않음', !/모두 저장되었습니다/.test(await p.toasts()));
  },
  async '답을 많이 적기'() {
    const p = await open(); await p.rows.nth(0).fill('1' + K);
    ok('넘친 답 개수를 알림', /1개 더 입력/.test(await p.locator('.acgr').first().innerText()));
    await p.rows.nth(0).press('Enter'); await p.waitForTimeout(250);
    ok('한 문항 더 친 답은 잘라서 저장하지 않음', !(await p.db('ac_results')).length && /1개 많습니다/.test(await p.toasts()), await p.toasts());
    await p.rows.nth(1).fill(K); await p.rows.nth(2).fill(K.slice(0, 19)); await p.click('#acsaveall'); await p.waitForTimeout(400);
    ok('나머지 학생은 저장하고 누구를 뺐는지 알림', (await p.db('ac_results')).length === 2 && /나머지는 저장했습니다/.test(await p.toasts()), await p.toasts());
    await p.rows.nth(0).fill(K); await p.click('#acsaveall'); await p.waitForTimeout(400);
    ok('답이 모자란 학생을 저장 뒤에 알림', (await p.db('ac_results')).length === 3 && /19\/20/.test(await p.toasts()), await p.toasts());
  },
  async '화면이 닫혀도 저장하지 않은 답이 남음'() {
    const p = await open([res(0, K, 100)]), draft = () => p.evaluate(() => localStorage.getItem('md.acGradeDraft'));
    const away = async () => { for (const v of ['acdemo', 'academy']) { await p.evaluate(v => { location.hash = '#' + v; }, v); await p.waitForFunction(v => document.body.dataset.view === v, v); } await p.waitForSelector('[data-x=e1]'); };
    await p.rows.nth(1).fill(K.slice(0, 19)); await p.rows.nth(2).fill(K.slice(0, 7)); await away();
    ok('시험 목록에서 저장하지 않은 답을 알림', /저장하지 않은 답 2명/.test(await p.textContent('[data-x=e1]')), await p.textContent('[data-x=e1]'));
    await p.click('[data-x=e1]'); await p.waitForSelector('#acdraft:not([hidden])');
    ok('다시 열면 적던 답이 그대로', (await p.rows.nth(1).inputValue()) === K.slice(0, 19) && (await p.rows.nth(2).inputValue()) === K.slice(0, 7) && (await p.rows.nth(0).inputValue()) === K);
    await p.click('#acsaveall'); await p.waitForSelector('#acallone'); ok('저장하면 적어 둔 것이 비워짐', (await p.db('ac_results')).length === 3 && (await draft()) === '{}', await draft());
    await p.click('[data-xt=grade]'); await p.waitForSelector('.acgr input'); await p.rows.nth(3).fill(K.slice(0, 5)); await p.click('#acback'); await p.click('.dlg [data-a="1"]'); await p.waitForSelector('[data-x=e1]');
    ok('저장하지 않고 이동하면 되살아나지 않음', !/저장하지 않은 답/.test(await p.textContent('[data-x=e1]')) && (await draft()) === '{}', await draft());
  },
  async '다 적은 줄은 칸을 떠나면 저장'() {
    const p = await open(), state = j => p.locator('.acgr .acsc').nth(j).innerText(); await p.set('__slow', 300);
    await p.rows.nth(0).fill(K); await p.rows.nth(1).click(); ok('저장하는 동안 줄에 표시', /저장 중/.test(await state(0)), await state(0));
    await p.waitForTimeout(500); ok('Enter 없이 저장', (await scores(p)) === '100' && /저장됨/.test(await state(0)), await state(0));
    await p.rows.nth(1).fill(K.slice(0, 12)); await p.rows.nth(2).click(); await p.waitForTimeout(400); ok('덜 적은 줄은 저장하지 않음', (await scores(p)) === '100' && /12\/20[\s\S]*저장 전/.test(await state(1)), await state(1));
    await p.evaluate(() => { window.__fail = (op, t) => op === 'upsert' && t === 'ac_results'; }); await p.rows.nth(2).fill(K); await p.rows.nth(3).click(); await p.waitForTimeout(400);
    ok('실패한 줄에 다시 저장 단추', /저장 실패/.test(await state(2)), await state(2)); await p.set('__fail', null); await p.locator('[data-re]').click(); await p.waitForTimeout(500);
    ok('그 줄만 다시 저장', (await scores(p)) === '100,100' && /저장됨/.test(await state(2)) && /저장 전/.test(await state(1)), await scores(p));
    await p.rows.nth(1).fill(''); await p.rows.nth(4).fill(K); await p.click('[data-xt=report]'); await p.waitForSelector('#acallone'); ok('마지막 줄을 적고 바로 성적표를 눌러도 묻지 않고 반영', (await p.locator('.actable tbody tr').count()) === 3);
  },
  async '답을 지우고 저장'() {
    const p = await open(R()); await p.rows.nth(0).fill(''); await p.rows.nth(0).press('Enter'); await p.waitForSelector('.toast button'); ok('한 줄은 지우고 되돌리기를 보여 줌', (await p.db('ac_results')).length === 2);
    await p.waitForTimeout(450); await p.click('.toast button'); await p.waitForFunction(() => document.querySelector('#acdone').textContent.startsWith('3/'));
    ok('되돌리면 답과 점수가 돌아옴', (await p.rows.nth(0).inputValue()) === K && (await p.db('ac_results')).length === 3);
    await p.rows.nth(1).fill(''); await p.click('#acsaveall'); ok('모두 저장은 지우기 전에 물어봄', /1명\(나래솔\)/.test(await p.dlg()), await p.dlg());
    await p.click('.dlg [data-a="0"]'); ok('취소하면 그대로', (await p.db('ac_results')).length === 3);
  },
  async '개인 성적표 모두 인쇄와 답안지 고르기'() {
    const p = await open(R(), { answers: [...[...K].map(Number).slice(0, 19), 0] }); await p.click('[data-xt=report]'); await p.waitForSelector('#acallone');
    ok('정답이 없는 문항을 알림', /정답이 없는 문항: 20번/.test(await p.textContent('#app'))); await p.click('#acallone'); await p.waitForSelector('#acones');
    ok('채점한 학생마다 한 장', (await p.locator('#acones > .acone').count()) === 3 && /19\/19/.test(await p.textContent('#acones')));
    await p.click('#acback'); await p.click('[data-xt=print]'); await p.waitForSelector('#acwho'); await p.selectOption('#acwho', 'todo'); ok('채점 전 학생만', (await p.locator('.acsheet2').count()) === 2);
    await p.selectOption('#acwho', 's4'); ok('한 명만', (await p.locator('.acsheet2').count()) === 1 && /마루한/.test(await p.textContent('.acsheet2'))); await p.selectOption('#acwho', 'blank'); ok('이름 없는 여분', (await p.textContent('.acsheet2 .acname b')).trim() === '');
  },
};
try {
  for (const [name, job] of Object.entries(jobs)) { try { await job(); } catch (e) { ok(name, false, e.message.split('\n').slice(0, 4).join(' ')); } }
  assert.deepEqual(errs, []); assert.deepEqual(bad, []); console.log(`  (${pass})\nACEXAM OK`);
} finally { await browser.close(); srv.close(); }
