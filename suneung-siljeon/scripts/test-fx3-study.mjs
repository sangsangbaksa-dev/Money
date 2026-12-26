// 자정·새벽 공부·해가 바뀌는 12월 31일 → 1월 1일의 날짜 계산, 오래 쓴 기록의 보관, 저장 공간이 찼을 때
// 브라우저 없이 가짜 DOM과 정해 둔 시각(한국 시간)으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-fx3-study.mjs`
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const noop = () => {}, mem = {}, toasts = [];
let room = Infinity; // 저장 공간(글자 수). 넘으면 브라우저처럼 QuotaExceededError
const size = o => Object.entries(o).reduce((n, [k, v]) => n + k.length + v.length, 0);
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; },
  setItem: (k, v) => { if (size({ ...mem, [k]: String(v) }) > room) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); mem[k] = String(v); } };
const el = (o = {}) => ({ textContent: '', value: '', dataset: {}, style: {}, isConnected: true, hidden: false, elements: {}, validity: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  addEventListener: noop, setAttribute: noop, append: noop, remove: noop, focus: noop, click: noop, closest: () => null, querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null, ...o });
let html = '', seen = {};
const app = el(); Object.defineProperty(app, 'innerHTML', { get: () => html, set: v => { html = v; seen = {}; } });
const one = s => { if (s === '#app') return app; if (s === '#tabs') return el(); const m = /^#([\w-]+)$/.exec(s); return m && html.includes(`id="${m[1]}"`) ? (seen[s] ||= el()) : null; };
const body = el({ dataset: { view: '' }, append: t => toasts.push(t.textContent) });
globalThis.document = { visibilityState: 'visible', querySelector: one, querySelectorAll: () => [], getElementById: () => null, createElement: () => el(), addEventListener: noop, body, documentElement: el(), head: el(), activeElement: null };
const outside = new Set();
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: n => outside.add(n), removeEventListener: n => outside.delete(n), matchMedia: () => ({ matches: false, addEventListener: noop }) });
globalThis.setInterval = () => 0;
const RealDate = Date; let clock = 0;
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } };
const at = (...a) => { clock = new RealDate(...a).getTime(); };
const get = k => JSON.parse(mem['md.' + k] ?? 'null'), put = (k, v) => { mem['md.' + k] = JSON.stringify(v); }, clear = () => { for (const k in mem) delete mem[k]; };

at(2026, 11, 31, 23, 50);
const U = await import('../public/js/core/util.js'), { store, localChangesPending } = await import('../public/js/core/store.js'), M = await import('../public/js/domain/model.js');
const Q = await import('../public/js/domain/cardquiz.js'), P = await import('../public/js/lib/pomo-clock.js'), St = await import('../public/js/views/study.js'), Ch = await import('../public/js/views/challenge.js');
const { subjectSpec } = await import('../public/js/domain/data.js'), { shortRecord } = await import('../public/js/lib/exam-record.js');
const views = {}, api = { store, app, $: one, $$: () => [], esc: U.esc, icon: () => '', head: t => t, ask: async () => true, toast: t => toasts.push(t), ...M, today: U.today, ymd: U.ymd, addDays: U.addDays, dayDiff: U.dayDiff, dayText: U.dayText, shortDay: U.shortDay, hm: U.hm, fmt: U.fmt, pad: U.pad,
  md: s => `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`, isPlus: () => true, newId: () => 'x', fixIds: () => false, addIcon: noop, addTool: noop, addView: (n, f) => { views[n] = f; } };
for (const f of ['study', 'study2', 'life', 'weekly']) (await import(`../public/js/views/feat/${f}.js`)).register(api);
const show = v => { body.dataset.view = v; views[v](); return html; };
let pass = 0, bad = 0; const test = async (name, f) => { clear(); room = Infinity; toasts.length = 0; try { await f(); pass++; console.log('  ok   ' + name); } catch (e) { bad++; console.log('  FAIL ' + name + '\n       ' + String(e?.stack || e).split('\n').slice(0, 8).join('\n       ')); } };
const days = (from, n) => Array.from({ length: n }, (_, i) => U.addDays(from, i)), row = (date, sec, subject = '수학') => ({ id: 's' + date + subject, date, subject, sec });

