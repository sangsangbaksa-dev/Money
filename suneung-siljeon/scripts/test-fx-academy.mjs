// 학원 채점 하루 흐름: 정답표 읽기, 정답 없는 문항, 답안지 골라 인쇄, 저장 전 답 지키기, 사진 채점 빈칸·남은 학생, 명단 다시 붙여 넣기
// 브라우저 없이 가짜 DOM으로 봐요. 실행: suneung-siljeon/ 에서 `node scripts/test-fx-academy.mjs`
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

const D = await import('../public/js/domain/academy.js'), K = await import('../public/js/domain/academy-key.js');
const S = await import('../public/js/views/academy-sheet.js'), P = await import('../public/js/views/academy-paste.js'), R = await import('../public/js/views/academy-roster.js');
const { isSyncKey } = await import('../public/js/lib/account.js'), { grade } = await import('../public/js/lib/academy.js');
const omr = await import('../public/js/lib/omrsheet.js');
let pass = 0; const test = async (name, f) => { await f(); pass++; console.log('  ok   ' + name); };

// ── 정답 칸 ──
await test('전각 숫자와 여러 꼴의 동그라미 숫자', () => {
  assert.deepEqual(D.parseAns('１２３－４', 10), [1, 2, 3, 0, 4]); // 예전에는 모두 건너뛰어 빈 답이었어요
  assert.deepEqual(D.parseAns('①❷➂⑷⓹−？', 10), [1, 2, 3, 4, 5, 0, 0]);
  assert.deepEqual(D.parseAns('13524 2-1x5 김', 20), [1, 3, 5, 2, 4, 2, 0, 1, 0, 5]);
  assert.deepEqual(D.parseAns('1６', 5, 5), [1, 0], '보기보다 큰 숫자는 빈칸');
});
await test('번호가 있는 정답표를 붙여 넣으면 번호는 빼고 답만', () => {
  const a = s => K.keyCheck(s, 5).a.join('');
  assert.equal(a('1. ③ 2. ⑤ 3. ① 4. ② 5. ④'), '35124'); // 예전에는 1,3,2,5,3…으로 읽혔어요
  assert.equal(a('문항 1 2 3 4 5\t정답 ③ ⑤ ① ② ④'), '35124');
  assert.equal(a('1③4②2⑤5④3①'), '35124', '세로로 긁어 번호 순서가 섞인 표');
  assert.equal(D.parseAns(K.keyText('1. ③ 2. ⑤ 3. ①'), 5).join(''), '351');
});
await test('정답표가 아닌 글은 적은 그대로', () => {
  for (const s of ['13524', '①③②', '1②', '1. ③ 2. ⑤ 2. ①', '1. ③ 2. ⑤ 21. 34 5', '10. 20.', '']) assert.equal(K.keyText(s), s);
});

// ── 정답 없는 문항 ──
const st = [{ id: 'a', name: '김민준', grade: '중2', parent_contact: '010-1111-2222' }, { id: 'b', name: '김민준', grade: '중2', parent_contact: '010-3333-4444' }, { id: 'c', name: '이서연', grade: '중2', parent_contact: '' }];
const x = { id: 'ex-1', org_id: 'o', n: 5, choices: 5, answers: [1, 2, 3, 0, 0], points: [20, 20, 20, 20, 20], tags: [], title: '단원평가', subject: '수학', exam_date: '2026-12-20' };
const res = a => ({ answers: a, ...grade(x, a) }), byR = { a: res([1, 2, 3, 4, 5]), b: res([1, 5, 3, 0, 0]) };
await test('개인 성적표: 정답 없는 문항은 틀린 문항·맞힌 문항 수에서 빼고 알려 줌', () => {
  assert.deepEqual(D.noKeyOf(x), [4, 5]); assert.deepEqual(D.missOf(x, byR.a), []); assert.deepEqual(D.missOf(x, byR.b), [2]);
  assert.equal(byR.a.score, 60, '점수 계산은 예전 그대로');
  const h = S.onesHtml({ org: { name: '학원' }, cls: { name: 'A반' }, exam: x, roster: st }, st.slice(0, 2), byR, D.classStats(x, st, byR)), [one, two] = h.split('<div class="card acone">').slice(1);
  assert.match(one, /맞힌 문항<\/small><b>3\/3</); assert.match(one, /정답이 입력된 문항은 모두 맞혔습니다/); assert.match(one, /4, 5번은 정답이 입력되지 않아/);
  assert.match(two, /맞힌 문항<\/small><b>2\/3</); assert.equal((two.match(/<tr><td>/g) || []).length, 1);
  assert.match(one, /김민준 \(A\)/); assert.doesNotMatch(h, /2222|4444/); // 나눠 주는 종이에 연락처 숫자가 없음
});

