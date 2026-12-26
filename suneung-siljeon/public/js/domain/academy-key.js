// 시험 정답 칸 읽기와 미리보기: 저장 전에 실수를 보이게 해요
// 글자 하나 → 답 1~9, 빈칸 0(0 . - _ x ?), 답이 아닌 글자 -1(띄어쓰기 등은 건너뛰어요).
// 전각 숫자(１２３)와 ① ⑴ ⓵ ❶ ➀ ➊ 꼴 숫자, 엑셀의 긴 빼기(−)도 보통 글자로 읽어요
const ROUND = [0x2460, 0x2474, 0x24f5, 0x2776, 0x2780, 0x278a];
export const digitOf = ch => {
  let c = String(ch || ' ').codePointAt(0);
  for (const b of ROUND) if (c >= b && c <= b + 8) return c - b + 1;
  c = c === 0x2212 ? 45 : c > 0xff00 && c < 0xff5f ? c - 0xfee0 : c;
  const t = String.fromCodePoint(c);
  return /[1-9]/.test(t) ? +t : /[0.\-_xX?]/.test(t) ? 0 : -1;
};
const round = ch => ROUND.some(b => ch.codePointAt(0) >= b && ch.codePointAt(0) <= b + 8);
// 정답표를 문항 번호째 붙여 넣은 글("1. ③ 2. ⑤", 번호 줄 아래 답 줄)이면 번호를 떼고 답만 순서대로 돌려줘요.
// 번호와 동그라미 답이 세 문항 이상 짝이 맞고 번호가 겹치지 않을 때만 바꾸고, 조금이라도 이상하면 적은 그대로 읽어요
export function keyText(s) {
  const t = String(s || ''), out = [];
  if (!/\d/.test(t) || ![...t].some(round)) return t;
  let nums = [], ans = [];
  let pairs = 0;
  const close = () => {
    if (nums.length !== ans.length || nums.some((q, i) => out[q - 1] !== undefined || nums.indexOf(q) !== i)) return false;
    nums.forEach((q, i) => { out[q - 1] = ans[i]; }); pairs += nums.length; nums = []; ans = []; return true;
  };
  for (const m of t.matchAll(/\d+|[^\d]/gu)) {
    if (/^\d+$/.test(m[0])) {
      if (ans.length && !close()) return t;
      if (+m[0] < 1 || +m[0] > 200) return t;
      nums.push(+m[0]);
    } else if (round(m[0])) ans.push(digitOf(m[0]));
  }
  return close() && pairs > 2 ? Array.from(out, v => v || 0).join('') : t;
}
const tokens = s => [...keyText(s)].map(digitOf).filter(v => v >= 0);

// a: 길이 n(빈칸 0), over: 보기 수보다 큰 숫자를 친 문항 번호, blank: 빈칸으로 친 문항 번호,
// missing: 아직 안 친 문항 수, extra: 문항 수보다 더 친 개수
// 문항 수 칸에 0을 잔뜩 쳐도(10000000 등) 입력할 때마다 도는 미리보기가 화면을 멈추지 않게 1000문항까지만 봐요
export function keyCheck(s, n, k = 5) {
  n = Math.min(1000, Math.max(0, Math.floor(+n) || 0));
  const t = tokens(s), a = [], over = [], blank = [];
  for (let i = 0; i < n; i++) {
    const v = t[i];
    if (v === undefined) { a.push(0); continue; }
    if (v > k) { over.push(i + 1); a.push(0); } else { if (!v) blank.push(i + 1); a.push(v); }
  }
  return { a, typed: Math.min(t.length, n), over, blank, missing: Math.max(0, n - t.length), extra: Math.max(0, t.length - n) };
}

// "1-5: 1 3 2 4 5 · 6-10: 2 _ 4 …" (빈칸은 _)
export const keyGroups = (a, size = 5) => {
  const g = [];
  for (let i = 0; i < a.length; i += size) {
    const p = a.slice(i, i + size), lo = i + 1, hi = i + p.length;
    g.push(`${lo === hi ? lo : `${lo}-${hi}`}: ${p.map(v => (v ? v : '_')).join(' ')}`);
  }
  return g.join(' · ');
};

// "3, 5번" · 많으면 "1, 2, …, 8번 외 4문항" (번을 숫자 바로 뒤에 붙여요)
const nums = (xs, max = 8) => xs.slice(0, max).join(', ') + '번' + (xs.length > max ? ` 외 ${xs.length - max}문항` : '');

// 짧은 경고 문장들. 문제가 없으면 빈 배열
export function keyWarnings(c, k = 5) {
  const w = [];
  if (c.extra) w.push(`문항 수보다 ${c.extra}개 더 입력되었습니다`);
  if (c.over.length) w.push(`${nums(c.over)}은 보기(${k}개)보다 큰 숫자라 빈칸으로 처리됩니다`);
  const empty = c.blank.length + c.missing;
  if (empty && c.typed) w.push(`빈칸 ${empty}문항${c.blank.length ? ` (${nums(c.blank)}${c.missing ? ` 등` : ''})` : ''}`);
  return w;
}

// 객관식만 채점해요. "12 24 162"처럼 띄어 쓴 단답형 답은 한 글자씩 쪼개져 여러 문항의 답이 되므로 저장 전에 알아채요.
// 객관식 답은 붙여 쓰거나 같은 개수로 끊어 쓰니까, 묶음 길이가 들쭉날쭉하거나 문항마다 두 글자 넘게 적었으면 단답형으로 봐요
export function looksShortAnswer(s, n) {
  const len = String(s || '').split(/[\s,;/]+/).map(t => tokens(t).length).filter(Boolean);
  if (len.length < 2) return false;
  if (len.length === +n && len.some(v => v > 1)) return true;
  const head = len.slice(0, -1);
  return head.some(v => v !== head[0]) || len.at(-1) > head[0];
}
