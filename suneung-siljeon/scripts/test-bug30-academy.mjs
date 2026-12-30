// 학원용 버그 점검(2026-12-30): 두 기기에서 고친 시험, 학부모 글의 반 평균, 붙여 넣은 표의 머리글, 초대 코드, 화면을 떠난 뒤 온 응답
// 브라우저 없이 가짜 DOM과 가짜 서버로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-academy.mjs`
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const noop = () => {}, els = {}, toasts = [], mem = {}, many = {};
const cls = () => ({ add: noop, remove: noop, toggle: noop, contains: () => false });
const fakeEl = (o = {}) => ({ innerHTML: '', textContent: '', value: '', defaultValue: '', hidden: false, disabled: false, isConnected: true, classList: cls(), style: {}, dataset: {},
  setAttribute: noop, removeAttribute: noop, append: noop, remove: noop, addEventListener(k, f) { this['on' + k] = f; }, insertAdjacentHTML: noop, focus: noop, select: noop, scrollIntoView: noop, matches: () => false,
  querySelector: s => (s[0] === '#' ? find(s) : null), querySelectorAll: () => [], ...o });
// 화면(#app)에 그려진 id만 찾아져요
const find = s => els[s] || (/^#ac[\w]+$/.test(s) && els['#app'].innerHTML.includes(`id="${s.slice(1)}"`) ? (els[s] = fakeEl()) : null);
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
globalThis.document = { querySelector: s => find(s), querySelectorAll: s => many[s] || [], getElementById: id => els['#' + id] || null, createElement: () => fakeEl(), addEventListener: noop, body: fakeEl(), documentElement: fakeEl(), head: fakeEl(), visibilityState: 'visible' };
globalThis.MutationObserver = class { observe() {} disconnect() {} };
Object.assign(globalThis, { window: globalThis, location: { hash: '#academy', href: 'http://x/#academy', pathname: '/', search: '', origin: 'http://x' }, addEventListener: noop, removeEventListener: noop, scrollTo: noop, matchMedia: () => ({ matches: false, addEventListener: noop }) });
els['#app'] = fakeEl(); els['#tabs'] = fakeEl();

// ── 가짜 서버: from(표).select().eq()… 만 흉내 내요 ──
let db = {}, wait = null; const log = [];
const copy = v => structuredClone(v);
function from(table) {
  let op = 'select', body, one = false; const fs = [];
  const q = { select: () => q, order: () => q, limit: () => q, eq: (k, v) => (fs.push([k, v]), q), single: () => (one = true, q), maybeSingle: () => (one = true, q),
    insert: v => (op = 'insert', body = v, q), update: v => (op = 'update', body = v, q), delete: () => (op = 'delete', q), upsert: v => (op = 'upsert', body = v, q),
    then: (ok, no) => (async () => {
      log.push([op, table, copy(body)]); await wait?.(op, table);
      const all = db[table] ||= [], hit = all.filter(r => fs.every(([k, v]) => r[k] === v)); let out = hit;
      if (op === 'insert') { out = [].concat(body).map((r, i) => ({ id: `${table}-${all.length + i}`, ...r })); all.push(...out); }
      if (op === 'update') hit.forEach(r => Object.assign(r, body));
      if (op === 'delete') db[table] = all.filter(r => !hit.includes(r));
      if (op === 'upsert') { let r = all.find(o => o.exam_id === body.exam_id && o.roster_id === body.roster_id); if (!r) all.push(r = { id: `r-${all.length}` }); Object.assign(r, body); out = [r]; }
      return one && !out.length ? { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } } : { data: copy(one ? out[0] : out), error: null };
    })().then(ok, no) };
  const { then: _, ...first } = q; return first; // 진짜처럼 from()만으로는 요청이 나가지 않아요
}
globalThis.fx = { from, rpc: async (n, a) => { log.push([n, a]); return { data: 'o1', error: null }; }, toast: m => toasts.push(m), ask: async m => { asked.push(m); return answer; } };
const asked = []; let answer = true;
const names = [...new Set([...readFileSync(new URL('../public/js/lib/account.js', import.meta.url), 'utf8').matchAll(/^export (?:async )?(?:const|let|function) (\w+)/gm)].map(m => m[1]))];
const mine = { configured: 'true', currentUser: "()=>({id:'u1',user_metadata:{kind:'academy',name:'원장'}})", db: 'async()=>globalThis.fx', kind: "()=>'academy'", signedIn: '()=>true' };
const stub = names.map(n => `export const ${n}=${mine[n] || '()=>undefined'};`).join('');
const ui = readFileSync(new URL('../public/js/core/ui.js', import.meta.url), 'utf8'), uiNames = [...new Set([...ui.matchAll(/^export (?:async )?(?:const|let|function) (\w+)/gm)].map(m => m[1]))];
const mineUi = { toast: 'm=>globalThis.fx.toast(m)', ask: 'm=>globalThis.fx.ask(m)', icon: "()=>''", head: "(t='')=>t", I: '{}' };
const uiStub = uiNames.map(n => `export const ${n}=${mineUi[n] || '()=>undefined'};`).join(''), uri = s => 'data:text/javascript,' + encodeURIComponent(s);
registerHooks({ resolve(spec, ctx, next) {
  if (/(^|\/)account\.js$/.test(spec)) return { url: uri(stub), shortCircuit: true };
  if (/(^|\/)ui\.js$/.test(spec)) return { url: uri(uiStub), shortCircuit: true };
  return next(spec, ctx);
} });

