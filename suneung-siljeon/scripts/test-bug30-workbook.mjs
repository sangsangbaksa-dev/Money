// 문제집: 두 기기 동기화 뒤 채점, 긴 풀이 저장, 정답표의 지수, 전각 답, 옛 목록에서 삭제, 캔버스 메모리 (브라우저 없이 확인)
import test from 'node:test';
import assert from 'node:assert/strict';

const saved = new Map();
globalThis.localStorage = { getItem:k=>saved.has(k)?saved.get(k):null, setItem:(k,v)=>saved.set(k,String(v)),
  removeItem:k=>saved.delete(k), key:i=>[...saved.keys()][i], get length(){return saved.size;} };
const noop = () => {};
// 같은 선택자는 같은 조각을 돌려주는 작은 화면 모형
function el(tag = 'div') {
  const found = new Map(), attrs = new Map();
  let text = '';
  const node = { tag, children:[], style:{}, dataset:{}, isConnected:tag !== 'canvas', width:0, height:0, hidden:false, value:'',
    classList:{ add:noop, remove:noop, toggle:noop, contains:()=>false }, addEventListener:noop, removeEventListener:noop, focus:noop,
    setAttribute:(k,v)=>attrs.set(k,v), removeAttribute:k=>attrs.delete(k), toggleAttribute:noop, getAttribute:k=>attrs.get(k), hasAttribute:k=>attrs.has(k),
    getBoundingClientRect:()=>({ top:0, bottom:0, width:1, height:1 }), closest:()=>null, matches:()=>false, append:noop, prepend:noop, remove:noop, insertAdjacentHTML:noop, scrollIntoView:noop,
    getContext:()=>({ fillRect:noop, clearRect:noop, setTransform:noop }),
    querySelector:s=>{ if (!found.has(s)) found.set(s, el()); return found.get(s); },
    querySelectorAll:s=>s === 'canvas' ? node.children.filter(x=>x.tag === 'canvas') : [],
    replaceChildren:(...list)=>{ drop(); node.children = list; list.forEach(x=>{ x.isConnected = true; }); },
    get textContent(){return text;}, set textContent(v){ drop(); text = v; } };
  function drop() { node.children.forEach(x=>{ x.isConnected = false; }); node.children = []; }
  Object.defineProperty(node, 'firstElementChild', { get:()=>node.querySelector(':first') });
  return node;
}
const made = [];
globalThis.document = { visibilityState:'visible', hidden:false, addEventListener:noop, removeEventListener:noop, activeElement:null,
  createElement:t=>{ const x = el(t); made.push(x); return x; }, getElementById:()=>null, querySelectorAll:()=>[],
  body:el(), documentElement:el(), head:el() };
const app = el(), page = el();
document.querySelector = s => s === '#app' ? app : page.querySelector(s);
globalThis.window = globalThis;
globalThis.innerHeight = 800;
globalThis.matchMedia = () => ({ matches:false, addEventListener:noop });
delete globalThis.BroadcastChannel;
// 화면 모듈의 창 사이 통신과 반복 알림이 검사가 끝난 뒤에도 node를 붙잡지 않게 한다.
const every = setInterval;
globalThis.setInterval = (...args) => { const t = every(...args); t.unref(); return t; };
globalThis.addEventListener ??= noop;
globalThis.removeEventListener ??= noop;

const { answerMatches, keptExplanation, newQuestion, recordTry, validBook } = await import('../public/js/lib/workbook.js');
const { answerKey } = await import('../public/js/lib/workbook-paper.js');
const { saveQuestions, updateQuestion, workbookData } = await import('../public/js/domain/workbook.js');
const { cleanWorkbook, workbookJob } = await import('../api/_workbook.js');
const day = '2026-12-30';
const choice = { prompt:'2 + 2의 값은?', choices:['3','4','5'], answer:'2', concept:'덧셈' };
const short = { prompt:'1 + 1의 값은?', choices:[], answer:'2', concept:'덧셈' };
// 계정 서버(jsonb)는 객체의 칸을 이름 길이순으로 바꿔 돌려준다.
const fromServer = v => Array.isArray(v) ? v.map(fromServer) : v && typeof v === 'object' ?
  Object.fromEntries(Object.keys(v).sort((a,b)=>a.length-b.length || (a<b?-1:1)).map(k=>[k,fromServer(v[k])])) : v;
