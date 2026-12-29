// 학원용 화면 흐름 테스트: 학원·반·명단·시험 만들기 → 채점 → 성적표, 인터넷이 끊겼을 때 입력한 답 지키기
// 가짜 계정 서버만 쓰고 바깥 요청은 모두 막아요. 실행: suneung-siljeon/ 에서 `node scripts/test-acflow.mjs`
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
const user = { id: 'u1', email: 'won@b.kr', user_metadata: { kind: 'academy', name: '원장' } }, id = () => 'x' + Math.random().toString(36).slice(2, 9);
const q = t => { let op = 'select', body, fs = [], ord, one = 0, lim, conf, ret = false, rg; const ex = async () => {
  if (t === 'ac_results' && window.holdResults) await window.holdResults();
  if (t === 'ac_invites' && op === 'insert') {
    if (window.holdInvite) await window.holdInvite();
    body.expires_at = new Date(Date.now() + 3600000).toISOString();
  }
  window.__calls = (window.__calls || 0) + 1; if (window.__down) throw new TypeError('Failed to fetch'); let d = L('t.' + t, []); const m = r => fs.every(f => f(r)); let out;
  if (op === 'insert') { const l = [].concat(body).map(x => ({ id: id(), created_at: new Date().toISOString(), ...x })); d.push(...l); W('t.' + t, d); out = l; }
  else if (op === 'upsert') { const ks = (conf || (t === 'user_data' ? 'key' : 'id')).split(','); out = []; for (const x of [].concat(body)) { const i = d.findIndex(r => ks.every(k => r[k] === x[k])); if (i < 0) { const n = { id: id(), ...x }; d.push(n); out.push(n); } else { d[i] = { ...d[i], ...x }; out.push(d[i]); } } W('t.' + t, d); }
  else if (op === 'update') { out = d.filter(m); out.forEach(r => Object.assign(r, body)); W('t.' + t, d); }
  else if (op === 'delete') { out = d.filter(m); W('t.' + t, d.filter(r => !m(r))); }
  else { out = d.filter(m); if (ord) out.sort((a, b) => (a[ord[0]] < b[ord[0]] ? -1 : 1) * (ord[1]?.ascending === false ? -1 : 1)); if (rg) out = out.slice(rg[0], rg[1] + 1); if (lim) out = out.slice(0, lim);
    if (t === 'ac_members') out = out.map(r => ({ ...r, org: L('t.ac_orgs', []).find(o => o.id === r.org_id) })); }
  if (one) return out[0] || one === 2 ? { data: out[0] || null, error: null } : { data: null, error: { message: 'no rows', code: 'PGRST116' } }; return { data: out, error: null }; };
  const o = { select: () => (ret = true, o), insert: b => (op = 'insert', body = b, o), update: b => (op = 'update', body = b, o), delete: () => (op = 'delete', o), upsert: (b, c) => (op = 'upsert', body = b, conf = c?.onConflict, o), eq: (k, v) => (fs.push(r => r[k] === v), o), in: (k, v) => (fs.push(r => v.includes(r[k])), o), gt: (k, v) => (fs.push(r => r[k] > v), o), gte: (k, v) => (fs.push(r => r[k] >= v), o), is: () => o, not: () => o, order: (k, c) => (ord = ord || [k, c], o), limit: n => (lim = n, o), range: (a, b) => (rg = [a, b], o), single: () => (one = 1, o), maybeSingle: () => (one = 2, o), then: (a, b) => ex().then(a, b) }; return { select: o.select, insert: o.insert, update: o.update, delete: o.delete, upsert: o.upsert }; };