const D = await import('../public/js/domain/academy.js'), P = await import('../public/js/domain/academy-paste.js'), A = await import('../public/js/lib/academy.js');
const X = await import('../public/js/views/academy-exam.js'), V = await import('../public/js/views/academy.js'), PR = await import('../public/js/views/academy-parent.js'), RO = await import('../public/js/views/academy-roster.js');
let pass = 0, bad = 0; const test = async (name, f) => { try { await f(); pass++; console.log('  ok   ' + name); } catch (e) { bad++; console.log('  FAIL ' + name + '\n       ' + String(e?.message || e).split('\n').slice(0, 8).join('\n       ')); } finally { wait = null; for (const k of Object.keys(els)) if (k !== '#app' && k !== '#tabs') delete els[k]; answer = true; asked.length = toasts.length = log.length = 0; } };
const tick = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

const st = ['김민준', '박서준', '이서연'].map((name, i) => ({ id: 's' + i, org_id: 'o1', class_id: 'c1', name, grade: '중2', parent_contact: `010-0000-000${i}` }));
const exam = (o = {}) => ({ id: 'e1', org_id: 'o1', class_id: 'c1', n: 5, choices: 5, answers: [1, 2, 3, 4, 5], points: [20, 20, 20, 20, 20], tags: ['', '', '', '', ''], title: '단원평가', subject: '수학', exam_date: '2026-12-20', ...o });
const res = (x, s, a) => ({ id: 'r' + s, org_id: 'o1', exam_id: x.id, roster_id: s, answers: a, ...A.grade(x, a) });
const org = { id: 'o1', name: '가상학원', role: 'owner' }, c1 = { id: 'c1', org_id: 'o1', name: 'A반', grade: '중2', teacher_id: 'u1' };

// ── 두 기기에서 같은 시험을 고칠 때 ──
await test('시험 화면: 다른 기기에서 정답을 고친 뒤 열면 새 정답으로 점수를 보여 주고, 맞는 점수를 틀렸다고 하지 않음', async () => {
  const old = exam({ answers: [2, 2, 3, 4, 5] }), now = exam(); // 이 기기의 시험 목록은 옛 정답
  db = { ac_roster: copy(st), ac_exams: [copy(now)], ac_results: st.map(s => res(now, s.id, [1, 2, 3, 4, 5])) };
  els['.acload'] = fakeEl();
  const ctx = { org, cls: c1, exam: old, roster: st, back: noop, tab: 'report' };
  await X.examPage(ctx); const html = els['#app'].innerHTML;
  assert.match(html, /<small>평균<\/small><b>100점<\/b>/); assert.doesNotMatch(html, /지금 정답·배점과 맞지 않는/); assert.deepEqual(ctx.exam.answers, now.answers);
});
const form = (x, o = {}) => { const box = v => fakeEl({ value: String(v), defaultValue: String(v) }), btn = fakeEl();
  const f = fakeEl({ isConnected: false, elements: { t: box(x.title), s: box(x.subject), d: box(x.exam_date), n: box(x.n), k: box(x.choices), a: box(x.answers.join('')), p: box(x.points[0]), tg: box(''), ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, box(v)])) }, querySelector: q => (q === 'button.pri' ? btn : null) });
  for (const k of ['#acxa', '#acxw', '#acxp', '#acback']) els[k] = fakeEl(); els['#acx'] = f; return f; };