const pull = change => { const list = fromServer(JSON.parse(saved.get('md.workbook'))); change?.(list); saved.set('md.workbook', JSON.stringify(list)); };
const fresh = async () => { saved.delete('md.workbook'); return (await saveQuestions([choice,short],'수학')).saved; };

await test('다른 기기의 변경을 받아 온 뒤에도 풀던 문제의 답을 저장', async () => {
  const [q] = await fresh();
  pull(list => { const other = list.find(x=>x.id!==q.id); other.memo = '다른 기기에서 적음'; other.version++; });
  const result = await updateQuestion(q, recordTry(q,'2',day));
  assert.equal(result.error, undefined);
  assert.equal(workbookData().items.find(x=>x.id===q.id).tries, 1);
  assert.equal(workbookData().items.find(x=>x.id!==q.id).memo, '다른 기기에서 적음');
  // 받아 온 뒤에도 원래 문제에 변형 문제를 연결할 수 있다.
  const before = result.updated;
  pull();
  assert.equal((await saveQuestions([{ ...short, prompt:'3 + 3의 값은?', answer:'6' }],'수학',before)).error, undefined);
});

await test('같은 문항을 다른 기기에서 실제로 고쳤으면 계속 거절', async () => {
  const [q] = await fresh();
  pull(list => { const x = list.find(x=>x.id===q.id); x.memo = '먼저 고침'; x.version++; });
  assert.match((await updateQuestion(q, recordTry(q,'2',day))).error, /다른 창/);
  assert.equal(workbookData().items.find(x=>x.id===q.id).memo, '먼저 고침');
});

await test('서버가 허용한 2,000자 넘는 풀이도 잘라서 보관', async () => {
  const [q] = await fresh();
  const reply = cleanWorkbook('tutor', { explanation:'가나다라 '.repeat(450), concept:'' }, {}).out;
  assert.ok(reply.explanation.length > 2000);
  const result = await updateQuestion(q, { ...q, explanation:keptExplanation(reply.explanation) });
  assert.equal(result.error, undefined);
  assert.ok(result.updated.explanation.endsWith('…') && result.updated.explanation.length <= 2000);
  assert.equal(keptExplanation(' 짧은 풀이 '), '짧은 풀이');
  assert.equal(keptExplanation('가'.repeat(2000)), '가'.repeat(2000));
  // 두 칸짜리 글자가 반쪽만 남으면 계정 저장이 거절된다.
  const cut = keptExplanation('가'.repeat(1998) + '𝑥'.repeat(10));
  assert.ok(cut.isWellFormed?.() ?? !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(cut));
  assert.ok(validBook([newQuestion({ ...short, explanation:reply.explanation }, { id:'long', subject:'수학', day })]));
});

await test('정답표로 넣은 단답의 지수를 보존하고 나머지 호환 글자는 정리', () => {
  const rows = [1,2,3,4].map(n=>({ n, choices:n===4?['가','나','다']:[] }));
  assert.deepEqual([...answerKey('1:x² 2：３㎝ 3:½ 4:③', rows).result], [[1,'x²'],[2,'3cm'],[3,'½'],[4,'3']]);
  const item = newQuestion({ prompt:'넓이는?', choices:[], answer:answerKey('9㎠', [{ n:1, choices:[] }]).result.get(1) }, { id:'area', subject:'수학', day });
  assert.ok(answerMatches(item, '9㎠'));
});

await test('빠진 문항을 나중에 넣어 목록 순서가 달라도 1번부터 적은 정답표를 번호대로 적용', () => {
  const rows = [1,3,2].map(n=>({ n, choices:['가','나','다'] }));
  assert.deepEqual([...answerKey('③①②', rows).result], [[1,'3'],[2,'1'],[3,'2']]);
  assert.ok(answerKey('1 2 3', [1,2,4].map(n=>({ n, choices:[] }))).error);
});

