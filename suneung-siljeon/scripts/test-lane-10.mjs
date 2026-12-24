// 레인 10: 사진 방향(거꾸로·옆으로)과 성명 격자 → 이름. 실행: suneung-siljeon/ 에서 `node scripts/test-lane-10.mjs`
import assert from 'node:assert/strict';
const { layout, hash, codeBits, homography, readSheet } = await import('../public/js/lib/omrsheet.js');
const { gridName, splitName, JAMO } = await import('../public/js/exam/namegrid.js');
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log(`  ok   ${name}`); };

// ---- 합성 답안지 (1mm = 10칸). 문항 번호 자리에 가는 획(글자 흉내)도 그려요
const W = 190, Hh = 267, RES = 10;
function paint(n, k, bits, filled) {
  const L = layout(n, k), GW = W * RES, GH = Hh * RES, g = new Uint8Array(GW * GH);
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < GW && y < GH) g[y * GW + x] = v; };
  const rect = (cx, cy, s) => { for (let y = Math.round((cy - s / 2) * RES); y < Math.round((cy + s / 2) * RES); y++) for (let x = Math.round((cx - s / 2) * RES); x < Math.round((cx + s / 2) * RES); x++) set(x, y, 1); };
  const ell = (cx, cy, solid) => { for (let y = Math.floor((cy - 3.3) * RES); y <= Math.ceil((cy + 3.3) * RES); y++) for (let x = Math.floor((cx - 2.4) * RES); x <= Math.ceil((cx + 2.4) * RES); x++) { const d = Math.hypot((x / RES - cx) / 2.1, (y / RES - cy) / 3); if (solid ? d <= 1 : Math.abs(d - 1) < 0.07) set(x, y, solid ? 1 : 2); } };
  L.marks.forEach(([x, y]) => rect(x, y, 6));
  L.code.forEach(([x, y], i) => bits[i] && rect(x, y, 3.4));
  for (const q of L.q) {
    for (let y = Math.round((q.y - 1.8) * RES); y < Math.round((q.y + 1.8) * RES); y++) for (const bx of [2, 3.5, 5, 6.5]) for (let d = 0; d < 3; d++) set(Math.round((q.lx + bx) * RES) + d, y, 1);
    q.b.forEach(([x, y], v) => ell(x, y, (filled[q.n] || []).includes(v + 1)));
  }
  return { g, GW };
}
function photo(sh, w, h, corners) {
  const Hi = homography(corners, [[0, 0], [W, 0], [0, Hh], [W, Hh]]), data = new Uint8ClampedArray(w * h * 4);
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const [mx, my] = Hi(px + 0.5, py + 0.5), o = (py * w + px) * 4; let c = [150, 140, 130];
    if (mx >= 0 && my >= 0 && mx < W && my < Hh) { const v = sh.g[Math.floor(my * RES) * sh.GW + Math.floor(mx * RES)]; c = v === 1 ? [25, 25, 30] : v === 2 ? [192, 57, 43] : [250, 250, 248]; }
    data.set([...c, 255], o);
  }
  return { width: w, height: h, data };
}
// 종이 모서리(왼위, 오른위, 왼아래, 오른아래)를 사진 안에서 돌려 놓기. 살짝 원근도 줘요
const S = 3.6, PW = W * S, PH = Hh * S;
const TURNS = {
  '그대로': [[70, 50], [70 + PW, 70], [60, 50 + PH], [80 + PW, 40 + PH]],
  '180도': [[80 + PW, 40 + PH], [60, 50 + PH], [70 + PW, 70], [70, 50]],
  '오른쪽 90도': [[50 + PH, 70], [40 + PH, 80 + PW], [60, 60], [50, 70 + PW]],
  '왼쪽 90도': [[50, 70 + PW], [60, 60], [40 + PH, 80 + PW], [50 + PH, 70]],
};
for (const [n, k] of [[20, 5], [100, 4]]) {
  const rid = 'r' + n, xid = 'x' + k, filled = {}, want = [];
  for (let i = 1; i <= n; i++) { const a = i % 9 === 0 ? 0 : ((i * 3) % k) + 1; if (a) filled[i] = [a]; want.push(a); }
  const sh = paint(n, k, codeBits(rid, xid), filled);
  for (const [name, c] of Object.entries(TURNS)) t(`readSheet ${name} n=${n} k=${k}`, () => {
    const side = name.includes('90'), r = readSheet(photo(sh, side ? 1150 : 860, side ? 860 : 1150, c), n, k);
    assert.deepEqual(r.answers, want);
    assert.equal(r.sid, hash(rid, 16)); assert.equal(r.xid, hash(xid, 4));
  });
  t(`빈 답안지 그대로 n=${n}: 문항 번호를 칠한 칸으로 읽지 않아요`, () => {
    const r = readSheet(photo(paint(n, k, codeBits(rid, xid), {}), 860, 1150, TURNS['그대로']), n, k);
    assert.ok(r.answers.every(v => v === 0)); assert.equal(r.sid, hash(rid, 16));
  });
  // 2차: 빈 답안지를 거꾸로 찍으면 칠한 칸으로는 방향을 못 골라요. 번호 확인 함수(ok)를 주면 맞는 쪽을 골라요
  t(`빈 답안지 180도 n=${n}: ok로 학생·시험 번호가 맞는 방향을 골라요`, () => {
    const img = photo(paint(n, k, codeBits(rid, xid), {}), 860, 1150, TURNS['180도']), sid = hash(rid, 16), x4 = hash(xid, 4);
    const r = readSheet(img, n, k, (s, x) => s === sid && x === x4);
    assert.ok(r.answers.every(v => v === 0)); assert.equal(r.sid, sid); assert.equal(r.xid, x4);
  });
  t(`채운 답안지 그대로 n=${n}: ok가 아무것도 받지 않아도 결과는 같아요`, () => {
    const img = photo(sh, 860, 1150, TURNS['그대로']);
    assert.deepEqual(readSheet(img, n, k, () => false), readSheet(img, n, k));
  });
}

