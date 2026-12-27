// 두 번째 시험까지 이어지는 길: 홈의 다음 할 일, 채점 결과의 날짜 잡기, 학원의 다음 시험 만들기·연습 이름, 사진 채점에 걸린 시간
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-fx5.mjs`
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';

const noop = () => {}, mem = {}, toasts = [], made = [];
const el = (o = {}) => ({ textContent: '', innerHTML: '', value: '', dataset: {}, style: {}, isConnected: true, hidden: false, elements: {}, validity: {}, files: [], classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, listeners: {},
  addEventListener(n, f) { this.listeners[n] = f; }, removeEventListener: noop, setAttribute: noop, append: noop, remove: noop, focus: noop, click() { return this.onclick?.({ currentTarget: this, target: this }); }, scrollIntoView: noop, insertAdjacentHTML: noop, insertAdjacentElement: noop, matches: () => false, closest: () => null, querySelector: () => el(), querySelectorAll: () => [], getAttribute: () => null, getBoundingClientRect: () => ({}), ...o });
let html = '', seen = {};
const app = el(); Object.defineProperty(app, 'innerHTML', { get: () => html, set: v => { html = v; for (const k in seen) (Array.isArray(seen[k]) ? seen[k] : [seen[k]]).forEach(x => { x.isConnected = false; }); seen = {}; } });
const attr = (tag, name) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1];
const fixed = {}; const one = s => { if (fixed[s]) return fixed[s]; if (s === '#app') return app; const m = /^#([\w-]+)$/.exec(s), c = /^((?:\.[\w-]+)+)$/.exec(s);
  const tag = m ? new RegExp(`<[^>]*id="${m[1]}"[^>]*>`).exec(html)?.[0] : c ? [...html.matchAll(/<[^>]*class="([^"]*)"[^>]*>/g)].find(x => s.slice(1).split('.').every(k => x[1].split(/\s+/).includes(k)))?.[0] : null;
  if (!tag) return s === '#tabs' ? el() : null; return (seen[s] ||= el({ value: attr(tag, 'value') ?? '', hidden: /\shidden\b/.test(tag) })); };
const many = s => { const m = /^\[(data-[\w-]+)\]$/.exec(s); if (!m) return []; const k = m[1].slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase());
  return (seen[s] ||= [...html.matchAll(new RegExp(`${m[1]}="([^"]*)"`, 'g'))].map(x => el({ dataset: { [k]: x[1] } }))); };
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const body = el({ dataset: { view: '' }, append: t => toasts.push(t) });
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', querySelector: one, querySelectorAll: many, getElementById: () => null, createElement: () => { const e = el(); made.push(e); return e; }, body, documentElement: el(), head: el(), activeElement: null });
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, history: { replaceState: noop, pushState: noop }, addEventListener: noop, removeEventListener: noop, scrollTo: noop, scrollBy: noop, matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, cancelAnimationFrame: noop, MutationObserver: class { observe() {} disconnect() {} } });
const get = k => JSON.parse(mem['md.' + k] ?? 'null'), put = (k, v) => { mem['md.' + k] = JSON.stringify(v); }, clear = () => { for (const k in mem) delete mem[k]; };

const { CONFIG } = await import('../public/js/config.js'); CONFIG.SUPABASE_URL = CONFIG.SUPABASE_ANON_KEY = ''; // 이 기기에만 저장하는 방식
const { S } = await import('../public/js/core/state.js'), U = await import('../public/js/core/util.js'), M = await import('../public/js/domain/model.js');
const { startOwner } = await import('../public/js/exam/draft.js'); // 저장소를 비운 뒤 이 탭이 기억하는 임시 답안도 맞춰요
let pass = 0, bad = 0; const only = process.argv[2];
const test = async (name, f) => { if (only && !name.includes(only)) return; clear(); toasts.length = 0; html = ''; seen = {}; S.run = null; startOwner(); try { await f(); pass++; console.log('  ok   ' + name); } catch (e) { bad++; console.log('  FAIL ' + name + '\n       ' + String(e?.stack || e).split('\n').slice(0, 9).join('\n       ')); } };
const day = n => U.addDays(U.today(), n);
const rec = (o = {}) => ({ id: 'r' + (o.id ?? 1), date: day(0), type: 'suneung', sys: 'y28', subject: '국어', title: '국어', score: 80, max: 100, right: 36, total: 45, wrong: [], used: 4000, ...o });

