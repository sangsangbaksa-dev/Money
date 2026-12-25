// 2차 레인 2: 글꼴을 기다리는 동안 다시 눌러도 한 번만 저장되고, 기다린 뒤 저장이 실패하면 false를 돌려주는지 확인합니다.
// 실행: node suneung-siljeon/scripts/test-r2-2.mjs
import assert from 'node:assert/strict';

const clicks = [];
let ready = false, release = [], failClick = false;
const ctx = () => new Proxy({}, {
  get: (t, k) => k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}),
  set: (t, k, v) => { t[k] = v; return true; },
});
globalThis.document = {
  body: { append() {} },
  createElement: tag => tag === 'canvas'
    ? { getContext: ctx, toDataURL: () => 'data:image/png;base64,AA' }
    : { click() { if (failClick) throw new Error('blocked'); clicks.push(this.download); }, remove() {} },
  querySelector: () => null,
  getElementById: () => null,
  fonts: { check: () => ready, load: () => new Promise(r => release.push(r)) },
};
const { saveTrialImage } = await import('./retired-marking/intro/trial-image.js?v=154');
const { savePlan } = await import('../public/intro/plan-image.js');
const done = () => { ready = true; release.splice(0).forEach(r => r([])); };

// 1) 기다리는 동안 두 번 눌러도 파일은 하나입니다. 두 번째 누름은 같은 Promise를 받습니다.
const a = saveTrialImage('kor', '7', null, null, null);
const b = saveTrialImage('kor', '7', null, null, null);
assert.equal(a, b);
done();
assert.equal(await a, true);
assert.deepEqual(clicks, ['suneungsiljeon-invite.png']);

// 2) 기다림이 끝난 뒤에는 다시 눌러 새로 저장할 수 있습니다.
clicks.length = 0;
assert.equal(saveTrialImage('kor', '7', null, null, null), undefined);
assert.deepEqual(clicks, ['suneungsiljeon-invite.png']);

// 3) 기다리는 중이어도 다른 과목·다른 카드는 따로 저장합니다.
clicks.length = 0; ready = false;
const c = saveTrialImage('kor', '7', null, null, null);
const d = saveTrialImage('math', '7', null, null, null);
const e = saveTrialImage('kor', '7', { count: 8, elapsed: 20000 }, null, null);
assert.notEqual(c, d); assert.notEqual(c, e);
done();
assert.deepEqual(await Promise.all([c, d, e]), [true, true, true]);
assert.deepEqual(clicks.sort(), ['suneungsiljeon-30s.png', 'suneungsiljeon-invite.png', 'suneungsiljeon-invite.png']);

// 4) 기다린 뒤 다운로드가 막히면 오류를 던지지 않고 false를 돌려주며, 다음 누름은 다시 시도합니다.
clicks.length = 0; ready = false; failClick = true;
const f = saveTrialImage('kor', '9', null, null, null);
done();
assert.equal(await f, false);
failClick = false;
assert.equal(saveTrialImage('kor', '9', null, null, null), undefined);
assert.deepEqual(clicks, ['suneungsiljeon-invite.png']);

// 5) 시간표도 같은 방식으로 한 번만 저장합니다.
clicks.length = 0; ready = false;
const plan = { rows: [{ spec: { period: 1, name: '국어', q: 45 }, min: 80, interval: '08:40 – 10:00' }], scope: 'kor', label: '1교시', start: '08:40', end: '10:00', duration: '1시간 20분', custom: false };
const p = savePlan(plan), q = savePlan(plan);
assert.equal(p, q);
done();
assert.equal(await p, true);
assert.deepEqual(clicks, ['suneungsiljeon-2028-kor-0840.png']);

console.log('r2 lane 2 ok');