// ---- 성명 격자: 적어 둔 성명을 격자로 옮겼다가(splitName) 한 칸만 고쳐 다시 성명으로(gridName)
const pos = (p, j) => JAMO[p].indexOf(j);
const edit = (text, ...marks) => { const g = splitName(text); for (const [c, p, j] of marks) { g.other[c] = ''; g.pick[c][p] = j ? pos(p, j) : -1; } return gridName(g); };
t('gridName: 칠한 대로 글자를 만들어요', () => {
  assert.equal(edit('', [0, 0, 'ㄱ'], [0, 1, 'ㅣ'], [0, 2, 'ㅁ']), '김');
  assert.equal(edit('', [0, 0, 'ㄱ']), 'ㄱ');
});
t('gridName: 고치지 않으면 겹받침·영문·긴 이름도 그대로예요', () => {
  for (const n of ['닭김', '값', '읽삶옮핥', 'Kim', '김A민홍길동', '남궁민수아', 'ㄱㅏ', '김 철수']) assert.equal(gridName(splitName(n)), n);
});
t('gridName: 다섯째 글자부터는 남겨요', () => assert.equal(edit('남궁민수아', [3, 1, 'ㅏ']), '남궁민사아'));
t('gridName: 겹받침·영문은 다른 칸을 눌러도 그대로', () => {
  assert.equal(edit('닭김', [1, 2, 'ㄴ']), '닭긴');
  assert.equal(edit('Kim', [0, 0, 'ㄱ']), 'ㄱim');
});
t('gridName: 한 글자를 지워도 뒤 글자는 남겨요', () => assert.equal(edit('김철수', [1, 0, ''], [1, 1, ''], [1, 2, '']), '김수'));
console.log(`${pass} passed`);