// ── 홈: 두 번째 시험 ──
const { registerViews } = await import('../public/js/core/router.js'); registerViews({ setup: noop, home: noop, omrscan: noop, exams: noop, records: noop });
const { home, nextStep } = await import('../public/js/views/home.js'), { quickConfig } = await import('../public/js/exam/setup.js');
await test('홈: 기록이 1~2개면 방금 본 과목을 한 번 더 권하고, 복습·목표·오래된 과목이 있으면 그것이 먼저', () => {
  const next = (recs, o = {}) => nextStep({ recs, day: day(0), ...o });
  assert.equal(next([]), null, '기록이 없으면 권하지 않음');
  assert.deepEqual([next([rec()]).kind, next([rec()]).sub, next([rec()]).n], ['more', '국어', 1]);
  assert.equal(next([rec(), rec({ id: 2 })]).n, 2); assert.deepEqual([next([rec(), rec({ id: 2, subject: '수학' })]).sub, next([rec(), rec({ id: 2, subject: '수학' })]).n], ['수학', 1]);
  assert.equal(next([rec(), rec({ id: 2 }), rec({ id: 3 })]), null, '같은 과목 3개부터는 권하지 않음');
  const day1 = ['국어', '수학', '영어', '한국사', '통합사회', '통합과학'].map((subject, id) => rec({ id, subject })); // 하루에 전 과목
  assert.deepEqual([next(day1).kind, next(day1).sub, next(day1).n], ['more', '통합과학', 1]); assert.equal(next([...day1, rec({ id: 7, date: day(-1), subject: '수학' }), rec({ id: 8, date: day(-2), subject: '영어' })]), null, '시험 본 날이 사흘이면 권하지 않음');
  assert.equal(next([rec()], { dueN: 2 }).kind, 'review'); assert.equal(next([rec()], { targets: { '국어': 90 } }).kind, 'goal'); assert.equal(next([rec({ date: day(-9) })]).kind, 'stale');
});
await test('홈: 두 번째 시험 카드가 보이고, 버튼은 지난번 과목으로 설정 화면만 열며 수학 배열은 건드리지 않음', () => {
  const open = (list, cfg) => { clear(); if (cfg) put('cfg', cfg); put('records', list); home(); return html; };
  const h = open([rec({ subject: '수학', title: '수학', total: 30, right: 24 })]);
  assert.match(h, /<h2 id="learn-next">두 번째 시험<\/h2>/); assert.match(h, /같은 구성의 시험 3회부터 분석에서 자주 틀리는 구간을 볼 수 있습니다\./); assert.match(h, /id="now-go">한 과목 연습</);
  one('#now-go').onclick(); assert.equal(get('cfg').subject, 'math'); assert.equal(get('cfg').scope, 'one'); assert.equal(S.run, null, '바로 시작하지 않음'); assert.equal(quickConfig('math').mathLayout, 'sample28');
  open([rec({ subject: '수학', title: '수학', total: 30, right: 24 })], { sys: 'y28', mathLayout: 'practice', mathLayoutChosen: true }); one('#now-go').onclick(); assert.equal(quickConfig('math').mathLayout, 'practice', '직접 고른 배열은 그대로');
  assert.match(open([rec(), rec({ id: 2 })]), /세 번째 시험/); assert.doesNotMatch(open([rec(), rec({ id: 2 }), rec({ id: 3 })]), /learn-next/);
});
await test('분석: 카드에 적은 대로 같은 구성 3회째부터 자주 틀리는 구간이 열림', async () => {
  const { records } = await import('../public/js/views/records.js'), show = n => { clear(); put('records', Array.from({ length: n }, (_, i) => rec({ id: i, date: day(i - n), score: 70, wrong: [{ q: 3, a: '1', k: '2', s: 2 }] }))); records(); return html; };
  assert.doesNotMatch(show(2), /많이 틀린 곳/); assert.match(show(3), /많이 틀린 곳/);
});

// ── 채점 결과: 다음 시험 날짜 ──
await test('채점 결과: 날짜만 고르면 시험 일정에 과목 이름으로 들어가고, 두 번 눌러도 하나만 남음', async () => {
  const { bindNextDate, nextDateBtn, nextDateForm } = await import('../public/js/exam/next-date.js'), { examList, nextExam } = await import('../public/js/widgets/stats.js');
  put('exams', [{ id: 'a', name: '6월 모의평가', date: day(100), memo: '' }]); html = nextDateBtn + nextDateForm(); bindNextDate('국어');
  const f = one('#nextdayf'), send = v => { one('#nextdayd').value = v; f.onsubmit({ preventDefault: noop }); const m = one('#nextdaym'); return m.innerHTML + m.textContent; };
  assert.equal(f.hidden, true); one('#nextday').onclick(); assert.equal(f.hidden, false);
  assert.match(send(''), /날짜를 골라 주세요/); assert.match(send(day(-1)), /오늘이나 그 뒤/); assert.equal(examList().length, 1);
  assert.match(send(day(7)), /국어 시험을 일정에 넣었습니다[\s\S]*id="nextdaycal">휴대폰 달력에 넣기</); assert.match(send(day(7)), /이미 시험 일정에 있는/);
  assert.deepEqual(examList().map(x => [x.name, x.date]), [['국어', day(7)], ['6월 모의평가', day(100)]]); assert.equal(nextExam().name, '국어'); assert.ok(examList()[0].id);
  assert.match(send(day(0)), /일정에 넣었습니다/); assert.doesNotMatch(one('#nextdaym').innerHTML, /nextdaycal/, '오늘 시험은 달력에 넣지 않음');
});
await test('채점 결과 화면에 "다음 시험 날짜 잡기"가 있고, 채점할 과목이 남았으면 숨김', async () => {
  const { resultView } = await import('../public/js/exam/score.js'), show = run => { S.run = run; html = ''; seen = {}; fixed['#cutbox'] = el({ querySelector: () => el({ elements: Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['c' + (i + 1), el()])) }) }); put('records', [rec()]); resultView(rec()); delete fixed['#cutbox']; return html; };
  assert.match(show(null), /id="nextday"[^>]*>다음 시험 날짜 잡기</); assert.match(html, /<form[^>]*id="nextdayf"[^>]* hidden>/); assert.ok(one('#nextdayf').onsubmit && one('#nextday').onclick, '버튼이 연결됨');
  assert.doesNotMatch(show({ mode: 'suneung', cfg: { scope: 'day' }, queue: [], i: 0, done: [{ saved: true }, { saved: false }] }), /id="nextday"/); S.run = null;
});