await test('12월 31일 밤에 켠 타이머: 두 해로 나눠 저장하고, 새해 첫날의 순공에는 자정 뒤만', () => {
  at(2026, 11, 31, 23, 50); put('studyRun', { sid: 'abcdefabcdef', subject: '수학', start: Date.now(), t0: Date.now(), acc: 0, paused: false });
  at(2027, 0, 1, 0, 20); assert.deepEqual(M.runDays(), { '2026-12-31': 600, '2027-01-01': 1200 }); assert.equal(M.studyToday(), 1200);
  assert.equal(St.saveStudy(false, { quiet: true, refresh: false }), true);
  assert.deepEqual(get('study').map(r => [r.date, r.sec]), [['2026-12-31', 600], ['2027-01-01', 1200]]); assert.equal(M.studyToday(), 1200); assert.equal(get('studyRun'), null);
  assert.deepEqual(M.week().map(d => d.k), days('2026-12-26', 7)); assert.deepEqual(M.week().map(d => d.sec), [0, 0, 0, 0, 0, 600, 1200]);
});
await test('뽀모도로 25분이 새해로 넘어가도 날짜별 합이 1500초', () => {
  at(2026, 11, 31, 23, 45); const r = { sid: 'p1', phase: 'focus', subject: '국어', start: Date.now(), dur: 1500, days: {}, paused: false, left: 1500, cycle: 1 };
  at(2027, 0, 1, 0, 12); assert.deepEqual(P.pomoRows(r, true).map(x => [x.date, x.sec, x.full]), [['2026-12-31', 900, false], ['2027-01-01', 600, true]]);
});
await test('오답·카드의 다음 날과 디데이: 12월 31일 시험은 1월 1일 0시부터 오늘 복습', () => {
  put('records', [{ id: 'r1', date: '2026-12-31', subject: '수학', score: 80, max: 100, total: 30, wrong: [{ q: 3, a: '1', k: '2' }] }]);
  at(2026, 11, 31, 23, 59); assert.equal(M.wrongSummary().due, 0); at(2027, 0, 1, 0, 0); assert.equal(M.wrongSummary().due, 1); assert.equal(M.wrongItems()[0].due, '2027-01-01');
  assert.equal(Q.spaceCard({ reps: 0 }, 2, '2026-12-31').due, '2027-01-01'); assert.equal(Q.spaceCard({ reps: 1, ivl: 1 }, 2, '2026-12-30').due, '2027-01-02');
  assert.equal(Q.quizStreak({ days: { '2026-12-30': 2, '2026-12-31': 2, '2027-01-01': 1 } }, '2027-01-01'), 2);
  assert.equal(U.dayDiff('2027-11-18'), 321); at(2026, 11, 31, 23, 59); assert.equal(U.dayDiff('2027-11-18'), 322); assert.equal(U.dayDiff('2026-12-30'), -1);
});
await test('할 일: 새해 첫날에 지난해 마지막 날 못 끝낸 일을 가져오고, 여드레 전 일은 권하지 않음', () => {
  at(2027, 0, 1, 7); put('todos', { '2026-12-31': [{ t: '수학', done: false }, { t: '영어', done: true }], '2026-12-20': [{ t: '옛 일', done: false }] });
  assert.deepEqual(M.carryTodos(), { day: '2026-12-31', items: [{ t: '수학', done: false }] });
  put('todos', { '2026-12-24': [{ t: '옛 일', done: false }] }); assert.equal(M.carryTodos().items.length, 0);
});
await test('한 주는 월요일부터: 12월 28일~1월 3일이 한 주, 비교하는 지난주는 21일부터', () => {
  at(2027, 0, 1, 20); // 금요일
  put('study', [row('2026-12-20', 36000), row('2026-12-21', 3600), row('2026-12-27', 7200), row('2026-12-28', 1800), row('2026-12-31', 1800), row('2027-01-01', 3600)]);
  const w = api.weeklyParts(); assert.deepEqual([w.a, w.b], ['2026-12-28', '2027-01-03']); assert.match(w.table, /12월 28일 ~ 1월 3일/); assert.match(w.table, /공부 시간<\/th><td>2시간<\/td><td>3시간</); assert.match(w.summary, /3일 동안 2시간/); assert.match(w.summary, /지난주 같은 요일까지보다 1시간 더/);
  at(2027, 0, 3, 23, 59); assert.equal(api.weeklyParts().a, '2026-12-28'); at(2027, 0, 4, 0, 0); assert.equal(api.weeklyParts().a, '2027-01-04'); assert.match(api.weeklyParts().table, /공부 시간<\/th><td>0분<\/td><td>2시간</);
});
await test('연속 공부와 공부 인증: 해가 바뀌어도 끊기지 않고, 새벽에는 어제까지로 셈', () => {
  put('study', days('2026-12-26', 7).map(d => row(d, 7200))); at(2027, 0, 2, 0, 30);
  const h = show('st-streak'); assert.match(h, /연속 공부<\/span><b>7</); assert.match(h, /최장 기록<\/span><b>7</); assert.match(h, /10분만 공부해도 연속 8일/);
  put('st.chal', { id: 'c', start: '2026-12-26', days: 7, min: 120 }); assert.match(Ch.checkChallenge(), /완주/); assert.deepEqual(get('st.badges').map(b => [b.start, b.end]), [['2026-12-26', '2027-01-01']]);
});

