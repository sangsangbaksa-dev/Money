// 인쇄 칸의 실제 크기와 위치로 만든 합성 답안지입니다. 기기 사진이나 학생 자료는 쓰지 않습니다.
// 실행: node suneung-siljeon/scripts/test-academy-capture-quality.mjs
import assert from 'node:assert/strict';
import { SHEET, layout, codeBits, hash, readSheet } from '../public/js/lib/omrsheet.js';

const student = 'fixture-learner', exam = 'fixture-lesson';
const known = (sid, xid) => sid === hash(student, 16) && xid === hash(exam, 4);
const key = (n, k) => Array.from({ length: n }, (_, i) => (i * 3 + 2) % k + 1);

// 1mm당 3픽셀. 위쪽과 오른쪽의 흰 여백이나 기준 네모를 잘라 볼 수 있습니다.
function capture(n, k, changes = {}, { right = 0, top = 0 } = {}) {
  const { W, H, MK, BW, BH, CS } = SHEET, scale = 3, w = (W + 28 - right) * scale, h = (H + 30) * scale;
  const red = new Uint8Array(w * h).fill(255);
  const { marks, code, q } = layout(n, k), bits = codeBits(student, exam), answers = key(n, k);
  function stamp(cx, cy, width, height, ink, oval = false, erase = 0) {
    const rx = width * scale / 2, ry = height * scale / 2;
    const midY = (cy + 15) * scale;
    for (let y = Math.ceil(midY - ry); y < midY + ry; y++) {
      const midX = (cx + 14) * scale + (y - h / 2) * 0.015;
      for (let x = Math.max(0, Math.ceil(midX - rx)); x < Math.min(w, midX + rx); x++) {
        if (oval && ((x - midX) / rx) ** 2 + ((y - midY) / ry) ** 2 > 1) continue;
        if (erase && Math.abs(y - midY) < erase * scale / 2) continue;
        red[y * w + x] = Math.round(255 - ink * 237);
      }
    }
  }
  for (const [x, y] of marks) stamp(x, y, MK, MK, 1);
  code.forEach(([x, y], i) => { if (bits[i]) stamp(x, y, CS, CS, 1); });
  for (const row of q) {
    for (const [v, ink, erase] of changes[row.n] ?? [[answers[row.n - 1], .95]]) {
      const [x, y] = row.b[v - 1];
      stamp(x, y, BW - .5, BH - .7, ink, true, erase);
    }
  }
  // 기울어진 종이 위에 그늘을 드리우고, 수평으로 조금 흔들린 모양을 만듭니다.
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, gain = .95 - .26 * x / w - .19 * y / h;
    const c = (red[i] * 2 + red[i - (x > 0 ? 1 : 0)] + red[i + (x + 1 < w ? 1 : 0)]) / 4;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = c * gain;
    data[i * 4 + 3] = 255;
  }
  const cut = Math.round(top * scale);
  return readSheet({ width: w, height: h - cut, data: data.subarray(cut * w * 4) }, n, k, known);
}

const changed = {
  1: [],                           // 깨끗한 빈칸
  2: [[2, .18]],                   // 옅어서 답으로 단정하기 어려운 자국
  3: [[4, .95], [5, .50]],         // 농도가 다른 두 칸
  4: [[1, .95, 1], [3, .90]],      // 먼저 칠한 칸의 가운데 1mm만 지움
  5: [[1, .16], [4, .16]],         // 둘 다 옅어서 점수에는 반영하지 않음
  6: [[3, .95], [4, .30]],         // 두 번째 칸의 농도가 첫 번째의 절반보다 낮음
  7: [[1, .95, 2], [4, .86]],      // 2mm를 지웠지만 양끝에 자국이 남음
  8: [1, 2, 3, 4, 5].map(v => [v, .95]),
  9: [[1, .08], [2, .95]],         // 아주 옅은 흔적까지 겹마킹으로 보지 않음
  10: [[1, .24], [5, .95]],        // 단독으로 읽을 만큼 남은 자국은 진한 표시 옆에서도 확인
  52: [[5, .92]],                  // 그늘이 짙은 마지막 열 끝
};
const mixed = capture(52, 5, changed);
assert.ok(known(mixed.sid, mixed.xid), '그늘 속에서도 학생과 시험 표시가 맞아야 합니다.');
const expected = key(52, 5);
expected.fill(0, 0, 8);
expected[9] = 0;
expected[51] = 5;
assert.deepEqual(mixed.answers, expected, '확인할 자국을 임의로 채점하거나 다음 문항에 옮기지 않습니다.');
assert.deepEqual(mixed.flags, [
  { q: 2, why: '흐림' },
  { q: 3, why: '두 개 이상' },
  { q: 4, why: '두 개 이상' },
  { q: 5, why: '흐림' },
  { q: 6, why: '두 개 이상' },
  { q: 7, why: '두 개 이상' },
  { q: 8, why: '두 개 이상' },
  { q: 10, why: '두 개 이상' },
], '1번 빈칸과 9번의 옅은 흔적을 제외하고 2~8번과 10번은 확인해야 합니다.');

for (const [n, k, cut] of [[25, 4, { right: 9 }], [80, 5, { top: 15 }]]) {
  const margin = capture(n, k, {}, cut);
  assert.ok(known(margin.sid, margin.xid), '여백만 잘린 경우 학생과 시험 표시를 유지합니다.');
  assert.deepEqual(margin.answers, key(n, k));
  assert.deepEqual(margin.flags, []);
}
assert.throws(() => capture(25, 4, {}, { right: 30 }), /네 모서리/, '오른쪽 기준점이 사라지면 재촬영을 요청합니다.');
// 위의 검은 네모 절반을 자르면 2번과 62번의 답을 기준점으로 잘못 잡아 학생·시험만 맞았던 경우입니다.
assert.throws(() => capture(80, 5, {}, { top: 21 }), /네 모서리/, '윗부분이 잘린 사진의 답을 추측하지 않습니다.');
console.log('학원 사진 판독 확인 완료 · 기울기와 그늘 속의 옅은 표시·지움·겹마킹, 여백과 기준점 잘림');
