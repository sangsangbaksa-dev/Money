// 학원 시험 점검: 오답 쏠림·정답 확인·시간 부족 의심. academy.js가 다시 내보내요.

// 답 없이 점수와 틀린 번호만 남은 옛 기록은 틀린 번호로 봐요(모두 틀린 것으로 세어 정답률이 내려가지 않게)
export const isRight = (x, r, i) => {
  const key = +x.answers?.[i]; if (!key) return false;
  if (r?.answers?.length || !Array.isArray(r?.wrong)) return +r?.answers?.[i] === key;
  return !r.wrong.some(q => +q === i + 1);
};

// 같은 횟수면 먼저 나온 번호와 관계없이 작은 번호를 고릅니다.
function commonWrong(rows, i, ans) {
  const counts = new Map();
  let pick = 0, k = 0;
  for (const { r } of rows) {
    const v = +r?.answers?.[i];
    if (!v || v === ans) continue;
    const n = (counts.get(v) || 0) + 1;
    counts.set(v, n);
    if (n > k || (n === k && v < pick)) { pick = v; k = n; }
  }
  return { pick, k };
}

// 오답 쏠림: 틀린 학생 여럿이 같은 오답을 골랐다면 같은 오해일 가능성이 커요(정답률만으로는 안 보여요).
// got: classStats의 got. 한 오답을 2명 이상, 응시자의 30% 이상이 고른 문항만, 많이 몰린 순으로
export const CROWD = 30;
export function wrongCrowd(x, got) {
  const n = got.length, out = [];
  if (n < 3) return out;
  for (let i = 0; i < x.n; i++) {
    const ans = +x.answers?.[i];
    if (!ans) continue;
    const { pick, k } = commonWrong(got, i, ans);
    const share = Math.round(100 * k / n);
    if (k >= 2 && share >= CROWD) out.push({ q: i + 1, ans, pick, k, n, share, who: got.filter(g => +g.r?.answers?.[i] === pick).map(g => g.s) });
  }
  return out.sort((a, b) => b.share - a.share || a.q - b.q);
}

// 정답 확인: 정답을 잘못 넣었거나 문항에 오류가 있으면 점수 높은 학생들이 오히려 더 틀려요.
// got: classStats의 got(점수 높은 순). 응시 10명 이상일 때, 상위·하위 27%(3명 이상)를 나눠 봐요.
// 하위권이 상위권보다 2명 이상 더 맞힌 문항만 알려 줘요. 상위권 절반 이상이 같은 오답을 골랐으면 그 답도 같이.
export const KEY_MIN = 10;
export function keyCheck(x, got) {
  const n = got.length, out = [];
  if (n < KEY_MIN) return out;
  const m = Math.max(2, Math.round(n * 0.27)), top = got.slice(0, m), low = got.slice(-m);
  // 위·아래 점수가 겹치면(동점이 많으면) 나눈 게 의미가 없어요
  if ((+top[m - 1].r?.score || 0) <= (+low[0].r?.score || 0)) return out;
  const right = (g, i) => g.filter(o => isRight(x, o.r, i)).length, pct = count => Math.round(100 * count / m);
  for (let i = 0; i < x.n; i++) {
    const ans = +x.answers?.[i];
    if (!ans) continue;
    const { pick, k } = commonWrong(top, i, ans);
    // 우연히 하위권 한두 명이 맞힌 정도로는 알리지 않아요: 하위권이 2명 이상 더 맞히고, 상위권이 2명 이상 틀려야 해요
    const tr = right(top, i), lr = right(low, i), same = k >= 2 && k * 2 >= m;
    if (lr - tr >= 2 && m - tr >= 2) out.push({ q: i + 1, ans, hi: pct(tr), lo: pct(lr), m, pick: same ? pick : 0, k: same ? k : 0 });
  }
  return out.sort((a, b) => (a.hi - a.lo) - (b.hi - b.lo) || a.q - b.q);
}

// 시간 부족 의심: 끝 문항들을 한 번호로 몰아 칠했거나 비워 둔 학생. 끝에서부터 같은 답(또는 빈칸)이
// 4문항 이상이고 전체의 15% 이상 이어지면 알려 줘요. 정답이 원래 같은 번호로 이어지는 구간이면 빼요.
export const RUSH_MIN = 4;
export function rushTail(x, got) {
  const out = [];
  if (!(+x.n >= 10)) return out;
  const need = Math.max(RUSH_MIN, Math.ceil(x.n * 0.15));
  const key = Array.from({ length: x.n }, (_, i) => +x.answers?.[i] || 0);
  // 정답이 없는 끝 문항(서술형 등)은 빼고, 정답 있는 마지막 문항부터 거꾸로 봐요
  let end = x.n;
  while (end > 0 && !key[end - 1]) end--;
  for (const g of got) {
    const a = Array.from({ length: x.n }, (_, i) => +g.r?.answers?.[i] || 0), v = a[end - 1];
    let len = 0;
    while (len < end && key[end - 1 - len] && a[end - 1 - len] === v) len++;
    if (len < need) continue;
    // 그 앞에서 다른 답을 하나도 안 칠했으면(백지·결시를 0으로 넣음, 전부 한 번호) 시간 부족이 아니라 따로 볼 일이라 빼요
    if (!a.some((u, i) => i < end - len && key[i] && u && u !== v)) continue;
    // 그 구간 정답이 대부분 같은 번호라면 몰아 칠한 게 아니라 제대로 푼 것일 수 있어요
    const hit = key.slice(end - len, end).filter(k => k === v).length;
    if (v && hit * 2 >= len) continue;
    out.push({ s: g.s, from: end - len + 1, len, v });
  }
  // 반 절반 넘게 같은 자리부터 걸리면 학생 문제가 아니라 시험·입력 문제(문항 수를 늘린 뒤 다시 채점 등)라 알리지 않아요
  const same = new Map();
  for (const o of out) same.set(o.from, (same.get(o.from) || 0) + 1);
  if (got.length >= 2 && [...same.values()].some(c => c * 2 > got.length)) return [];
  return out.sort((p, q) => q.len - p.len);
}

// 사진으로 읽은 답에서 빈칸인 문항을 한 줄로. 셋 넘게 이어지면 "21~30번"처럼 묶어요. 빈칸이 없으면 ''
export function blankNote(qs) {
  const out = [];
  for (let i = 0; i < qs.length; i++) {
    let j = i; while (j + 1 < qs.length && qs[j + 1] === qs[j] + 1) j++;
    if (j - i >= 2) { out.push(`${qs[i]}~${qs[j]}`); i = j; } else out.push(`${qs[i]}`);
  }
  return out.length ? `${out.join(', ')}번 빈칸` : '';
}