const store = () => ({ exam: async id => copy((await from('ac_exams').select().eq('id', id).single()).data), exams: A.exams, results: A.results, saveResult: A.saveResult, saveExam: A.saveExam });
await test('시험 수정: 여는 사이 다른 기기에서 정답을 고쳤으면 덮어쓰기 전에 묻고, 취소하면 정답과 점수가 그대로', async () => {
  const old = exam({ answers: [2, 2, 3, 4, 5] }), now = exam();
  db = { ac_exams: [copy(now)], ac_results: st.map(s => res(now, s.id, [1, 2, 3, 4, 5])) };
  const f = form(old, { t: '단원평가 A' }); answer = false;
  X.examEdit({ org, cls: c1, exam: old, back: noop }, store()); await f.onsubmit({ preventDefault: noop });
  assert.equal(asked.length, 1); assert.match(asked[0], /다른 기기/); assert.deepEqual(db.ac_exams[0].answers, now.answers); assert.deepEqual(db.ac_results.map(r => r.score), [100, 100, 100]);
  answer = true; await f.onsubmit({ preventDefault: noop }); assert.equal(db.ac_exams[0].title, '단원평가 A'); assert.deepEqual(db.ac_results.map(r => r.score), [80, 80, 80]);
});
await test('시험 수정: 그사이 바뀐 것이 없으면 묻지 않고, 이어서 두 번 저장해도 묻지 않음', async () => {
  const x = exam(); db = { ac_exams: [copy(x)], ac_results: [] };
  const f = form(x, { a: '12344' }); X.examEdit({ org, cls: c1, exam: x, back: noop }, store());
  await f.onsubmit({ preventDefault: noop }); await f.onsubmit({ preventDefault: noop });
  assert.deepEqual(asked, []); assert.deepEqual(db.ac_exams[0].answers, [1, 2, 3, 4, 4]);
});

await test('다시 채점: 학생 답이 남아 있지 않은 옛 기록은 0점으로 바꾸지 않고 저장된 점수를 둠', async () => {
  const x = exam(), saved = [], rows = [{ id: 'r1', roster_id: 's0', answers: [], score: 85, max: 100, wrong: [3] }, { id: 'r2', roster_id: 's1', answers: [1, 2, 3, 4, 5], score: 80, max: 100, wrong: [5] }];
  const r = await X.regrade(x, { results: async () => rows, saveResult: async v => { saved.push([v.roster_id, v.score]); return v; } });
  assert.deepEqual(saved, [['s1', 100]]); assert.equal(r.done, 1);
});

// ── 학부모에게 나가는 글 ──
await test('학부모 리포트·문자: 채점한 학생이 1~2명이면 반 평균으로 다른 학생 점수를 알 수 있어 넣지 않음', () => {
  const x = exam(), two = { e1: { s0: res(x, 's0', [1, 2, 3, 4, 5]), s1: res(x, 's1', [1, 2, 1, 1, 1]) } };
  const rep = D.parentReport(st[0], [x], two, st), t = D.parentText(rep, { org: '가상학원' });
  assert.match(t, /단원평가 100\/100점/); assert.doesNotMatch(t, /반 평균|70%/);
  assert.doesNotMatch(D.parentSmsRows(st, [x], two)[1][3], /반 평균/);
  many['[data-pr]'] = []; for (const k of ['#acmsg', '#acmsgb', '#acnote', '#acback', '#acprp', '#accopy']) els[k] = fakeEl();
  PR.parentOne({ org, cls: c1, teacher: '' }, st[0], { exams: [x], results: two }, noop, st);
  assert.doesNotMatch(els['#app'].innerHTML, /70%/); assert.doesNotMatch(els['#acmsg'].value, /반 평균/);
  const three = { e1: { ...two.e1, s2: res(x, 's2', [1, 2, 3, 1, 1]) } };
  assert.match(D.parentText(D.parentReport(st[0], [x], three, st)), /반 평균 67%/); // 100, 40, 60
});
await test('학부모 리포트 흐름 그림: 채점한 학생이 적은 시험이 섞이면 반 평균 선도 그리지 않음', () => {
  const x = exam(), y = exam({ id: 'e2', exam_date: '2026-12-27', title: '2차' }), R = (e, k) => Object.fromEntries(st.slice(0, k).map((s, i) => [s.id, res(e, s.id, [1, 2, 3, 4, 5].map((v, j) => (j < i ? 0 : v)))]));
  const draw = k => { PR.parentOne({ org, cls: c1, teacher: '' }, st[0], { exams: [y, x], results: { e1: R(x, k), e2: R(y, 3) } }, noop, st); return els['#app'].innerHTML; };
  assert.match(draw(3), /class="avg"/); assert.doesNotMatch(draw(2), /class="avg"/); assert.match(draw(2), /class="me"/);
});

