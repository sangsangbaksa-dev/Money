// 학원 기능 버그 모음 확인: 배점 나누기, 같은 날 시험 순서, 명단 읽기, 적던 명단 지키기, 오류 안내
// 가짜 계정 서버만 쓰고 바깥 요청은 모두 막아요. 실행: suneung-siljeon/ 에서 `node scripts/test-aclist.mjs`
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import * as D from '../public/js/domain/academy.js';
import { gradeBook } from '../public/js/domain/academy-book.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), b = await readFile(path.join(root, u === '/' ? 'index.html' : u)); r.writeHead(200, { 'Content-Type': TYPES[path.extname(u) || '.html'] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [];
let pass = 0; const ok = (name, v, more = '') => { assert.ok(v, name + ' ' + more); pass++; console.log(`  ok   ${name}`); };
const FAKE = `
const L = (k, d) => { try { return JSON.parse(localStorage.getItem('fake.' + k)) ?? d; } catch { return d; } }, W = (k, v) => localStorage.setItem('fake.' + k, JSON.stringify(v));
const user = { id: 'u1', email: 'won@b.kr', user_metadata: { kind: 'academy', name: '원장' } }, id = () => 'x' + Math.random().toString(36).slice(2, 9);
const q = t => { let op = 'select', body, fs = [], ord, one = 0, lim, conf, ret = false, rg; const ex = async () => { window.__calls = (window.__calls || 0) + 1; if (window.__down) throw new TypeError('Failed to fetch'); if (window.__fail === op + ':' + t) return { data: null, error: { message: 'Internal Server Error' } }; let d = L('t.' + t, []); const m = r => fs.every(f => f(r)); let out;
  if (op === 'insert') { const l = [].concat(body).map(x => ({ id: id(), created_at: new Date().toISOString(), ...x })); d.push(...l); W('t.' + t, d); out = l; }
  else if (op === 'upsert') { const ks = (conf || (t === 'user_data' ? 'key' : 'id')).split(','); out = []; for (const x of [].concat(body)) { const i = d.findIndex(r => ks.every(k => r[k] === x[k])); if (i < 0) { const n = { id: id(), ...x }; d.push(n); out.push(n); } else { d[i] = { ...d[i], ...x }; out.push(d[i]); } } W('t.' + t, d); }
  else if (op === 'update') { out = d.filter(m); out.forEach(r => Object.assign(r, body)); W('t.' + t, d); }
  else if (op === 'delete') { out = d.filter(m); W('t.' + t, d.filter(r => !m(r))); }
  else { out = d.filter(m); if (ord) out.sort((a, b) => (a[ord[0]] < b[ord[0]] ? -1 : 1) * (ord[1]?.ascending === false ? -1 : 1)); if (rg) out = out.slice(rg[0], rg[1] + 1); if (lim) out = out.slice(0, lim);
    if (t === 'ac_members') out = out.map(r => ({ ...r, org: L('t.ac_orgs', []).find(o => o.id === r.org_id) })); }
  if (one) return out[0] || one === 2 ? { data: out[0] || null, error: null } : { data: null, error: { message: 'no rows', code: 'PGRST116' } }; return { data: out, error: null }; };
  const o = { select: () => (ret = true, o), insert: b => (op = 'insert', body = b, o), update: b => (op = 'update', body = b, o), delete: () => (op = 'delete', o), upsert: (b, c) => (op = 'upsert', body = b, conf = c?.onConflict, o), eq: (k, v) => (fs.push(r => r[k] === v), o), in: (k, v) => (fs.push(r => v.includes(r[k])), o), gt: (k, v) => (fs.push(r => r[k] > v), o), gte: (k, v) => (fs.push(r => r[k] >= v), o), is: () => o, not: () => o, order: (k, c) => (ord = ord || [k, c], o), limit: n => (lim = n, o), range: (a, b) => (rg = [a, b], o), single: () => (one = 1, o), maybeSingle: () => (one = 2, o), then: (a, b) => ex().then(a, b) }; return { select: o.select, insert: o.insert, update: o.update, delete: o.delete, upsert: o.upsert }; };
export const createClient = () => ({ from: q, rpc: async (n, a) => { if (window.__down) return { data: null, error: { message: 'TypeError: Failed to fetch' } }; if (window.__rpc) return { data: null, error: { message: window.__rpc } }; if (n === 'ac_create_org') { const o = id(); W('t.ac_orgs', [{ id: o, name: a.p_name, plan: 'free' }]); W('t.ac_members', [{ id: id(), org_id: o, user_id: 'u1', role: 'owner', name: a.p_my_name, created_at: '1' }]); return { data: o, error: null }; } console.log('RPC ' + n); return { data: null, error: null }; }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  auth: { onAuthStateChange: () => ({}), getSession: async () => ({ data: { session: { user, access_token: 'x' } } }), signOut: async () => ({}) } });`;