await test('전각으로 적은 단답을 채점하고 지수·단위는 계속 구분', () => {
  const item = newQuestion({ prompt:'값은?', choices:[], answer:'-12' }, { id:'wide', subject:'수학', day });
  assert.ok(answerMatches(item, '－１２'));
  assert.equal(recordTry(item, '１２', day).history[0].ok, false);
  const unit = newQuestion({ prompt:'넓이는?', choices:[], answer:'4 m²' }, { id:'unit', subject:'수학', day });
  assert.equal(answerMatches(unit, '４ m2'), false);
  assert.ok(answerMatches(unit, '４　m²'));
});

await test("'없음'이 실제 보기인 문항을 읽고 풀이도 요청", () => {
  const q = { prompt:'방정식의 실근의 개수로 알맞은 것은?', choices:['없음','1개','2개','3개'], answer:'2', concept:'방정식' };
  const read = cleanWorkbook('readset', { questions:[{ ...q, uncertain:false }], truncated:false }, { files:[{}] }).out;
  assert.deepEqual(read, { questions:[{ ...q, uncertain:false }], truncated:false });
  assert.ok(workbookJob('tutor', { subject:'수학', ...q, mine:'1' }));
  assert.equal(workbookJob('tutor', { subject:'수학', ...q, choices:['판독 불가','1개','2개','3개'], mine:'1' }), null);
});

// 쪽마다 끝나는 때를 정할 수 있는 PDF 모형
const wait = async () => { for (let i = 0; i < 20; i++) await null; await new Promise(r=>setTimeout(r)); };
function fakePdf(pages) {
  const gates = {};
  globalThis.__pdfjs = { getDocument:() => ({ promise:Promise.resolve({ numPages:pages, destroy:noop,
    getPage:async n => ({ getViewport:({ scale }) => ({ width:100*scale, height:140*scale }),
      render:() => ({ promise:new Promise(r=>{ gates[n] = r; }), cancel:noop }) }) }) }) };
  return gates;
}

await test('원본 쪽을 넘기면 이전 쪽과 늦게 끝난 쪽의 캔버스를 비움', async () => {
  const { originalViewer, closeOriginal } = await import('../public/js/views/workbook-original.js');
  const gates = fakePdf(3), viewer = originalViewer(el(), () => true);
  made.length = 0;
  const opened = viewer.open({ kind:'pdf', buf:new ArrayBuffer(8) }, 1);
  await wait(); gates[1](); await opened;
  const [first] = made.filter(x=>x.tag==='canvas');
  assert.ok(first.width > 0 && first.isConnected);
  const slow = viewer.show(2); await wait();
  assert.equal(first.width, 0);
  const last = viewer.show(3); await wait();
  gates[3](); await last; gates[2](); await slow;
  assert.deepEqual(made.filter(x=>x.tag==='canvas').map(x=>x.width > 0), [false,false,true]);
  closeOriginal();
  assert.ok(made.filter(x=>x.tag==='canvas').every(x=>x.width===0));
});

await test('빠르게 지나친 시험지 쪽은 늦게 그려져도 메모리에 남기지 않음', async () => {
  const { mountPaper } = await import('../public/js/lib/paper.js');
  let notify;
  globalThis.IntersectionObserver = class { constructor(fn){notify=fn;} observe(){} disconnect(){} };
  const gates = fakePdf(2), box = el(), sheets = [0,1].map(i => {
    const d = el(), cvs = { '.pgc':el('canvas'), '.ink':el('canvas') };
    d.dataset.p = i; d.querySelector = s => cvs[s]; d.querySelectorAll = () => Object.values(cvs); d.cvs = cvs;
    return d;
  });
  box.querySelectorAll = s => s === '.pp' ? sheets : [];
  const paper = await mountPaper(box, { kind:'pdf', buf:new ArrayBuffer(8) }, {});
  notify([{ isIntersecting:true, target:sheets[0] }]);
  notify([{ isIntersecting:false, target:sheets[0] }]); // 쪽을 받는 사이 화면 밖으로 나감
  await wait(); gates[1]?.(); await wait();
  assert.equal(sheets[0].cvs['.pgc'].width, 0);
  notify([{ isIntersecting:true, target:sheets[0] }]);
  await wait(); gates[1](); await wait();
  assert.ok(sheets[0].cvs['.pgc'].width > 0);
  paper.destroy();
  delete globalThis.IntersectionObserver;
});