// ── 학원 ──
const { examEdit } = await import('../public/js/views/academy-exam.js'), V = await import('../public/js/views/academy.js'), D = await import('../public/js/domain/academy.js');
const last = (o = {}) => ({ id: 'e1', title: '12월 단원평가', subject: '영어', exam_date: '2026-12-20', n: 4, choices: 4, answers: [1, 2, 3, 4], points: [10, 20, 30, 40], tags: ['a'], ...o });
await test('다음 시험 만들기: 과목·문항 수·보기 수·배점은 지난 시험대로, 이름·날짜·정답은 비움', () => {
  const draw = o => { const field = v => el({ value: String(v) }); html = ''; seen = {}; fixed['#acx'] = el({ elements: { n: field(4), k: field(4), a: field(''), p: field(''), t: field(''), s: field(''), d: field(''), tg: field('') } }); examEdit({ org: { id: 'o' }, cls: { id: 'c' }, back: noop, ...o }); delete fixed['#acx']; return html; };
  const val = (h, n) => new RegExp(`<input name="${n}"[^>]*value="([^"]*)"`).exec(h)?.[1], h = draw({ from: last() });
  assert.deepEqual(['t', 's', 'd', 'n', 'a', 'p'].map(k => val(h, k)), ['', '영어', '', '4', '', '10,20,30,40']); assert.match(h, /<option selected>4<\/option>/); assert.match(h, /name="d" type="date" value="" required/); assert.match(h, /시험 만들기<\/button>/); assert.doesNotMatch(h, /시험 삭제/);
  assert.equal(val(draw({ from: last({ points: [25, 25, 25, 25] }) }), 'p'), '', '균등 배점은 비워 두면 문항 수를 바꿔도 100점'); assert.equal(val(draw({ from: last({ points: [5, 5, 5, 5] }) }), 'p'), '5');
  const blank = draw({}); assert.deepEqual(['s', 'n', 'p'].map(k => val(blank, k)), ['', '20', '']); assert.equal(val(blank, 'd'), U.today()); assert.match(blank, /placeholder="영어"/);
  assert.equal(val(draw({ exam: last() }), 'p'), '10,20,30,40'); assert.equal(val(draw({ exam: last({ points: [25, 25, 25, 25] }) }), 'p'), '25', '시험 수정은 전과 같음');
});
await test('다음 할 일: 가장 최근 시험의 채점이 끝났을 때만 다음 시험을 권함(결석한 학생은 시험 다음 날부터)', () => {
  const x = last(), h = (g, day) => !!V.nextExamHtml(x, g, 3, day);
  assert.equal(h(3, '2026-12-20'), true); assert.equal(h(2, '2026-12-20'), false); assert.equal(h(2, '2026-12-21'), true); assert.equal(h(0, '2026-12-25'), false); assert.equal(h(null, '2026-12-25'), false, '결과를 못 불러왔을 때');
  assert.match(V.nextExamHtml(last({ title: '<b>' }), 3, 3), /&lt;b&gt;/);
});
await test('연습 이름 3명: 명단 붙여 넣기 형식 그대로 읽히고 이름 경고가 없음', () => {
  const l = D.parseRoster(V.SAMPLE); assert.deepEqual(l.map(s => s.name), ['김연습', '이연습', '박연습']); assert.deepEqual(D.oddNames(l), []); assert.ok(l.every(s => !s.contact));
});
await test('사진 채점에 걸린 시간을 읽기 쉽게 적음', async () => {
  const { tookText } = await import('../public/js/views/academy-sheet.js');
  assert.deepEqual([400, 45e3, 6 * 6e4, 370e3, 3600e3, 3909e3].map(tookText), ['1초 걸렸습니다.', '45초 걸렸습니다.', '6분 걸렸습니다.', '6분 10초 걸렸습니다.', '1시간 걸렸습니다.', '1시간 5분 걸렸습니다.']);
});

console.log(`FX5 ${bad ? 'FAIL' : 'OK'} · ${pass}개 통과${bad ? `, ${bad}개 실패` : ''}`); process.exit(bad ? 1 : 0);
