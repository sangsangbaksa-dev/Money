// node suneung-siljeon/scripts/test-r2-3.mjs
// 초대장 만들기(intro/studio.js)를 가짜 DOM에서 열어 안내 문구 흐름을 확인합니다.
import assert from 'node:assert/strict';

const els = {};
const fontHandlers = [], clicks = [];
let png = 'data:image/png;base64,AA';
function el(id) {
  if (els[id]) return els[id];
  let text = '';
  const node = {
    id, value: '', disabled: false, hidden: false, href: '', dataset: {}, attrs: {}, open: false,
    validity: { valid: true }, writes: 0, style: { setProperty() {} }, classList: { toggle() {} },
    get textContent() { return text; },
    set textContent(v) { text = String(v); node.writes++; },
    setAttribute(k, v) { node.attrs[k] = v; },
    getAttribute(k) { return node.attrs[k]; },
    append() {}, add() {}, remove() {}, click() { clicks.push(node.download); }, focus() {}, select() {}, setSelectionRange() {},
    showModal() { node.open = true; },
    querySelector: () => el(id + '-ta'),
    getContext: () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => ((t[k] = v), true) }),
    toDataURL: () => png,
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
await import('./retired-marking/intro/studio.js');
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

// 6) 두 번 누름의 두 번째(detail 2)는 파일을 한 번 더 받지 않습니다.
clicks.length = 0;
el('save').onclick({ detail: 1 });
el('save').onclick({ detail: 2 });
assert.deepEqual(clicks, ['수능실전-국어-20280229-1350.png']);

// 7) 글꼴을 받는 중이면 기다렸다가 한 번만 저장하고, 그림을 만들지 못하면 실패를 알립니다.
let release;
clicks.length = 0;
Object.assign(document.fonts, { check: () => false, load: () => new Promise(r => { release = r; }) });
el('save').onclick({ detail: 1 });
el('save').onclick({ detail: 1 });
assert.equal(clicks.length, 0);
release([]);
await wait(100);
assert.equal(clicks.length, 1);
assert.match(note.textContent, /저장을 요청했습니다/);
document.fonts.check = () => true;
png = 'data:,';
el('save').onclick({ detail: 1 });
await wait(100);
assert.equal(clicks.length, 1);
assert.match(note.textContent, /만들지 못했습니다/);
console.log('test-r2-3 ok');