export const createClient = () => ({ from: q, rpc: async (n, a) => { if (n === 'ac_create_org') { const o = id(); W('t.ac_orgs', [{ id: o, name: a.p_name, plan: 'free' }]); W('t.ac_members', [{ id: id(), org_id: o, user_id: 'u1', role: 'owner', name: a.p_my_name, created_at: '1' }]); return { data: o, error: null }; } console.log('RPC ' + n); return { data: null, error: null }; }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  auth: { onAuthStateChange: () => ({}), getSession: async () => ({ data: { session: { user, access_token: 'x' } } }), signOut: async () => ({}) } });`;

try {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => (/esm\.sh/.test(r.request().url()) ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }) : r.abort()));
  await ctx.route(/\/js\/config\.js$/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/(SUPABASE_URL:\s*)'[^']*'/, "$1'https://fake.supabase.co'").replace(/(SUPABASE_ANON_KEY:\s*)'[^']*'/, "$1'k'") }); });
  await ctx.addInitScript(() => { localStorage.setItem('md.seenWelcome', 'true'); localStorage.setItem('sb-fake-auth-token', JSON.stringify({ user: { id: 'u1', email: 'won@b.kr', user_metadata: { kind: 'academy' } }, access_token: 'x' })); });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message));
  const text = () => p.evaluate(() => document.querySelector('#app').innerText.replace(/\s+/g, ' ')), has = t => p.waitForFunction(t => document.querySelector('#app').innerText.replace(/\s+/g, ' ').includes(t), t);
  const down = v => p.evaluate(v => { window.__down = v; }, v), saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('fake.t.ac_results') || '[]').map(r => r.score));
  await p.goto(base + '#academy'); await p.fill('#acnew [name=n]', '가상학원'); await p.fill('#acnew [name=m]', '김원장'); await p.click('#acnew button');
  await p.fill('#acnewc [name=n]', '작성 중인 반');
  await p.fill('#acnewc [name=g]', '중2');
  await p.evaluate(() => {
    window.inviteCopies = 0;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async () => { window.inviteCopies++; throw Error('blocked'); }
    } });
    const button = document.querySelector('#acinv');
    button.click(); button.click();
  });
  await p.waitForSelector('#acinvites .accode');
  await p.waitForSelector('#acinv:enabled');
  ok('초대 코드 복사가 거부되면 성공 안내 없이 한 번만 만들고 반 입력 유지', await p.evaluate(() => {
    const hint = [...document.querySelectorAll('.toast')].map(t => t.textContent).join('');
    const codes = document.querySelectorAll('#acinvites .accode b');
    return codes.length === 1 && window.inviteCopies === 1 && hint.includes('직접 복사') &&
      !hint.includes('복사했습니다') && !hint.includes(codes[0].textContent) &&
      document.querySelector('#acnewc [name=n]').value === '작성 중인 반' && document.querySelector('#acnewc [name=g]').value === '중2';
  }));
  await p.evaluate(() => {
    window.holdInvite = () => new Promise(resolve => { window.holdInvite = null; window.finishInvite = resolve; });
  });
  await p.click('#acinv');
  await p.waitForFunction(() => !!window.finishInvite);
  await p.click('#acswitch');
  await p.waitForSelector('[data-org]');
  await p.evaluate(() => { window.finishInvite(); return new Promise(done => setTimeout(done, 0)); });
  ok('학원 전환 뒤 도착한 초대 응답은 복사하지 않고 학원 목록 유지', await p.evaluate(() =>
    window.inviteCopies === 1 && !!document.querySelector('[data-org]') && !document.querySelector('#acinvites')));
  await p.click('[data-org]');
  await p.locator('#acnewc input').first().fill('중2 A반'); await p.locator('#acnewc button').first().click();
  await p.fill('#acpaste', '강하늘\t중2\t010-0000-0001\n나래솔\t중2\n도하람\t중2'); await p.click('#acadd'); await has('학생 3명'); ok('학원·반·명단 만들기', true);
  await p.click('[data-tab=exams]'); await p.click('#acnewx');
  for (const [k, v] of [['t', '단원평가'], ['n', '10'], ['a', '13524 21354'], ['tg', '이차함수: 1-4\n확률: 10']]) await p.fill(`#acx [name=${k}]`, v);
  await p.click('#acback'); await p.waitForSelector('.dlg [data-a="0"]'); ok('시험 만들기를 적다가 나가도 물어봄', /입력한 시험 내용을/.test(await p.textContent('.dlg'))); await p.click('.dlg [data-a="0"]');
  await p.locator('#acx button').last().click(); await p.waitForSelector('.acgr input'); const ins = p.locator('.acgr input');
  for (const [i, v] of ['1352421354', '1352421355', '13524'].entries()) await ins.nth(i).fill(v);
  await down(true); await p.click('#acsaveall'); await p.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /인터넷 연결/.test(t.textContent))); ok('끊겼을 때 쉬운 말로 알림', true);
  await p.click('#acback'); await p.waitForSelector('.dlg [data-a="0"]'); ok('다 적은 줄은 칸을 떠날 때 저장됐고, 덜 적은 줄이 남아 있으면 나가기 전에 물어봄', /답안 1개를/.test(await p.textContent('.dlg')));
  await p.click('.dlg [data-a="0"]'); ok('취소하면 입력한 답이 그대로', (await ins.nth(1).inputValue()) === '1352421355');
  await down(false); await p.click('#acsaveall'); await has('채점 3명'); assert.deepEqual((await saved()).sort((a, b) => a - b), [50, 90, 100]); ok('다시 저장하면 점수가 맞음', true);
  ok('저장 후 화면 맨 위에서 반 요약 확인', await p.evaluate(() => scrollY === 0 && document.activeElement.tagName === 'H1'));
  await p.locator('#acjump').press('Enter');
  ok('학생별 성적표로 이동', await p.evaluate(() => document.activeElement.id === 'acstudents' && document.querySelector('[data-one]').getBoundingClientRect().top < innerHeight));
  await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: {
    writeText: async text => { if (window.denyCopy) throw Error('blocked'); window.copyMatches = text === document.querySelector('#acresulttext').value; }
  } }));
  const first = p.locator('[data-one]').first(), student = await first.innerText();
  await first.press('Enter');
  await p.waitForSelector('#acresulttext');
  const preview = await p.inputValue('#acresulttext');
  ok('개인정보 없는 점수 미리보기, 자동 복사 없음', !preview.includes(student) && !preview.includes('단원평가') && !preview.includes('가상학원') &&
    !/\d{3}[- ]?\d{3,4}[- ]?\d{4}/.test(preview) && preview.includes('점수 100점') && preview.includes('반 평균 80점') &&
    await p.evaluate(() => !window.copyMatches && scrollY === 0 && !document.querySelector('#acones #acresulttext')));
  await p.click('#acresultcopy');
  ok('명시적으로 복사한 내용이 미리보기와 같음', await p.evaluate(() => window.copyMatches));
  await p.evaluate(() => { window.denyCopy = true; });
  await p.click('#acresultcopy');
  ok('복사가 막히면 직접 복사할 글 선택', await p.evaluate(() => {
    const box = document.activeElement;
    return box.id === 'acresulttext' && box.selectionStart === 0 && box.selectionEnd === box.value.length;
  }));
  await p.evaluate(() => {
    window.previousBox = document.querySelector('#acresulttext');
    navigator.clipboard.writeText = () => new Promise((_, reject) => { window.rejectCopy = reject; });
  });
  await p.click('#acresultcopy');
  await p.click('#acback');
  await p.waitForSelector('[data-one]');
  ok('학생별 성적표로 복귀할 때 초점 유지', await first.evaluate(el => document.activeElement === el));
  await p.locator('[data-one]').last().click();
  await p.waitForSelector('#acresulttext');
  await p.evaluate(() => { window.rejectCopy(new Error('blocked')); });
  ok('다음 학생을 열면 이전 안내문을 지우고 늦은 복사 거부로 초점을 빼앗지 않음', await p.evaluate(() =>
    window.previousBox.value === '' && document.activeElement.tagName === 'H1' && document.querySelector('#acresulttext').value.includes('점수 50점')));
  await p.click('#acback');
  await p.waitForSelector('[data-one]');
  await p.click('#acback'); await p.click('[data-tab=book]'); await has('누적 성적표 시험 1개'); ok('저장한 뒤에는 묻지 않고 나가고, 누적 성적표에 반영', /반 평균 80/.test(await text()), await text());
  // 인쇄가 막힌 브라우저와 비동기 인쇄에서 일반 화면 복구 및 한 번씩 인쇄되는지 검증합니다.
  const checkPrint = async (sel, label) => {
    await p.evaluate(() => { window.__printOriginal = window.print; window.print = () => { throw Error('fixture print blocked'); }; });
    await p.click(sel); await p.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /인쇄가 막혀/.test(t.textContent)) && !document.body.classList.contains('acprinting'));
    assert.equal(await p.locator('.acpr').count(), 0);
    await p.evaluate(() => { window.__prints = 0; window.print = () => window.__prints++; });
    await p.click(sel); await p.waitForFunction(() => window.__prints === 1);
    await p.click(sel); await p.waitForTimeout(120);
    assert.deepEqual(await p.evaluate(() => [window.__prints, document.body.classList.contains('acprinting'), document.querySelectorAll('.acpr').length]), [1,true,1]);
    await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    assert.equal(await p.locator('.acpr').count(),0);
    await p.click(sel); await p.waitForFunction(() => window.__prints === 2);
    await p.evaluate(() => { window.dispatchEvent(new Event('afterprint')); window.print=window.__printOriginal; });
    ok(label+' 인쇄 오류 복구 및 미리보기 중복 방지',true);
  };
  await checkPrint('#acbkpr','누적 성적표');
  await p.click('[data-tab=parent]');await p.waitForSelector('[data-pr]');await p.locator('[data-pr]').first().click();
  await checkPrint('#acprp','학부모 리포트');
  await p.click('#acback');await p.waitForSelector('[data-tab=exams]');
  // 사진 채점: 읽은 답안지 줄이 화면에 있는 상태만 흉내 내요(사진 인식은 test-academy가 봐요)
  await p.click('[data-tab=exams]'); await p.locator('.acrow, [data-x]').first().click(); await p.click('[data-xt=print]');await p.waitForSelector('#acdoprint');await checkPrint('#acdoprint','학생별 OMR');await p.click('[data-xt=scan]'); await p.waitForSelector('#acscanf', { state: 'attached' });
  await p.evaluate(() => { document.querySelector('#acscanl').innerHTML = '<div class="acscan" data-k="0"></div>'; }); await p.click('#acback'); await p.waitForSelector('.dlg [data-a="1"]'); ok('사진으로 읽은 답안지를 저장하지 않고 나가도 물어봄', /답안 1개를/.test(await p.textContent('.dlg'))); await p.click('.dlg [data-a="1"]'); await has('학생 명단');
  const row = await p.evaluate(() => [document.querySelector('.acrow b').getBoundingClientRect().height, document.querySelector('.acrow span').textContent]); ok('폰에서 시험 이름이 세로로 쪼개지지 않고 설명이 점으로 시작하지 않음', row[0] < 40 && !/^\s*·/.test(row[1]), row.join());
  await p.locator('[data-x]').first().click();
  await p.click('[data-xt=report]');
  await p.locator('[data-one]').first().click();
  await p.waitForSelector('#acresulttext');
  await p.evaluate(() => {
    window.holdResults = () => new Promise(resolve => { window.holdResults = null; window.finishResults = resolve; });
  });
  await p.click('#acback');
  await p.waitForFunction(() => !!window.finishResults);
  await p.evaluate(() => { location.hash = 'account'; });
  await p.waitForSelector('body[data-view=account]');
  await p.evaluate(() => { location.hash = 'academy'; });
  await p.waitForSelector('[data-tab=exams]');
  await p.evaluate(() => { window.finishResults(); return new Promise(done => setTimeout(done, 0)); });
  ok('기존 성적표가 늦게 도착해도 돌아온 반 화면과 초점 유지', await p.evaluate(() =>
    !!document.querySelector('[data-tab=exams]') && !document.querySelector('[data-one]') && !document.activeElement.matches('[data-one]')));
  await down(true); await p.click('[data-tab=exams]'); await p.click('[data-tab=book]'); await has('불러오지 못했습니다'); ok('불러오기 실패에 영어 오류가 섞이지 않음', !/fetch/i.test(await text()), await text());
  assert.deepEqual(errs, []); console.log(`ACFLOW OK (${pass})`);
} finally { await browser.close(); srv.close(); }
