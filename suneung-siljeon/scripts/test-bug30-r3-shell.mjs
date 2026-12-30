// 시험 중 사이트 자료가 지워졌거나 로그인이 풀렸을 때 답안·기록의 주인 확인: node suneung-siljeon/scripts/test-bug30-r3-shell.mjs
// 계정 연결만 가짜로 바꾸고 계정·저장·임시 답안은 실제 모듈을 씁니다. 바깥 요청과 브라우저는 없습니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
const FAKE = `let cb; globalThis.authEvent = (e, id) => cb(e, id ? { user: { id } } : null);
const q = () => { const o = { select: () => o, eq: () => o, order: () => o, maybeSingle: async () => ({ data: null, error: null }), range: async () => ({ data: [], error: null }) }; return o; };
export const createClient = () => ({ from: q, auth: { onAuthStateChange(f) { cb = f; }, getSession: async () => ({ data: { session: { user: { id: 'a' } } } }) } });`;
const CFG = "export const CONFIG = { SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_ANON_KEY: 'k' };";
registerHooks({
  resolve: (s, c, next) => (s.endsWith('/config.js') ? { url: 'fake:cfg', shortCircuit: true } : s.startsWith('https://esm.sh') ? { url: 'fake:sb', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u.startsWith('fake:') ? { format: 'module', source: u === 'fake:cfg' ? CFG : FAKE, shortCircuit: true } : next(u, c)),
});
const box = new Map(), on = {}; let now = Date.parse('2026-12-30T09:00:00+09:00'); Date.now = () => now;
globalThis.localStorage = { getItem: k => box.get(k) ?? null, setItem: (k, v) => { box.set(k, String(v)); }, removeItem: k => box.delete(k), key: i => [...box.keys()][i] ?? null, get length() { return box.size; } };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
globalThis.addEventListener = (k, f) => (on[k] ||= []).push(f); globalThis.removeEventListener = () => {};
globalThis.dispatchEvent = e => { (on[e.type] || []).forEach(f => f(e)); return true; };
const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, append() {}, remove() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
globalThis.document = { title: '', visibilityState: 'visible', querySelector: el, querySelectorAll: () => [], getElementById: () => null, createElement: el, createElementNS: el, body: el(), head: el(), documentElement: el(), activeElement: null, addEventListener() {} };
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x', hostname: 'x' }, history: { replaceState() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame() {} });
const acct = await import('../public/js/lib/account.js'), { S } = await import('../public/js/core/state.js'), D = await import('../public/js/exam/draft.js');
const { store } = await import('../public/js/core/store.js'), { accountGuard } = await import('../public/js/lib/account-task.js');
await acct.init();
let pass = 0; const t = async (name, f) => { await f(); pass++; console.log('  ok  ', name); };
const login = async id => { globalThis.authEvent('SIGNED_IN', id); await new Promise(r => setTimeout(r, 20)); };
const begin = () => { box.clear(); box.set('md.owner', '"a"'); S.run = { mode: 'suneung', cfg: {}, queue: [{ key: 'kor', recordId: 'r', marks: { 1: [3] } }], i: 0, done: [], owner: D.startOwner() }; assert.equal(D.saveRun(true), true); };
const cleared = () => { box.clear(); D.isCurrent(); now += 6000; return D.saveRun(true); };

await t('답안을 되살릴 때 기기 주인도 다시 적어 채점 확인이 이어짐', () => {
  begin(); const mine = accountGuard();
  assert.equal(cleared(), true); assert.equal(box.get('md.owner'), '"a"'); assert.equal(mine(), true);
});
await t('되살린 뒤 다른 학생이 로그인하면 앞 학생의 답안과 기록을 넘겨받지 않음', async () => {
  begin(); cleared(); store.set('records', [{ id: 'a-1', date: '2026-12-30', score: 80 }]);
  await login('b'); S.run = null;
  assert.equal(box.get('md.owner'), '"b"'); assert.deepEqual(store.get('records', []), []); assert.equal(box.has('md.examRun'), false); assert.equal(D.readDraft(), null);
});
await t('다른 탭에서 로그아웃한 기기에는 주인도 답안도 다시 적지 않음', async () => {
  box.clear(); await login('a'); begin(); box.clear(); on.storage.forEach(f => f({ key: 'md.owner', newValue: null }));
  now += 60000; assert.equal(D.saveRun(true), false); assert.equal(box.size, 0);
});
await t('로그인이 풀린 시험이 남은 탭에 다른 학생이 로그인하면 계정 확인이 끝나기 전에도 앞 학생의 시험을 열지 않음', async () => {
  // main.js는 화면을 모두 불러오므로 문지기만 떼어 실제 계정·임시 답안 모듈과 돌립니다.
  const src = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8'), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)) + b.length);
  document.body.classList.toggle = () => {}; let gate;
  new Function('acct', 'S', 'ownRun', 'setGate', 'rememberAccess', 'OPEN', 'ACAD', [cut('const homeOf', ';'), cut('const keptRun', ';'), cut('setGate(v => {', '\n});')].join('\n'))(acct, S, D.ownRun, f => { gate = f; }, () => {}, new Set(['account']), new Set());
  await login('a'); begin(); assert.equal(gate('exam'), null);
  globalThis.authEvent('SIGNED_OUT'); await new Promise(r => setTimeout(r, 20)); assert.equal(gate('score'), null, '로그인만 풀린 시험은 이어서 봄');
  globalThis.authEvent('SIGNED_IN', 'b'); // 이용 범위를 받는 동안(길면 15초)에는 main.js가 아직 계정 교체를 모릅니다.
  for (const v of ['exam', 'score']) assert.equal(gate(v), 'home', v);
  assert.equal(gate('notes'), null);
});
console.log(`test-bug30-r3-shell ${pass}개 통과`); process.exit(0);