// ── 오래 쓴 기록 ──
const long = (n, v) => Object.fromEntries(days('2026-12-27', n).map(d => [d, v]));
await test('하루 돌아보기: 200일을 이어 쓰면 200일로 세고 앞의 글이 사라지지 않음', () => {
  put('reflect', long(199, { learn: '배운 것', stuck: '', next: '' })); const last = U.addDays('2026-12-27', 199), [y, m, d] = last.split('-').map(Number); at(y, m - 1, d, 22); show('st-reflect');
  const f = one('#s2ref'); f.onsubmit({ preventDefault: noop, target: { elements: { learn: { value: '오늘' }, stuck: { value: '' }, next: { value: '' } } } });
  assert.equal(Object.keys(get('reflect')).length, 200); assert.equal(get('reflect')['2026-12-27'].learn, '배운 것'); assert.match(html, /연속 돌아본 날<\/small><strong>200</);
});
await test('하루 돌아보기: 글이 아주 많으면 최근 120일은 남기고 오래된 날부터 줄임', () => {
  put('reflect', long(399, { learn: '가'.repeat(600), stuck: '나'.repeat(600), next: '다'.repeat(600) })); const last = U.addDays('2026-12-27', 399), [y, m, d] = last.split('-').map(Number); at(y, m - 1, d, 22); show('st-reflect');
  one('#s2ref').onsubmit({ preventDefault: noop, target: { elements: { learn: { value: '오늘' }, stuck: { value: '' }, next: { value: '' } } } });
  const k = Object.keys(get('reflect')).sort(); assert.ok(k.length >= 120 && k.length < 200, String(k.length)); assert.equal(k.at(-1), last); assert.deepEqual(k, days(k[0], k.length), '중간에 빠진 날이 없음'); assert.ok(mem['md.reflect'].length < 310000);
});
await test('생활 리듬: 기상 목표를 150일 지키면 연속 150일', () => {
  put('lf.sleep', { wake: '06:30', bed: '23:30', tol: 15, log: long(149, { wake: '06:20' }) }); const [y, m, d] = U.addDays('2026-12-27', 149).split('-').map(Number); at(y, m - 1, d, 6, 25); show('lf-sleep');
  one('#lfsWakeNow').onclick(); assert.equal(Object.keys(get('lf.sleep').log).length, 150); assert.match(html, /연속으로 지킨 날<\/span><b>150</);
});