const tenth = v => Math.round(v * 10) / 10, sum = a => tenth(a.reduce((x, y) => x + y, 0));
try {
  // ── 순수 함수 ──
  const bad = [];
  for (let n = 1; n <= 100; n++) { const p = D.parsePoints('', n).points; if (p.length !== n || p.some(v => !(v > 0) || tenth(v) !== v) || sum(p) !== 100) bad.push(n); }
  ok('1~100문항 배점이 모두 0보다 크고 합이 100', !bad.length, bad.join());
  for (const n of [20, 25, 50, 100]) assert.deepEqual(D.parsePoints('', n).points, Array(n).fill(100 / n));
  ok('딱 나눠지는 문항 수는 예전 그대로', true);

  // 음수 배점으로 저장된 80문항 시험: 1번만 틀린 학생과 다 맞힌 학생
  const n = 80, oldP = Array(n).fill(1.3); oldP[79] = -2.7;
  const key = Array(n).fill(1), X = { id: 'e', title: '옛 시험', exam_date: '2026-12-01', n, answers: key, points: oldP };
  const R = { e: { a: { answers: key.map((v, i) => (i === 79 ? 2 : v)), score: 102.7, max: 100, wrong: [80] }, b: { answers: key, score: 100, max: 100, wrong: [] } } };
  const st = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }], S = D.classStats(X, st, R.e);
  ok('옛 음수 배점 시험도 다 맞힌 학생이 1등', S.got[0].s.id === 'b' && S.hi === 100 && S.got[1].r.score < 100 && S.max === 100, JSON.stringify([S.hi, S.got[1].r.score, S.max]));
  ok('누적 성적표도 100점을 넘지 않음', gradeBook(st, [X], R).rows.every(r => r.avg <= 100));
  ok('학부모 리포트도 100점을 넘지 않음', D.parentReport(st[0], [X], R).tries[0].pct < 100);

  // 같은 날 시험 둘
  const mk = (id, title) => ({ id, title, exam_date: '2026-12-10', n: 10, answers: Array(10).fill(1), points: Array(10).fill(10) }), two = [mk('p', '1차'), mk('q', '2차')];
  const res = s => ({ a: { answers: Array.from({ length: 10 }, (_, i) => (i < s / 10 ? 1 : 2)), score: s, max: 100, wrong: [] } }), RR = { p: res(90), q: res(50) };
  const seen = xs => { const r = D.parentReport(st[0], xs, RR); return [r.tries.map(t => t.x.title).join(), r.trend, D.consultWhy(r), gradeBook(st, xs, RR).rows[0].change].join('|'); };
  ok('같은 날 시험은 서버 순서를 뒤집어도 결과가 같음', seen(two) === seen([...two].reverse()), seen(two) + ' / ' + seen([...two].reverse()));
  ok('성적표와 리포트가 같은 순서', seen([...two].reverse()).startsWith('1차,2차|down|') && seen(two).endsWith('|-40'), seen([...two].reverse()));

  // 명단 읽기
  const one = l => Object.values(D.parseRoster(l)[0]).join('/');
  for (const [l, want] of [['김민준 중2 010-1234-5678', '김민준/중2/010-1234-5678'], ['이서연 010 2222 3333', '이서연//010-2222-3333'], ['박하나 고1', '박하나/고1/'], ['최가람 2학년', '최가람/2학년/'], ['정다운 초6 01012345678', '정다운/초6/010-1234-5678'],
    ['John Smith', 'John Smith//'], ['김 민준', '김 민준//'], ['김민준A', '김민준A//']]) assert.equal(one(l), want, l);
  ok('띄어쓰기로 나눈 줄에서 학년·전화번호를 떼어 냄', true);
  assert.deepEqual(D.parseRoster('2학년 A반 명단\n이름\t학년\t연락처\n박하나\t중2').map(s => s.name), ['박하나']);
  assert.deepEqual(D.parseRoster('중2 명단\n\n이름 학년 연락처\n박하나 중2').map(s => s.name), ['박하나']);
  ok('제목 줄과 머리글 줄은 버림', D.parseRoster('김민준\n이름').length === 2);

  // ── 화면 ──
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => (/esm\.sh/.test(r.request().url()) ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }) : r.abort()));
  await ctx.route(/\/js\/config\.js$/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/(SUPABASE_URL:\s*)'[^']*'/, "$1'https://fake.supabase.co'").replace(/(SUPABASE_ANON_KEY:\s*)'[^']*'/, "$1'k'") }); });
  await ctx.addInitScript(() => { localStorage.setItem('md.seenWelcome', 'true'); localStorage.setItem('sb-fake-auth-token', JSON.stringify({ user: { id: 'u1', email: 'won@b.kr', user_metadata: { kind: 'academy' } }, access_token: 'x' })); });
  const p = await ctx.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => errs.push(e.message));
  const set = (k, v) => p.evaluate(([k, v]) => { window[k] = v; }, [k, v]);
  const toast = re => p.waitForFunction(s => [...document.querySelectorAll('.toast')].some(t => new RegExp(s).test(t.textContent)), re.source).then(() => true, () => false);
  const shown = re => p.evaluate(s => [...document.querySelectorAll('.toast')].some(t => new RegExp(s).test(t.textContent)), re.source);
  const clear = () => p.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await p.goto(base + '#academy'); await p.waitForSelector('#acjoin');
  await set('__down', true); await p.fill('#acjoin [name=c]', 'ABCD2345'); await p.click('#acjoin button'); ok('초대 코드: 연결 문제는 한국어로', await toast(/인터넷 연결/) && !await shown(/[Ff]etch/));
  await set('__down', false); await clear(); await set('__rpc', 'too many academies'); await p.fill('#acnew [name=n]', '가상학원'); await p.click('#acnew button'); ok('학원 개수 제한 안내', await toast(/3개까지/));
  await clear(); await set('__rpc', 'Internal Server Error'); await p.click('#acnew button'); ok('서버 오류 안내', await toast(/서버에 문제/) && !await shown(/인터넷 연결/));
  await set('__rpc', ''); await p.click('#acnew button'); await p.waitForSelector('#acnewc');
  await clear(); await p.fill('#acnewc [name=n]', '중2 A반'); await set('__fail', 'insert:ac_classes'); await p.click('#acnewc button'); await toast(/저장하지 못했습니다/); await p.waitForTimeout(200);
  ok('반 만들기에 실패해도 적은 이름이 남음', await p.inputValue('#acnewc [name=n]') === '중2 A반' && await p.isEnabled('#acnewc button'));
  await set('__fail', ''); await p.click('#acnewc button'); await p.waitForSelector('#acpaste');
  await p.fill('#acpaste', '강하늘\t중2'); await p.click('#acadd'); await p.waitForSelector('[data-ed]');
  ok('등록한 뒤에는 칸이 비어 있음', await p.inputValue('#acpaste') === '');
  await p.fill('#acpaste', '12345 67\n' + '가'.repeat(25)); ok('이상한 이름은 미리 알림', /숫자가 많거나 너무 긴 이름/.test(await p.textContent('#acprev')), await p.textContent('#acprev'));
  const text = '나래솔\t중2\n도하람\t중2'; await p.fill('#acpaste', text);
  await p.click('[data-ed]'); await p.click('[data-cx]'); await p.waitForSelector('[data-ed]'); await p.waitForSelector('#acpaste');
  ok('수정 취소 뒤에도 적던 명단이 남음', await p.inputValue('#acpaste') === text);
  for (const sel of ['[data-tab=exams]', '#acback']) {
    await p.click(sel); const asked = await p.waitForSelector('.dlg [data-a="0"]', { timeout: 1500 }).then(() => true, () => false); ok(`${sel}: 저장 안 한 명단이 있으면 물어봄`, asked && /명단/.test(await p.textContent('.dlg')));
    await p.click('.dlg [data-a="0"]'); ok('취소하면 그대로', await p.inputValue('#acpaste') === text);
  }
  await p.click('[data-tab=exams]'); await p.click('.dlg [data-a="1"]'); await p.waitForSelector('#acnewx'); await p.click('[data-tab=roster]'); await p.waitForSelector('#acpaste');
  ok('버리고 이동하면 비워짐', await p.inputValue('#acpaste') === '');
  const roster = () => p.evaluate(() => JSON.parse(localStorage.getItem('fake.t.ac_roster')));
  const change = patch => p.evaluate(patch => {
    const rows = JSON.parse(localStorage.getItem('fake.t.ac_roster'));
    Object.assign(rows[0], patch);
    localStorage.setItem('fake.t.ac_roster', JSON.stringify(rows));
  }, patch);
  const original = (await roster())[0];
  await p.click('[data-ed]');
  await p.fill('[data-edf] [name=n]', '새학생');
  await p.click('[data-edf] .pri');
  await p.waitForSelector('.dlg [data-a="0"]:focus');
  ok('이름을 바꾸면 이전 성적 연결을 알리고 취소가 기본', /이전 시험 답안과 성적/.test(await p.textContent('.dlg')));
  await p.keyboard.press('Enter');
  await p.waitForSelector('[data-edf] .pri:enabled');
  assert.deepEqual(await roster(), [original]);
  ok('취소하면 원래 학생이 유지되고 적던 이름은 남음', await p.inputValue('[data-edf] [name=n]') === '새학생');
  await p.fill('[data-edf] [name=n]', '강하늘빛');
  await p.click('[data-edf] .pri');
  await p.click('.dlg [data-a="1"]');
  await p.waitForSelector('[data-ed]');
  assert.deepEqual(await roster(), [{ ...original, name: '강하늘빛' }]);
  await p.click('[data-ed]');
  await p.fill('[data-edf] [name=g]', '중3');
  await p.fill('[data-edf] [name=p]', '010-0000-1234');
  await p.click('[data-edf] .pri');
  await p.waitForSelector('.dlg [data-a="0"]:focus');
  await change({ grade: '고1' });
  await p.click('.dlg [data-a="1"]');
  ok('다른 창에서 바꾼 학년과 연락처를 낡은 양식으로 덮어쓰지 않음', await toast(/학생 정보가 바뀌었습니다/));
  assert.deepEqual(await roster(), [{ ...original, name: '강하늘빛', grade: '고1' }]);
  await p.click('[data-cx]');
  await p.waitForSelector('[data-ed]');
  await p.fill('#acpaste', '강하늘빛\t중2\t010-0000-7777');
  ok('같은 이름이라도 학년이 다르면 빈 연락처 채우기 제외', await p.isHidden('#acfilltel'));
  await p.fill('#acpaste', '강하늘빛\t고1\t010-0000-7777');
  await p.waitForSelector('#acfilltel');
  await change({ parent_contact: '010-0000-2345' });
  await p.click('#acfilltel');
  await p.waitForSelector('#acfilltel', { state: 'hidden' });
  await p.waitForSelector('[data-ed]');
  ok('다른 창에서 채운 연락처를 보존', (await roster())[0].parent_contact === '010-0000-2345');
  await change({ parent_contact: '' });
  await p.click('[data-tab=roster]');
  await p.click('#acfilltel');
  await p.waitForSelector('#acfilltel', { state: 'hidden' });
  await p.waitForSelector('[data-ed]');
  ok('기존 학생의 빈 연락처만 채움', (await roster())[0].parent_contact === '010-0000-7777');
  assert.deepEqual(errs, []); console.log(`ACLIST OK`);
} finally { await browser.close(); srv.close(); }
