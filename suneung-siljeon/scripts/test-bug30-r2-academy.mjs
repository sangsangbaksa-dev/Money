// 학원용 버그 점검 2차(2026-12-30): 적은 인원의 반 숫자, 답 없이 점수만 남은 옛 기록, 저장 응답이 끊긴 시험 수정, 잘 찍은 답안지 사진
// 브라우저 없이 가짜 DOM과 가짜 서버로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-bug30-r2-academy.mjs`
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
const mine = { configured: 'true', SYNC_KEYS: '[]', currentUser: "()=>({id:'u1',user_metadata:{kind:'academy',name:'원장'}})", db: 'async()=>globalThis.fx', kind: "()=>'academy'", signedIn: '()=>true' };
const stub = names.map(n => `export const ${n}=${mine[n] || '()=>undefined'};`).join('');
const ui = readFileSync(new URL('../public/js/core/ui.js', import.meta.url), 'utf8'), uiNames = [...new Set([...ui.matchAll(/^export (?:async )?(?:const|let|function) (\w+)/gm)].map(m => m[1]))];
const mineUi = { toast: 'm=>globalThis.fx.toast(m)', ask: 'm=>globalThis.fx.ask(m)', icon: "()=>''", head: "(t='')=>t", I: '{}' };
const uiStub = uiNames.map(n => `export const ${n}=${mineUi[n] || '()=>undefined'};`).join(''), uri = s => 'data:text/javascript,' + encodeURIComponent(s);
registerHooks({ resolve(spec, ctx, next) {
  if (/(^|\/)account\.js$/.test(spec)) return { url: uri(stub), shortCircuit: true };
  if (/(^|\/)ui\.js$/.test(spec)) return { url: uri(uiStub), shortCircuit: true };
  return next(spec, ctx);
} });

const D = await import('../public/js/domain/academy.js'), A = await import('../public/js/lib/academy.js'), P = await import('../public/js/views/academy-paste.js');
const X = await import('../public/js/views/academy-exam.js'), S = await import('../public/js/views/academy-sheet.js'), G = await import('../public/js/views/academy-grade.js');
let pass = 0, bad = 0; const test = async (name, f) => { try { await f(); pass++; console.log('  ok   ' + name); } catch (e) { bad++; console.log('  FAIL ' + name + '\n       ' + String(e?.message || e).split('\n').slice(0, 8).join('\n       ')); } finally { wait = null; for (const k of Object.keys(els)) if (k !== '#app' && k !== '#tabs') delete els[k]; answer = true; asked.length = toasts.length = log.length = 0; } };
const tick = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

const st = ['김민준', '박서준', '이서연', '최도윤'].map((name, i) => ({ id: 's' + i, org_id: 'o1', class_id: 'c1', name, grade: '중2', parent_contact: '' }));
const exam = (o = {}) => ({ id: 'e1', org_id: 'o1', class_id: 'c1', n: 5, choices: 5, answers: [1, 2, 3, 4, 5], points: [20, 20, 20, 20, 20], tags: ['함수', '함수', '확률', '확률', '확률'], title: '단원평가', subject: '수학', exam_date: '2026-12-20', ...o });
const res = (x, s, a) => ({ id: 'r' + s, org_id: 'o1', exam_id: x.id, roster_id: s, answers: a, ...A.grade(x, a) });
const org = { id: 'o1', name: '가상학원', role: 'owner' }, c1 = { id: 'c1', org_id: 'o1', name: 'A반', grade: '중2', teacher_id: 'u1' };