// ── 내보내기 → 가져오기 ──
let file = null; globalThis.URL.createObjectURL = b => { file = b; return 'blob:x'; }; globalThis.URL.revokeObjectURL = noop;
const full = () => { // 앱이 실제로 쓰는 키와 모양
  at(2027, 0, 1, 10); const id = '1766900000000-ab';
  put('records', [{ id, date: '2026-12-31', examAt: 1767157200000, type: 'suneung', title: '2026-12-31 수학', subject: '수학', choice: null, score: 88, max: 100, right: 27, total: 30, wrong: [{ q: 15, a: '3', k: '2', s: false }, { q: 22, a: '-', k: '12', s: true }], grade: 2, used: 5800, edits: 3, pace: [{ s: 1, e: 10, sec: 900 }], sys: 'y28', mathLayout: 'sample28', limit: 6000, memo: '계산', memoAt: 5, qt: { 1: 30 } }]);
  put('notes', { [id + ':15']: { status: 'open', unit: '수열', memo: '첫째 항', tries: 2, due: '2027-01-02', ai: '풀이', sim: '문제\n---\n정답 3', tags: ['계산 실수'] }, [id + ':22']: { status: 'done', solved: '2027-01-01', unit: '', memo: '', tries: 1 } });
  put('study', [{ id: 's1', date: '2026-12-31', subject: '수학', sec: 600 }, { id: 's2', date: '2027-01-01', subject: '영어', sec: 1200, manual: 1 }]);
  put('goals', { dday: { label: '2028 수능', date: '2027-11-18' }, targets: { 수학: 92 } }); put('todos', { '2027-01-01': [{ t: '기출 20문항', done: true, min: 40 }] });
  put('photoNotes', [{ id: 'ph1', subject: '기타', title: '적분', date: '2026-12-31', k: '3', mc: true, ai: '풀이', sim: '', memo: '', status: 'open', tries: 1, due: '2027-01-02', solved: '' }]);
  put('exams', [{ id: 'e1', name: '3월 학력평가', date: '2027-03-25', memo: '' }]); put('cuts', { [id]: [92, 85, 76, 65, 52, 38, 25, 15] });
};
const same = (a, b, name) => assert.deepEqual(a, b, name);
await test('전체 백업을 저장했다가 빈 기기에서 복원하면 모든 자료가 그대로(이름이 한글인 지난 정답 포함)', async () => {
  (await import('../public/js/views/feat/life2.js')).register(api); full();
  put('cards', { decks: [], cards: [{ id: 'c1', deck: '', front: 'a', back: 'b', due: '2027-01-02', ivl: 1, ease: 2.5, reps: 1, lapses: 0, first: '2027-01-01' }] }); put('st.pomo', [{ id: 'p', date: '2026-12-31', subject: '국어', sec: 1500, full: true, at: 1 }]);
  put('reflect', { '2026-12-31': { learn: '배움', stuck: '', next: '' } }); put('key.math.sample28', { key: { 1: '3' }, pts: { 1: 2 } }); put('key.tam1.생활과 윤리', { key: { 1: '4' }, pts: { 1: 2 } }); put('key.naesin.수학 기말고사', { key: { 1: '5' }, pts: { 1: 4 } });
  put('aiCache', { x: 1 }); put('fcDraft', '적다 만 글'); const before = { ...mem }; show('lf-backup'); one('#lfbExport').onclick(); const text = await file.text();
  clear(); show('lf-backup'); one('#lfbSafe').checked = false; await one('#lfbFile').onchange({ target: one('#lfbFile'), ...(one('#lfbFile').files = [{ size: text.length, text: async () => text }], {}) });
  for (const k of Object.keys(before)) { if (['md.aiCache', 'md.fcDraft', 'md.lf.backup', 'md.kvStamp'].includes(k)) continue; assert.equal(mem[k], before[k], k); }
  assert.equal('md.fcDraft' in mem, false);
});
await test('분석 백업을 저장했다가 빈 기기에서 불러오면 기록·오답·공부·목표·할 일·사진 풀이·일정·등급컷이 그대로', async () => {
  const R = await import('../public/js/views/records.js'); full(); const want = Object.fromEntries(['records', 'notes', 'study', 'goals', 'todos', 'photoNotes', 'exams', 'cuts'].map(k => [k, get(k)]));
  html = 'id="exp" id="cp" id="imp"'; seen = {}; R.bindBackup(); one('#exp').onclick(); const text = await file.text(); clear(); at(2027, 0, 1, 11);
  html = 'id="exp" id="cp" id="imp"'; const inp = one('#imp'); inp.files = [{ size: text.length, text: async () => text }]; await inp.onchange({ target: inp });
  want.notes[want.records[0].id + ':22'] = { ...want.notes[want.records[0].id + ':22'], ai: '', sim: '', tags: [] }; for (const k in want) same(get(k), want[k], k);
});

