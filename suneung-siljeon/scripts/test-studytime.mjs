// node scripts/test-studytime.mjs
// 공부 시간 계산: 자정 넘김·일시정지·25분 집중 상한·저장할 때 두 배로 세지 않기, 할 일 가져오기
import assert from 'node:assert/strict';
const mem = new Map(); let fail = () => false;
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { if (fail(k, v)) throw new Error("QuotaExceeded"); mem.set(k, String(v)); }, removeItem: k => mem.delete(k), key: i => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, serviceWorker: null }, configurable: true });
// 화면은 필요 없어요. 어떤 요소를 찾아도 아무 일도 하지 않는 가짜를 돌려줘요
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'isConnected' ? false : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : k in t ? t[k] : el()), set: (t, k, v) => { t[k] = v; return true; }, apply: () => el() });
const docOn = {};
globalThis.document = { title: '수능실전', body: { dataset: { view: 'home' }, classList: el(), append() {} }, documentElement: el(), querySelector: () => el(), querySelectorAll: () => [], getElementById: () => el(), createElement: () => el(), addEventListener(k, f) { (docOn[k] ||= []).push(f); }, visibilityState: 'visible' };
globalThis.window = globalThis; globalThis.location = { hash: '', href: 'http://localhost/', origin: 'http://localhost', search: '' }; globalThis.history = { replaceState() {} };
const winOn = {}; globalThis.addEventListener = (k, f) => { (winOn[k] ||= []).push(f); }; globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
const RealDate = Date; let now = 0;
globalThis.Date = class extends RealDate { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } };
const at = (s) => (now = new RealDate(s.replace(' ', 'T') + ':00').getTime());
const set = (k, v) => mem.set('md.' + k, JSON.stringify(v)), get = k => JSON.parse(mem.get('md.' + k) ?? 'null');
const M = await import('../public/js/domain/model.js'), study = await import('../public/js/views/study.js'), noise = await import('../public/js/views/noise.js'), { status } = await import('../public/js/views/challenge.js');
let n = 0; const t = (name, fn) => { mem.clear(); fn(); n++; console.log('  ok  ', name); };
const start = (s, more = {}) => { at(s); set('studyRun', { subject: '수학', start: now, t0: now, acc: 0, paused: false, focus: false, ...more }); };
// 화면의 일시정지·이어서 단추가 하는 일과 같아요
const pause = s => { at(s); const x = get('studyRun'); x.days = M.runDays(x); x.acc = M.runningSec(); x.paused = true; set('studyRun', x); };
const resume = s => { at(s); const x = get('studyRun'); x.days = M.runDays(x); x.paused = false; x.start = now; set('studyRun', x); };
const saved = () => Object.fromEntries(get('study').map(x => [x.date, x.sec]));