// ── 나눠 주는 종이와 글 ──
await test('개인 성적표: 채점한 학생이 1~2명이면 다른 학생 점수를 알 수 있는 반 숫자를 빼고, 3명부터 넣음', () => {
  const x = exam(), by = { s0: res(x, 's0', [1, 1, 1, 1, 1]), s1: res(x, 's1', [1, 2, 3, 4, 1]) };
  const one = b => S.onesHtml({ org, cls: c1, exam: x, roster: st }, [st[0]], b, D.classStats(x, st, b));
  for (const b of [by, { s0: by.s0 }]) {
    const h = one(b); assert.match(h, /<b>20<\/b><small>\/100점/); assert.match(h, /맞힌 문항<\/small><b>1\/5</); assert.match(h, /다시 볼 유형/);
    assert.doesNotMatch(h, /<small>반 평균|<small>반 최고|<small>등수|<th>반 정답률|\(반 \d|50%<\/td>|80점|1\/2|2\/2/); assert.match(h, /3명보다 적어/);
    assert.equal((h.match(/<th>/g) || []).length, 3); assert.equal((/<tbody><tr>(.*?)<\/tr>/.exec(h)[1].match(/<td>/g) || []).length, 3);
  }
  const h = one({ ...by, s2: res(x, 's2', [1, 2, 3, 4, 5]) });
  for (const t of [/반 평균<\/small><b>66\.7점/, /반 최고<\/small><b>100점/, /등수<\/small><b>3\/3/, /<th>반 정답률/, /<td>67%<\/td>/, /\(반 \d+%\)/, /채점한 학생 3명으로 계산/]) assert.match(h, t);
});
await test('반 공지 글: 채점한 학생이 1~2명이면 많이 틀린 문항도 그 학생의 결과라 넣지 않음', () => {
  const x = exam(), by = { s0: res(x, 's0', [1, 2, 1, 1, 5]) }, t = D.classNotice(x, D.classStats(x, st, by));
  assert.match(t, /채점한 학생 1명/); assert.doesNotMatch(t, /많이 틀린|\d번|평균|잘 풀었/);
  const all = Object.fromEntries(st.slice(0, 3).map(s => [s.id, res(x, s.id, [1, 2, 1, 1, 5])])); assert.match(D.classNotice(x, D.classStats(x, st, all)), /많이 틀린 문항: 3번, 4번/);
});

await test('학부모 리포트·누적 성적표: 정답을 넣기 전에 사진으로 저장한 시험은 0점으로 세지 않고, 진짜 0점은 그대로 셈', async () => {
  const B = await import('../public/js/domain/academy-book.js'), x = exam(), y = exam({ id: 'e2', title: '2차', exam_date: '2026-12-27', answers: [] }), a = [1, 2, 3, 4, 5];
  const R = { e1: Object.fromEntries(st.map(s => [s.id, res(x, s.id, a)])), e2: Object.fromEntries(st.map(s => [s.id, res(y, s.id, a)])) };
  const rep = D.parentReport(st[0], [y, x], R, st), t = D.parentText(rep); assert.equal(rep.now, 100); assert.equal(rep.floor, false); assert.doesNotMatch(t, /\b0\/100점|→ 0%|최소 성취수준/); assert.match(t, /단원평가 100\/100점/);
  const bk = B.gradeBook(st, [y, x], R); assert.deepEqual(bk.exams.map(e => e.id), ['e1']); assert.deepEqual(bk.rows.map(r => [r.avg, r.drop]), st.map(() => [100, false]));
  const zero = { e1: { ...R.e1, s0: res(x, 's0', [2, 3, 4, 5, 1]) } }; assert.equal(D.parentReport(st[0], [x], zero, st).now, 0); assert.equal(B.gradeBook(st, [x], zero).rows[0].avg, 0);
});

// ── 답 없이 점수와 틀린 번호만 남은 옛 기록 ──
const old = { id: 'r-old', org_id: 'o1', exam_id: 'e1', roster_id: 's0', answers: [], score: 80, max: 100, wrong: [3] };
const grading = (by, io) => {
  P.keepDraft('e1', { rows: {} }); const x = exam(), html = G.gradeHtml(x, st, by); let next = 0;
  const rows = st.map(s => { const v = by[s.id] ? D.ansStr(by[s.id].answers) : '', i = fakeEl({ value: v, defaultValue: v }), b = fakeEl({ textContent: s.name }), sc = fakeEl(); return fakeEl({ dataset: { sid: s.id }, i, sc, querySelector: q => (q === 'input' ? i : q === 'b' ? b : q === '.acsc' ? sc : null) }); });
  const btn = els['#acsaveall'] = fakeEl(); els['#acdone'] = fakeEl(); many['.acgr'] = rows; G.wireGrade(x, st, by, () => { next++; }, io); many['.acgr'] = [];
  return { rows, html, all: () => btn.onclick({ target: btn }), next: () => next };
};
await test('채점 탭: 답 없이 점수만 남은 옛 기록은 "모두 저장"이나 Enter로 지워지지 않고 점수가 그대로 보임', async () => {
  const sent = [], io = { saveResult: async r => { sent.push(r.roster_id); return { id: 'n', ...r }; }, delResult: async id => { sent.push('del ' + id); } }, by = { s0: { ...old } }, g = grading(by, io);
  assert.match(g.html, /80<small>\/100/);
  g.rows[1].i.value = '12345'; g.rows[1].i.oninput(); answer = true; await g.all(); await tick();
  assert.deepEqual(asked, []); assert.deepEqual(sent, ['s1']); assert.equal(by.s0.score, 80); assert.equal(g.next(), 1);
  g.rows[0].i.onkeydown({ key: 'Enter', preventDefault: noop }); await tick(); assert.deepEqual(sent, ['s1']); assert.match(g.rows[0].sc.innerHTML, /80<small>\/100<\/small>.*저장됨/);
  // 답을 새로 적으면 저장되고, 그 답을 지우면 전처럼 물어본 뒤 지워요
  g.rows[0].i.value = '12344'; g.rows[0].i.oninput(); await g.all(); await tick(); assert.deepEqual(sent, ['s1', 's0']); assert.equal(by.s0.score, 80);
  g.rows[0].i.value = ''; g.rows[0].i.oninput(); await g.all(); await tick(); assert.equal(asked.length, 1); assert.match(asked[0], /학생 1명\(김민준\)/); assert.equal(sent.at(-1), 'del n');
});
await test('반 성적·개인 성적표: 답 없이 틀린 번호만 남은 기록은 틀린 번호로 정답률을 세고, 안 고른 것으로 적지 않음', () => {
  const x = exam(), by = { s0: { ...old }, s1: res(x, 's1', [1, 2, 3, 4, 5]), s2: res(x, 's2', [1, 2, 3, 4, 5]) }, Z = D.classStats(x, st, by);
  assert.deepEqual(Z.rate, [100, 100, 67, 100, 100]); assert.deepEqual(D.typeAnalysis(x, st, by).people[0].weak, []);
  const h = S.onesHtml({ org, cls: c1, exam: x, roster: st }, [st[0]], by, Z); assert.doesNotMatch(h, /미마킹|다시 볼 유형/); assert.match(h, /맞힌 문항<\/small><b>4\/5</);
  assert.deepEqual(D.classStats(x, st, { s0: res(x, 's0', [0, 0, 0, 0, 0]) }).rate, [0, 0, 0, 0, 0], '백지는 그대로 0%');
});

// ── 시험 수정 ──
const form = (x, o = {}) => { const box = v => fakeEl({ value: String(v), defaultValue: String(v) }), btn = fakeEl();
  const f = fakeEl({ isConnected: false, elements: { t: box(x.title), s: box(x.subject), d: box(x.exam_date), n: box(x.n), k: box(x.choices), a: box(x.answers.join('')), p: box(x.points[0]), tg: box(D.tagsText(x.tags)), ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, box(v)])) }, querySelector: q => (q === 'button.pri' ? btn : null) });
  for (const k of ['#acxa', '#acxw', '#acxp', '#acback']) els[k] = fakeEl(); els['#acx'] = f; return f; };
await test('시험 수정: 서버에는 저장됐는데 응답만 끊긴 뒤 다시 누르면, 다른 기기에서 고쳤다고 묻지 않고 재채점까지 마침', async () => {
  const x = exam(), e = { preventDefault: noop }; db = { ac_exams: [copy(x)], ac_results: [res(x, 's0', [1, 2, 3, 4, 5])] }; let cut = true;
  const io = { exam: A.exam, exams: A.exams, results: A.results, saveResult: A.saveResult, saveExam: async v => { const r = await A.saveExam(v); if (cut) { cut = false; throw new TypeError('Failed to fetch'); } return r; } };
  const f = form(x, { a: '12344' }); answer = false; X.examEdit({ org, cls: c1, exam: x, back: noop }, io);
  await f.onsubmit(e); assert.deepEqual(db.ac_exams[0].answers, [1, 2, 3, 4, 4]); assert.equal(db.ac_results[0].score, 100);
  await f.onsubmit(e); assert.deepEqual(asked, []); assert.equal(db.ac_results[0].score, 80);
});

console.log(`\n${pass} 통과, ${bad} 실패`); process.exit(bad ? 1 : 0);
