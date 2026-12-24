// node suneung-siljeon/scripts/test-lane-7.mjs
// 휴대폰 첫 터치에서 재생기 열기가 거절되면 다음 터치에서 다시 엽니다.
import assert from 'node:assert/strict';

const turn = () => new Promise(resolve => setImmediate(resolve));
let allow = false, plays = 0, player;
const revoked = [];
URL.createObjectURL = () => 'blob:silent';
URL.revokeObjectURL = u => revoked.push(u);
globalThis.document = new EventTarget();
globalThis.window = {
  Audio: class {
    constructor() { player = this; this.src = ''; this.muted = false; this.paused = true; }
    play() { plays++; if (!allow) return Promise.reject(Error('NotAllowedError')); this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
  },
};
await import('../public/js/lib/broadcast.js?lane7');

// 손가락 pointerdown: 권한 없음 → 거절. 재생기는 그대로 두고 다음 입력을 기다립니다.
document.dispatchEvent(new Event('pointerdown'));
await turn();
assert.equal(plays, 1);
assert.equal(player.src, 'blob:silent');
assert.deepEqual(revoked, []);

// 같은 터치의 touchend: 권한 있음 → 열고 무음 해제, 이후 입력은 무시합니다.
allow = true;
document.dispatchEvent(new Event('touchend'));
await turn();
assert.equal(plays, 2);
assert.equal(player.paused, true);
assert.equal(player.muted, false);
assert.deepEqual(revoked, ['blob:silent']);
document.dispatchEvent(new Event('keydown'));
await turn();
assert.equal(plays, 2);
console.log('LANE 7 OK');
