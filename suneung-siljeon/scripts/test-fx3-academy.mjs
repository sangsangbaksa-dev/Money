// 학원 채점이 절반만 저장됐을 때: 다시 채점, 사진 채점 저장, 성적표·리포트 값, 문항 수 변경, 안내지 연결
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-fx3-academy.mjs`
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const noop = () => {}, els = {}, toasts = [], mem = {};
const cls = () => { const c = new Set(); return { add: k => c.add(k), remove: k => c.delete(k), toggle: (k, on) => (on ? c.add(k) : c.delete(k)), contains: k => c.has(k) }; };
const fakeEl = (o = {}) => ({ innerHTML: '', textContent: '', value: '', defaultValue: '', hidden: false, isConnected: true, classList: cls(), style: {}, dataset: {},
  setAttribute: noop, removeAttribute: noop, append: noop, remove: noop, addEventListener: noop, focus: noop, querySelector: () => null, querySelectorAll: () => [], ...o });
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
globalThis.document = { querySelector: s => els[s] || (s === '#tabs' ? fakeEl() : null), querySelectorAll: () => [], getElementById: id => els['#' + id] || null, createElement: () => fakeEl(), addEventListener: noop, body: fakeEl({ append: t => toasts.push(t.textContent) }), documentElement: fakeEl(), head: fakeEl(), visibilityState: 'visible' };
els['#app'] = fakeEl();
Object.assign(globalThis, { window: globalThis, location: { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' }, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }) });

const D = await import('../public/js/domain/academy.js'), BD = await import('../public/js/domain/academy-book.js');
const S = await import('../public/js/views/academy-sheet.js'), P = await import('../public/js/views/academy-paste.js'), G = await import('../public/js/views/academy-grade.js');
const X = await import('../public/js/views/academy-exam.js'), A = await import('../public/js/lib/academy.js');
let pass = 0, bad = 0; const test = async (name, f) => { try { await f(); pass++; console.log('  ok   ' + name); } catch (e) { bad++; console.log('  FAIL ' + name + '\n       ' + String(e?.message || e).split('\n').slice(0, 6).join('\n       ')); } };

const st = ['a', 'b', 'c'].map((id, i) => ({ id, name: ['김민준', '박서준', '이서연'][i], grade: '중2', parent_contact: '010-1111-222' + i }));
const exam = (o = {}) => ({ id: 'ex-1', org_id: 'o', n: 5, choices: 5, answers: [1, 2, 3, 4, 5], points: [20, 20, 20, 20, 20], tags: [], title: '단원평가', subject: '수학', exam_date: '2026-12-20', ...o });
const res = (x, a) => ({ answers: a, ...A.grade(x, a) });

// ── 다시 채점 ──
await test('다시 채점: 화면을 연 뒤에 고친 답을 옛 답으로 되돌리지 않고, 그사이 지운 결과를 되살리지 않음', async () => {
  const x = exam(), old = exam({ answers: [2, 2, 3, 4, 5] }), log = [];
  // 서버에는 화면을 연 뒤 a가 새 답으로 바뀌었고(점수도 맞음), c의 결과는 지워졌어요
  const rows = [{ id: 'ra', roster_id: 'a', ...res(x, [1, 2, 3, 4, 5]) }, { id: 'rb', roster_id: 'b', ...res(old, [1, 2, 3, 4, 1]) }];
  const r = await X.regrade(x, { results: async id => { assert.equal(id, 'ex-1'); return rows; }, saveResult: async v => { log.push([v.roster_id, v.answers.join(''), v.score]); return v; } });
  assert.deepEqual(log, [['b', '12341', 80]]); assert.deepEqual(r, { done: 1, left: 0, short: 0 });
});
await test('다시 채점: 문항을 늘렸을 때 뒤가 빈칸이 된 학생 수를 셈, 줄였다 되돌린 답은 세지 않음', async () => {
  const x = exam({ n: 6, answers: [1, 2, 3, 4, 5, 1], points: [10, 10, 10, 10, 10, 50] }), x5 = exam();
  const rows = [{ roster_id: 'a', ...res(x5, [1, 2, 3, 4, 5]) }, { roster_id: 'b', ...res(x5, [1, 2, 3, 4, 5, 2]) }, { roster_id: 'c', ...res(x, [1, 2, 3, 4, 5, 1]) }], got = [];
  let fail = true; const io = { results: async () => rows, saveResult: async v => { if (fail && v.roster_id === 'b') throw new Error('Failed to fetch'); got.push(v.roster_id + v.score); return v; } };
  assert.deepEqual(await X.regrade(x, io), { done: 1, left: 1, short: 1 }); assert.deepEqual(got, ['a50']);
  fail = false; got.length = 0; await X.regrade(x, io); assert.deepEqual(got, ['a50', 'b50']);
});

// ── 절반만 다시 채점된 시험의 성적표 ──
await test('정답을 고친 뒤 다시 채점이 절반만 저장돼도 누적 성적표·리포트·문자는 모두 지금 정답 기준', () => {
  const was = exam({ answers: [2, 2, 3, 4, 5] }), x = exam(), all = [1, 2, 3, 4, 5];
  const data = { [x.id]: { a: res(x, all), b: res(was, all), c: res(was, [2, 2, 3, 4, 5]) } }; // b·c는 아직 옛 정답 점수(80·100)
  const bk = BD.gradeBook(st, [x], data);
  assert.deepEqual(bk.rows.map(r => r.cells[0]), [100, 100, 80]); assert.deepEqual(bk.rows.map(r => r.rank), [1, 1, 3]); assert.deepEqual(bk.avg, [93]);
  const rep = D.parentReport(st[1], [x], data, st); assert.equal(rep.tries[0].pct, 100); assert.equal(rep.tries[0].avg, 93); assert.deepEqual(rep.tries[0].r.wrong, []);
  assert.match(D.parentSmsRows(st, [x], data).find(r => r[0] === '박서준')[3], /단원평가 100\/100점/);
});
await test('답이 남아 있지 않은 옛 기록과 정답을 넣지 않은 시험은 저장된 점수 그대로', () => {
  assert.equal(BD.liveResult(exam(), { score: 70, max: 100, wrong: [1], answers: [] }).score, 70);
  assert.equal(BD.liveResult(exam({ answers: [] }), { score: 70, max: 100, wrong: [1], answers: [1, 2, 3, 4, 5] }).score, 70);
  assert.equal(BD.liveResult(exam({ points: [] }), { score: 70, max: 100, wrong: [1], answers: [1, 2, 3, 4, 5] }).score, 70);
  assert.equal(BD.liveResult(exam(), undefined), undefined);
  assert.equal(BD.liveResult(exam(), { score: null, max: 0, wrong: [], answers: [1, 2, 3, 4, 1] }).score, 80);
});

// ── 사진 채점 저장 ──
const x = exam(), scan = io => { // 저장하지 않은 답안지 셋이 남아 있는 사진 채점 화면
  P.keepDraft(x.id, { rows: {}, scan: ['a', 'b', 'c'].map((sid, i) => ({ name: `${i}.jpg`, sid, ans: '1234' + (i + 1), warn: [], other: false })) }); toasts.length = 0;
  let html = '', save = null, done = 0; const by = {}, inp = fakeEl({ files: [], closest: () => fakeEl() });
  const out = fakeEl({ querySelector: s => (s === 'p' ? fakeEl() : null) }); Object.defineProperty(out, 'innerHTML', { get: () => html, set: v => { html = v; } });
  const btn = fakeEl({ addEventListener: (_, f) => { save = () => f({ currentTarget: btn }); } });
  Object.assign(els, { '#acscanf': inp, '#acscanl': out, '#acscansave': btn });
  S.wireScan({}, x, st, by, () => { done++; }, { io });
  return { by, html: () => html, save: () => save(), done: () => done, left: () => P.draftOf(x.id).scan.map(t => t.sid).join('') };
};
await test('사진 채점: 한 학생이 실패해도 나머지는 저장하고, 실패한 답안지만 남겨 다시 저장', async () => {
  const log = []; let gone = true;
  const v = scan({ saveResult: async r => { log.push(r.roster_id); if (gone && r.roster_id === 'a') throw new Error('new row violates row-level security policy for table "ac_results"'); return r; } });
  assert.match(v.html(), /읽은 답안지 3장/); await v.save();
  assert.deepEqual(log, ['a', 'b', 'c']); assert.deepEqual(Object.keys(v.by), ['b', 'c']); assert.equal(v.left(), 'a'); assert.match(v.html(), /읽은 답안지 1장/); assert.equal(v.done(), 0);
  assert.match(toasts.join(), /2명을 저장했습니다. 답안지 1장은 저장하지 못했습니다\(김민준\)/); assert.match(toasts.join(), /삭제된 학생·시험/); assert.doesNotMatch(toasts.join(), /잠시 뒤 다시/);
  gone = false; log.length = 0; toasts.length = 0; await v.save(); assert.equal(toasts.at(-1), '1명이 저장되었습니다.', '되살린 답안지만 저장할 때는 걸린 시간을 적지 않음'); assert.deepEqual(log, ['a'], '저장한 답안지를 또 보내지 않음'); assert.equal(v.done(), 1); assert.equal(v.left(), '');
});
await test('사진 채점: 연결이 끊기면 남은 답안지를 계속 보내지 않고 모두 남김', async () => {
  const log = []; const v = scan({ saveResult: async r => { log.push(r.roster_id); if (log.length > 1) throw new TypeError('Failed to fetch'); return r; } });
  await v.save(); assert.deepEqual(log, ['a', 'b']); assert.equal(v.left(), 'bc'); assert.match(toasts.join(), /1명을 저장했습니다. 답안지 2장은 저장하지 못했습니다. 인터넷 연결을 확인/); assert.equal(v.done(), 0); P.keepDraft(x.id, { scan: [] });
});

await test('사진 채점: 인식하지 못한 사진이 있으면 저장되지 않는다고 저장 전에 알림', async () => {
  const log = [], v = scan({ saveResult: async r => { log.push(r.roster_id); return r; } }), made = [], make = document.createElement;
  els['#acscanf'].files = [{ name: '흐린 사진.jpg' }]; globalThis.createImageBitmap = async () => { throw new Error('decode'); };
  await els['#acscanf'].onchange(); assert.match(v.html(), /읽은 답안지 4장/); assert.match(v.html(), /acscan bad/);
  document.createElement = () => { const say = fakeEl(), e = fakeEl({ querySelector: () => say, querySelectorAll: () => [fakeEl(), fakeEl()] }); made.push(say); return e; };
  v.save().catch(() => {}); await new Promise(ok => setTimeout(ok, 5)); document.createElement = make;
  assert.match(made.map(e => e.textContent).join(), /인식하지 못한 사진 1장은 저장되지 않습니다/); assert.deepEqual(log, [], '묻는 동안에는 저장하지 않음'); P.keepDraft(x.id, { scan: [] });
});

await test('사진 채점: 방금 이 화면에서 저장한 학생의 점수도 다른 답안지로 바꾸기 전에 물어봄', async () => {
  const log = [], v = scan({ saveResult: async r => { log.push(r.roster_id); if (r.roster_id === 'a') throw new Error('new row violates row-level security policy for table "ac_results"'); return r; } });
  const sel = fakeEl({ value: '' }), row = fakeEl({ dataset: { k: '0' }, lastElementChild: fakeEl(), querySelector: q => (q === 'select' ? sel : q === '.acpeek' ? null : fakeEl()) }), all = document.querySelectorAll, made = [], make = document.createElement;
  document.querySelectorAll = q => (q === '.acscan[data-k]' ? [row] : []); await v.save(); assert.equal(v.left(), 'a');
  sel.value = 'b'; sel.onchange(); log.length = 0; // 이름을 잘못 읽은 답안지로 보고 이미 저장한 학생을 골랐어요
  document.createElement = () => { const say = fakeEl(), e = fakeEl({ querySelector: () => say, querySelectorAll: () => [fakeEl(), fakeEl()] }); made.push(say); return e; };
  v.save().catch(() => {}); await new Promise(ok => setTimeout(ok, 5)); document.createElement = make; document.querySelectorAll = all;
  assert.match(made.map(e => e.textContent).join(), /이미 채점한 학생 1명/); assert.deepEqual(log, []); P.keepDraft(x.id, { scan: [] });
});

// ── 답 입력 "모두 저장" ──
await test('모두 저장: 명단에서 지워진 학생이 있어도 나머지는 저장하고 누구인지 알림', async () => {
  P.keepDraft(x.id, { rows: {} }); toasts.length = 0; let next = 0, press; const log = [];
  const rows = st.map(s => { const i = fakeEl(), b = fakeEl({ textContent: s.name }), sc = fakeEl(); return fakeEl({ dataset: { sid: s.id }, i, querySelector: q => (q === 'input' ? i : q === 'b' ? b : q === '.acsc' ? sc : null) }); });
  const all = document.querySelectorAll, btn = (els['#acsaveall'] = fakeEl({ addEventListener: (_, f) => { press = () => f({ target: btn }); } }));
  document.querySelectorAll = q => (q === '.acgr' ? rows : []);
  G.wireGrade(x, st, {}, () => { next++; }, { saveResult: async r => { log.push(r.roster_id); if (r.roster_id === 'a') throw new Error('insert or update on table "ac_results" violates foreign key constraint'); return r; } }); document.querySelectorAll = all;
  for (const r of rows) r.i.value = '12345';
  await press(); assert.deepEqual(log, ['a', 'b', 'c']); assert.equal(next, 0, '실패한 학생이 있으면 성적표로 넘어가지 않음'); assert.match(toasts.join(), /저장하지 못한 학생: 김민준\./);
});

await test('명단에서 지운 학생의 적다 만 답은 채점 탭을 열면 정리되어 시험 목록에 계속 뜨지 않음', () => {
  P.keepDraft(x.id, { rows: { gone: ['12', ''], a: ['12345', ''] } }); assert.equal(P.draftCount(x.id), 2);
  const rows = st.map(s => { const i = fakeEl({ value: s.id === 'a' ? '12345' : '', defaultValue: s.id === 'a' ? '12345' : '' }), b = fakeEl({ textContent: s.name }), sc = fakeEl(); return fakeEl({ dataset: { sid: s.id }, i, querySelector: q => (q === 'input' ? i : q === 'b' ? b : q === '.acsc' ? sc : null) }); });
  const all = document.querySelectorAll; document.querySelectorAll = q => (q === '.acgr' ? rows : []); G.wireGrade(x, st, { a: { id: 'r', ...res(x, [1, 2, 3, 4, 5]) } }, noop, {}); document.querySelectorAll = all;
  assert.equal(P.draftCount(x.id), 0); assert.equal(rows[0].i.value, '12345');
});
await test('반 성적표 점검 카드: 같은 이름 학생을 목록과 같은 이름표로 구분', async () => {
  const C = await import('../public/js/views/academy-crowd.js'), twin = [{ id: 'a', name: '김민준', grade: '중1' }, { id: 'b', name: '김민준', grade: '중2' }, { id: 'c', name: '이서연', grade: '중2' }];
  const y = exam({ n: 10, answers: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5], points: Array(10).fill(10) }), by = { a: res(y, [1, 2, 3, 4, 5, 1, 2, 2, 2, 2]), b: res(y, [1, 2, 3, 4, 5, 3, 3, 3, 3, 3]), c: res(y, [2, 2, 3, 4, 5, 1, 2, 3, 4, 3]) };
  const Z = D.classStats(y, twin, by), L = D.nameLabels(twin); assert.match(C.rushHtml(y, Z, L), /김민준 \(중2\)<\/b> 6번부터 5문항/); assert.match(C.crowdHtml(y, Z, L), /김민준 \(중2\), 이서연|이서연, 김민준 \(중2\)/);
});

await test('새 시험: 응답만 끊겨 실패로 보인 뒤 다시 저장해도 같은 시험이 두 개 생기지 않음', async () => {
  const box = v => fakeEl({ value: v, defaultValue: v }), btn = fakeEl(), form = fakeEl({ isConnected: false, elements: { t: box('12월 2주'), s: box('수학'), d: box('2026-12-26'), n: box('5'), k: box('5'), a: box('12345'), p: box(''), tg: box('') }, querySelector: q => (q === 'button.pri' ? btn : null) });
  for (const k of ['#acxa', '#acxw', '#acxp', '#acback']) els[k] = fakeEl(); els['#acx'] = form;
  const db = [], log = []; let cutOff = true; // 첫 저장은 서버에 들어간 뒤 응답이 끊겨요
  const io = { exams: async () => db, results: async () => [], saveExam: async v => { log.push(v.id || '새로'); let r = db.find(e => e.id === v.id); if (!r) db.push(r = { id: 'n' + db.length }); Object.assign(r, v); if (cutOff) { cutOff = false; throw new Error('Failed to fetch'); } return r; } };
  X.examEdit({ org: { id: 'o' }, cls: { id: 'c1' }, back: noop }, io); const send = () => form.onsubmit({ preventDefault: noop });
  toasts.length = 0; await send(); assert.match(toasts.join(), /인터넷 연결/); assert.equal(btn.disabled, false); await send();
  assert.deepEqual(log, ['새로', 'n0']); assert.equal(db.length, 1); assert.deepEqual(db[0].points, [20, 20, 20, 20, 20]); assert.equal(db[0].class_id, 'c1');
  X.examEdit({ org: { id: 'o' }, cls: { id: 'c1' }, back: noop }, io); await send(); assert.equal(db.length, 2, '실패한 적이 없으면 같은 이름 시험도 새로 만듦(전과 같음)');
});

await test('오류 말: 연결 끊김, 지워진 학생·시험, 그 밖의 서버 문제를 나눔', () => {
  assert.match(A.why(new TypeError('Failed to fetch')), /인터넷 연결/); assert.equal(A.offline(new Error('Load failed')), true); assert.equal(A.offline(new Error('permission denied')), false);
  for (const m of ['violates foreign key constraint "x"', 'new row violates row-level security policy', 'JSON object requested, multiple (or no) rows returned', 'Cannot coerce the result to a single JSON object']) assert.match(A.why(new Error(m)), /새로 고침/);
  assert.match(A.why(new Error('internal error')), /잠시 뒤/);
});
await test('반 화면의 시험 카드에 학생 안내지 연결 하나, 주소에 학원 이름을 붙이지 않음', () => {
  const s = readFileSync(new URL('../public/js/views/academy.js', import.meta.url), 'utf8'), links = s.match(/<a [^>]*handout\.html[^>]*>[^<]*/g) || [];
  assert.equal(links.length, 1); assert.match(links[0], /href="handout\.html"/); assert.match(links[0], /target="_blank" rel="noopener"/);
});
console.log(bad ? `FX3 ACADEMY ${bad} FAILED` : `FX3 ACADEMY OK (${pass})`);
process.exit(bad ? 1 : 0);