// ── 답안지 골라 인쇄 ──
await test('답안지: 모두·채점 전·한 명·이름 없는 여분', () => {
  const ids = who => S.sheetsFor(st, byR, who).map(s => s.id).join();
  assert.equal(ids(''), 'a,b,c'); assert.equal(ids('todo'), 'c'); assert.equal(ids('b'), 'b'); assert.equal(ids('blank'), '');
  assert.equal(S.sheetsFor([], {}, '').length, 1, '명단이 비면 빈 답안지 한 장');
  const h = S.printHtml({ name: '학원' }, { name: 'A반' }, x, st, byR);
  assert.match(h, /<option value="todo">채점 전 학생 1명</); assert.equal((h.match(/class="acsheet2"/g) || []).length, 3);
  assert.doesNotMatch(S.printHtml({ name: '학원' }, { name: 'A반' }, x, st, {}), /value="todo"/);
});

await test('답안지: A4 한 장(여백 포함) 크기와 같고, 어떤 문항 수에서도 칸이 종이·머리글·아래 표시와 겹치지 않음', () => {
  const css = readFileSync(new URL('../public/css/academy.css', import.meta.url), 'utf8'), [, my, mx] = /@page acp\{size:A4 portrait;margin:(\d+)mm (\d+)mm\}/.exec(css), { W, H, MK, BW, BH, CS } = omr.SHEET;
  assert.deepEqual([210 - 2 * mx, 297 - 2 * my], [W, H]); assert.match(css, /\.acsh2\{[^}]*overflow:hidden/, '긴 시험 이름이 첫 문항 칸을 덮지 않게');
  for (let n = 1; n <= 100; n++) for (const k of [4, 5]) {
    const L = omr.layout(n, k), at = new Set();
    for (const q of L.q) { assert.ok(q.y - BH / 2 >= 43 && q.y + BH / 2 <= L.code[0][1] - CS / 2, `${n}문항 ${q.n}번 위아래`); assert.ok(q.lx >= 6 + MK / 2 && q.b.at(-1)[0] + BW / 2 <= W - 9, `${n}문항 ${q.n}번 좌우`); at.add(q.lx + ',' + q.y); }
    assert.equal(at.size, n); const xs = [...new Set(L.q.map(q => q.lx))]; for (let i = 1; i < xs.length; i++) assert.ok(L.q.find(q => q.lx === xs[i - 1]).b.at(-1)[0] + BW / 2 < xs[i], `${n}문항 옆 칸과 겹침`);
  }
});

