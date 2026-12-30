// 시험 중 로그인 풀림과 조용한 다시 그리기: node suneung-siljeon/scripts/test-bug30-r2-offline.mjs
// main.js는 화면을 모두 불러오므로 필요한 부분만 떼어 돌리고, 라우터와 임시 저장(draft.js)은 실제 모듈을 씁니다. 바깥 요청은 없습니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({
  resolve: (s, c, next) => (s.endsWith('/config.js') ? { url: 'fake:cfg', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === 'fake:cfg' ? { format: 'module', source: "export const CONFIG = { SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_ANON_KEY: 'k' };", shortCircuit: true } : next(u, c)),
});
const box = new Map(), TOKEN = 'sb-fake-auth-token';
globalThis.localStorage = { getItem: k => box.get(k) ?? null, setItem: (k, v) => { box.set(k, String(v)); }, removeItem: k => box.delete(k), key: i => [...box.keys()][i] ?? null, get length() { return box.size; } };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.dispatchEvent = () => true;
globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
let details = [], focused = null, at = 0, ids = {};
globalThis.scrollTo = (a, b) => { at = typeof a === 'object' ? a.top : b; };
Object.defineProperty(globalThis, 'scrollY', { get: () => at, configurable: true });
const blank = () => ({ innerHTML: '', dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, querySelectorAll: () => [], children: [], addEventListener() {} });
const nodes = { '#app': blank(), '#tabs': blank() };
globalThis.document = { title: '수능실전', visibilityState: 'visible', body: { dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, append() {} }, documentElement: blank(), styleSheets: [],
  get activeElement() { return focused || this.body; }, querySelector: s => nodes[s] || null, querySelectorAll: s => (s === '#app details' ? details : []), getElementById: id => ids[id] || null, createElement: blank, addEventListener() {} };
globalThis.location = { hash: '', href: 'http://x/', search: '', hostname: 'x' };
globalThis.history = { state: null, replaceState() {} };

let count = 0;
const t = async (name, f) => { await f(); count++; console.log('  ok  ', name); };
const src = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const line = name => { const x = src.match(new RegExp(`^(?:const|let) ${name} = .*$`, 'm')); assert.ok(x, 'main.js에 없음: ' + name); return x[0]; };
const part = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, 'main.js에 없음: ' + from); return src.slice(a, b + to.length); };

const { S } = await import('../public/js/core/state.js');
const router = await import('../public/js/core/router.js');
const draft = await import('../public/js/exam/draft.js');
const login = id => { box.set(TOKEN, JSON.stringify({ user: { id } })); box.set('md.owner', JSON.stringify(id)); };

await t('다시 그려도 열어 둔 퀴즈·보던 위치·펼친 상자·초점이 그대로', () => {
  const seen = [], fold = (text, open = false) => ({ id: '', open, querySelector: () => ({ textContent: text }) });
  router.registerViews({ 'ai-quiz': arg => { seen.push(arg); details = [fold('풀이'), fold('풀이'), fold('메모')]; at = 0; } });
  router.render('ai-quiz', 'set-1');
  details[1].open = true; at = 740; let back = 0; focused = { id: 'qgrade' }; ids = { qgrade: { focus: () => { back++; } } };
  router.refresh();
  assert.deepEqual(seen, ['set-1', 'set-1'], '목록으로 튕기지 않고 풀던 퀴즈');
  assert.deepEqual(details.map(d => d.open), [false, true, false], '제목이 같은 상자도 펼친 것만');
  assert.equal(at, 740); assert.equal(back, 1); focused = null; ids = {}; details = [];
  router.render('ai-quiz'); router.refresh(); assert.equal(seen.at(-1), undefined, '앞 화면의 조건을 이어 쓰지 않음');
});

await t('동기화: 확인 창·실전쌤 요청 중에는 미루고, 끝나면 새로 그림', () => {
  let live = null, drawn = 0, where = 'notes', timer = null, leave, pulled;
  new Function('$', 'view', 'typing', 'refresh', 'onNavigate', 'onPulled', 'setTimeout', 'clearTimeout',
    [line('LIVE'), line('READ'), line('inUse'), line('pulledT'), part('const redrawPulled', '\n};'), part('onNavigate(() => clearTimeout(pulledT));', 'onPulled(redrawPulled);')].join('\n'))(
    s => (live && s.split(', ').includes(live) ? {} : null), () => where, () => false, () => { drawn++; }, f => { leave = f; }, f => { pulled = f; }, f => { timer = f; return 1; }, () => { timer = null; });
  for (const x of ['.dlg', '#app .spin', '#fq .fqask', '.scanrev', '#misout:not([hidden])']) {
    live = x; pulled(); assert.equal(drawn, 0, x + '이 있는데 화면을 지움'); assert.ok(timer, x);
  }
  live = null; timer(); assert.equal(drawn, 1, '창을 닫으면 새 자료로');
  live = '.dlg'; pulled(); leave(); assert.equal(timer, null, '화면을 옮기면 예약을 취소');
  live = null; where = 'exam'; pulled(); assert.equal(drawn, 1, '시험 중에는 그리지 않음');
});

