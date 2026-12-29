// 3차 레인 17: 유형 자동 지정 실패 안내·키보드, 취약 유형 글자 표시, 빈 반 전체 인쇄 (브라우저 없이, 가짜 DOM으로)
// 실행: suneung-siljeon/ 에서 `node scripts/test-r3-17.mjs`
import assert from 'node:assert/strict';

const noop = () => {};
const cls = () => { const c = new Set(); return { add: k => c.add(k), remove: k => c.delete(k), toggle: noop, contains: k => c.has(k) }; };
const fakeEl = (o = {}) => ({ innerHTML: '', textContent: '', value: '', isConnected: true, classList: cls(), style: {}, dataset: {},
  setAttribute: noop, removeAttribute: noop, appendChild: noop, append: noop, remove: noop, addEventListener: noop, scrollIntoView: noop, select: noop,
  querySelector: () => null, querySelectorAll: () => [], getContext: () => ({ fillRect: noop, drawImage: noop }), toDataURL: () => 'data:image/jpeg;base64,AAAA', ...o });
const els = {}, toasts = [];
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }, key: i => Object.keys(mem)[i] ?? null, get length() { return Object.keys(mem).length; } };
const body = fakeEl({ append: t => toasts.push(t.textContent) });
globalThis.document = { querySelector: s => els[s] || (s === '#tabs' ? fakeEl() : null), querySelectorAll: () => [], getElementById: id => els['#' + id] || null, createElement: () => fakeEl(), addEventListener: noop, body, documentElement: fakeEl(), head: fakeEl(), visibilityState: 'visible' };
els['#app'] = fakeEl();
globalThis.window = globalThis;
globalThis.location = { hash: '', href: 'http://x/', pathname: '/', search: '', origin: 'http://x' };
globalThis.addEventListener = noop; globalThis.removeEventListener = noop;
globalThis.matchMedia = () => ({ matches: false, addEventListener: noop });
globalThis.MK_THINK_MS = 0;
globalThis.createImageBitmap = async () => ({ width: 100, height: 100 });

// 모의 DOM은 수업 자료 전송에 동의한 뒤를 검사합니다. 실제 동의창의 거절·확인은 브라우저 검사에서 다룹니다.
const { aiNotice } = await import('../public/js/services/ai-notice.js');
aiNotice.confirm = async (kind,_,signal) => !signal?.aborted && kind==='qtag';
const T = await import('../public/js/views/academy-types.js');
const P = await import('../public/js/views/academy-parent.js');
let pass = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { pass++; console.log(`  ok   ${name}`); });
const tagForm = (subject, onKey) => {
  let onChange = null; const msg = { textContent: '' };
  const label = { addEventListener: (ev, fn) => { if (ev === 'keydown') onKey?.(fn); } };
  const input = { addEventListener: (ev, fn) => { onChange = fn; }, closest: () => label, click: () => { input.clicked = (input.clicked || 0) + 1; } };
  const form = { isConnected: true, elements: { s: { value: subject }, tg: { value: '' } }, querySelector: s => (s === '#actagpdf' ? input : s === '#actagmsg' ? msg : null) };
  return { form, msg, input, change: e => onChange(e) };
};

// 1) 사진 인식 중 AI 요청이 실패하면 "문항을 찾지 못했다"가 아니라 실패했다고 안내해요
await ok('AI 실패를 실패로 안내', async () => {
  const f = tagForm('국어');
  globalThis.fetch = async () => { throw new Error('timeout'); };
  T.wireTagField(f.form, {}, () => 3, noop);
  await f.change({ target: { files: [{ type: 'image/png' }], value: 'x' } });
  assert.match(f.msg.textContent, /^AI 유형 지정에 실패했습니다/);
});

// 2) 앞쪽은 읽고 뒤쪽에서 실패하면 지정한 결과와 함께 일부 쪽이 빠졌다고 알려요
await ok('일부 쪽 실패 안내', async () => {
  const f = tagForm('영어'); let k = 0;
  globalThis.fetch = async () => { if (k++) throw new Error('timeout'); return { ok: true, status: 200, json: async () => ({ text: '1|어휘|a' }) }; };
  T.wireTagField(f.form, {}, () => 2, noop);
  await f.change({ target: { files: [{ type: 'image/png' }, { type: 'image/png' }], value: 'x' } });
  assert.equal(f.form.elements.tg.value, '어휘: 1');
  assert.match(f.msg.textContent, /^1\/2문항에 유형을 지정했습니다\. 일부 쪽은 AI가 인식하지 못했습니다\./);
});