// ── 저장하기 전 답 ──
await test('저장하지 않은 답: 이 기기에만, 최근 시험 5개까지, 비우면 사라짐', () => {
  assert.equal(isSyncKey('acGradeDraft'), false);
  for (let i = 0; i < 7; i++) { P.keepDraft('e' + i, { rows: { a: ['1', ''] } }); mem['md.acGradeDraft'] = mem['md.acGradeDraft'].replace(/"t":\d{10,}/, `"t":${i + 1}`); }
  assert.deepEqual(Object.keys(JSON.parse(mem['md.acGradeDraft'])).sort(), ['e2', 'e3', 'e4', 'e5', 'e6']);
  P.keepDraft('e6', { scan: [{ sid: 'a', ans: '1' }, { sid: 'b', ans: '1' }, { sid: '', ans: '2' }] }); assert.equal(P.draftCount('e6'), 3);
  P.keepDraft('e6', { rows: {} }); P.keepDraft('e6', { scan: [] }); assert.equal(P.draftCount('e6'), 0); assert.equal('e6' in JSON.parse(mem['md.acGradeDraft']), false);
  mem['md.acGradeDraft'] = '"깨진 값"'; assert.equal(P.draftCount('e1'), 0); mem['md.acGradeDraft'] = '{"e1":{"rows":[1],"scan":3}}'; assert.equal(P.draftCount('e1'), 0);
});
await test('다시 연 채점 화면: 저장된 답이 그대로인 학생만 되살리고, 바뀐 학생은 저장된 답', () => {
  assert.deepEqual(P.pickDraft({ a: ['12345', ''], b: ['11111', '22222'], c: ['55555', '44444'], z: ['1', ''], y: '깨짐' }, { a: '', b: '33333', c: '44444', y: '' }), { back: { a: '12345', c: '55555' }, late: ['b'] });
  P.keepDraft(x.id, { rows: { a: ['12345', ''], b: ['1', '2'] } });
  const box = (els['#acdraft'] = fakeEl({ hidden: true })), rows = ['a', 'b'].map(sid => { const i = fakeEl(); return fakeEl({ dataset: { sid }, i, querySelector: s => (s === 'input' ? i : null) }); }), seen = []; let clear;
  els['#acdraftx'] = fakeEl({ addEventListener: (_, f) => { clear = f; } });
  P.restoreRows(x.id, rows, r => seen.push(r.dataset.sid), noop);
  assert.deepEqual([rows[0].i.value, rows[1].i.value, box.hidden], ['12345', '', false]); assert.deepEqual(seen, ['a']);
  assert.match(box.innerHTML, /저장하지 않은 답 1개를/); assert.match(box.innerHTML, /학생 1명은 저장된 답으로/);
  clear(); assert.equal(rows[0].i.value, ''); assert.equal(box.hidden, true); P.keepDraft(x.id, { rows: {} });
});

// ── 채점 줄 자동 저장 ──
const G = await import('../public/js/views/academy-grade.js'), tick = () => new Promise(ok => setTimeout(ok, 0));
const gradeRows = (io, by = {}, exam = x) => { // 채점 화면의 줄 세 개. 칸을 떠나는 것(blur)과 저장 응답을 테스트가 정해요
  P.keepDraft(exam.id, { rows: {} }); mem['md.acGradeDraft'] = '{}';
  const rows = st.map(s => { const r = by[s.id], v = r ? D.ansStr(r.answers.slice(0, exam.n)) : '', re = fakeEl(); let html = '';
    const i = fakeEl({ value: v, defaultValue: v }), b = fakeEl({ textContent: s.name + s.id }), sc = { get innerHTML() { return html; }, set innerHTML(t) { html = t; } };
    return fakeEl({ dataset: { sid: s.id }, i, sc, re, querySelector: q => (q === 'input' ? i : q === 'b' ? b : q === '.acsc' ? sc : q === '[data-re]' && /data-re/.test(html) ? re : null) }); });
  const all = document.querySelectorAll, btn = (els['#acsaveall'] = fakeEl({ addEventListener: (_, f) => { btn.click = () => f({ target: btn }); } })); let next = 0;
  document.querySelectorAll = q => (q === '.acgr' ? rows : []); els['#acdone'] = fakeEl();
  G.wireGrade(exam, st, by, () => { next++; }, io); document.querySelectorAll = all;
  const type = (k, v) => { rows[k].i.value = v; rows[k].i.oninput(); }, leave = async k => { rows[k].i.onblur(); await tick(); };
  return { rows, type, leave, btn, state: k => (/저장됨|저장 중|저장 전|저장 실패/.exec(rows[k].sc.innerHTML) || [''])[0], next: () => next, draft: () => Object.keys(P.draftOf(exam.id).rows) };
};
const server = () => { const log = []; let fail = false, hold = null; return { log, fail: v => { fail = v; }, hold: () => { let go; hold = new Promise(ok => { go = ok; }); return () => { hold = null; go(); }; },
  saveResult: async r => { log.push(`${r.roster_id}:${r.answers.join('')}`); if (hold) await hold; if (fail) throw new Error('Failed to fetch'); return { id: 'r-' + r.roster_id, ...r }; }, delResult: async id => { log.push('del ' + id); } }; };
