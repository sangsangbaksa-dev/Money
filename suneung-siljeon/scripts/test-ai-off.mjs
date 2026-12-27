// 학생 AI를 껐을 때(AI_STUDENT_OFF=1) 학생이 보는 화면 테스트: 점검 안내 하나, 횟수 그대로, 적은 글과 고른 파일 그대로, 직접 입력하는 방법
// 서버는 진짜 api/ai.js를 불러 쓰고 AI와 계정 서버는 부르면 실패해요. 화면은 필요한 만큼만 흉내 내요. 실행: suneung-siljeon/ 에서 `node scripts/test-ai-off.mjs`
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const OFF = '실전쌤은 지금 점검 중입니다. 채점과 오답노트는 그대로 쓸 수 있습니다.', root = fileURLToPath(new URL('../public/js/', import.meta.url)), src = f => readFileSync(root + f, 'utf8');
const mem = new Map(); globalThis.MK_THINK_MS = 0;
globalThis.localStorage = { get length() { return mem.size; }, key: i => [...mem.keys()][i] ?? null, getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
// 흉내 낸 화면: '#이름'으로 찾으면 이름마다 하나씩 만들어 두고 계속 같은 것을 돌려줘요
let byId = new Map(), toasts = [], thinking = 0;
const el = (tag = '') => { const kids = new Map(), cls = new Set(), e = { tag, _html: '', textContent: '', value: '', dataset: {}, style: {}, files: [], isConnected: true, disabled: false, hidden: false, children: [], nextElementSibling: null, offsetHeight: 0,
  classList: { add: c => cls.add(c), remove: c => cls.delete(c), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => e.className.split(' ').includes(c) || cls.has(c) }, className: '',
  setAttribute() {}, getAttribute: () => null, removeAttribute() {}, append(x) { if (x?.className === 'toast') toasts.push(x.textContent); if (x?.className === 'mkthink') thinking++; }, after(x) { e.nextElementSibling = x; }, remove() { e.isConnected = false; if (e.className === 'mkthink') thinking--; }, focus() {}, scrollIntoView() {}, addEventListener() {}, closest: () => null, contains: () => false, matches: () => false, insertAdjacentHTML(_, h) { e._html += h; }, querySelectorAll: () => [],
  querySelector: s => { if (!kids.has(s)) kids.set(s, el(s)); return kids.get(s); } }; Object.defineProperty(e, 'innerHTML', { get: () => e._html, set: v => { e._html = String(v); } }); return e; };
const find = s => { if (s === '.dlg' || s === '.resumerun') return null; if (!byId.has(s)) byId.set(s, el(s)); return byId.get(s); };
const body = el('body'); globalThis.document = { createElement: el, body, documentElement: el(), head: el(), querySelector: find, getElementById: id => find('#' + id), querySelectorAll: () => [], addEventListener() {}, activeElement: null, visibilityState: 'visible' };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {}; globalThis.location = { hash: '', origin: 'http://x', search: '' }; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.FileReader = class { readAsDataURL() { this.result = 'data:application/pdf;base64,JVBERi0xLjQ='; queueMicrotask(() => this.onload()); } };
globalThis.createImageBitmap = async () => ({ width: 10, height: 10, close() {} }); const make = document.createElement; document.createElement = t => (t === 'canvas' ? { getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,/9j/AAAA' } : make(t));

Object.assign(process.env, { GEMINI_API_KEY: 'test', AI_STUDENT_OFF: '1', SUPABASE_URL: 'https://fake.invalid', SUPABASE_ANON_KEY: 'anon' });
let mod = (await import('../api/ai.js?off=1')).default, sent = [], live = null, now = Date.now(); const realNow = Date.now; Date.now = () => now;
globalThis.fetch = async (u, o) => {
  assert.equal(String(u), 'api/ai', '바깥 요청 ' + u); const b = JSON.parse(o.body); sent.push(b); if (live) return { ok: true, status: 200, json: async () => live };
  const out = {}, res = { setHeader() {}, status(c) { out.status = c; return res; }, json(x) { out.body = x; return res; } }; await mod({ method: 'POST', headers: {}, body: b }, res);
  return { ok: out.status < 400, status: out.status, json: async () => out.body };
};
const { store } = await import('../public/js/core/store.js'), { app } = await import('../public/js/core/util.js'), A = await import('../public/js/services/ai.js'), { followBox } = await import('../public/js/services/followup.js');
let pass = 0, fail = 0;
// 시험마다 새로 연 화면처럼: 껐다는 기억(10분)이 지난 뒤로 시계를 옮겨요
const t = async (name, fn) => { mem.clear(); byId = new Map(); sent = []; toasts = []; live = null; thinking = 0; now += 11 * 6e4; try { await fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${String(e.stack || e.message).split('\n').slice(0, 6).join(' ')}`); } };

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60, 1)]).toString('base64');
const STUDENT = { ask: { subject: '국어', question: '질문입니다' }, photosolve: { subject: '수학', image: PNG, mime: 'image/png' }, omrscan: { files: [{ mime: 'image/png', data: PNG }] }, explain: { subject: '국어', q: 1, mine: '1', answer: '2', unit: '문법' }, similar: { subject: '국어', q: 1, answer: '2', unit: '문법' },
  diagnose: { subject: '국어' }, review: { subject: '국어', score: 1 }, plan: {}, cards: { subject: '영어', text: 'apple 사과 apple' }, mistakes: {}, reflect: { subject: '국어', wrong: [{ q: 1 }] }, weakplan: {}, coach: { subject: '국어' }, course: { grade: 1, plans: [{ title: '가', sems: [{ s: '2-1', l: ['물리'] }], pros: [], cons: [] }] },
  quiz: { subject: '사회', unit: '시장' }, vocab: { text: '환경 문제' }, essay: { subject: '국어', question: '논하라', answer: '열 글자가 넘는 답안입니다' }, summary: { subject: '사회', text: '열 글자가 넘는 필기 내용입니다' }, pacecoach: { exams: [{ subject: '국어', score: 80, max: 100, used: 4000, limit: 4800 }] }, follow: { subject: '국어', q: '왜 그래요?', prev: '앞에서 준 답이에요. 열 글자.' } };
await t('학생 화면이 보내는 모든 종류: 같은 안내 한 번, 횟수 그대로, 버튼 원래대로, 다시 누르라는 말 없음', async () => {
  const kinds = new Set(readdirSync(root, { recursive: true }).filter(f => f.endsWith('.js') && !/academy/.test(f)).flatMap(f => [...src(f).matchAll(/askAI\('([a-z]+)'/g)].map(m => m[1]))); assert.deepEqual([...kinds].sort(), Object.keys(STUDENT).sort());
  for (const [kind, p] of Object.entries(STUDENT)) {
    now += 11 * 6e4; sent = []; toasts = []; const btn = el(), left = A.aiLeft(); btn.innerHTML = '버튼'; assert.equal(A.aiOff(), false);
    assert.equal(await A.askAI(kind, p, btn), null, kind); assert.equal(sent.length, 1, kind); assert.deepEqual(toasts, [OFF], kind); assert.equal(A.aiLeft(), left, kind); assert.deepEqual([btn.disabled, btn.innerHTML, thinking], [false, '버튼', 0], kind);
    assert.equal(await A.askAI(kind, p, btn), null); assert.equal(sent.length, 1, kind + ': 꺼진 줄 알면서 또 보냄'); assert.deepEqual(toasts, [OFF, OFF]); // 다시 눌러도 같은 안내만, 요청은 없어요
  }
  assert.doesNotMatch(OFF, /다시|잠시 뒤/); assert.deepEqual(store.get('aiCapHits', null), null);
});
await t('횟수를 다 쓴 학생에게도 플러스 안내 대신 점검 안내', async () => {
  await A.askAI('ask', STUDENT.ask, el()); store.set('aiUse', { d: (await import('../public/js/core/util.js')).today(), n: 99 }); toasts = []; await A.askAI('ask', { subject: '국어', question: '또 질문' }, el()); assert.deepEqual(toasts, [OFF]); assert.equal(store.get('aiCapHits', null), null); assert.equal(sent.length, 1);
});
await t('10분이 지나면 다시 물어보고, 켜졌으면 바로 답함. 저장해 둔 답은 꺼져 있어도 보임', async () => {
  live = { text: '저장할 답' }; assert.equal((await A.askAI('ask', STUDENT.ask, el())).text, '저장할 답'); live = null; await A.askAI('ask', { subject: '국어', question: '다른 질문' }, el()); assert.ok(A.aiOff()); assert.match(A.leftNote(), /점검 중/);
  assert.equal((await A.askAI('ask', STUDENT.ask, el())).text, '저장할 답'); assert.equal(sent.length, 2); now += 10 * 6e4 + 1; assert.equal(A.aiOff(), false); assert.equal(A.leftNote(), `오늘 ${A.aiLeft()}번 남음`); live = { text: '새 답' }; assert.equal((await A.askAI('ask', { subject: '국어', question: '다른 질문' }, el())).text, '새 답');
});
await t('학원 화면의 요청은 막지 않음', async () => {
  await A.askAI('ask', STUDENT.ask, el()); live = { text: '1: 이차함수' }; for (const k of ['qtag', 'misread', 'retest', 'lesson']) assert.ok(await A.askAI(k, { subject: '수학', n: k }, el()), k); assert.equal(sent.length, 5);
});
await t('이어 묻기: 적은 말이 남고 남은 횟수 자리에 점검 중', async () => {
  const box = followBox(el(), { subject: '국어', prev: '앞에서 준 답이에요. 열 글자.' }), i = box.querySelector('input'); i.value = '왜 그런가요?'; await box.querySelector('form').onsubmit({ preventDefault() {} }); assert.equal(i.value, '왜 그런가요?'); assert.match(box.querySelector('small').textContent, /점검 중/); assert.deepEqual(toasts, [OFF]);
});
const { bindKeySource } = await import('../public/js/exam/score-file.js'), pdf = () => ({ name: '정답.pdf', type: 'application/pdf', size: 100 });
await t('채점: 정답표 파일을 고르면 직접 입력 칸으로 옮기고 방법을 남김. 이미 넣은 정답은 건드리지 않음', async () => {
  let filled = 0; bindKeySource({ spec: { q: 45, short: [] }, title: '국어', choice: '', fill: () => { filled++; } }); const input = find('#keyfile-in'); find('#keyread').hidden = true; input.files = [pdf()]; await input.onchange({ stopPropagation() {} });
  assert.equal(filled, 0); assert.equal(find('#keyfile').hidden, true); assert.equal(find('#keyread').hidden, false); assert.match(find('#keyread').innerHTML, /정답을 한 줄로 입력하거나 표에서 하나씩/); assert.deepEqual([input.disabled, input.value], [false, '']); assert.deepEqual(toasts, [OFF]);
});
const S = await import('../public/js/exam/scan.js');
await t('시험지로 OMR 만들기: 파일과 적은 정답을 두고, 직접 만드는 방법을 보여 줌. 적은 정답은 표로 이어짐', async () => {
  S.omrscan(); find('#scanoff').hidden = true; assert.match(app.innerHTML, /id="scanoff" role="status" hidden/);
  const f = pdf(); find('#scanq').files = [f]; find('#scant').value = '1번 3, 2번 5'; find('#scann').value = '4'; await find('#scango').onclick({ currentTarget: find('#scango') });
  assert.equal(sent.length, 1); assert.deepEqual(find('#scanq').files, [f]); assert.equal(find('#scant').value, '1번 3, 2번 5'); assert.equal(find('#scanoff').hidden, false); assert.equal(S.scanDraft, null); assert.deepEqual(toasts, [OFF]); assert.equal(find('#scango').dataset.busy, undefined);
  find('#scanman').onclick(); assert.deepEqual(S.scanDraft.rows.map(r => r.answer), ['3', '5', '', '']); assert.deepEqual(S.scanDraft.paperFiles, [f]); assert.match(find('#scanrev').innerHTML, /문항과 정답 직접 넣기/); assert.doesNotMatch(find('#scanrev').innerHTML, /실전쌤이 읽은/); assert.equal(toasts.length, 1);
  find('#scanq').files = [f]; find('#scant').value = '모르겠음'; find('#scanman').onclick(); assert.match(toasts.at(-1), /표에 옮기지 못했습니다/); assert.ok(S.scanDraft.rows.every(r => r.answer === ''));
});
await t('적은 정답 읽기: 밀릴 수 있으면 옮기지 않음', () => {
  const k = S.typedKey; assert.deepEqual(k('35124', 20), { 1: '3', 2: '5', 3: '1', 4: '2', 5: '4' }); assert.deepEqual(k('③ ⑤ ①', 3), { 1: '3', 2: '5', 3: '1' }); assert.deepEqual(k('1번 3, 2번 5, 16번 12', 20), { 1: '3', 2: '5', 16: '12' }); assert.deepEqual(k('1) 3\n2) 4', 2), { 1: '3', 2: '4' }); assert.deepEqual(k('1번 ③', 2), { 1: '3' });
  for (const [s, n] of [['351241', 5], ['1 3 2 5 3 1', 20], ['1번 3, 1번 4', 5], ['9번 3', 5], ['모르겠음', 5], ['', 5], ['1번 3 2번 다섯', 5], ['3 5 7 1', 5], [null, 5]]) assert.equal(k(s, n), null, String(s));
});
const { bindPhoto, photoCardHTML } = await import('../public/js/views/photo.js'), { bindAsk } = await import('../public/js/views/study.js');
await t('문제 사진 풀이: 고른 사진은 두고, 채점 화면에서 직접 넣는 방법을 보여 줌', async () => {
  assert.match(photoCardHTML(), /id="phoff" role="status" hidden>[^<]*채점 화면에서 내 답과 정답을 직접 입력/); bindPhoto(); find('#phoff').hidden = true; const f = { name: '문제.jpg', type: 'image/jpeg', size: 1000 }; find('#phimg').files = [f]; find('#phmine').value = '3';
  await find('#aiphoto').onclick({ currentTarget: find('#aiphoto') }); assert.equal(find('#phoff').hidden, false); assert.deepEqual(find('#phimg').files, [f]); assert.equal(find('#phmine').value, '3'); assert.deepEqual(toasts, [OFF]); assert.equal(find('#aiphoto').dataset.busy, undefined);
  now += 11 * 6e4; live = { text: '수학 문제를 읽지 못했습니다' }; await find('#aiphoto').onclick({ currentTarget: find('#aiphoto') }); assert.equal(find('#phoff').hidden, true); // 다시 켜지면 안내를 치워요
});
await t('물어보기: 적은 질문과 사진이 그대로 남음', async () => {
  bindAsk(); find('#askq').value = '조건부확률이 뭐예요'; find('#asksub').value = '수학'; const f = { name: 'a.jpg', type: 'image/jpeg', size: 1000 }; find('#askimg').files = [f]; await find('#aiask').onclick({ currentTarget: find('#aiask') }); assert.equal(find('#askq').value, '조건부확률이 뭐예요'); assert.deepEqual(find('#askimg').files, [f]); assert.equal(store.get('lastAsk', ''), ''); assert.deepEqual(toasts, [OFF]);
});
Date.now = realNow; console.log(fail ? `AI OFF ${pass} ok, ${fail} fail` : `AI OFF OK (${pass})`); process.exit(fail ? 1 : 0);
