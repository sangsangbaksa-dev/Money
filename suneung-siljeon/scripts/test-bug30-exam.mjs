// 시험 진행: 저장 공간이 거의 찼을 때 답안 보존, 설정에서 체제를 바꾼 뒤 이어 보기, 하루 시간표
// 브라우저 없이 가짜 DOM과 가짜 시계로 봅니다. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-exam.mjs`
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';

const noop = () => {}, mem = {}; let limit = Infinity, now = 0;
const RealDate = Date, at = hm => RealDate.parse(`2026-12-30T${hm}:00+09:00`), hhmm = t => new RealDate(t).toTimeString().slice(0, 5);
globalThis.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } };
let id = 0; const timers = new Map(), timer = rep => (f, ms = 0) => { timers.set(++id, { f, ms, at: now + ms, rep }); return id; };
globalThis.setInterval = timer(true); globalThis.setTimeout = timer(false); globalThis.clearInterval = globalThis.clearTimeout = k => { timers.delete(k); };
const classes = () => { const s = new Set(); return { add: (...a) => a.forEach(x => s.add(x)), remove: (...a) => a.forEach(x => s.delete(x)), toggle: (x, v = !s.has(x)) => { v ? s.add(x) : s.delete(x); return v; }, contains: x => s.has(x) }; };
const el = (o = {}) => ({ textContent: '', innerHTML: '', value: '', dataset: {}, style: { setProperty: noop, removeProperty: noop }, isConnected: true, hidden: false, classList: classes(), addEventListener: noop, removeEventListener: noop,
  setAttribute: noop, removeAttribute: noop, getAttribute: () => null, append: noop, prepend: noop, before: noop, after: noop, replaceChildren: noop, remove: noop, focus: noop, contains: () => false, scrollIntoView: noop, insertAdjacentHTML: noop,
  matches: () => false, closest: () => null, querySelector: () => el(), querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }), getClientRects: () => [], ...o });
let html = '', seen = {}; const app = el();
Object.defineProperty(app, 'innerHTML', { get: () => html, set: v => { html = v; for (const k in seen) seen[k].isConnected = false; seen = {}; } });
const $ = s => { if (s === '#app') return app; const m = /^#([\w-]+)$/.exec(s), tag = m ? new RegExp(`<[^>]*id="${m[1]}"[^>]*>`).exec(html)?.[0] : s.startsWith('.examtop') && html.includes('class="examtop') ? s : null;
  if (s === '#tabs') return el();
  return tag ? (seen[s] ||= el({ hidden: /\shidden\b/.test(tag) })) : null; };
globalThis.localStorage = { getItem: k => mem[k] ?? null, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; },
  setItem: (k, v) => { v = String(v); if (used(k) + k.length + v.length > limit) throw new Error('QuotaExceededError'); mem[k] = v; } };
const used = skip => Object.entries(mem).reduce((n, [k, v]) => n + (k === skip ? 0 : k.length + v.length), 0);
globalThis.sessionStorage = { getItem: () => null, setItem: noop, removeItem: noop, key: () => null, length: 0 };
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', title: '', querySelector: $, querySelectorAll: () => [], getElementById: k => $('#' + k), createElement: () => el(), createElementNS: () => el(), body: el(), documentElement: el(), head: el(), activeElement: null });
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, history: { replaceState: noop, pushState: noop }, addEventListener: noop, removeEventListener: noop, scrollTo: noop, scrollBy: noop,
  matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, cancelAnimationFrame: noop, CSS: { escape: x => x }, innerWidth: 400, innerHeight: 800 });

const { CONFIG } = await import('../public/js/config.js'); CONFIG.SUPABASE_URL = CONFIG.SUPABASE_ANON_KEY = '';
const { S, setSys } = await import('../public/js/core/state.js'), R = await import('../public/js/core/router.js');
const { exam, startRun } = await import('../public/js/exam/session.js'), { finishSession } = await import('../public/js/exam/guard.js');
const D = await import('../public/js/exam/draft.js'), { restoreRun } = await import('../public/js/exam/resume.js');
R.registerViews({ exam, score: noop, home: noop, setup: noop, records: noop });