// 3) 숨긴 파일 칸: 버튼 모양 label에 Tab으로 가고 Enter·Space로 파일 창을 열어요. 진행 안내는 화면낭독기가 읽어요
await ok('파일 고르기 키보드·진행 안내', () => {
  const h = T.tagField({ tags: [] });
  assert.match(h, /<label class="btn" tabindex="0" role="button">/);
  assert.match(h, /id="actagmsg" role="status" aria-live="polite"/);
  let key = null; const f = tagForm('수학', fn => { key = fn; });
  T.wireTagField(f.form, {}, () => 3, noop);
  let prevented = 0; const ev = k => ({ key: k, preventDefault: () => prevented++ });
  key(ev('Enter')); key(ev(' ')); key(ev('a'));
  assert.equal(f.input.clicked, 2); assert.equal(prevented, 2);
});

// 4) 취약 유형은 빨간색만이 아니라 "취약" 글자로도 보여요
await ok('취약 유형 글자 표시', () => {
  const x = { id: 'e1', n: 2, answers: [1, 2], tags: ['A', 'B'] };
  const h = T.typeHtml(x, [{ id: 'a', name: '가' }], { a: { answers: [1, 3], score: 5 } });
  assert.match(h, /class="actype low"><span>B <small>2번 · 취약/);
  assert.match(h, /class="actype "><span>A <small>1번<\/small>/);
  Object.assign(els, { '#acback': fakeEl(), '#acprp': fakeEl() });
  const s = { id: 's1', name: '가' }, exams = [{ id: 'e1', ...x, exam_date: '2026-12-01', title: 'T1' }];
  P.parentOne({ org: { name: '학원' }, cls: { name: '1반' } }, s, { exams, results: { e1: { s1: { roster_id: 's1', answers: [1, 3], score: 5, max: 10 } } } }, noop, [s]);
  assert.match(els['#app'].innerHTML, /<span>B <small>1문항 · 취약<\/small>/);
  assert.match(els['#app'].innerHTML, /<span>A <small>1문항<\/small>/);
});

// 5) 반 전체 리포트에 채점한 학생이 없으면 빈 종이를 인쇄하지 않고 안내해요
await ok('빈 반 전체 인쇄 안내', () => {
  let open = null; const prp = fakeEl(), all = fakeEl();
  Object.assign(els, { '#acprall': fakeEl({ addEventListener: (ev, fn) => { open = fn; } }), '#acback': fakeEl(), '#acprp': prp, '#acall': all });
  const st = [{ id: 's1', name: '가' }];
  P.wireParent({ org: { name: '학원' }, cls: { name: '1반' } }, st, { exams: [{ id: 'e1', n: 1, answers: [1] }], results: { e1: {} } }, noop);
  open(); toasts.length = 0; prp.onclick();
  assert.equal(body.classList.contains('acprinting'), false);
  assert.match(toasts[0], /인쇄할 리포트가 없습니다/);
});

