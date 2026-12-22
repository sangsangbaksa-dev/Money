// 붙여 넣은 정답 읽기 (화면 없음, 순수 함수)
// 1) 정답표 통째로: "문항번호 정답 배점 1 ② 2 16 ③ 3 …" 처럼 번호가 같이 있으면 번호에 맞춰 넣어요. 배점이 있으면 배점도 읽어요
// 2) 한 줄 정답: "13524 13524" 또는 단답형이 섞이면 "135241352413524 12 3 24 …" (객관식은 붙여 써도 돼요)
const CIRC = '①②③④⑤';
const digits = s => String(s ?? '').replace(/[①-⑤]/g, c => CIRC.indexOf(c) + 1);
const isNum = t => /^\d+(?:\.\d+)?$/.test(t);

// 번호 붙은 정답표인지 보고, 맞으면 { key, pts }를 돌려줘요. step 3 = 번호·정답·배점, 2 = 번호·정답
function table(tok, spec, step) {
  const n = tok.length / step; if (!Number.isInteger(n) || n < Math.min(6, spec.q)) return null;
  const key = {}, pts = {};
  for (let i = 0; i < tok.length; i += step) {
    const q = tok[i], a = digits(tok[i + 1]);
    if (!/^\d{1,3}$/.test(q) || +q < 1 || +q > spec.q || key[+q] != null || !/^\d{1,3}$/.test(a)) return null;
    if (!spec.short.includes(+q) && !(+a >= 1 && +a <= (spec.nch?.[+q] || 5))) return null;
    key[+q] = String(+a);
    if (step === 3) { const p = tok[i + 2]; if (!isNum(p) || !(+p > 0 && +p <= 10)) return null; pts[+q] = +p; }
  }
  return { key, pts };
}

// spec: { q: 문항 수, short: [단답형 번호], nch: {번호: 선지 수} }
// 돌려주는 값: key {번호: 답}, pts {번호: 배점}, over 보기보다 큰 숫자를 넣은 번호, extra 문항 수보다 더 넣은 개수, table 정답표로 읽었는지
export function parseKey(text, { q, short = [], nch = {} }) {
  const spec = { q, short: short || [], nch: nch || {} }, s = String(text ?? '');
  const tok = s.match(/[①-⑤]|\d+(?:\.\d+)?/g) || [];
  // 배점 있는 표인데 번호·정답만으로도 말이 되는 경우는 없어서(번호가 겹침) 3칸을 먼저 봐요
  const t = table(tok, spec, 3) || table(tok, spec, 2);
  if (t) return { ...t, over: [], extra: 0, table: true };
  const key = {}, over = []; let p = 1, extra = 0;
  const put = v => {
    if (p > q) { extra++; return; }
    const a = digits(v), max = spec.nch[p] || 5;
    if (!/^\d{1,4}$/.test(a)) key[p] = ''; // -, x, ? = 모르는 문항
    else if (spec.short.includes(p)) key[p] = String(+a);
    else if (+a >= 1 && +a <= max) key[p] = String(+a);
    else { key[p] = ''; if (+a) over.push(p); }
    p++;
  };
  if (spec.short.length && /[,，\s]/.test(s.trim())) {
    for (const w of s.trim().split(/[,，\s]+/).filter(Boolean)) {
      let r = digits(w);
      // 객관식 자리에 "13524"처럼 붙여 쓴 덩어리는 한 글자에 한 문항. 단답형 자리에 닿으면 남은 글자가 그 답이에요
      while (r.length > 1 && p <= q && !spec.short.includes(p) && /^[\d\-xX?]+$/.test(r)) { put(r[0]); r = r.slice(1); }
      if (r) put(r);
    }
  } else for (const c of digits(s).replace(/[,，\s]/g, '')) put(c);
  return { key, pts: {}, over, extra, table: false };
}

// 읽은 결과를 한 줄로 알려 줘요. 문제가 없으면 읽은 개수만
export function keyNote(r, q) {
  const n = Object.values(r.key).filter(Boolean).length, few = a => a.slice(0, 5).join(', ') + (a.length > 5 ? ` 외 ${a.length - 5}개` : '');
  if (!n) return '정답을 읽을 수 없습니다. 예: 13524 13524';
  return [`${r.table ? '정답표에서 ' : ''}${n}문항을 읽었습니다${Object.keys(r.pts).length ? '(배점 포함)' : ''}`,
    r.over.length && `${few(r.over)}번은 보기에 없는 숫자라 비워 두었습니다`, r.extra && `문항 수(${q})보다 ${r.extra}개 더 입력되었습니다`].filter(Boolean).join(' · ');
}
