// "답이 이상함" 표시(개념 퀴즈·사진 풀이)와 AI 수업 메모 자리 테스트. 화면은 필요한 만큼만 흉내 내고 바깥 요청은 하지 않아요
// 실행: suneung-siljeon/ 에서 `node scripts/test-ai-bad.mjs`
import assert from 'node:assert/strict';
const mem = new Map(); globalThis.MK_THINK_MS = 0;
globalThis.localStorage = { get length() { return mem.size; }, key: i => [...mem.keys()][i] ?? null, getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const el = () => { const kids = new Map(), e = { className: '', innerHTML: '', textContent: '', value: '', dataset: {}, style: {}, isConnected: true, children: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, removeAttribute() {}, append() {}, remove() {}, focus() {}, addEventListener() {}, querySelector(s) { if (!kids.has(s)) kids.set(s, el()); return kids.get(s); }, querySelectorAll: () => [] }; return e; };
globalThis.document = { createElement: el, body: el(), documentElement: el(), head: el(), querySelector: () => el(), querySelectorAll: () => [], addEventListener() {}, activeElement: null };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {}; globalThis.location = { hash: '', origin: 'http://x' }; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
let sent = [], reply = null; globalThis.fetch = async (u, o) => { assert.equal(String(u), 'api/ai', '바깥 요청 ' + u); sent.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => reply }; };
const { store } = await import('../public/js/core/store.js'), { isSyncKey } = await import('../public/js/lib/account.js'), { askAI } = await import('../public/js/services/ai.js'), { esc, rich } = await import('../public/js/core/util.js');
const { aiNotice } = await import('../public/js/services/ai-notice.js');
aiNotice.confirm = async () => true;
let pass = 0; const t = async (name, fn) => { mem.clear(); sent = []; await fn(); pass++; console.log(`  ok   ${name}`); };

// feat/ai.js는 api만 받아서 돌아요. 화면 이름마다 그리는 함수를 모아 두고, 단추를 누르면 그 화면의 onclick을 불러요
const views = {}, app = el(); let root = null, ans = null, toasts = [], nid = 0;
const api = { store, app, esc, rich, num: v => (Number.isFinite(+v) ? +v : 0), icon: () => '', head: x => `<h1>${x}</h1>`, toast: m => toasts.push(m), ask: async () => true, askAI: async (kind, p) => { sent.push({ kind, payload: p }); return ans; }, aiBtn: (id, x) => `<button id="${id}">${x}</button>`, aiLeft: () => 9, recs: () => [], subjects: () => ({}), fmt: String, newId: () => 's' + ++nid,
  $: s => (s === '.ai2' ? (root = el()) : el()), $$: () => [], addIcon() {}, addTool() {}, addView: (n, f) => { views[n] = f; }, go: (v, a) => views[v]?.(a), render: (v, a) => views[v]?.(a) };
const { aiToolFields } = await import('../public/js/views/ai-hub.js');
const { hasVerifiedScore, SCORE_UNCONFIRMED } = await import('../public/js/lib/exam-record.js');
Object.assign(api, { aiTools: aiToolFields(api), hasVerifiedScore, SCORE_UNCONFIRMED });
document.body.dataset.view = 'ai-quiz'; (await import('../public/js/views/feat/ai.js')).register(api);
const press = (d, id = '') => root.onclick({ target: { closest: () => ({ dataset: d, id, closest: () => null }) } }), Q = i => ({ q: `문제 ${i}번의 값은?`, choices: ['가', '나', '다', '라', '마'], answer: i, explain: `해설 ${i}` });
const seed = (extra = {}) => { store.set('ai2.quiz', [{ id: 'a', at: 1, subject: '수학', unit: '함수', level: 'mid', questions: [Q(1), Q(2), Q(3)], picks: [1, 2, 5], graded: true, score: 2, ...extra }]); store.set('ai2.quizWrong', [{ id: 'w', at: 1, subject: '수학', unit: '함수', ...Q(3), mine: 5, done: false }]); };