const base = { sys: 'y28', scope: 'day5', real: '0', prep: '0', omr: 'digital', voice: 'off', noise: 'off', coach: 'off', events: 'off', fix: 'free', mathLayout: 'sample28', tam: ['생활과 윤리', '사회·문화'] };
const start = (hm, cfg) => { limit = Infinity; for (const k in mem) delete mem[k]; timers.clear(); S.tick = S.run = null; now = at(hm); D.startOwner(); startRun('suneung', { ...base, ...cfg }); };
const cur = () => S.run.queue[S.run.i], marks = q => Object.keys(q.marks).filter(k => q.marks[k].length).length;
const mark = (q, n = q.spec.q) => { for (let k = 1; k <= n; k++) { q.marks[k] = [1 + k % 5]; (q.tm ||= {})[k] = (q.tf ||= {})[k] = k * 60; } };
const run = until => { while (now < until) { now = Math.min(until, now + 5000); for (const [k, t] of [...timers]) if (timers.has(k) && t.at <= now) { if (t.rep) t.at = now + t.ms; else timers.delete(k); t.f(); } } };
const reopen = () => { S.run = null; S.run = restoreRun(D.readDraft()); return S.run; };
let pass = 0; const test = (name, f) => { f(); pass++; console.log('  ok   ' + name); };

test('하루 시험 도중 저장 공간이 거의 차도 나중 교시의 답안까지 되살아남', () => {
  start('08:40'); let n = 0;
  while (cur()) {
    if (cur().brk) { $('#skip').onclick(); continue; }
    mark(cur()); now += 600000; D.saveRun(true);
    if (++n === 5) limit = used() + 1500; // 다른 자료로 1,500자만 남은 기기
    finishSession();
  }
  assert.equal(S.run.done.length, 7); assert.equal(D.draftAtRisk(), false, '모두 저장했으면 저장 경고를 띄우지 않음');
  const want = S.run.done.map(q => [q.key, marks(q), q.recordId]);
  assert.deepEqual(reopen().done.map(q => [q.key, marks(q), q.recordId]), want);
});
test('성명·필적 손글씨 때문에 자리가 없으면 손글씨를 빼고 답안을 저장하며, 공간이 생기면 손글씨도 다시 저장', () => {
  start('08:40', { scope: 'one', subject: 'kor' }); const q = cur();
  q.idInk = { hw: Array.from({ length: 40 }, (_, i) => Array.from({ length: 60 }, (_, k) => i * 3 + k)), nm: [[1, 1, 2, 2]] };
  D.saveRun(true); limit = used() + 5; mark(q, 20); now += 1000; D.saveRun(true);
  const saved = () => JSON.parse(mem['md.examRun']).run.queue[0];
  assert.equal(marks(saved()), 20, '손글씨에 밀려 답안이 저장되지 않음'); assert.equal(D.draftAtRisk(), true, '빠진 손글씨가 있어 경고 유지');
  limit = Infinity; now += 1000; D.saveRun(true); assert.equal(saved().idInk.hw.length, 40); assert.equal(D.draftAtRisk(), false);
});
test('2028 시험 중 설정에서 체제를 바꿨다가 돌아와도 통합과학의 손목시계 시각이 그대로임', () => {
  start('09:00', { scope: 'fourth' });
  while (cur().key !== 'tam2') if (cur().brk) $('#skip').onclick(); else { now += 60000; finishSession(); }
  run(now + 1000); assert.equal($('#now').textContent, '종료 17:10');
  R.go('home'); setSys('y27'); R.go('exam'); run(now + 1000);
  assert.equal($('#now').textContent, '종료 17:10');
});
test('실제 시간표대로 두면 전 교시가 정시에 시작하고, 쉬는 시간에 앱을 닫았다 열어도 밀리지 않음', () => {
  for (const [cfg, want] of [[{ real: '1', prep: 'pre' }, '08:40 10:30 13:10 14:50 15:35 16:30 17:35'], [{ real: '1', sys: 'y27', scope: 'day' }, '08:40 10:30 13:10 14:50 15:35 16:07'], [{ real: 'custom', customStart: '20:00', sys: 'y27', scope: 'day' }, '20:00 21:50 00:30 02:10 02:55 03:27']]) {
    start(cfg.real === 'custom' ? '19:50' : '08:30', cfg); let closed = false;
    while (S.run && cur()) { run(now + 300000); if (!closed && cur()?.brk) { closed = true; clearInterval(S.tick); S.tick = null; now += 900000; reopen(); R.go('exam'); } }
    assert.equal(S.run.done.map(q => hhmm(q.t0)).join(' '), want);
    assert.ok(S.run.done.every(q => q.used === q.spec.min * 60));
  }
});
console.log(`test-bug30-exam ${pass}개 통과`); process.exit(0);
