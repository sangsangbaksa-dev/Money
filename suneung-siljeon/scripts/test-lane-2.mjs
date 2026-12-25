// 레인 2: 점수 카드·초대장·시간표 이미지가 글꼴과 이미지를 기다린 뒤 한 번만 저장되는지 확인합니다.
// 실행: node suneung-siljeon/scripts/test-lane-2.mjs
import assert from 'node:assert/strict';

const clicks = [];
let fontState = 'ready', loadCalls = 0, loadResolve;
const ctxProxy = () => new Proxy({}, {
  get: (t, k) => k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}),
  set: (t, k, v) => { t[k] = v; return true; },
});
let draws = 0;
globalThis.document = {
  body: { append() {} },
  createElement(tag) {
    if (tag === 'canvas') return { getContext: () => { const c = ctxProxy(); c.fillRect = () => { draws++; }; return c; }, toDataURL: () => 'data:image/png;base64,AA' };
    return { click() { clicks.push(this.download); }, remove() {} };
  },
  querySelector: () => null,
  getElementById: () => null,
  fonts: {
    check: () => fontState === 'ready',
    load: () => { loadCalls++; return fontState === 'never' ? new Promise(() => {}) : new Promise(r => { loadResolve = r; }); },
  },
};

const { saveTrialImage } = await import('./retired-marking/intro/trial-image.js?v=154');
const { savePlan } = await import('../public/intro/plan-image.js');
const tick = ms => new Promise(r => setTimeout(r, ms));

// 1) 글꼴이 준비돼 있으면 바로 저장합니다(기존처럼 동기).
assert.equal(saveTrialImage('kor', '20261223', { count: 7, elapsed: 21300 }, null, null), undefined);
assert.deepEqual(clicks, ['suneungsiljeon-30s.png']);

// 2) 글꼴 조각을 받는 중이면 받은 뒤 다시 그려 한 번만 저장합니다.
clicks.length = 0; fontState = 'loading'; draws = 0;
const p = saveTrialImage('math', '20261223', null, null, null);
assert.ok(p instanceof Promise);
assert.equal(clicks.length, 0);
assert.equal(loadCalls, 1);
loadResolve([]);
assert.equal(await p, true);
assert.deepEqual(clicks, ['suneungsiljeon-invite.png']);
assert.ok(draws >= 2, '받은 글꼴로 다시 그려야 합니다');

// 3) 오프라인이라 글꼴이 오지 않아도 0.8초 뒤 기본 글꼴로 저장합니다.
clicks.length = 0; fontState = 'never';
const started = Date.now();
assert.equal(await saveTrialImage('kor', '1', null, null, null), true);
assert.ok(Date.now() - started >= 750 && Date.now() - started < 1500);
assert.deepEqual(clicks, ['suneungsiljeon-invite.png']);

// 4) 아직 받는 중인 로고는 decode를 기다리고, 실패한 이미지는 건너뜁니다.
clicks.length = 0; fontState = 'ready';
let decoded = false;
const logo = { complete: false, naturalWidth: 0, decode: () => tick(20).then(() => { decoded = true; logo.complete = true; logo.naturalWidth = 100; }) };
const broken = { complete: true, naturalWidth: 0 };
const q = saveTrialImage('kor', '1', { count: 10, elapsed: 9000 }, logo, broken);
assert.ok(q instanceof Promise);
assert.equal(await q, true);
assert.ok(decoded);
assert.deepEqual(clicks, ['suneungsiljeon-30s.png']);

// 5) 시간표 이미지도 같은 방식입니다.
clicks.length = 0; fontState = 'loading';
const plan = { rows: [{ spec: { period: 1, name: '국어', q: 45 }, min: 80, interval: '08:40 – 10:00' }, { brk: '쉬는 시간', min: 30 }, { spec: { period: 2, name: '수학', q: 30 }, min: 100, interval: '10:30 – 12:10' }], scope: 'day', label: '1~4교시', start: '08:40', end: '12:10', duration: '3시간 30분', custom: false };
const r = savePlan(plan);
assert.ok(r instanceof Promise);
loadResolve([]);
assert.equal(await r, true);
assert.deepEqual(clicks, ['suneungsiljeon-2028-day-0840.png']);
fontState = 'ready'; clicks.length = 0;
assert.equal(savePlan(plan), undefined);
assert.deepEqual(clicks, ['suneungsiljeon-2028-day-0840.png']);

// 6) 글꼴 기능이 없는 브라우저는 기다리지 않습니다.
delete document.fonts; clicks.length = 0;
assert.equal(saveTrialImage('kor', '1', null, null, null), undefined);
assert.equal(clicks.length, 1);

console.log('lane 2 ok');
