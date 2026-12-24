// node suneung-siljeon/scripts/test-r2-3.mjs
// 초대장 만들기(intro/studio.js)를 가짜 DOM에서 열어 안내 문구 흐름을 확인합니다.
import assert from 'node:assert/strict';

const els = {};
const fontHandlers = [];
function el(id) {
  if (els[id]) return els[id];
  let text = '';
  const node = {
    id, value: '', disabled: false, hidden: false, href: '', dataset: {}, attrs: {}, open: false,
    validity: { valid: true }, writes: 0, style: { setProperty() {} },
    get textContent() { return text; },
    set textContent(v) { text = String(v); node.writes++; },
    setAttribute(k, v) { node.attrs[k] = v; },
    getAttribute(k) { return node.attrs[k]; },
    append() {}, add() {}, remove() {}, click() {}, focus() {}, select() {}, setSelectionRange() {},
    showModal() { node.open = true; },
    querySelector: () => el(id + '-ta'),
    getContext: () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => ((t[k] = v), true) }),
    toDataURL: () => 'data:image/png;base64,AA',
  };
  return (els[id] = node);
}
globalThis.document = {
  getElementById: el,
  createElement: () => el('tmp' + Math.random()),
  createTextNode: () => ({}),
  querySelector: () => ({ src: 'icons/lockup.svg' }),
  querySelectorAll: () => [],
  addEventListener() {},
  body: { append() {} },
  fonts: { ready: Promise.resolve(), addEventListener: (k, f) => k === 'loadingdone' && fontHandlers.push(f) },
};
globalThis.Option = class {};
globalThis.Image = class { set src(v) { setTimeout(() => this.onload(), 0); } naturalWidth = 512; naturalHeight = 512; };
globalThis.location = { search: '' };
Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async () => {} } }, configurable: true });

el('subject').value = 'kor'; // 진짜 select는 첫 과목이 기본값입니다.
await import('../public/intro/studio.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
await wait(20);
const note = el('note');
assert.equal(el('save').disabled, false, '오늘 날짜로 바로 만들 수 있어야 합니다');

// 1) 복사 안내 뒤 글꼴이 도착해도 안내를 지웠다 쓰지 않습니다.
el('copy').onclick();
await wait(100);
assert.equal(note.textContent, '링크를 복사했습니다.');
const before = note.writes;
fontHandlers.forEach(f => f());
assert.equal(note.textContent, '링크를 복사했습니다.');
assert.equal(note.writes, before, '글꼴 다시 그리기는 안내 문구를 건드리지 않아야 합니다');

// 2) 저장을 두 번 눌러도 매번 비운 뒤 다시 넣어 읽어 줍니다.
el('save').onclick();
await wait(100);
const w = note.writes;
el('save').onclick();
await wait(100);
assert.equal(note.writes, w + 2);
assert.match(note.textContent, /저장을 요청했습니다/);

// 3) 안내가 뜨기 전에 입력을 바꾸면 지난 안내가 늦게 나타나지 않습니다.
el('copy').onclick();
await wait(5);
el('subject').oninput({ type: 'input' });
await wait(100);
assert.equal(note.textContent, '');

// 4) 없는 날짜는 안내하고, 같은 안내는 입력마다 다시 쓰지 않습니다.
el('day').value = '2027-02-31';
el('day').oninput({});
assert.match(note.textContent, /2099년/);
assert.equal(el('day').attrs['aria-invalid'], 'true');
assert.equal(el('save').disabled, true);
const w2 = note.writes;
el('day').oninput({});
fontHandlers.forEach(f => f());
assert.equal(note.writes, w2);

// 5) 바른 날짜로 돌아오면 안내를 지우고 버튼을 켭니다.
el('day').value = '2028-02-29';
el('day').oninput({});
assert.equal(note.textContent, '');
assert.equal(el('day').attrs['aria-invalid'], 'false');
assert.equal(el('save').disabled, false);
console.log('test-r2-3 ok');