t('자정을 넘기면 실행 중에도 날짜별로 나눔', () => {
  start('2026-12-22 22:30'); at('2026-12-23 00:20');
  const m = M.dayTotals(3); assert.equal(m['2026-12-22'], 5400); assert.equal(m['2026-12-23'], 1200); assert.equal(M.runningSec(), 6600); assert.equal(M.studyToday(), 1200);
});
t('밤에 멈추고 다음 날 이어서 공부하면 실제로 공부한 날에 기록', () => {
  start('2026-12-22 22:00'); pause('2026-12-22 22:30'); resume('2026-12-23 09:00'); at('2026-12-23 11:00');
  study.saveStudy(); assert.deepEqual(saved(), { '2026-12-22': 1800, '2026-12-23': 7200 }); assert.equal(get('studyRun'), null);
});
t('자정을 걸쳐 합계가 30초 이상이면 짧은 날짜 조각도 저장', () => {
  for(const [before,after] of [[25,25],[10,40]]) {
    mem.clear();start('2026-12-22 23:59');const r=get('studyRun');
    r.start=r.t0=now+(60-before)*1000;set('studyRun',r);at('2026-12-23 00:00');now+=after*1000;
    assert.equal(study.saveStudy(),true);assert.deepEqual(saved(),{'2026-12-22':before,'2026-12-23':after});
  }
  mem.clear();start('2026-12-22 23:59');const r=get('studyRun');r.start=r.t0=now+45000;set('studyRun',r);at('2026-12-23 00:00');now+=14000;
  assert.equal(study.saveStudy(),true);assert.equal(get('study'),null);assert.equal(get('studyRun'),null);
});
t('날짜별 소수 초는 합계 반올림과 정확히 맞춤', () => {
  start('2026-12-22 23:59',{paused:true});assert.equal(study.finishStudyTimer('studyRun','수학',{'2026-12-22':25.6,'2026-12-23':24.6}),true);
  assert.deepEqual(saved(),{'2026-12-22':26,'2026-12-23':24});
});
t('시험장 소리 집중 타이머도 자정 양쪽의 짧은 조각을 기록', () => {
  at('2026-12-22 23:59');now+=35000;set('focus',{start:now,end:now+25*60000,sub:'수학',min:25});
  at('2026-12-23 00:00');now+=25000;assert.equal(noise.endFocus(false),50);
  assert.deepEqual(saved(),{'2026-12-22':25,'2026-12-23':25});
});
t('공부 화면을 벗어난 25분 집중은 만료 뒤 한 번만 기록하고 다음 타이머를 허용', () => {
  start('2026-12-22 22:00',{focus:true});at('2026-12-22 22:24');now+=59000;
  assert.match(M.otherTimer('pomo'),/실행 중/);assert.equal(get('study'),null);
  at('2026-12-22 22:26');
  assert.equal(M.otherTimer('pomo'),'');assert.equal(M.otherTimer('noise'),'');
  assert.equal(get('studyRun'),null);assert.deepEqual(saved(),{'2026-12-22':1500});
  assert.equal(get('study').length,1);
});
t('25분 집중은 켜 둔 채 잊어도 처음 25분만', () => {
  start('2026-12-22 20:00', { focus: true }); at('2026-12-23 08:00');
  assert.equal(M.runningSec(), 1500); assert.equal(M.studyToday(), 0); assert.equal(M.dayTotals(3)['2026-12-22'], 1500);
  study.saveStudy(true); assert.deepEqual(saved(), { '2026-12-22': 1500 });
});
t('50분 집중은 처음 50분까지만, min이 없는 옛 타이머는 25분', () => { start('2026-12-22 10:00', { focus: true, min: 50 }); at('2026-12-22 12:00'); assert.deepEqual(M.runDays(), { '2026-12-22': 3000 }); });
t('25분 집중이 자정을 걸치면 앞날부터 25분', () => { start('2026-12-22 23:50', { focus: true }); at('2026-12-23 07:00'); assert.deepEqual(M.runDays(), { '2026-12-22': 600, '2026-12-23': 900 }); });
t('예전 버전에서 시작한 타이머(days 없음)도 이어짐', () => {
  at('2026-12-23 10:00'); set('studyRun', { subject: '국어', start: now, t0: new RealDate('2026-12-23T08:00:00').getTime(), acc: 1800, paused: false }); at('2026-12-23 10:30');
  assert.equal(M.runningSec(), 3600); set('studyRun', { acc: 600, paused: true }); assert.equal(M.runningSec(), 600); set('studyRun', 'x'); assert.equal(M.runningSec(), 0);
});
t('저장하는 순간 시간이 두 배로 잡혀 챌린지가 끝나지 않음', () => {
  at('2026-12-23 09:00'); set('st.chal', { id: 'c', start: '2026-12-23', days: 1, min: 60 }); start('2026-12-23 10:00'); at('2026-12-23 10:35');
  study.saveStudy(); assert.ok(get('st.chal'), '35분인데 1시간 챌린지가 완주됨'); assert.equal((get('st.badges') || []).length, 0); assert.equal(status().todaySec, 2100);
});
t('저장 용량이 부족해도 타이머를 지우지 않고 지난 시간을 고정', () => {
  start('2026-12-22 23:50'); at('2026-12-23 00:20');
  fail = k => k === 'md.study';
  try { assert.equal(study.saveStudy(), false); } finally { fail = () => false; }
  assert.equal(get('study'), null);
  assert.equal(get('studyRun').pendingSave, true);
  at('2026-12-23 01:00');
  assert.equal(M.runningSec(), 1800);
  assert.equal(study.saveStudy(), true);
  assert.deepEqual(saved(), { '2026-12-22': 600, '2026-12-23': 1200 });
  assert.equal(get('studyRun'), null);
});
t('타이머 종료 쓰기만 실패해도 순공 기록을 되돌려 중복을 방지', () => {
  start('2026-12-23 10:00'); at('2026-12-23 10:15');
  set('study', [{ id: 1, subject: '국어', sec: 60, date: '2026-12-23' }]);
  fail = (k, v) => k === 'md.studyRun' && v === 'null';
  try { assert.equal(study.saveStudy(), false); } finally { fail = () => false; }
  assert.equal(get('study').length, 1);
  assert.equal(study.saveStudy(), true);
  assert.deepEqual(get('study').map(x => x.sec), [60, 900]);
});
t('원상 복구도 막혀 남은 기록은 다시 저장할 때 중복하지 않음', () => {
  start('2026-12-23 10:00'); at('2026-12-23 10:15');
  set('study', [{ id: 1, subject: '국어', sec: 60, date: '2026-12-23' }]);
  let written = false;
  fail = (k, v) => {
    if (k === 'md.studyRun' && v === 'null') return true;
    if (k === 'md.study') { if (written) return true; written = true; }
    return false;
  };
  try { assert.equal(study.saveStudy(), false); } finally { fail = () => false; }
  assert.equal(get('study').length, 2);
  assert.equal(M.studyToday(), 960);
  assert.equal(study.saveStudy(), true);
  assert.deepEqual(get('study').map(x => x.sec), [60, 900]);
});
t('시험장 소리의 집중 타이머 저장 실패 후에도 종료 시각이 유지됨', () => {
  at('2026-12-22 23:50'); set('focus', { start: now, end: now + 25 * 60000, sub: '수학', min: 25 });
  at('2026-12-23 00:05');
  fail = k => k === 'md.study';
  try { assert.equal(noise.endFocus(false), null); } finally { fail = () => false; }
  assert.equal(get('focus').pendingEnd, now);
  at('2026-12-23 01:00');
  assert.equal(noise.endFocus(false), 900);
  assert.deepEqual(saved(), { '2026-12-22': 600, '2026-12-23': 300 });
  assert.equal(get('focus'), null);
});
t('할 일은 마지막으로 적은 날 것만 권함', () => {
  at('2026-12-23 09:00'); const T = (t, done) => ({ t, done });
  set('todos', { '2026-12-21': [T('수학', false)], '2026-12-22': [T('수학', true)] }); assert.deepEqual(M.carryTodos(), { day: '', items: [] });
  set('todos', { '2026-12-21': [T('수학', false), T('영어', false)], '2026-12-22': [T('수학', true)] }); assert.deepEqual(M.carryTodos(), { day: '', items: [] });
  set('todos', { '2026-12-20': [T('국어', false)], '2026-12-21': [T('수학', false), T('영어', true)] }); assert.deepEqual(M.carryTodos(), { day: '2026-12-21', items: [T('수학', false)] });
  set('todos', { '2026-12-20': [T('국어', false)], '2026-12-21': [T('수학', false)], '2026-12-23': [T('수학', false)] }); assert.equal(M.carryTodos().items.length, 0); // 가져온 뒤 그 앞 날짜 것을 또 권하지 않음
  set('todos', { '2026-12-15': [T('옛일', false)] }); assert.equal(M.carryTodos().items.length, 0);
  set('todos', { '2026-12-22': [T('국어', false)], '2026-12-23': [T('국어', false)] }); assert.equal(M.carryTodos().items.length, 0);
});
t('자정이 지난 화면에서 고치면 보이던 날의 목록이 바뀜', () => {
  at('2026-12-23 00:10'); set('todos', { '2026-12-22': [{ t: '수학', done: false }] }); const l = M.todayTodos('2026-12-22'); l[0].done = true; M.setTodayTodos(l, '2026-12-22');
  assert.equal(get('todos')['2026-12-22'][0].done, true); assert.equal(get('todos')['2026-12-23'], undefined);
});
t('타이머는 하나만: 다른 것이 돌면 안내', () => {
  at('2026-12-23 10:00'); assert.equal(M.otherTimer('study'), '');
  set('st.pomoRun', { phase: 'focus', start: now, dur: 1500, paused: false }); assert.match(M.otherTimer('study'), /뽀모도로/); assert.match(M.otherTimer('noise'), /뽀모도로/); assert.equal(M.otherTimer('pomo'), '');
  set('st.pomoRun', { phase: 'break', start: now, dur: 300, paused: false }); assert.equal(M.otherTimer('study'), '');
  set('st.pomoRun', null); set('focus', { start: now, end: now + 6e5 }); assert.match(M.otherTimer('pomo'), /시험장 소리/); at('2026-12-23 11:00'); assert.equal(M.otherTimer('pomo'), '');
  start('2026-12-23 12:00'); assert.match(M.otherTimer('pomo'), /공부 탭/); pause('2026-12-23 12:10'); assert.equal(M.otherTimer('pomo'), '');
});
t('중복·범위 밖 오답을 빼고 복습일·해결 여부와 단원을 같은 기준으로 셈', () => {
  at('2026-12-23 10:00');
  const R=[{id:'a',date:'2026-12-22',subject:'수학',total:5,wrong:[{q:1},{q:'1'},{q:2},{q:3},{q:4},{q:5},{q:6},{q:-1}]}];
  set('notes',{'a:1':{status:'done'},'a:2':{unit:'수열',due:'2026-12-24'},'a:3':{unit:'수열'}});
  const summary=M.wrongSummary(R,true), items=M.wrongItems(R);
  assert.deepEqual([summary.total,summary.done,summary.open,summary.due],[5,1,4,3]);
  assert.deepEqual(items.map(x=>x.q),[1,2,3,4,5]);
  assert.equal(summary.units['수학 · 수열'],2);
  assert.equal(summary.zones['수학 1~5번'],4);
});
t('시험장 소리와 뽀모도로도 도는 중부터 순공을 같은 날짜·과목으로 셈', () => {
  at('2026-12-23 10:00'); set('focus',{start:now,end:now+25*60000,sub:'영어',min:25});
  at('2026-12-23 10:10');
  assert.equal(M.studyToday(),600);assert.deepEqual(M.liveStudyRows(),[{date:'2026-12-23',sec:600,subject:'영어'}]);
  noise.endFocus(false);assert.equal(M.studyToday(),600);assert.deepEqual(M.liveStudyRows(),[]);
  at('2026-12-23 00:10');set('st.pomoRun',{phase:'focus',subject:'국어',start:now-5*60000,dur:1500,left:900,days:{'2026-12-22':600},sid:'clock',paused:false});
  const rows=M.liveStudyRows();assert.deepEqual(rows,[{date:'2026-12-22',sec:600,subject:'국어'},{date:'2026-12-23',sec:300,subject:'국어'}]);
  assert.equal(M.dayTotals(2)['2026-12-22'],600);assert.equal(M.studyToday(),900);
  set('st.pomo',[{id:'pomo-clock-2026-12-22',date:'2026-12-22',sec:900}]);
  assert.equal(M.liveStudyRows().length,0,'일부 원상 복구 실패로 남은 기록을 다시 더하지 않음');
});
const router = await import('../public/js/core/router.js'), { score } = await import('../public/js/exam/score.js'), { S } = await import('../public/js/core/state.js');
t('채점을 마친 뒤 뒤로 가기가 분석과 채점 사이를 맴돌지 않음', () => {
  // 주소를 바꾸면 방문 기록이 쌓이고 hashchange가 나는 브라우저 흉내
  const page = globalThis.location, was = globalThis.history, view = () => document.body.dataset.view, fire = () => winOn.hashchange.forEach(f => f());
  let log = ['#home'], at = 0;
  const set = h => { log = [...log.slice(0, at + 1), h]; at++; };
  globalThis.location = { ...page, get hash() { return log[at]; }, set hash(v) { const h = '#' + String(v).replace(/^#/, ''); if (h !== log[at]) { set(h); fire(); } } };
  globalThis.history = { state: null, replaceState: (s, _, u) => { log[at] = u; }, back() { if (at) { at--; fire(); } } };
  try {
    router.registerViews({ home() {}, setup() {}, records() {}, result() {}, score });
    router.go('setup'); set('#score'); document.body.dataset.view = 'score'; S.run = null; router.go('records');
    assert.deepEqual([log, at], [['#home', '#setup', '#score', '#records'], 3]);
    history.back(); assert.deepEqual([view(), log[at], log.length], ['records', '#records', 4], '채점할 것이 없으면 분석으로 보내되 기록을 쌓지 않음');
    history.back(); assert.deepEqual([view(), at], ['setup', 1], '한 번 더 누르면 앞 화면으로 나감');
    // 주소가 아직 안 바뀐 이동은 지금처럼 쌓아서, 뒤로 가면 누르던 화면으로 돌아옴
    router.go('score'); assert.deepEqual([view(), log.slice(0, at + 1)], ['records', ['#home', '#setup', '#records']]); history.back(); assert.equal(view(), 'setup');
    // #score 주소로 바로 열어도 분석 하나만 남음
    log = ['#score']; at = 0; router.render(); assert.deepEqual([view(), log], ['records', ['#records']]);
    // 그리다 오류가 나도 다음 이동은 평소처럼 쌓임
    router.registerViews({ result() { throw new Error('x'); } }); assert.throws(() => { location.hash = 'result'; }); router.go('home'); assert.deepEqual(log, ['#records', '#result', '#home']);
  } finally { globalThis.location = page; globalThis.history = was; document.body.dataset.view = 'home'; }
});
const { readFileSync } = await import('node:fs'), mainSrc = readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const mainLine = name => { const x = mainSrc.match(new RegExp(`^(?:const|let) ${name} = .*$`, 'm')); assert.ok(x, 'main.js에 없음: ' + name); return x[0]; };
t('골라 둔 파일이 있으면 화면을 다시 그리지 않고, 날이 바뀌면 날짜를 쓰는 화면만 새로 그림', () => {
  let day = '2026-12-23', where = 'home', fields = [], dlg = null, drawn = 0, leave;
  const doc = { activeElement: null, visibilityState: 'visible' };
  const { typing, newDay } = new Function('document', '$', '$$', 'today', 'view', 'refresh', 'onNavigate',
    [mainLine('LIVE'), mainLine('READ'), mainLine('inUse'), mainLine('unsent'), mainLine('editingBook'), mainLine('typing'), mainLine('homeDay'), 'onNavigate(() => { homeDay = today(); });', mainLine('newDay'), 'return { typing, newDay };'].join('\n'))(
    doc, () => dlg, () => fields, () => day, () => where, () => { drawn++; leave(); }, f => { leave = f; });
  const file = n => ({ type: 'file', files: Array(n), value: n ? 'C:\\fakepath\\a.pdf' : '', defaultValue: '' }), text = (value, defaultValue = '') => ({ type: 'text', value, defaultValue });
  assert.equal(typing(), false); fields = [file(0), text('20', '20')]; assert.equal(typing(), false, '고른 파일이 없으면 새로 그림');
  fields = [file(1)]; assert.equal(typing(), true, '골라 둔 시험지 파일'); fields = [text('적던 글')]; assert.equal(typing(), true);
  fields=[]; where='workbook';
  doc.querySelector=selector=>selector.includes('.wb-problem')?{}:null;
  assert.equal(typing(),true,'선택지를 고르는 중인 문제집');
  doc.querySelector=()=>null;
  assert.equal(typing(),false,'필터나 편집 중인 문제 없는 목록');
  where='home';
  fields = []; newDay(); assert.equal(drawn, 0, '같은 날에는 그대로'); day = '2026-12-24';
  where = 'exam'; newDay(); where = 'home'; doc.visibilityState = 'hidden'; newDay(); doc.visibilityState = 'visible'; dlg = {}; newDay(); dlg = null; fields = [text('할 일')]; newDay(); assert.equal(drawn, 0, '시험 중·숨김·확인 창·적던 글');
  fields = []; newDay(); assert.equal(drawn, 1); newDay(); assert.equal(drawn, 1, '하루에 한 번만');
});
t('대량 오답의 홈 요약은 카드 객체 없이 모두 셈', () => {
  at('2026-12-23 10:00');
  const R=Array.from({length:5000},(_,i)=>({id:'scale'+i,date:'2026-12-22',subject:'국어',total:45,wrong:Array.from({length:45},(_,j)=>({q:j+1}))}));
  const t=performance.now(), s=M.wrongSummary(R), summaryMs=performance.now()-t, t2=performance.now(), all=M.wrongItems(R), cardsMs=performance.now()-t2;
  assert.deepEqual([s.total,s.open,s.due],[225000,225000,225000]); assert.equal(all.length,s.total);
  console.log('     22만 5천 문항 요약',Math.round(summaryMs)+'ms · 카드 객체 전부 구성',Math.round(cardsMs)+'ms');
});
const { fileKeys } = await import('../public/js/views/photo.js'), { registerViews, render } = await import('../public/js/core/router.js');
t('사진 고르기 단추는 Enter·Space로도 파일 창을 한 번 엶', () => {
  let opened = 0; const label = {}, inp = { closest: () => label, click: () => { opened++; } };
  const key = (key, repeat = false) => { let stopped = false; label.onkeydown({ key, repeat, preventDefault: () => { stopped = true; } }); return stopped; };
  fileKeys(inp); fileKeys(inp); assert.equal(key('Enter'), true); assert.equal(opened, 1); assert.equal(key(' '), true); assert.equal(opened, 2);
  key('Enter', true); assert.equal(opened, 2); assert.equal(key('Tab'), false); assert.equal(opened, 2); fileKeys(null);
});
// 숨긴 파일 칸은 Tab으로 갈 수 없어요. 감싼 label이 버튼으로 읽히고 키보드로 열리는지 모든 화면 코드에서 확인해요
const { readdirSync } = await import('node:fs');
t('숨긴 파일 칸을 감싼 단추는 모두 키보드로 닿고 열림', () => {
  const dir = new URL('../public/js/', import.meta.url), bad = []; let seen = 0;
  for (const f of readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.js'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const [, attrs] of src.matchAll(/<label([^>]*)>(?:(?!<\/?label).)*<input type="file"[^>]*\bhidden\b/g)) { seen++; if (!/tabindex="0"/.test(attrs) || !/role="button"/.test(attrs) || !/fileKeys\(|onkeydown|'keydown'/.test(src)) bad.push(f); }
  }
  assert.deepEqual(bad, []); assert.ok(seen >= 7, `찾은 단추 ${seen}개`);
});
t('앱을 켜 둔 채 날이 바뀌면 다시 볼 때 오늘 목록을 새로 그림', () => {
  let drawn = 0; registerViews({ notes: () => { drawn++; } });
  const find = document.querySelector, all = document.querySelectorAll, back = () => docOn.visibilitychange.forEach(f => f());
  document.querySelector = s => (s === '.dlg' ? null : find(s));
  at('2026-12-23 23:50'); render('notes'); assert.equal(drawn, 1); back(); assert.equal(drawn, 1);
  at('2026-12-24 07:00'); document.querySelectorAll = s => (s.startsWith('#app textarea') ? [{ type: 'text', value: '적던 답', defaultValue: '' }] : all(s)); back(); assert.equal(drawn, 1, '적던 글이 있으면 그대로');
  document.querySelectorAll = all; back(); assert.equal(drawn, 2); back(); assert.equal(drawn, 2);
  document.querySelector = find; document.body.dataset.view = 'home';
});
console.log(`STUDYTIME OK (${n})`); process.exit(0);