// ── 저장 공간이 찼을 때 ──
await test('저장 공간이 모자라면 실전쌤 답 사본부터 비우고 기록을 저장, 경고하지 않음', async () => {
  at(2027, 0, 1, 9); put('aiCache', { a: { at: 1, j: { text: '가'.repeat(5000) } } }); put('study', [row('2026-12-31', 600)]); room = size(mem) + 50;
  assert.equal(St.addStudy('영어', 1800), true); await new Promise(ok => setTimeout(ok, 5));
  assert.equal(get('study').length, 2); assert.equal('md.aiCache' in mem, false); assert.equal(localChangesPending(), false); assert.deepEqual(toasts, []);
  put('aiCache', { a: { at: 1, j: { text: '가'.repeat(500) } } }); room = size(mem) + 50; const long = [...get('study'), row('2027-01-01', 60, '국어')];
  assert.equal(store.restore([['md.study', JSON.stringify(long)], ['md.studyRun', 'null']]).ok, true); assert.equal(get('study').length, 3);
});
await test('비울 사본이 없으면 전처럼 메모리에 남기고 백업할 곳을 알림, 원래 자료는 그대로', async () => {
  put('todos', { '2027-01-01': [{ t: '수학', done: false }] }); const old = mem['md.todos']; room = size(mem) + 2;
  store.set('todos', { '2027-01-01': [{ t: '영어 독해 3지문 다시 풀기', done: false }] }); await new Promise(ok => setTimeout(ok, 5));
  assert.equal(mem['md.todos'], old); assert.equal(store.get('todos')['2027-01-01'][0].t, '영어 독해 3지문 다시 풀기'); assert.equal(localChangesPending(), true); assert.ok(outside.has('beforeunload'));
  assert.match(toasts.join(), /도구의 데이터 관리에서 백업/); assert.equal(JSON.parse(store.snapshot()['md.todos'])['2027-01-01'][0].t, '영어 독해 3지문 다시 풀기', '백업에는 새 값');
  room = Infinity; store.set('x', 1); assert.equal(localChangesPending(), false); assert.equal(get('todos')['2027-01-01'][0].t, '영어 독해 3지문 다시 풀기');
});
await test('계정에서 자료를 받을 때 공간이 모자라도 실전쌤 답 사본을 비우고 받음', async () => {
  const { syncKv } = await import('../public/js/lib/sync-kv.js'); put('aiCache', { a: { at: 1, j: { text: '가'.repeat(3000) } } }); room = size(mem) + 100;
  const value = { '2027-01-01': [{ t: '다른 기기에서 적은 할 일 '.repeat(20), done: false }] }; await syncKv({ rows: [{ key: 'todos', value, updated_at: '2027-01-01T01:00:00Z' }], keys: ['todos'], uid: 'u', upsert: async () => [] });
  assert.deepEqual(get('todos'), value); assert.equal('md.aiCache' in mem, false);
});
await test('실전쌤 답 사본을 남길 공간이 없으면 조용히 건너뜀(나갈 때 막지 않음)', async () => {
  put('aiCache', { a: 1 }); room = size(mem) + 20; store.set('aiCache', { a: 1, b: '가'.repeat(100) }); await new Promise(ok => setTimeout(ok, 5));
  assert.equal(localChangesPending(), false); assert.deepEqual(toasts, []); assert.deepEqual(store.get('aiCache', {}), {});
});

// ── 2028 수학 배열 ──
await test('2028 수학: 새 시험은 22~30번 단답형으로 시작하고, 배열이 적히지 않은 옛 기록은 예전 배열로 읽음', () => {
  const setup = readFileSync(new URL('../public/js/exam/setup.js', import.meta.url), 'utf8');
  assert.match(setup, /CFG0 = \{[^\n]*mathLayout: 'sample28'/); assert.match(setup, /mathLayout !== 'practice' \|\| !cfg\.mathLayoutChosen\) cfg\.mathLayout = 'sample28'/);
  assert.deepEqual(subjectSpec('y28', 'math', 'sample28').short, [22, 23, 24, 25, 26, 27, 28, 29, 30]); const old = { subject: '수학', type: 'suneung', sys: 'y28' };
  assert.deepEqual([16, 23, 29].map(q => shortRecord(old, q)), [true, false, true]); assert.deepEqual([16, 23, 29].map(q => shortRecord({ ...old, mathLayout: 'sample28' }, q)), [false, true, true]);
});
console.log(bad ? `FX3 STUDY ${bad} FAILED` : `FX3 STUDY OK (${pass})`);
process.exit(bad ? 1 : 0);
