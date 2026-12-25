// 레인 20: 화면 꺼짐 방지(services/device.js)의 해제·재획득 흐름을 가짜 Wake Lock으로 확인합니다.
import assert from 'node:assert/strict';

const listeners = {};
let vis = 'visible', requests = 0, deny = false;
const held = new Set();
class Lock {
  constructor() { this.released = false; this.fns = []; held.add(this); }
  addEventListener(t, f) { if (t === 'release') this.fns.push(f); }
  async release() { if (this.released) return; this.released = true; held.delete(this); this.fns.forEach(f => f()); }
}
globalThis.document = {
  get visibilityState() { return vis; },
  addEventListener(t, f) { (listeners[t] ||= []).push(f); },
};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { wakeLock: { async request() { requests++; if (deny || vis === 'hidden') throw new Error('NotAllowed'); return new Lock(); } } } });
const tick = () => new Promise(r => setTimeout(r, 0));
const setVis = v => { vis = v; if (v === 'hidden') [...held].forEach(l => l.release()); listeners.visibilitychange.forEach(f => f()); };

const { keepAwake, wakeLockState } = await import('../public/js/services/device.js');

// 1. 켜고 끄기
await keepAwake(true);
assert.equal(held.size, 1, '켜면 잠금 하나');assert.equal(wakeLockState(),'active');
await keepAwake(false);
assert.equal(held.size, 0, '끄면 잠금 없음');assert.equal(wakeLockState(),'off');

// 2. 동시에 두 번 켜도 잠금은 하나
await Promise.all([keepAwake(true), keepAwake(true)]);
assert.equal(held.size, 1, '중복 요청은 하나만 남김');

// 3. 숨겼다가 다시 보이면 다시 켬
setVis('hidden'); await tick();
assert.equal(held.size, 0, '숨기면 브라우저가 풂');assert.equal(wakeLockState(),'hidden');
setVis('visible'); await tick(); await tick();
assert.equal(held.size, 1, '다시 보이면 재획득');

// 4. 보이는 중에 브라우저가 풀면(절전 등) 다시 켬
[...held][0].release(); await tick(); await tick();
assert.equal(held.size, 1, '보이는 중 해제 뒤 재획득');

// 5. 재획득이 거절되면 멈추고, 끈 뒤에는 다시 켜지 않음
deny = true; const before = requests;
[...held][0].release(); await tick(); await tick();
assert.equal(held.size, 0); assert.equal(wakeLockState(),'unavailable'); assert.equal(requests, before + 1, '거절되면 한 번만 시도');
deny = false;
await keepAwake(false);
setVis('hidden'); setVis('visible'); await tick();
assert.equal(held.size, 0, '끈 뒤에는 보이게 돼도 켜지 않음');

// 6. 요청 중에 끄면 받은 잠금을 바로 풂
const p = keepAwake(true); keepAwake(false); await p; await tick();
assert.equal(held.size, 0, '요청 중 끄면 남는 잠금 없음');

// 7. 브라우저가 받은 잠금을 곧바로 계속 풀어도 재시도는 몇 번에서 멈춤
await keepAwake(true);
const start = requests;
for (let i = 0; i < 10; i++) { const l = [...held][0]; if (!l) break; l.release(); await tick(); await tick(); }
assert.ok(requests - start <= 3, '계속 풀려도 재시도는 세 번까지');
assert.equal(held.size, 0, '멈춘 뒤에는 잠금 없음');
setVis('hidden'); setVis('visible'); await tick(); await tick();
assert.equal(held.size, 1, '다시 보이면 새로 한 번 켬');
await keepAwake(false);
assert.equal(held.size, 0);

// 8. 요청이 뒤늦게 끝났는데 그 사이 화면이 숨겨지면 잠금이 남으면 안 됩니다.
const old=navigator.wakeLock.request;let releaseRequest;
navigator.wakeLock.request=()=>new Promise(r=>{releaseRequest=r;});
const pending=keepAwake(true);assert.equal(wakeLockState(),'pending');setVis('hidden');releaseRequest(new Lock());await pending;assert.equal(held.size,0);assert.equal(wakeLockState(),'hidden');
navigator.wakeLock.request=old;setVis('visible');await tick();assert.equal(wakeLockState(),'active');await keepAwake(false);
const supported=navigator.wakeLock;delete navigator.wakeLock;await keepAwake(true);assert.equal(wakeLockState(),'unsupported');navigator.wakeLock=supported;await keepAwake(false);
console.log('test-lane-20 OK');
