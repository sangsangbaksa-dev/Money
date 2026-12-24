// node suneung-siljeon/scripts/test-r2-7.mjs
// 재생기 열기가 계속 실패하는 기기에서는 다섯 번만 시도하고 입력 리스너를 거둡니다.
import assert from 'node:assert/strict';

const turn = () => new Promise(resolve => setImmediate(resolve));
let plays = 0, player;
const revoked = [];
URL.createObjectURL = () => 'blob:silent';
URL.revokeObjectURL = u => revoked.push(u);
globalThis.document = new EventTarget();
globalThis.window = {
  Audio: class {
    constructor() { player = this; this.src = ''; this.muted = false; }
    play() { plays++; return Promise.reject(Error('NotSupportedError')); }
    pause() {}
  },
};
await import('../public/js/lib/broadcast.js?r2-7');

for (let i = 0; i < 5; i++) { document.dispatchEvent(new Event('touchend')); await turn(); }
assert.equal(plays, 5);
assert.equal(player.muted, true);
assert.deepEqual(revoked, []);
// 여섯 번째 입력에서 포기: 무음을 풀고 임시 주소를 지운 뒤 더는 재생하지 않습니다.
document.dispatchEvent(new Event('keydown'));
await turn();
assert.equal(plays, 5);
assert.equal(player.muted, false);
assert.deepEqual(revoked, ['blob:silent']);
for (let i = 0; i < 3; i++) { document.dispatchEvent(new Event('pointerdown')); await turn(); }
assert.equal(plays, 5);
console.log('R2 LANE 7 OK');