await test('답을 모두 적은 줄은 칸을 떠나면 저장, 덜 적었거나 넘친 줄과 지운 줄은 그대로', async () => {
  const io = server(), by = { c: { id: 'r-c', ...res([1, 2, 3, 0, 0]) } }, g = gradeRows(io, by);
  g.type(0, '1234'); await g.leave(0); assert.deepEqual(io.log, []); assert.equal(g.state(0), '저장 전'); assert.match(g.rows[0].sc.innerHTML, /4\/5/); assert.deepEqual(g.draft(), ['a']);
  g.type(0, '123450'); await g.leave(0); assert.deepEqual(io.log, []); assert.match(g.rows[0].sc.innerHTML, /1개 더 입력/);
  g.type(0, '1234-'); await g.leave(0); assert.deepEqual(io.log, ['a:12340']); assert.equal(g.state(0), '저장됨'); assert.equal(by.a.score, 60); assert.deepEqual(g.draft(), []); assert.equal(els['#acdone'].textContent, '2/3명 채점');
  await g.leave(0); await g.leave(1); assert.equal(io.log.length, 1, '바뀐 것이 없으면 다시 보내지 않음');
  g.type(2, ''); await g.leave(2); assert.equal(io.log.length, 1, '지운 답은 자동으로 지우지 않음'); assert.equal(g.state(2), '저장 전');
});
await test('저장에 실패한 줄만 표시하고 그 줄만 다시 저장', async () => {
  const io = server(), g = gradeRows(io); io.fail(true); toasts.length = 0;
  g.type(0, '11111'); await g.leave(0); g.type(1, '22222'); io.fail(false); await g.leave(1);
  assert.deepEqual([g.state(0), g.state(1)], ['저장 실패', '저장됨']); assert.match(toasts.join(), /인터넷 연결을 확인/); assert.deepEqual(g.draft(), ['a'], '실패한 답은 이 기기에 남음');
  g.rows[0].re.onclick(); await tick(); assert.equal(g.state(0), '저장됨'); assert.deepEqual(io.log, ['a:11111', 'b:22222', 'a:11111']); assert.deepEqual(g.draft(), []);
});
await test('Enter로 저장한 줄을 또 보내지 않고, 저장 중에 고치다 만 답을 빈칸으로 저장하지 않음', async () => {
  const io = server(), g = gradeRows(io), go = io.hold(); g.type(0, '11111');
  g.rows[0].i.onkeydown({ key: 'Enter', preventDefault: noop }); await g.leave(0); assert.deepEqual(io.log, ['a:11111']); assert.equal(g.state(0), '저장 중');
  g.type(0, '11112'); await g.leave(0); g.type(0, '111'); go(); await tick(); await tick();
  assert.deepEqual(io.log, ['a:11111'], '덜 적은 111을 11100으로 저장하지 않음'); assert.equal(g.state(0), '저장 전'); assert.equal(g.rows[0].i.value, '111');
});
await test('모두 저장: 자동 저장이 끝나길 기다렸다가 남은 줄만 보내고 성적표로, 나가기 전에도 기다림', async () => {
  const io = server(), g = gradeRows(io), go = io.hold(); g.type(0, '11111'); g.rows[0].i.onblur(); g.type(1, '222');
  let left = false; const w = G.pendingSaves().then(() => { left = true; }); const done = g.btn.click(); await tick(); assert.equal(g.next(), 0); assert.equal(left, false);
  go(); await done; await w; assert.deepEqual(io.log, ['a:11111', 'b:22200']); assert.equal(g.next(), 1); assert.equal(left, true); assert.equal(G.pendingSaves(), null);
});