await t('퀴즈: 표시한 문제는 채점과 틀린 문제 모음에서 빠지고, 취소하면 돌아옴', async () => {
  seed(); views['ai-quiz']('a'); assert.match(app.innerHTML, />2<small>\/3</); assert.equal((app.innerHTML.match(/답이 이상함/g) || []).length, 3);
  await press({ bad: '2' }); assert.match(app.innerHTML, />2<small>\/2</); assert.match(app.innerHTML, /표시 취소/); assert.match(app.innerHTML, /채점에서 뺐습니다/);
  views['ai-quiz']('wrong'); assert.ok(!app.innerHTML.includes('문제 3번의')); assert.equal(store.get('ai2.quizWrong').length, 1);
  views['ai-quiz']('a'); await press({ bad: '2' }); assert.match(app.innerHTML, />2<small>\/3</); views['ai-quiz']('wrong'); assert.ok(app.innerHTML.includes('문제 3번의')); await press({ wbad: 'w' }); assert.ok(!app.innerHTML.includes('문제 3번의'));
  assert.equal(sent.length, 0); for (const k of mem.keys()) if (/Bad/.test(k)) assert.equal(isSyncKey(k.slice(3)), false, k); // 계정에도 서버에도 보내지 않아요
});
await t('퀴즈: 표시한 문제가 새로 받은 퀴즈에 또 나오면 거름. 검산 못 한 퀴즈는 한 줄로 알림', async () => {
  seed(); views['ai-quiz']('a'); await press({ bad: '0' }); ans = { questions: [{ ...Q(1), q: '문제 1번의  값은? ' }, Q(4), Q(5)], check: 'unchecked' }; await press({}, 'qagain');
  const s = store.get('ai2.quiz')[0]; assert.deepEqual(s.questions.map(q => q.answer), [4, 5]); assert.equal(s.unchecked, true); assert.ok(!JSON.stringify(sent.at(-1)).includes('문제 1번')); assert.match(app.innerHTML, /정답 검산을 마치지 못한 퀴즈입니다/); assert.ok(/class="warn"[^>]*><b>확인 필요/.test(app.innerHTML) && app.innerHTML.indexOf('확인 필요') < app.innerHTML.indexOf('ai2-qt')); // 문제보다 먼저, 눈에 띄는 글씨로 assert.match(app.innerHTML, /2문제/);
  store.set('ai2.quizWrong', [{ id: 'w', at: 1, subject: '수학', unit: '함수', ...Q(3), mine: 5, done: false, unchecked: true }]); views['ai-quiz']('wrong'); assert.match(app.innerHTML, /class="warn">확인 필요: 정답 검산을 마치지 못한 문제/); views['ai-quiz'](s.id);
  ans = { questions: [Q(1)] }; await press({}, 'nothing'); views['ai-quiz']('a'); await press({}, 'qagain'); assert.match(toasts.at(-1), /표시한 문제만/); assert.equal(store.get('ai2.quiz').length, 2);
  ans = { questions: [Q(4)] }; await press({}, 'qagain'); assert.ok(!app.innerHTML.includes('검산을 마치지')); seed({ graded: false }); views['ai-quiz']('a'); assert.ok(!app.innerHTML.includes('답이 이상함')); // 채점 전에는 답을 짐작할 수 있어 보이지 않아요
});
const { photoPayload, markPhotoBad } = await import('../public/js/views/photo.js');
await t('사진 풀이: 표시하면 저장된 답을 지우고, 같은 사진은 다시 부를 때 새로 받음', async () => {
  const img = '/9j/' + 'a'.repeat(400), p = photoPayload(img, '3'); assert.deepEqual(p, { subject: '수학', mine: '3', image: img, mime: 'image/jpeg' }); reply = { text: '첫 풀이' };
  await askAI('photosolve', p); await askAI('photosolve', photoPayload(img, '3')); assert.equal(sent.length, 1); // 저장된 답
  markPhotoBad(p); assert.deepEqual(store.get('aiCache', {}), {}); const again = photoPayload(img, '3'); assert.equal(again.again, 1); reply = { text: '다시 푼 풀이' }; assert.equal((await askAI('photosolve', again)).text, '다시 푼 풀이'); assert.equal(sent.length, 2);
  assert.equal(photoPayload('/9j/' + 'b'.repeat(400)).again, undefined); assert.ok(![...mem].some(([k, v]) => /Bad/.test(k) && (v.includes(img) || isSyncKey(k.slice(3)))));
});
const { lessonHtml } = await import('../public/js/views/academy-lesson.js');
await t('수업 메모: 문항 글이 있으면 단추, 없으면 왜 없는지와 시험지 올리는 자리', () => {
  const x = { id: 'x1', title: '가상 시험', subject: '수학', n: 2, choices: 5, answers: [1, 1], tags: ['함수', '확률'] }, S = { rate: [40, 50], got: [{ s: { id: 'a', name: '가상' }, r: { answers: [1, 2], score: 1 } }, { s: { id: 'b', name: '가상2' }, r: { answers: [2, 1], score: 1 } }] };
  let h = lessonHtml(x, S); assert.ok(!h.includes('id="aclesai"')); assert.match(h, /시험지 문항 글이 있어야 쓸 수 있습니다/); assert.match(h, /id="aclesup"/); assert.match(h, /마무리와 질문/);
  store.set('acq', { x1: ['1. 이차함수의 최솟값은?', '짧음'] }); h = lessonHtml(x, S); assert.match(h, /id="aclesai"/); assert.match(h, /문항 글이 있는 1문항에만/); assert.ok(!h.includes('aclesup'));
});
console.log(`AI BAD OK (${pass})`);
process.exit(0); // 화면 모듈의 타이머가 남아 있어 끝나면 바로 닫아요
