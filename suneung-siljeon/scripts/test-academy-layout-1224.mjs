// 학원 화면 디자인 점검: node scripts/test-academy-layout-1224.mjs [스크린샷 폴더]
// 예시 반(학생 8명·시험 3개)을 가짜 계정 서버에 넣고, 반·시험 화면의 모든 탭을 360/768/1280 × 밝은/어두운 모드로 열어
// 가로 넘침·화면 밖 요소·어두운 모드에 남은 흰 바탕·답안지 미리보기 잘림을 봐요. 인쇄물(학원 인쇄물, 개인정보 처리방침·이용약관)은 A4 쪽 수와 종이 바탕(흰색)·글자색을 봐요.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFile, mkdir } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../public', import.meta.url)), shots = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const srv = createServer(async (q, r) => { try { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.resolve(root, '.' + (u === '/' ? '/index.html' : u)); if (!f.startsWith(root + path.sep)) throw Error(); const b = await readFile(f); r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
if (shots) await mkdir(shots, { recursive: true });
const base = `http://127.0.0.1:${srv.address().port}/`, browser = await chromium.launch(), errs = [], fails = [];
let n = 0; const ok = (name, v, more = '') => { n++; if (v) console.log('  ok  ', name); else { console.log('  FAIL', name, more); fails.push(name + ' ' + more); } };
// 가짜 계정 서버(읽기·쓰기만 흉내, 바깥 요청 없음)
const FAKE = `
const L = (k, d) => { try { return JSON.parse(localStorage.getItem('fake.' + k)) ?? d; } catch { return d; } };
const user = { id: 'u1', email: 'won@b.kr', user_metadata: { kind: 'academy', name: '원장' } };
const q = t => { let fs = [], ord, one = 0; const ex = async () => { let out = L('t.' + t, []).filter(r => fs.every(f => f(r)));
  if (ord) out.sort((a, b) => (a[ord[0]] < b[ord[0]] ? -1 : 1) * (ord[1]?.ascending === false ? -1 : 1));
  if (t === 'ac_members') out = out.map(r => ({ ...r, org: L('t.ac_orgs', []).find(o => o.id === r.org_id) }));
  return one ? { data: out[0] || null, error: null } : { data: out, error: null }; };
  // 모르는 메서드(neq·or 등)는 그냥 이어 붙여요
  const F = { eq: (k, v) => fs.push(r => r[k] === v), in: (k, v) => fs.push(r => v.includes(r[k])), order: (k, c) => { ord = ord || [k, c]; }, single: () => { one = 1; }, maybeSingle: () => { one = 2; } };
  const o = new Proxy({}, { get: (_, k) => k === 'then' ? (a, b) => ex().then(a, b) : (...a) => { F[k]?.(...a); return o; } });
  return new Proxy({}, { get: (_, k) => (k === 'then' ? undefined : o[k]) }); }; // from()은 기다릴 수 없는 값이라 then이 없어요
export const createClient = () => ({ from: q, rpc: async () => ({ data: null, error: null }), channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  auth: { onAuthStateChange: f => { Promise.resolve().then(() => f('INITIAL_SESSION', { user, access_token: 'x' })); return {}; }, getSession: async () => ({ data: { session: { user, access_token: 'x' } } }), signOut: async () => ({}) } });`;
// 글꼴 CDN이 막힌 곳에선 Pretendard 대신 설치된 한글 글꼴로 그려요(숫자가 네모로 나오는 것 방지)
const FONT = '@font-face{font-family:"Pretendard Variable";font-weight:100 550;src:local("NotoSansCJKkr-Regular"),local("Noto Sans CJK KR")}@font-face{font-family:"Pretendard Variable";font-weight:551 900;src:local("NotoSansCJKkr-Bold"),local("Noto Sans CJK KR Bold")}';
const RT = '1. 확률 문제\n① 1 ② 2 ③ 3 ④ 4 ⑤ 5\n\n2. 확률 문제\n① 1 ② 2 ③ 3 ④ 4 ⑤ 5\n---\n정답 1 2';
async function open(o) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce', ...o });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => { const u = r.request().url(); if (/pretendard/.test(u)) return r.fulfill({ contentType: 'text/css', body: FONT }); if (/esm\.sh/.test(u)) return r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }); return r.abort(); });
  await ctx.route(/\/js\/config\.js$/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/(SUPABASE_URL:\s*)'[^']*'/, "$1'https://fake.supabase.co'").replace(/(SUPABASE_ANON_KEY:\s*)'[^']*'/, "$1'k'") }); });
  await ctx.route(/\/api\/ai/, r => r.request().method()==='HEAD'
    ? r.fulfill({status:204,headers:{'x-md-ai':'academy'}})
    : r.fulfill({contentType:'application/json',body:JSON.stringify({text:RT})}));
  await ctx.addInitScript(() => { window.print = () => {}; });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errs.push(e.message));
  // 예시 반 자료(domain/academy-demo.js)를 가짜 서버 표에 넣어요
  await p.goto(base + 'academy.html', { waitUntil: 'domcontentloaded' });
  await p.evaluate(async () => {
    const d = (await import('/js/domain/academy-demo.js')).demoClass(), S = (k, v) => localStorage.setItem(k, JSON.stringify(v)), res = [];
    for (const [xid, m] of Object.entries(d.data.results)) for (const r of Object.values(m)) res.push({ ...r, org_id: 'o1', exam_id: xid });
    S('fake.t.ac_orgs', [{ id: 'o1', name: '가상학원', plan: 'free' }]); S('fake.t.ac_members', [{ org_id: 'o1', user_id: 'u1', role: 'owner', name: '김원장', created_at: '1' }]);
    S('fake.t.ac_classes', [{ id: 'c1', org_id: 'o1', name: '중2 A반', grade: '중2', teacher_id: 'u1', created_at: '1' }]);
    S('fake.t.ac_roster', d.roster.map(s => ({ ...s, org_id: 'o1', class_id: 'c1', parent_contact: '010-1234-5678' })));
    S('fake.t.ac_exams', d.data.exams.map(x => ({ ...x, org_id: 'o1', class_id: 'c1' }))); S('fake.t.ac_results', res);
    localStorage.setItem('md.seenWelcome', 'true'); localStorage.setItem('md.acOrg', '"o1"');
    localStorage.setItem('sb-fake-auth-token', JSON.stringify({ user: { id: 'u1', email: 'won@b.kr', user_metadata: { kind: 'academy' } }, access_token: 'x' }));
  });
  await p.goto(base + '#academy'); await p.click('[data-cls=c1]'); await p.waitForSelector('[data-tab=exams]');
  return { ctx, p };
}
const wait = p => p.waitForTimeout(250);
const audit = (p, dark) => p.evaluate(dark => {
  const iw = innerWidth, name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].join('.') : '');
  const ink = (() => { const t = document.createElement('i'); t.style.background = 'var(--ink)'; document.body.append(t); const c = getComputedStyle(t).backgroundColor; t.remove(); return c; })(); // 고른 탭은 일부러 글자색 바탕
  const inScroller = el => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) return true; return false; };
  const res = { over: document.documentElement.scrollWidth - iw, out: [], white: [] };
  for (const el of document.querySelectorAll('#app *')) {
    const b = el.getBoundingClientRect(), cs = getComputedStyle(el); if (b.width * b.height <= 4 || cs.visibility === 'hidden') continue;
    if ((b.right > iw + 1 || b.left < -1) && !inScroller(el) && cs.position !== 'fixed') res.out.push(name(el));
    // 답안지(.acsheet2)는 종이라 흰 바탕이 맞아요
    if (dark && b.width * b.height > 2500 && !el.closest('.acsheet2,[aria-hidden=true],img,svg,canvas') && cs.backgroundColor !== ink) { const m = cs.backgroundColor.match(/[\d.]+/g)?.map(Number); if (m && (m[3] ?? 1) > .6 && m.slice(0, 3).every(v => v > 225)) res.white.push(name(el)); }
  }
  res.out = res.out.slice(0, 3); res.white = res.white.slice(0, 3); return res;
}, dark);
const STEPS = [['roster', p => p.click('[data-tab=roster]')], ['exams', p => p.click('[data-tab=exams]')], ['parent', p => p.click('[data-tab=parent]')], ['book', p => p.click('[data-tab=book]')],
  ['grade', async p => { await p.click('[data-tab=exams]'); await p.locator('[data-x]').first().click(); await p.waitForSelector('.acgr input'); await p.click('.acpaste summary'); }],
  ...['scan', 'report', 'type', 'print'].map(t => [t, p => p.click(`[data-xt=${t}]`)]), ['edit', p => p.click('#acedit')]];