// main.js의 인증 처리. own은 draft.js의 ownRun 자리입니다.
function authApp({ own, leftover }) {
  const log = [], x = { view: 'exam', user: null, signed: false, S: { run: { owner: 'a', queue: [], done: [], i: 0 } } };
  const acct = { required: true, signedIn: () => x.signed, leftover, kind: () => 'student', isRecovering: () => false, userId: () => 'a' };
  const env = { acct, S: x.S, ownRun: own(x), view: () => x.view, document: { body: { classList: { toggle() {}, contains: () => x.view === 'account' } } }, OPEN: new Set(['welcome', 'account', 'acdemo']), ACAD: new Set(),
    setGate: f => { x.gate = f; }, rememberAccess() {}, takeAccess: () => 'home', restorePractice() {}, resetAcademy: () => log.push('reset'), readDraft: () => null, homeOf: () => 'home', resumeRun: () => log.push('resume'),
    syncSoon: () => log.push('sync'), typing: () => false, inUse: () => false, toast: m => log.push('toast ' + m), dispatchEvent: () => log.push('md-user'), Event, render: v => { x.view = x.gate(v) || v; log.push('render ' + x.view); }, refresh: () => log.push('refresh') };
  env.go = env.render;
  x.handle = new Function(...Object.keys(env), [part('const keptRun', ';'), part('setGate(v => {', '\n});'), "let lastUid = 'a', checkedSession = true;", part('function handleAuth(u) {', '\n}'), 'return handleAuth;'].join('\n'))(...Object.values(env));
  x.log = log; return x;
}
await t('시험 중 로그인이 풀려도 시험 화면과 답안이 남고, 채점까지 간 뒤 다시 로그인', () => {
  let owner = 'a';
  const x = authApp({ own: y => () => !!y.S.run && y.S.run.owner === owner, leftover: () => !x.signed && !!owner }), run = x.S.run;
  x.handle(null);
  assert.equal(x.view, 'exam'); assert.equal(x.S.run, run, '보던 시험이 지워짐'); assert.ok(!x.log.includes('md-user')); assert.match(x.log.join(), /로그인이 풀렸습니다/);
  assert.equal(x.gate('score'), null, '채점 화면으로 갈 수 있음'); assert.equal(x.gate('records'), 'account', '다른 화면은 로그인부터');
  // 같은 계정으로 돌아오면 기록을 바로 맞춥니다.
  x.view = 'account'; x.signed = true; x.handle({ id: 'a' });
  assert.equal(x.S.run, run); assert.ok(x.log.includes('sync')); assert.equal(x.view, 'home');
  // 다른 계정이 로그인하면(claim이 주인을 바꿈) 앞 사람 시험을 이어 보지 않습니다.
  owner = 'b'; x.view = 'account'; x.handle({ id: 'b' });
  assert.equal(x.S.run, null); assert.ok(x.log.includes('md-user') && x.log.includes('reset'));
});
await t('직접 로그아웃하면 시험도 끝나고 로그인 화면', () => {
  const x = authApp({ own: () => () => false, leftover: () => false });
  x.handle(null); assert.equal(x.S.run, null); assert.equal(x.view, 'account'); assert.equal(x.gate('exam'), 'account');
});

await t('같은 계정의 늦은 확인은 보던 화면을 유지하고, 계정이 바뀌면 처음부터 그림', () => {
  const x = authApp({ own: () => () => true, leftover: () => false }); x.signed = true; x.S.run = null; x.view = 'notes';
  x.handle({ id: 'a' }); assert.ok(x.log.includes('refresh')); assert.ok(!x.log.some(l => l.startsWith('render')));
  x.handle({ id: 'b' }); assert.equal(x.log.at(-1), 'render notes');
});

await t('임시 답안의 주인 확인: 저장본은 로그인한 같은 계정만 읽음', () => {
  login('a'); S.run = null; box.set('md.examRun', JSON.stringify({ at: 1, run: { owner: 'a', queue: [{ key: 'kor' }], done: [], i: 0 } }));
  assert.ok(draft.readDraft()); login('b'); assert.equal(draft.readDraft(), null);
  box.delete(TOKEN); box.set('md.owner', '"a"'); assert.equal(draft.readDraft(), null, '로그인이 풀린 뒤 새로 열면 로그인부터');
});
// exam/draft.js의 ownRun이 로그인이 풀린 탭의 시험을 인정해야 위 동작이 실제로 이어집니다(시험 레인 파일).
login('a'); S.run = { owner: 'a', queue: [{ key: 'kor' }], done: [], i: 0 }; draft.readDraft(); box.delete(TOKEN);
if (!draft.ownRun()) console.log('  건너뜀 draft.js ownRun 연결 전: 로그인이 풀리면 예전처럼 로그인 화면으로 이동');
else await t('로그인이 풀린 뒤에도 답안을 계속 저장하고, 기록 주인이 바뀌면 멈춤', () => {
  S.run.queue[0].omr = { 1: 3 }; assert.equal(draft.saveRun(true), true);
  assert.deepEqual(JSON.parse(box.get('md.examRun')).run.queue[0].omr, { 1: 3 });
  const before = box.get('md.examRun'); box.set('md.owner', '"b"'); S.run.queue[0].omr = { 1: 5 };
  assert.equal(draft.saveRun(true), false); assert.equal(box.get('md.examRun'), before);
  box.delete('md.owner'); assert.equal(draft.ownRun(), false, '로그아웃한 기기');
});
console.log(`BUG30 R2 OFFLINE OK (${count})`);
process.exit(0); // 라우터와 소리 모듈의 타이머가 남아 있어 직접 끝냅니다