// 6) 인쇄하는 답안지(sheetHtml의 mm 자리)를 그대로 그려 사진으로 찍은 것처럼 읽으면 같은 답과 학생이 나와야 해요
const Sh = await import('../public/js/views/academy-sheet.js'), { hash, homography, readSheet, SHEET } = await import('../public/js/lib/omrsheet.js');
const R = 8, GW = SHEET.W * R, GH = SHEET.H * R;
const drawSheet = (html, marked) => {
  const g = new Uint8Array(GW * GH).fill(255), seen = [];
  for (const [, tag, c, l, t, w, h, txt] of html.matchAll(/<(b|i|span) class="(acmk2|acbb|acbit|acqn)" style="left:([\d.]+)mm;top:([\d.]+)mm;width:([\d.]+)mm;height:([\d.]+)mm">([^<]*)</g)) {
    if (c === 'acqn') { seen.push({ q: +txt, right: +l + +w }); continue; }
    const cx = +l + w / 2, cy = +t + h / 2, on = c === 'acbb' && marked(seen.at(-1).q, +txt);
    if (c === 'acbb') assert.ok(+l >= seen.at(-1).right - 0.01 || +txt > 1, `${seen.at(-1).q}번 번호와 첫 칸이 겹치지 않음`);
    for (let y = Math.round(t * R); y < Math.round((+t + +h) * R); y++) for (let x = Math.round(l * R); x < Math.round((+l + +w) * R); x++) {
      const d = Math.hypot((x / R - cx) / (w / 2), (y / R - cy) / (h / 2));
      if (c !== 'acbb') g[y * GW + x] = 20; else if (d <= 1 && on) g[y * GW + x] = 45; else if (d <= 1 && d > 0.86) g[y * GW + x] = 192;
    }
    assert.ok(+l >= 0 && +t >= 0 && +l + +w <= SHEET.W && +t + +h <= SHEET.H, '종이 밖으로 나가지 않음'); assert.equal(tag, c === 'acbb' ? 'i' : 'b');
  }
  return g;
};
const shoot = (g, turn) => {
  const w = 900, h = 1240, c = [[70, 50], [830, 70], [60, 1130], [845, 1120]], P2 = homography(turn ? [c[3], c[2], c[1], c[0]] : c, [[0, 0], [SHEET.W, 0], [0, SHEET.H], [SHEET.W, SHEET.H]]), data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [mx, my] = P2(x + 0.5, y + 0.5), i = (y * w + x) * 4, v = mx >= 0 && my >= 0 && mx < SHEET.W && my < SHEET.H ? g[Math.floor(my * R) * GW + Math.floor(mx * R)] : 140; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; }
  return { width: w, height: h, data };
};
await ok('인쇄 답안지와 사진 채점 좌표가 같음 (문항 수 1~100, 거꾸로 찍어도)', () => {
  const s = { id: 'stu-1', name: '김민준' };
  for (const [n, k] of [[1, 5], [20, 5], [25, 4], [26, 5], [45, 5], [51, 4], [76, 5], [100, 5]]) {
    const x = { id: 'ex-' + n, n, choices: k, title: 'T', subject: '', exam_date: '2026-12-24' }, want = Array.from({ length: n }, (_, i) => (i % 9 === 8 ? 0 : (i * 3) % k + 1));
    const g = drawSheet(Sh.sheetHtml({ name: '학원' }, { name: '반' }, x, s), (q, v) => want[q - 1] === v), known = (a, b) => a === hash(s.id, 16) && b === hash(x.id, 4);
    for (const turn of [false, true]) { const r = readSheet(shoot(g, turn), n, k, known); assert.deepEqual(r.answers, want, `${n}문항`); assert.ok(known(r.sid, r.xid), `${n}문항 번호`); assert.equal(r.flags.length, 0); }
  }
});

await ok('사진 채점: 키보드로 파일 창 열기, 학생을 골라도 줄을 다시 그리지 않음', async () => {
  const st = [{ id: 'stu-1', name: '김민준' }, { id: 'stu-2', name: '이서연' }], x = { id: 'ex-k', n: 5, choices: 5, answers: [1, 2, 3, 4, 5], title: 'T', subject: '', exam_date: '2026-12-24' };
  const photo = shoot(drawSheet(Sh.sheetHtml({ name: '학원' }, { name: '반' }, x, st[0]), (q, v) => q === v), false);
  const mk = document.createElement, all = document.querySelectorAll; let opened = 0, drawn = 0, html = '';
  const label = {}, sum = fakeEl(), inp = fakeEl({ files: [{ name: 'a.jpg' }, { name: 'b.jpg' }], closest: () => label, click: () => { opened++; } });
  const rows = [0, 1].map(k => { const el = { select: fakeEl(), input: fakeEl({ value: '12345' }), '.acsc': fakeEl() }; return fakeEl({ dataset: { k: String(k) }, el, querySelector: s => el[s], lastElementChild: fakeEl() }); });
  const out = fakeEl({ querySelector: s => (s === 'p' ? sum : null) }); Object.defineProperty(out, 'innerHTML', { get: () => html, set: v => { html = v; drawn++; } });
  Object.assign(els, { '#acscanf': inp, '#acscanl': out });
  document.createElement = () => fakeEl({ getContext: () => ({ drawImage: noop, getImageData: () => photo }) });
  document.querySelectorAll = s => (s === '.acscan[data-k]' ? rows : []); globalThis.createImageBitmap = async () => ({ width: photo.width, height: photo.height });
  try {
    assert.match(Sh.scanHtml(st), /<label [^>]*tabindex="0" role="button">/);
    Sh.wireScan({}, x, st, {}, noop); label.onkeydown({ key: 'Enter', preventDefault: noop }); assert.equal(opened, 1);
    await inp.onchange(); assert.equal((html.match(/같은 학생의 답안지가 두 장입니다/g) || []).length, 2, '두 장 모두 표시'); assert.match(html, /확인이 필요한 답안지가 2장/);
    const before = drawn; rows[1].el.select.value = 'stu-2'; rows[1].el.select.onchange();
    assert.equal(drawn, before, '다시 그리면 초점이 사라짐'); assert.match(sum.textContent, /모두 정상적으로/); assert.deepEqual(rows.map(r => r.lastElementChild.textContent), ['확인할 내용 없음', '확인할 내용 없음']);
    rows[1].el.select.value = ''; rows[1].el.select.onchange(); assert.match(rows[1].lastElementChild.textContent, /이름을 인식하지 못했습니다/); assert.match(sum.textContent, /1장/);
  } finally { document.createElement = mk; document.querySelectorAll = all; }
});

