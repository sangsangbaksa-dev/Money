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

console.log(`\n${pass}개 통과`);
process.exit(0);