try {
  // 1) 반·시험 화면 × 폭 × 테마
  const combos = [360, 768, 1280].flatMap(w => ['light', 'dark'].map(c => [w, c])), results = [];
  const sweep = async ([width, cs]) => {
    const { ctx, p } = await open({ viewport: { width, height: width < 700 ? 760 : 720 }, colorScheme: cs }), bad = { wide: [], out: [], white: [], sheet: '', label: '' };
    for (const [k, f] of STEPS) {
      await f(p); await wait(p); const r = await audit(p, cs === 'dark');
      if (r.over > 0) bad.wide.push(`${k}(+${r.over})`); if (r.out.length) bad.out.push(`${k}: ${r.out}`); if (r.white.length) bad.white.push(`${k}: ${r.white}`);
      // 답안지 미리보기는 오른쪽이 잘리지 않게 칸 폭에 맞춰 줄어들어요
      if (k === 'print') bad.sheet = await p.evaluate(() => { const b = document.querySelector('#acsheets'), s = b?.querySelector('.acsheet2')?.getBoundingClientRect(); return !s ? 'none' : s.right > b.getBoundingClientRect().right + 1 ? `오른쪽 ${Math.round(s.right - b.getBoundingClientRect().right)}px 잘림` : ''; });
      // 파일 고르기 단추(label.btn)가 칸 이름 모양(grid)을 받으면 아이콘과 글자가 두 줄로 쪼개져요
      if (k === 'edit') bad.label = await p.evaluate(() => { const l = document.querySelector('#acx label.btn'); return !l ? 'none' : getComputedStyle(l).display.includes('flex') ? '' : getComputedStyle(l).display; });
      if (shots) await p.screenshot({ path: `${shots}/ac-${k}-${width}-${cs}.png`, fullPage: true });
    }
    results.push([width, cs, bad]); await ctx.close();
  };
  const queue = [...combos]; await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await sweep(queue.shift()); }));
  for (const [w, cs, b] of results.sort((a, c) => a[0] - c[0] || a[1].localeCompare(c[1]))) {
    ok(`${w} ${cs}: 가로 넘침 없음`, !b.wide.length, b.wide.join(' ')); ok(`${w} ${cs}: 화면 밖 요소 없음`, !b.out.length, b.out.join(' | '));
    if (cs === 'dark') ok(`${w} 어두운 모드에 흰 바탕 없음`, !b.white.length, b.white.join(' | '));
    ok(`${w} ${cs}: 답안지 미리보기가 잘리지 않음`, !b.sheet, b.sheet); ok(`${w} ${cs}: 유형 자동 지정 단추가 한 줄 모양`, !b.label, b.label);
  }

  // 2) 인쇄: 어두운 모드여도 흰 종이에 검은 글씨, 쪽 수가 맞음
  const { ctx, p } = await open({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  const printed = async (name, sel, want) => {
    await wait(p); await p.emulateMedia({ media: 'print', colorScheme: 'dark' });
    const look = await p.evaluate(sel => { const lum = c => { const m = c.match(/[\d.]+/g).map(Number); return (m[0] * .2126 + m[1] * .7152 + m[2] * .0722) / 255; }; const e = document.querySelector(sel); return { body: lum(getComputedStyle(document.body).backgroundColor), ink: e ? lum(getComputedStyle(e).color) : 1 }; }, sel);
    const pdf = (await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1'), pages = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length;
    await p.emulateMedia({ media: null, colorScheme: 'dark' }); await p.evaluate(() => { document.body.classList.remove('acprinting'); document.querySelectorAll('.acpr').forEach(e => e.classList.remove('acpr')); });
    ok(`인쇄 ${name}: 종이 바탕이 흰색`, look.body > .95, look.body.toFixed(2)); ok(`인쇄 ${name}: 글자가 어두운 색`, look.ink < .45, look.ink.toFixed(2)); ok(`인쇄 ${name}: ${want}쪽`, pages === want, pages + '쪽');
  };
  await p.click('[data-tab=book]'); await p.click('#acbkpr'); await printed('누적 성적표', '#acbk', 1);
  await p.click('[data-tab=parent]'); await p.locator('[data-pr]').first().click(); await p.click('#acprp'); await printed('학부모 리포트', '#acpr1', 1);
  await p.click('#acback'); await p.click('[data-tab=exams]'); await p.locator('[data-x]').first().click(); await p.click('[data-xt=print]'); await p.click('#acdoprint'); await printed('답안지 8명', '.acsheet2', 8);
  await p.click('[data-xt=type]'); await p.locator('[data-rt]').first().click(); await p.check('.ai-transfer input'); await p.click('.ai-transfer [data-send]');
  await p.click('#acrtprint'); await printed('맞춤 재시험', '#acrtp', 1);
  await ctx.close();
  // 3) 공개 문서(개인정보 처리방침·이용약관)도 어두운 모드에서 인쇄하면 흰 종이에 어두운 글씨
  for (const pg of ['privacy', 'terms']) {
    const c = await browser.newContext({ colorScheme: 'dark', serviceWorkers: 'block' }); await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
    const q = await c.newPage(); await q.goto(base + pg + '.html'); await q.emulateMedia({ media: 'print', colorScheme: 'dark' });
    const [bg, ink] = await q.evaluate(() => { const lum = c => { const m = c.match(/[\d.]+/g).map(Number); return (m[0] * .2126 + m[1] * .7152 + m[2] * .0722) / 255; }; const b = getComputedStyle(document.body).backgroundColor; return [lum(b === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.documentElement).backgroundColor : b), lum(getComputedStyle(document.querySelector('h1')).color)]; });
    ok(`인쇄 ${pg}.html: 흰 바탕에 어두운 글자`, bg > .95 && ink < .45, `${bg.toFixed(2)} / ${ink.toFixed(2)}`); await c.close();
  }
  ok('페이지 오류 없음', !errs.length, errs.slice(0, 3).join(' | '));
  assert.deepEqual(fails, []); console.log(`ACADEMY LAYOUT OK (${n})`);
} catch (e) { console.log('FAIL', e.message); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