// 7) 같은 이름 학생은 명단·학부모 리포트 목록에서 구분되고, 학부모에게 가는 리포트에는 이름만 나와요
await ok('같은 이름 학생 구분', async () => {
  const { rosterTable } = await import('../public/js/views/academy-roster.js');
  const st = [{ id: 'a', name: '김민준', grade: '중1', parent_contact: '' }, { id: 'b', name: '김민준', grade: '중2', parent_contact: '' }];
  assert.match(rosterTable(st), /<td>김민준 \(중1\)<\/td>[\s\S]*<td>김민준 \(중2\)<\/td>/);
  const data = { exams: [{ id: 'e1', n: 1, answers: [1], title: 'T1', exam_date: '2026-12-01' }], results: { e1: { a: { answers: [1], score: 10, max: 10 }, b: { answers: [2], score: 0, max: 10 } } } };
  assert.match(P.parentListHtml(st, data), /data-pr="b">김민준 \(중2\)</);
  Object.assign(els, { '#acback': fakeEl(), '#acprp': fakeEl() });
  P.parentOne({ org: { name: '학원' }, cls: { name: '1반' } }, st[1], data, noop, st);
  assert.match(els['#app'].innerHTML, /<h2>김민준 학습 리포트<\/h2>/);
});

// 8) 누적 성적표를 인쇄해도 학부모 연락처 뒤 4자리가 종이에 나오지 않아요(화면용 .acscr에만)
await ok('누적 성적표 인쇄 이름', async () => {
  const { bookHtml } = await import('../public/js/views/academy-book.js');
  const st = [{ id: 'a', name: '김민준', grade: '중2', parent_contact: '010-1111-2222' }, { id: 'b', name: '김민준', grade: '중2', parent_contact: '010-3333-4444' }];
  const h = bookHtml(st, { exams: [{ id: 'e1', n: 1, answers: [1], title: 'T1', exam_date: '2026-12-01' }], results: { e1: { a: { score: 10, max: 10 } } } });
  assert.match(h, /<span class="acscr">김민준 \(2222\)<\/span><span class="acpap">김민준 \(A\)<\/span>/);
  assert.doesNotMatch(h.replace(/<span class="acscr">.*?<\/span>/g, ''), /2222|4444/);
  // 표 위 "떨어진 학생" 줄도 같이 인쇄돼요. 같은 이름은 누구인지 구분하고, 이름 칸에 잘못 들어간 전화번호는 종이에서 빼요
  const kids = [...st, { id: 'c', name: '박지호 010-5555-6666', grade: '중2', parent_contact: '' }], low = { score: 1, max: 10 }, top = { score: 10, max: 10 };
  const note = bookHtml(kids, { exams: [{ id: 'e1', title: 'T1', exam_date: '2026-12-01' }, { id: 'e2', title: 'T2', exam_date: '2026-12-08' }], results: { e1: { b: top, c: top }, e2: { b: low, c: low } } }).match(/<p class="acbk-note">.*?<\/p>/)[0];
  assert.match(note, /2명: <span class="acscr">김민준 \(4444\)<\/span><span class="acpap">김민준 \(B\)<\/span>/);
  assert.doesNotMatch(note.replace(/<span class="acscr">.*?<\/span>/g, ''), /4444|5555|6666/); assert.match(note, /<span class="acpap">박지호<\/span>/);
});

console.log(`\n${pass}개 통과`);
process.exit(0);