// ── 엑셀 붙여넣기 ──
await test('답 붙여넣기: 문항 번호 머리글이 두 번 나오면(서술형, 맞음·틀림 칸) 뒤 칸이 답을 덮지 않음', () => {
  const two = '\t객관식\t\t\t\t\t서술형\t\n이름\t1\t2\t3\t4\t5\t1\t2\n김민준\t1\t3\t2\t4\t5\t4\t0', ox = '이름\t1\t2\t3\t4\t5\t1\t2\t3\t4\t5\n김민준\t1\t3\t2\t4\t5\t1\t0\t1\t1\t1';
  for (const t of [two, ox]) assert.deepEqual(P.parsePasted(t, st, 5).rows.map(r => r.ans), [[1, 3, 2, 4, 5]]);
});

await test('답 붙여넣기: 문항 번호 칸이 빠진 표는 빠진 문항이 모두 오답이 되므로 채우기 전에 알림', () => {
  const p = P.parsePasted('이름\t1\t2\t3\t4\n김민준\t1\t3\t2\t4', st, 5); assert.deepEqual(p.rows[0].ans, [1, 3, 2, 4, 0]); assert.deepEqual(p.short, ['김민준(4/5)']);
  assert.match(P.pasteSummary(p, P.planFill(p, {}, 5)), /답이 문항 수보다 적은 줄: 김민준\(4\/5\)/);
  assert.deepEqual(P.parsePasted('이름\t1\t2\t3\t4\t5\n김민준\t1\t3\t2\t4\t', st, 5).short, [], '마지막 문항을 비운 학생은 알리지 않음');
});

await test('답 붙여넣기: 머리글 없이 이름·답·점수·등수를 복사하면 등수를 1번 답으로 읽지 않음', () => {
  const a = '1224213125', read = (t, n) => P.parsePasted(t, st, n);
  for (const sep of ['\t', ',']) assert.deepEqual(read(['김민준', a, '97', '5'].join(sep), 10).rows.map(r => r.ans.join('')), [a]);
  assert.deepEqual(read(`2\t김민준\t${a}\t7\t6`, 10).rows.map(r => r.ans.join('')), [a], '한 자리 점수와 등수');
  let p = read(`김민준\t${a.slice(1)}\t97\t5`, 10); assert.equal(p.rows.length, 0); assert.deepEqual(p.over, ['김민준'], '한 문항을 빠뜨린 줄은 채우지 않고 알림');
  p = read('김민준\t13245\t80\t2', 5); assert.equal(p.rows.length, 0, '문항이 적으면 학번과 구분할 수 없어 채우지 않음'); assert.deepEqual(p.over, ['김민준']);
  p = read('김민준\t1.22421E+19\t97\t5', 20); assert.deepEqual(p.sci, ['김민준']);
  assert.deepEqual(read('김민준\t20301\t1\t3\t2\t4\t5', 5).rows[0].ans, [1, 3, 2, 4, 5], '학번 뒤 문항마다 한 칸은 그대로');
  assert.deepEqual(read('김민준\t85\t1\t3\t\t4\t\t\t\t2\t\t', 10).rows[0].ans, [1, 3, 0, 4, 0, 0, 0, 2]);
});