// ── 사진 채점 ──
const PX = 4, paper = (html, marked) => { // 인쇄한 답안지를 그대로 그려요(칸 테두리는 빨강이라 사진의 빨강 채널에서는 하얘요)
  const w = 190 * PX, h = 267 * PX, W = w + 80, H = h + 80, data = new Uint8ClampedArray(W * H * 4).fill(255); let q = 0;
  for (const [, c, l, t, bw, bh, txt] of html.matchAll(/<(?:b|i|span) class="(acmk2|acbb|acbit|acqn)" style="left:([\d.]+)mm;top:([\d.]+)mm;width:([\d.]+)mm;height:([\d.]+)mm">([^<]*)</g)) {
    if (c === 'acqn') { q = +txt; continue; }
    if (c === 'acbb' && !marked(q, +txt)) continue;
    for (let y = Math.round(t * PX); y < (+t + +bh) * PX; y++) for (let k = Math.round(l * PX); k < (+l + +bw) * PX; k++) data.fill(20, ((y + 40) * W + k + 40) * 4, ((y + 40) * W + k + 40) * 4 + 3);
  }
  return { width: W, height: H, data };
};
const scan = async (photos, by = {}, opt = {}) => { // photos: 그림 자료들. 화면에 그린 글을 돌려줘요
  let html = '', i = 0; const inp = fakeEl({ files: photos.map((_, k) => ({ name: `${k}.jpg` })), closest: () => fakeEl() }), sum = fakeEl();
  const out = fakeEl({ querySelector: s => (s === 'p' ? sum : null) }); Object.defineProperty(out, 'innerHTML', { get: () => html, set: v => { html = v; } });
  Object.assign(els, { '#acscanf': inp, '#acscanl': out }); globalThis.createImageBitmap = async () => ({ width: 100, height: 100 });
  document.createElement = () => fakeEl({ getContext: () => ({ drawImage: noop, getImageData: () => photos[i++] }) });
  S.wireScan({}, x, st, by, noop, opt); const first = html; if (photos.length) await inp.onchange(); return { first, html, inp };
};
const sheet = s => S.sheetHtml({ name: '학원' }, { name: 'A반' }, x, s);
await test('칠한 칸이 하나도 없으면 확인할 답안지로 알리고, 빈칸 번호와 답안지 없는 학생을 보여 줌', async () => {
  const { html } = await scan([paper(sheet(st[0]), () => false), paper(sheet(st[2]), (q, v) => q < 4 && v === 2)]);
  assert.match(html, /확인이 필요한 답안지가 2장/); // 빈칸이 있는 답안지는 모두 사진으로 확인하게 해요(v368)
  assert.match(html, /class="acscan warn" data-k="0"[\s\S]*칠한 칸을 찾지 못했습니다/); assert.match(html, /class="acscan warn" data-k="1"[\s\S]*4, 5번 빈칸/);
  assert.match(html, /답안지가 아직 없는 학생 1명: 김민준 \(B\)/);
});
await test('저장하지 않고 닫은 답안지는 다시 열면 그대로, 지운 학생의 것은 다시 고르게', async () => {
  assert.equal(P.draftCount(x.id), 2);
  const { first } = await scan([]); assert.match(first, /읽은 답안지 2장/); assert.match(first, /value="222--"/);
  const d = P.draftOf(x.id).scan; P.keepDraft(x.id, { scan: [{ ...d[1], sid: '없는 학생' }] });
  assert.match((await scan([])).first, /이름을 인식하지 못했습니다/); P.keepDraft(x.id, { scan: [] });
});
await test('사진 채점 저장 알림: 첫 사진을 고른 때부터 저장까지 걸린 시간을 적고 어디에도 남기지 않음', async () => {
  let save = null; const btn = els['#acscansave'] = fakeEl({ addEventListener: (_, f) => { save = () => f({ currentTarget: btn }); } }), now = Date.now, t0 = now(), sent = [], said = [], old = document.body.append; let clock = t0;
  document.body.append = t => said.push(t.textContent); Date.now = () => clock;
  try {
    const { inp } = await scan([paper(sheet(st[0]), (q, v) => v === 1), paper(sheet(st[2]), (q, v) => v === 2)], {}, { io: { saveResult: async r => { sent.push(r); return r; } } });
    clock += 370e3; assert.ok(inp); await save();
  } finally { Date.now = now; document.body.append = old; delete els['#acscansave']; }
  assert.equal(said.at(-1), '2명이 저장되었습니다. 6분 10초 걸렸습니다.'); assert.deepEqual(Object.keys(sent[0]).sort(), ['answers', 'exam_id', 'max', 'org_id', 'roster_id', 'score', 'wrong'], '서버에 시간을 보내지 않음'); P.keepDraft(x.id, { scan: [] });
});
await test('못 읽은 사진은 답으로 남기지 않고, 목록에서 뺄 수 있음', async () => {
  const blank = { width: 200, height: 200, data: new Uint8ClampedArray(200 * 200 * 4).fill(255) };
  const { html } = await scan([blank]); assert.match(html, /class="acscan bad"><b>0\.jpg<\/b><button[^>]*data-rmi="0"/); assert.match(html, /네 모서리/);
  assert.doesNotMatch(html, /data-k=/); assert.equal(P.draftCount(x.id), 0);
});
await test('못 읽은 사진은 그 줄에서 새 사진으로 바꾸고, 또 못 읽으면 단추가 남음', async () => {
  const blank = { width: 200, height: 200, data: new Uint8ClampedArray(200 * 200 * 4).fill(255) }, all = document.querySelectorAll, btn = fakeEl({ dataset: { rei: '0' } });
  document.querySelectorAll = q => (q === '[data-rei]' ? [btn] : []);
  try {
    const shots = [blank, blank, paper(sheet(st[0]), (q, v) => v === 3)], inp = fakeEl({ files: [{ name: '0.jpg' }], closest: () => fakeEl() }); let html = '', i = 0, pick = null;
    const out = fakeEl({ querySelector: () => null }); Object.defineProperty(out, 'innerHTML', { get: () => html, set: v => { html = v; } });
    Object.assign(els, { '#acscanf': inp, '#acscanl': out });
    document.createElement = t => (t === 'input' ? (pick = fakeEl({ click: noop, files: [] })) : fakeEl({ getContext: () => ({ drawImage: noop, getImageData: () => shots[i++] }) }));
    S.wireScan({}, x, st, {}, noop, {}); await inp.onchange(); assert.match(html, /data-rei="0">다시 찍은 사진 올리기</);
    const redo = async name => { btn.onclick(); pick.files = name ? [{ name }] : []; await pick.onchange(); };
    await redo(''); assert.match(html, /0\.jpg/, '고르지 않고 닫으면 그대로');
    await redo('1.jpg'); assert.match(html, /읽은 답안지 1장/); assert.match(html, /acscan bad"><b>1\.jpg/);
    await redo('2.jpg'); assert.match(html, /읽은 답안지 1장/); assert.match(html, /value="33333"/); assert.doesNotMatch(html, /data-rei/); assert.equal(P.draftCount(x.id), 1);
  } finally { document.querySelectorAll = all; P.keepDraft(x.id, { scan: [] }); }
});
await test('이름 없는 여분 답안지는 답만 읽고 학생을 고르게 함', async () => {
  const { html } = await scan([paper(sheet({ id: '', name: '' }), (q, v) => v === 1)]);
  assert.match(html, /value="11111"/); assert.match(html, /학생을 선택해 주세요/); assert.doesNotMatch(html, / selected>/); P.keepDraft(x.id, { scan: [] });
});

// ── 누적 성적표: 기록이 없는 칸 ──
const B = await import('../public/js/views/academy-book.js'), BD = await import('../public/js/domain/academy-book.js');
await test('누적 성적표: 결시라고 단정하지 않고 "기록 없음", 한 명도 채점하지 않은 시험은 "채점 전"', () => {
  const X = (id, d, t) => ({ id, exam_date: d, title: t, n: 5, answers: [1, 2, 3, 4, 5] }), S = v => ({ score: v, max: 100, answers: [] });
  const ex = [X('x5', '2026-12-24', '월말평가'), X('x4', '2026-12-20', '4주차'), X('x3', '2026-12-13', '3주차'), X('x2', '2026-12-06', '2주차'), X('x0', '2026-11-01', '옛 시험')];
  const data = { exams: [ex[1], ex[3]], results: { x4: { a: S(80) }, x2: { a: S(60), b: S(90), gone: S(10) } } }, h = B.bookHtml(st, data, ex);
  assert.doesNotMatch(h, /결시|들어오기 전/); assert.equal((h.match(/<td class="acbk-miss">기록 없음<\/td>/g) || []).length, 3, 'b의 4주차, 기록이 없는 c의 두 칸');
  assert.match(h, /채점 전 시험 2개: 12-13 3주차, 12-24 월말평가/, '옛 시험은 불러오지 않았으니 적지 않음'); assert.match(h, /시험을 보지 않았거나 아직 채점하지 않은/);
  assert.match(h, /<th>채점<\/th><th class="acbk-miss">2\/3<\/th><th class="acbk-miss">1\/3<\/th>/);
  // 평균·등수는 기록이 있는 시험만으로 세고, 0점으로 치지 않아요
  const bk = BD.gradeBook(st, data.exams, data.results), [a, b, c] = bk.rows; assert.deepEqual([a.avg, b.avg, c.avg, a.rank, b.rank, c.rank], [70, 90, null, 2, 1, null]); assert.deepEqual(bk.avg, [75, 80]);
  assert.equal(BD.bookCsvRows(bk)[0].at(-1), '기록 없는 시험'); assert.equal(BD.bookCsvRows(bk)[2][3], '', '빈칸으로');
  assert.doesNotMatch(B.bookHtml(st, data), /채점 전 시험/); assert.match(B.bookHtml(st, { exams: [], results: {} }, ex), /채점한 시험이 아직 없습니다/);
});
await test('개인 성적표: 채점이 덜 끝난 반이면 평균과 등수가 몇 명 기준인지 적음', () => {
  const one = by => S.onesHtml({ org: { name: '학원' }, cls: { name: 'A반' }, exam: x, roster: st }, [st[0]], by, D.classStats(x, st, by));
  assert.match(one(byR), /채점한 학생 2명으로 계산/); assert.doesNotMatch(one({ ...byR, c: res([1, 2, 3, 0, 0]) }), /명으로 계산/);
});

// ── 명단 다시 붙여 넣기 ──
await test('이미 있는 학생이 섞인 명단: 새 학생만, 빈 연락처만', () => {
  const list = D.parseRoster('김민준, 중2, 010-9999-9999\n이 서연, 중2, 010-5555-6666\n박지호, 중2, 010-7777-8888'), p = R.rosterPlan(st, list);
  assert.deepEqual(p.fresh.map(s => s.name), ['박지호']); assert.equal(p.some, true);
  assert.deepEqual(p.fill, [{ id: 'c', name: '이서연', parent_contact: '010-5555-6666' }], '같은 이름이 둘인 학생은 채우지 않음');
  assert.deepEqual(R.rosterPlan([{ id: 'c', name: '이서연', parent_contact: '010-1' }], list).fill, [], '적혀 있는 연락처는 바꾸지 않음');
  assert.deepEqual(R.rosterPlan([], list), { fresh: list, fill: [], some: false });
  assert.deepEqual(R.rosterPlan([st[2]], [...list, { name: '이서연', contact: '010-0000-0000' }]).fill, [], '붙여 넣은 명단에 이름이 둘이면 채우지 않음');
});
assert.equal(omr.SHEET.W, 190);
console.log(`FX ACADEMY OK (${pass})`);
process.exit(0);