await test('다른 기기에서 바뀐 문항의 삭제가 거절되면 최신 목록으로 바꿔 다시 지울 수 있음', async () => {
  const [q] = await fresh();
  const { workbook } = await import('../public/js/views/workbook.js');
  workbook();
  const list = app.querySelector('.wb-shell').querySelector('.wb-list');
  const remove = async () => {
    made.length = 0;
    const target = { closest:s=>s === '[data-id]' ? { dataset:{ id:q.id } } : s === '[data-delete]' ? {} : null };
    const done = list.onclick({ target });
    await wait();
    made.find(x=>x.className === 'dlg').onclick({ target:{ closest:() => ({ dataset:{ a:'1' } }) } });
    await done;
  };
  pull(items => { const x = items.find(x=>x.id===q.id); x.memo = '다른 기기 메모'; x.version++; });
  await remove();
  assert.equal(workbookData().items.length, 2);
  await remove();
  assert.deepEqual(workbookData().items.map(x=>x.prompt), [short.prompt]);
});

await test('원래 문제가 바로 다음이 아니면 다음 단추에 원래 문제라고 적지 않음', async () => {
  const { solveWorkbook } = await import('../public/js/views/workbook-solve.js');
  const { setRepeat } = await import('../public/js/domain/workbook.js');
  globalThis.FormData = class { get() { return '6'; } };
  const start = async others => {
    let [parent] = await fresh();
    parent = (await updateQuestion(parent, recordTry(parent,'1',day))).updated;
    const child = (await saveQuestions([{ ...short, prompt:'3 + 3의 값은?', answer:'6' }],'수학',parent)).saved[0];
    const host = el();
    solveWorkbook(host, [child.id, ...workbookData().items.filter(x=>x.prompt===short.prompt).map(x=>x.id).slice(0,others)], noop);
    await host.querySelector('form').onsubmit({ preventDefault:noop });
    const label = host.querySelector('[data-next]').textContent;
    await host.querySelector('[data-next]').onclick();
    return { label, next:host.innerHTML };
  };
  setRepeat(false);
  const last = await start(0);
  assert.equal(last.label, '원래 문제 풀기');
  assert.ok(last.next.includes(choice.prompt));
  const middle = await start(1);
  assert.ok(middle.next.includes(short.prompt));
  assert.notEqual(middle.label, '원래 문제 풀기');
  setRepeat(true);
});

await test('저장 공간이 모자라도 이미 받은 풀이는 화면에 보여 줌', async () => {
  const { solveWorkbook } = await import('../public/js/views/workbook-solve.js');
  const { aiNotice } = await import('../public/js/services/ai-notice.js');
  const confirm = aiNotice.confirm, { fetch } = globalThis, put = localStorage.setItem;
  globalThis.FormData = class { get() { return '1'; } };
  const [q] = await fresh(), host = el();
  solveWorkbook(host, [q.id], noop);
  await host.querySelector('form').onsubmit({ preventDefault:noop });
  aiNotice.confirm = async () => true;
  globalThis.fetch = async () => ({ ok:true, status:200, json:async () => ({ explanation:'2 더하기 2는 4입니다.', concept:'' }) });
  localStorage.setItem = (k,v) => { if (k === 'md.workbook') throw new Error('quota'); put(k,v); };
  const out = host.querySelector('.wb-explanation'), button = host.querySelector('[data-help]');
  out.hidden = true;
  try { await button.onclick({ currentTarget:button }); }
  finally { localStorage.setItem = put; globalThis.fetch = fetch; aiNotice.confirm = confirm; }
  assert.match(host.querySelector('.wb-error').textContent, /저장 공간/);
  assert.equal(out.hidden, false);
  assert.match(out.innerHTML, /4입니다/);
});