await test('명단 붙여넣기: 머리글 없는 표의 성별 칸을 학년으로 넣지 않고, 이름이 첫 칸이 아닌 표도 이름 칸을 찾음', () => {
  assert.deepEqual(P.parseRoster('김민준\t남\t고2\t010-0000-1111\n이서연\t여\t고2\t'), [{ name: '김민준', grade: '고2', contact: '010-0000-1111' }, { name: '이서연', grade: '고2', contact: '' }]);
  assert.deepEqual(P.parseRoster('1\t여\t이서연\t고2')[0], { name: '이서연', grade: '고2', contact: '' });
  for (const t of ['학교\t이름\n한빛고\t김민준', '번호\t성별\t이름\n1\t남\t김민준', '성별,성명\n남,김민준', '성별,반,성명\n남,A반,김민준']) assert.deepEqual(P.parseRoster(t).map(s => [s.name, s.contact]), [['김민준', '']], t);
});

// ── 초대 코드 ──
await test('초대 코드: 띄어쓰기·소문자·전각·하이픈이 섞여도 8자로 보내고, 칸이 코드 끝을 자르지 않음', async () => {
  for (const c of [' abcd2345', 'ABCD 2345', 'abcd-2345', 'ＡＢＣＤ２３４５', 'ABCD2345\n']) { log.length = 0; await A.joinOrg(c, ''); assert.equal(log[0][1].p_code, 'ABCD2345', JSON.stringify(c)); }
  const src = readFileSync(new URL('../public/js/views/academy.js', import.meta.url), 'utf8');
  assert.ok(+/<input name="c"[^>]*maxlength="(\d+)"/.exec(src)[1] >= 20);
});

// ── 이름·제목에 적힌 태그 ──
await test('학생·반·시험 이름에 태그를 적어도 모든 학원 화면에서 글자로만 보임', async () => {
  const B = '<img src=x onerror=1>', Q = '"><svg onload=1>', evil = st.map((s, i) => ({ ...s, name: B + (i > 1 ? '' : i), grade: Q, parent_contact: '010-0000-0000' + B }));
  const x = exam({ title: B, subject: Q, n: 10, answers: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5], points: Array(10).fill(10), tags: Array(10).fill(B), exam_date: '2026-12-20' }), y = { ...x, id: 'e2', exam_date: '2026-12-27' };
  const by = Object.fromEntries(evil.map((s, i) => [s.id, res(x, s.id, [2, 2, 2, 2, 2, 2, 2, 2, 2, i])])), data = { exams: [y, x], results: { e1: by, e2: by } }, o = { ...org, name: B }, c = { ...c1, name: Q, grade: B }, ctx = { org: o, cls: c, exam: x, roster: evil, teacher: B };
  const [BK, G, S, T, C, M] = await Promise.all(['book', 'grade', 'sheet', 'types', 'crowd', 'move'].map(f => import(`../public/js/views/academy-${f}.js`)));
  const Z = D.classStats(x, evil, by), L = D.nameLabels(evil), pages = { 명단: RO.rosterTable(evil), 복사: M.moveHtml(evil), 리포트목록: PR.parentListHtml(evil, data), 성적표: BK.bookHtml(evil, data, [{ ...x, id: 'e3', exam_date: '2026-12-29' }, y, x]), 채점: G.gradeHtml(x, evil, by), 인쇄: S.printHtml(o, c, x, evil, by), 개인: S.onesHtml(ctx, evil, by, Z), 유형: T.typeHtml(x, evil, by), 쏠림: C.crowdHtml(x, Z, L) + C.rushHtml(x, Z, L) + C.keyHtml(x, Z), 다음시험: V.nextExamHtml(x, 3, 3) };
  PR.parentOne(ctx, evil[0], data, noop, evil); pages.리포트 = els['#app'].innerHTML;
  els['.acload'] = fakeEl(); db = { ac_roster: evil, ac_exams: [x], ac_results: Object.values(by) }; await X.examPage({ ...ctx, back: noop, tab: 'report' }); pages.시험 = els['#app'].innerHTML; form(x); X.examEdit({ org: o, cls: c, exam: x, back: noop }); pages.수정 = els['#app'].innerHTML;
  for (const [k, h] of Object.entries(pages)) { assert.ok(h.length > 100, k); assert.doesNotMatch(h, /<img src=x|<svg onload/, k); }
});

