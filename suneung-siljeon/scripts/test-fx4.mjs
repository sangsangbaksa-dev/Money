// v368 점검(채점·이어하기·오답 복습·공부 기록 한도): 학생이 실제로 만난 틀린 동작을 다시 만들어 봐요
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-fx4.mjs`
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';

const noop = () => {}, mem = {}, toasts = [], made = [];
const el = (o = {}) => ({ textContent: '', innerHTML: '', value: '', dataset: {}, style: {}, isConnected: true, hidden: false, elements: {}, validity: {}, files: [], classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, listeners: {},
  replaceChildren(...nodes) { this.innerHTML = ''; this.textContent = ''; this.children = nodes; },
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
const { subjectSpec, naesinSpec } = await import('../public/js/domain/data.js'), { parseKey, layoutCheck } = await import('../public/js/domain/answer-key.js');
let pass = 0, bad = 0; const only = process.argv[2];
const test = async (name, f) => { if (only && !name.includes(only)) return; clear(); toasts.length = 0; html = ''; seen = {}; S.run = null; startOwner(); try { await f(); pass++; console.log('  ok   ' + name); } catch (e) { bad++; console.log('  FAIL ' + name + '\n       ' + String(e?.stack || e).split('\n').slice(0, 9).join('\n       ')); } };
const sample = subjectSpec('y28', 'math', 'sample28'), past = subjectSpec('y28', 'math', 'practice'), kor = subjectSpec('y28', 'kor');
const answers = (spec, mc = q => q % 5 + 1, sh = q => q * 7 % 300) => Array.from({ length: spec.q }, (_, i) => ({ n: i + 1, answer: String((spec.short || []).includes(i + 1) ? sh(i + 1) : mc(i + 1)), points: spec.defaultPts(i + 1), unsure: false }));

// ── 정답표 파일로 채점 ──
const { keyTable } = await import('../public/js/exam/score-file.js');
await test('정답표 사진: 한 번호를 잘못 읽어도 나머지 정답은 표에 들어감', () => {
  // 한 문항만 보기에 없는 숫자로 읽혀도 45문항이 모두 빠진 채 '넣었습니다'라고 나오던 것
  const rows = answers(kor); rows[9].answer = '12';
  const t = keyTable(rows, kor), r = parseKey(t.text, kor);
  assert.equal(Object.values(r.key).filter(Boolean).length, 44, r.why); assert.equal(t.count, 44); assert.deepEqual(t.missing, [10]); assert.equal(r.key[11], rows[10].answer);
});
await test('정답표 사진: 배점을 잘못 읽으면 배점만 빼고 정답은 넣음', () => {
  const rows = answers(kor); rows[3].points = 100; const t = keyTable(rows, kor), r = parseKey(t.text, kor);
  assert.equal(t.points, false); assert.equal(Object.values(r.key).filter(Boolean).length, 45, r.why);
});
await test('정답표 사진: 어느 과목이든 읽은 문항은 번호 그대로 들어감', () => {
  let s = 1; const rnd = n => (s = s * 16807 % 2147483647) % n;
  for (const spec of [kor, sample, past, subjectSpec('y27', 'math'), subjectSpec('y28', 'tam1'), subjectSpec('y28', 'hist'), subjectSpec('y28', 'lang2'), subjectSpec('y27', 'tam1'), naesinSpec({ q: 5, min: 50, subject: '수학' })]) for (let i = 0; i < 150; i++) {
    const rows = answers(spec, () => 1 + rnd(5), () => rnd(1000)).filter(() => i % 3 !== 1 || rnd(4)), full = i % 2; if (!full) rows.forEach(x => { x.points = null; });
    const t = keyTable(rows, spec), r = parseKey(t.text, { ...spec }); if (t.few) continue;
    for (const x of rows) assert.equal(r.key[x.n], x.answer, `${spec.name} ${x.n}번 ${r.why || ''}\n${t.text}`);
    if (full) for (const x of rows) assert.equal(r.pts[x.n], x.points);
  }
});
await test('정답표 사진: 대여섯 개도 못 읽었으면 넣지 않고 다시 찍게 함', () => {
  const t = keyTable(answers(kor).slice(0, 2), kor); assert.equal(t.few, true); assert.equal(keyTable(answers(kor).slice(0, 6), kor).few, false);
});
await test('수학 정답표에 못 읽은 번호가 있어도 문제지 배열이 다르면 알려 줌', () => {
  const rows = answers(past, undefined, () => 12).filter(x => x.n !== 4), t = keyTable(rows, sample, past);
  assert.equal(t.count, 29); assert.equal(t.swap, true); assert.equal(layoutCheck(t.text, sample, past)?.swap, true);
  assert.equal(layoutCheck(t.text, past, sample), null); assert.equal(keyTable(rows, past, sample).swap, false);
});


await test('정답표 붙여 넣기: 안내대로 빈 답을 -로 적으면 그 문항만 비우고 나머지를 읽음', () => {
  const ans = Array.from({ length: 45 }, (_, i) => String(i % 5 + 1)), blank = i => (i === 4 ? '-' : ans[i]); // '빈 답은 -로 표시해 다시 붙여 넣으세요'를 따라 해도 또 거절하던 것
  const full = (r, n) => { assert.equal(r.why, undefined); assert.equal(r.key[5], ''); assert.equal(Object.values(r.key).filter(Boolean).length, 44); assert.equal(r.key[6], ans[5]); assert.equal(Object.keys(r.pts).length, n); };
  full(parseKey('번호\t정답\t배점\n' + ans.map((_, i) => `${i + 1}\t${blank(i)}\t2`).join('\n'), kor), 45);
  full(parseKey(ans.map((_, i) => `${i + 1}\t${blank(i)}`).join('\n'), kor), 0); full(parseKey('문항 정답\n' + ans.map((_, i) => `${i + 1} ${blank(i)}`).join('\n'), kor), 0);
  // "1 - 3"은 1번 답이 3이라는 뜻이에요
  assert.deepEqual(parseKey(ans.map((v, i) => `${i + 1} - ${v}`).join('\n'), kor).key[5], ans[4]);
});

// ── 채점 화면 ──
const { score } = await import('../public/js/exam/score.js'), { restoreRun } = await import('../public/js/exam/resume.js'), { shortVal } = await import('../public/js/exam/omr.js');
const tick = () => new Promise(r => setTimeout(r)), answer = async yes => { await tick(); const d = toasts.filter(t => t.className === 'dlg').pop(); d?.onclick?.({ target: { closest: () => ({ dataset: { a: yes ? '1' : '0' } }) } }); await tick(); return d; };
const paperRun = (key, spec, x = {}, cfg = {}) => { const sess = { key, spec, title: spec.name, choice: null, marks: {}, edits: 0, t0: Date.now() - 6e6, used: 60, recordId: 'rec-' + key, ...x }; S.run = { mode: 'suneung', cfg: { sys: 'y28', omr: 'paper', ...cfg }, queue: [sess], i: 1, done: [sess] }; return sess; };
const press = (id, d = {}) => one('#minepad').onclick({ target: { closest: () => ({ id, dataset: d }) } });
await test('번호별 내 답: 내 답을 지우면 1번부터 다시 들어감', async () => {
  const sess = paperRun('kor', kor); score(); for (let q = 1; q <= 45; q++) press('', { pad: '2' });
  assert.equal(sess.gradeDraft.mine[45], '2'); one('#mineclear').listeners.click(); await answer(true);
  assert.equal(sess.gradeDraft.mine[1], ''); press('', { pad: '3' }); // 지운 뒤 첫 답이 45번에 들어가던 것
  assert.equal(sess.gradeDraft.mine[1], '3'); assert.equal(sess.gradeDraft.mine[45], '');
});
await test('번호별 내 답: 번호가 밀렸다고 알린 뒤 큰 버튼으로 고쳐도 채점이 막히지 않음', async () => {
  const sess = paperRun('math', sample); score(); const m = one('#mine'); m.value = '135241352413524 12 3 24 5'; m.oninput({});
  assert.ok(sess.gradeDraft.layout.mine, '어긋남 안내'); press('', { pad: '3' }); assert.equal(sess.gradeDraft.layout.mine.seen, true);
});
await test('틀린 번호만 고르기: 배점이 잘못됐으면 배점 표를 열어 줌', async () => {
  const sess = paperRun('kor', kor, { gradeDraft: { key: {}, mine: {}, pts: { 7: 'abc' }, mode: 'wrong', wrong: [3], fields: {} } }); score();
  assert.equal(one('#keymode').hidden, true); await one('#grade-btn').onclick(); assert.equal(get('records'), null); assert.equal(one('#keymode').hidden, false); assert.equal(sess.gradeDraft.mode, 'key');
});


// ── 오답 복습 ──
const Ph = await import('../public/js/views/photo.js'), day = n => U.addDays(U.today(), n);
const oneRec = { id: 'r1', date: day(-20), type: 'suneung', subject: '국어', title: '가상', score: 90, max: 100, right: 42, total: 45, wrong: [7, 8, 9].map(q => ({ q, a: '1', k: '2', s: false })) };
const item = q => M.wrongItems().find(w => w.q === q), review = (q, ok) => { const w = item(q), was = M.readNote(w.id), s = Ph.reviewStep(w.id, w, ok); M.setNote(w.id, s.patch); Ph.offerUndo({ id: w.id, ok, was, read: () => M.readNote(w.id), write: n => M.writeNote(w.id, n), redraw: noop }); return s; };
const undo = () => made.filter(x => x.textContent === '되돌리기').pop().onclick({});
await test('예전 복습 큐: 미룬 날짜와 맞힌 단계가 오답노트로 이어지고, 졸업한 문항은 해결', () => {
  put('records', [oneRec]); put('st.review', { 'r1:7': { s: 3, next: day(0), n: 3, last: day(-7), v: 2 }, 'r1:8': { s: 2, next: day(3), n: 2, last: day(-4), v: 2 }, 'r1:9': { s: 5, next: day(9), n: 5, last: day(-5), v: 2 } });
  assert.deepEqual([7, 8, 9].map(q => [item(q).status, item(q).due]), [['open', day(0)], ['open', day(3)], ['done', day(9)]].map((x, i) => i === 2 ? ['done', day(-19)] : x));
  // 복습 기록이 1000개를 넘어 옛 기록이 지워진 학생: 세 번 맞힌 문항이 처음 보는 문항이 되던 것
  assert.equal(review(7, true).done, true); assert.equal(item(7).status, 'done');
});
await test('예전 복습 큐: 마지막에 틀린 문항은 한 번 더 맞혀야 해결', () => {
  put('records', [oneRec]); put('st.review', { 'r1:7': { s: 0, next: day(0), n: 2, last: day(-1), v: 2 } }); assert.equal(review(7, true).done, false); assert.equal(item(7).due, day(1));
});
await test('오답노트: 잘못 누른 결과를 되돌리면 날짜·단계·복습 기록이 누르기 전으로', () => {
  put('records', [oneRec]); put('notes', { 'r1:7': { unit: '독서', memo: '메모', tries: 2, due: day(-1), own: 1 } }); put('st.reviewLog', [{ d: day(-3), ok: true, id: 'r1:7' }]);
  assert.equal(review(7, true).done, true); assert.equal(item(7).status, 'done'); M.setNote('r1:7', { memo: '그사이 고친 메모' }); undo();
  assert.deepEqual(get('notes')['r1:7'], { unit: '독서', memo: '그사이 고친 메모', tries: 2, due: day(-1), own: 1 }); assert.deepEqual(get('st.reviewLog'), [{ d: day(-3), ok: true, id: 'r1:7' }]);
  review(8, false); assert.equal(item(8).due, day(1)); undo(); assert.equal(item(8).due, day(-19)); assert.equal(item(8).tries, 0); assert.equal(get('st.reviewLog').length, 1);
});
await test('오답노트: 예전 큐 문항에서 되돌리면 큐 날짜로 돌아감', () => {
  put('records', [oneRec]); put('st.review', { 'r1:8': { s: 2, next: day(3), n: 2, last: day(-4), v: 2 } }); review(8, false); assert.equal(item(8).due, day(1)); undo(); assert.equal(item(8).due, day(3));
});
await test('오답노트: 그사이 다른 탭에서 복습했으면 되돌리지 않음', () => {
  put('records', [oneRec]); review(7, false); M.setNote('r1:7', { tries: 2, due: day(2) }); undo(); assert.equal(item(7).tries, 2); assert.equal(item(7).due, day(2)); assert.match(toasts.at(-1).textContent, /되돌릴 수 없습니다/);
});


await test('오답노트: 자정과 해가 바뀌어도 복습 날짜가 이어지고, 예전 큐의 맞힌 날이 오늘이면 하루에 두 단계 뛰지 않음', () => {
  const RealDate = Date, at = t => { globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return +new RealDate(t); } }; };
  try {
    put('records', [{ ...oneRec, date: '2026-12-20' }]); at('2026-12-31T23:59:30+09:00'); assert.equal(review(7, true).done, false); assert.equal(item(7).due, '2027-01-01');
    assert.equal(review(7, true).done, false); assert.equal(item(7).due, '2027-01-01'); // 같은 날 두 번 눌러도 해결로 넘어가지 않음
    at('2027-01-01T00:00:10+09:00'); assert.equal(review(7, true).done, true); undo(); assert.equal(item(7).status, 'open'); assert.equal(item(7).due, '2027-01-01'); assert.equal(get('st.reviewLog').length, 2);
    put('st.review', { 'r1:8': { s: 2, next: '2027-01-01', n: 2, last: '2027-01-01', v: 2 }, 'r1:9': { s: 2, next: '2027-01-01', n: 2, last: '2026-12-31', v: 2 } });
    assert.equal(review(8, true).done, false); assert.equal(review(9, true).done, true);
  } finally { globalThis.Date = RealDate; }
});
await test('오답노트: 다른 화면으로 옮긴 뒤 되돌리기를 누르면 기록만 되돌리고 화면은 그대로', () => {
  put('records', [oneRec]); let drawn = 0; const w = item(7), was = M.readNote(w.id); body.dataset.view = 'notes'; M.setNote(w.id, Ph.reviewStep(w.id, w, false).patch);
  Ph.offerUndo({ id: w.id, ok: false, was, read: () => M.readNote(w.id), write: n => M.writeNote(w.id, n), redraw: () => { drawn++; } });
  body.dataset.view = 'exam'; undo(); body.dataset.view = ''; assert.equal(item(7).tries, 0); assert.equal(drawn, 0); // 시험을 시작한 뒤 누르면 답안지가 오답노트로 바뀌던 것
});
await test('틀린 번호만 채점한 문항: 정답을 몰라도 또 틀림·다시 맞힘으로 복습 간격이 이어짐', async () => {
  const { noteCard } = await import('../public/js/views/notes.js'); put('records', [{ ...oneRec, wrong: [{ q: 7, a: '-', k: '?', s: false }] }]);
  const h = noteCard({ ...item(7), tags: [] }); assert.match(h, /data-self="0">또 틀림/); assert.match(h, /data-self="1">다시 맞힘/); assert.doesNotMatch(h, /data-try|name="ans"/); // 예전 큐에서 되던 것인데 합친 뒤 '해결'만 남아 있었어요
  assert.equal(review(7, true).done, false); assert.equal(item(7).due, day(1)); put('st.reviewLog', [{ d: day(-1), ok: true, id: 'r1:7' }]); put('notes', { 'r1:7': { tries: 1, due: day(0), own: 1 } });
  assert.equal(review(7, true).done, true); assert.doesNotMatch(noteCard({ ...item(7), tags: [] }), /정답 \?|낸 답 -/);
});

// ── 공부 기록 한도 ──
const St = await import('../public/js/views/study.js'), { hash } = await import('../public/js/lib/merge-kv.js');
await test('공부 기록: 2000개를 넘겨도 옛 기록이 지워지지 않고, 한도까지 써도 저장 공간과 계정 한도 안', () => {
  const rows = n => Array.from({ length: n }, (_, i) => ({ id: `timer-studyRun-${String(i).padStart(12, 'a')}-2026-01-01`, date: '2026-01-01', subject: '확률과 통계', sec: 3600 }));
  put('study', rows(2000)); assert.equal(St.addStudy('수학', 600), true); assert.equal(get('study').length, 2001); assert.equal(get('study')[0].id, rows(1)[0].id); // 하루 5번이면 1년 남짓에 옛 공부가 사라지던 것
  assert.equal(St.finishStudyTimer('studyRun', '국어', { '2026-12-25': 1200 }), true); assert.equal(get('study').length, 2002);
  put('study', rows(M.STUDY_MAX)); St.addStudy('수학', 600); assert.equal(get('study').length, M.STUDY_MAX);
  // 이 기기: 기록 + 동기화 기준(kvBase) 글자 수 × 2바이트. 5MB의 절반을 넘지 않게
  const all = rows(M.STUDY_MAX), local = JSON.stringify(all).length + JSON.stringify(Object.fromEntries(all.map(r => ['i' + r.id, hash(r)]))).length;
  assert.ok(local * 2 < 2.5e6, `기기 ${local * 2}`);
  // 계정: 한 항목 100만 바이트 제한(003_accounts_all_user_data.sql). jsonb는 칸마다 4바이트 머리말이 붙고 숫자는 12바이트로 넉넉히 봐요
  const jsonb = all.reduce((n, r) => n + 8 + Object.entries(r).reduce((a, [k, v]) => a + 8 + k.length + (typeof v === 'number' ? 12 : Buffer.byteLength(v)), 0), 0);
  assert.ok(jsonb < 1e6, `계정 ${jsonb}`); console.log(`       한도 ${M.STUDY_MAX}개: 기기 ${(local * 2 / 1e6).toFixed(2)}MB, 계정 ${(jsonb / 1e6).toFixed(2)}MB`);
});
await test('공부 기록: 백업 불러오기와 저장이 같은 한도를 씀', async () => {
  const { readFileSync } = await import('node:fs'); for (const f of ['records', 'study']) assert.doesNotMatch(readFileSync(new URL(`../public/js/views/${f}.js`, import.meta.url), 'utf8'), /slice\(-2000\)|- 2000\)|2000개 한도/, f);
});


// ── 이어하기 ──
await test('옛 버전에서 이어 연 시험: 새 답안지에 없는 백의 자리 0은 유지하고 명시적으로 바로잡을 수 있음', () => {
  const now = Date.now(), sess = { key: 'math', title: '수학', choice: null, spec: { ...sample }, marks: { 1: [2], '22_0': [0], '22_2': [5], '23_0': [0], id0: [0], id1: [4], id6: [7] }, idText: ['0', '4'], edits: 0, t0: now - 6e5, recordId: 'x' };
  const r = restoreRun(JSON.parse(JSON.stringify({ at: now, run: { mode: 'suneung', cfg: { sys: 'y28', omr: 'digital' }, queue: [sess], i: 0, done: [] } }))), q = r.queue[0];
  assert.deepEqual(q.marks['1'], [2]); assert.deepEqual(q.marks['22_0'], [0]); assert.deepEqual(q.marks['23_0'], [0]);
  assert.equal(shortVal(q, 22), '오류', '빈 중간 자리의 원본은 자동 수정하지 않음'); assert.deepEqual(q.marks.id1, [4]); assert.deepEqual(q.marks.id0, [0]); assert.deepEqual(q.marks.id6, [7]);
  q.marks['22_0'] = []; q.marks['23_0'] = [];
  assert.equal(shortVal(q, 22), '5'); assert.equal(shortVal(q, 23), null);
  const own = { ...sess, key: 'custom', spec: { q: 3, min: 50, max: 10, short: [1] }, ce: { id: 'c', name: '내 시험지', q: 3, min: 50, short: [1], pts: { 1: 3, 2: 3, 3: 4 }, key: {} }, marks: { '1_0': [0], '1_2': [5] } };
  assert.deepEqual(restoreRun(JSON.parse(JSON.stringify({ at: now, run: { mode: 'naesin', cfg: { sys: 'y28', omr: 'digital' }, queue: [own], i: 0, done: [] } }))).queue[0].marks['1_0'], [0], '학교 답안지에는 백의 자리 0이 있어요');
});

// ── 홈 ──
await test('홈 "한 과목 연습": 배열이 없는 옛 수학 기록 때문에 새 시험의 배열이 바뀌지 않음', async () => {
  const { registerViews } = await import('../public/js/core/router.js'); registerViews({ setup: noop, home: noop, omrscan: noop });
  const { home } = await import('../public/js/views/home.js'), { quickConfig } = await import('../public/js/exam/setup.js');
  const run = (rec, cfg) => { clear(); if (cfg) put('cfg', cfg); put('goals', { dday: {}, targets: { '수학': 95 } }); put('records', [{ id: 'm1', date: day(0), type: 'suneung', sys: 'y28', subject: '수학', title: '수학', score: 60, max: 100, right: 18, total: 30, wrong: [], ...rec }]);
    home(); const b = one('#now-go'); assert.ok(b, '한 과목 연습 버튼'); b.onclick(); return quickConfig('math').mathLayout; };
  assert.equal(run({}), 'sample28'); assert.equal(run({}, { sys: 'y28', mathLayout: 'practice', mathLayoutChosen: true }), 'practice', '직접 고른 배열은 그대로');
  assert.equal(run({ mathLayout: 'sample28' }), 'sample28'); assert.equal(get('cfg').subject, 'math'); assert.equal(get('cfg').scope, 'one');
});

// ── 학원 정답 미리보기 ──
await test('학원 시험 만들기: 번호가 있는 정답표를 붙여 넣어도 단답형 경고가 뜨지 않음', async () => {
  const { examEdit } = await import('../public/js/views/academy-exam.js'), field = v => el({ value: String(v) });
  const show = a => { html = ''; seen = {}; const f = fixed['#acx'] = el({ elements: { n: field(20), k: field(5), a: field(a), p: field(''), t: field('시험'), s: field(''), d: field(''), tg: field('') } });
    examEdit({ org: { id: 'o', name: '가상' }, cls: { id: 'c', name: '반' }, back: noop }); delete fixed['#acx']; return one('#acxw').textContent; };
  assert.match(show('13524 13524 12 3 240'), /단답형/); assert.doesNotMatch(show(Array.from({ length: 20 }, (_, i) => `${i + 1}. ${'①②③④⑤'[i % 5]}`).join(' ')), /단답형/);
});

console.log(`FX4 ${bad ? 'FAIL' : 'OK'} · ${pass}개 통과${bad ? `, ${bad}개 실패` : ''}`); process.exit(bad ? 1 : 0);