// ── 화면을 떠난 뒤 온 응답 ──
await test('명단 삭제: 응답을 기다리는 동안 다른 화면으로 갔으면 그 화면을 덮지 않음', async () => {
  db = { ac_roster: copy(st) }; let n = 0; const b = fakeEl({ dataset: { del: 's0' } }); many['[data-del]'] = [b];
  RO.wireRoster(st, { reload: () => { n++; }, fail: noop }); wait = async op => { if (op === 'delete') b.isConnected = false; };
  await b.onclick(); assert.equal(n, 0); assert.equal(db.ac_roster.length, 2);
  b.isConnected = true; wait = null; b.dataset.del = 's1'; RO.wireRoster(st, { reload: () => { n++; }, fail: noop }); await b.onclick(); assert.equal(n, 1); many['[data-del]'] = [];
});
await test('명단 수정: 고친 칸만 저장해서, 다른 기기에서 바꾼 학부모 연락처가 옛 번호로 돌아가지 않음', async () => {
  db = { ac_roster: copy(st) }; db.ac_roster[0].parent_contact = '010-0000-9999'; // 다른 기기에서 새 번호로 바꿈
  const input = v => fakeEl({ value: v }), btn = fakeEl(), f = fakeEl({ elements: { n: input('김민준'), g: input('중3'), p: input('010-0000-0000') }, querySelector: q => (q === 'button.pri' ? btn : fakeEl()) });
  const tr = fakeEl({ querySelector: () => f }), ed = fakeEl({ dataset: { ed: 's0' }, closest: () => tr }); many['[data-ed]'] = [ed];
  RO.wireRoster(st, { reload: noop, fail: e => { throw e; } }); ed.onclick(); await f.onsubmit({ preventDefault: noop }); many['[data-ed]'] = [];
  assert.equal(db.ac_roster[0].grade, '중3'); assert.equal(db.ac_roster[0].parent_contact, '010-0000-9999');
});
await test('반 만들기: 기다리는 동안 다른 반을 열었으면 새 반 화면으로 바꾸지 않음(다른 반에 등록되는 것 방지)', async () => {
  V.resetAcademy(); mem['md.acOrg'] = '"o1"';
  db = { ac_members: [{ user_id: 'u1', role: 'owner', name: '원장', org }], ac_classes: [copy(c1)], ac_invites: [], ac_roster: [], ac_exams: [] };
  const f = fakeEl({ elements: { n: fakeEl({ value: 'B반' }), g: fakeEl({ value: '' }) } }), row = fakeEl({ dataset: { cls: 'c1' } }), btn = fakeEl(); f.querySelector = () => btn;
  for (const k of ['#acnewc', '#acswitch', '#acback', '#acdelc', '#acpaste', '#acadd', '#acaddnew', '#acfilltel', '#acprev']) els[k] = k === '#acnewc' ? f : fakeEl();
  many['[data-cls]'] = [row]; await V.academy(); await tick(); assert.match(els['#app'].innerHTML, /반 만들기/);
  let open; const hold = new Promise(r => { open = r; }); wait = async op => { if (op === 'insert') await hold; };
  const p = f.onsubmit({ preventDefault: noop, target: f }); await tick(5); row.onclick(); await tick(); assert.match(els['#app'].innerHTML, /<h1>A반<\/h1>/);
  open(); await p; await tick(); assert.equal(db.ac_classes.length, 2); assert.match(els['#app'].innerHTML, /<h1>A반<\/h1>/, 'A반 화면이 그대로 있어야 해요');
});

await test('스터디방 순위: 잘못 돌린 타이머 기록을 지워 오늘이 0분이 되면 순위의 시간도 0으로 고침', async () => {
  const R = await import('../public/js/lib/room.js'), sent = () => log.filter(l => l[1] === 'sr_daily').map(l => l[2].map(r => [r.day, r.sec]));
  await R.pushDays({ '2026-12-29': 0, '2026-12-30': 0 }, true); assert.deepEqual(sent(), [], '올린 적이 없으면 0을 보내지 않음(다른 기기 기록을 덮지 않게)');
  await R.pushDays({ '2026-12-29': 60, '2026-12-30': 18000 }, true); await R.pushDays({ '2026-12-29': 60, '2026-12-30': 0 }, true);
  assert.deepEqual(sent().at(-1), [['2026-12-29', 60], ['2026-12-30', 0]]);
});

console.log(`\n${pass} 통과, ${bad} 실패`); process.exit(bad ? 1 : 0);
