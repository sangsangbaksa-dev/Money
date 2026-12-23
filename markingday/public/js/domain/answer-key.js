// 붙여 넣은 정답 읽기 (화면 없음, 순수 함수)
// 1) 정답표 통째로: "문항번호 정답 배점 1 ② 2 16 ③ 3 …" 처럼 번호가 같이 있으면 번호에 맞춰 넣어요. 배점이 있으면 배점도 읽어요
// 2) 한 줄 정답: "13524 13524" 또는 단답형이 섞이면 "135241352413524 12 3 24 …" (객관식은 붙여 써도 돼요)
const CIRC = '①②③④⑤';
const digits = s => String(s ?? '').replace(/[①-⑤]/g, c => CIRC.indexOf(c) + 1);
const isNum = t => /^\d+(?:\.\d+)?$/.test(t);
const MULTI = '\u0001'; // 복수 정답 자리 표시. 앱은 정답을 하나만 채점해서 그 문항은 비워 둬요

// 정답표에 나올 수 있는 말. 이것 말고 다른 글자가 섞인 줄은 제목·설명 줄이에요
const WORDS = /문항\s*번호|문항|문번|번호|정답|배점|복수|모두|인정|또는|답|번|점/g;
const junk = line => /\p{L}/u.test(line.replace(WORDS, '').replace(/[xX]/g, ''));
// "국어 정답: 13524 13524"처럼 앞에 이름만 붙은 줄은 이름을 떼고 읽어요 (숫자 사이에 글자가 없고 답이 5개 이상일 때만)
const LABEL = /^[^\d①-⑤]*\p{L}[^\d①-⑤]*(?=[\d①-⑤][\d①-⑤\s,，xX?-]*$)/u;
const unlabel = l => ((l.match(/[\d①-⑤]/g) || []).length >= 5 ? l.replace(LABEL, '') : l);
// 버리려는 줄에 답이 섞여 보이는지. "2028학년도"처럼 글자에 붙은 숫자는 빼고 봐요
function risky(line) {
  const rest = line.replace(/(?<!\d)\d{1,4}(?=\p{L})|(?<=\p{L})\d{1,4}(?!\d)/gu, ' ');
  return /[①-⑤]|\d{5}/.test(rest) || (rest.match(/\d+/g) || []).length >= 4;
}
// 번호와 정답을 나란히 적은 표처럼 보이는지 (표로 못 읽었는데 한 줄 정답으로 읽으면 번호가 답이 돼요)
function looksTable(s) {
  if (/배점|문항\s*번호|문번/.test(s) || (s.match(/\d+\s*번/g) || []).length >= 3) return true;
  const after = a => a.filter(n => a.includes(n + 1)).length >= 2;
  return after([...s.matchAll(/(?<![\d.])(\d{1,2})[ \t]*[).:]?[ \t]*[①-⑤]/g)].map(m => +m[1]))
    || after([...s.matchAll(/^[ \t]*(\d{1,2})[).:]?[ \t]+\S/gm)].map(m => +m[1]));
}

const SEP = '[ \\t]*(?:[,，/·&]|또는)[ \\t]*';
// 정답표 안: "①, ③" "①③" "1/3"
const IN_TABLE = new RegExp(`[①-⑤](?:(?:${SEP})?[①-⑤])+|(?<![\\d.])[1-5](?:${SEP}[1-5])+(?![\\d.])`, 'g');
// 한 줄 정답: 쉼표는 문항을 나누는 뜻일 수 있어서 /, &, 또는만 복수 정답으로 봐요
const IN_LIST = /(?:[①-⑤]|(?<![\d.])[1-5])(?:(?:\/|&|[ \t]*또는[ \t]*)(?:[①-⑤]|[1-5](?![\d.])))+/g;
function listMulti(s) {
  s = s.replace(IN_LIST, ` ${MULTI} `);
  // 다른 답은 쉼표 없이 띄어 적었는데 한 곳만 "①, ③"이면 한 문항의 복수 정답이에요
  return s.replace(/[①-⑤](?:[ \t]*[,，][ \t]*[①-⑤]){1,2}(?![ \t]*[,，])/g, (m, at, all) => {
    const rest = all.slice(0, at) + all.slice(at + m.length);
    return /[①-⑤\d]/.test(rest) && !/[,，]/.test(rest) ? ` ${MULTI} ` : m;
  });
}

// 번호 붙은 정답표인지 보고, 맞으면 { key, pts }를 돌려줘요. step 3 = 번호·정답·배점, 2 = 번호·정답
function table(tok, spec, step) {
  const n = tok.length / step; if (!Number.isInteger(n) || n < Math.min(6, spec.q)) return null;
  const key = {}, pts = {}, multi = [];
  for (let i = 0; i < tok.length; i += step) {
    const q = tok[i], a = digits(tok[i + 1]);
    if (!/^\d{1,3}$/.test(q) || +q < 1 || +q > spec.q || key[+q] != null) return null;
    if (a === MULTI) { key[+q] = ''; multi.push(+q); }
    else {
      if (!/^\d{1,3}$/.test(a)) return null;
      if (!spec.short.includes(+q) && !(+a >= 1 && +a <= (spec.nch?.[+q] || 5))) return null;
      key[+q] = String(+a);
    }
    if (step === 3) { const p = tok[i + 2]; if (!isNum(p) || !(+p > 0 && +p <= 10)) return null; pts[+q] = +p; }
  }
  return { key, pts, multi };
}

// spec: { q: 문항 수, short: [단답형 번호], nch: {번호: 선지 수} }
// 돌려주는 값: key {번호: 답}, pts {번호: 배점}, over 보기보다 큰 숫자를 넣은 번호, extra 문항 수보다 더 넣은 개수, table 정답표로 읽었는지,
// multi 복수 정답이라 비운 번호, why 확신할 수 없어 아무것도 채우지 않은 이유
export function parseKey(text, { q, short = [], nch = {} }) {
  const spec = { q, short: short || [], nch: nch || {} };
  const lines = String(text ?? '').replaceAll(MULTI, '').split(/\r\n|\r|\n/).map(unlabel);
  const refuse = why => ({ key: {}, pts: {}, over: [], extra: 0, table: false, multi: [], why });
  if (lines.some(l => junk(l) && risky(l))) return refuse('답이 있는 줄에 다른 글자가 섞여 있어 채우지 않았습니다. 정답 부분만 붙여 넣으세요');
  const s = lines.filter(l => !junk(l)).join('\n');
  // 배점 있는 표인데 번호·정답만으로도 말이 되는 경우는 없어서(번호가 겹침) 3칸을 먼저 봐요
  for (const src of [s.replace(IN_TABLE, ` ${MULTI} `), s]) {
    const tok = src.match(/[①-⑤\u0001]|\d+(?:\.\d+)?/g) || [];
    const t = table(tok, spec, 3) || table(tok, spec, 2);
    if (t) return { ...t, over: [], extra: 0, table: true };
  }
  // 한 줄 정답은 순서가 전부라, 답 뒤에 숫자 있는 줄을 버리면 뒤가 밀려요
  const first = lines.findIndex(l => !junk(l) && /[①-⑤\d]/.test(l));
  if (first >= 0 && lines.slice(first).some(l => junk(l) && /[①-⑤\d]/.test(l))) return refuse('답 사이에 다른 글자가 있는 줄이 있어 채우지 않았습니다. 정답 부분만 붙여 넣으세요');
  if (looksTable(s)) return refuse('번호와 정답을 짝지을 수 없어 채우지 않았습니다. 빠진 문항이나 잘못 적힌 칸이 있는지 확인하세요');
  const list = listMulti(s).replace(WORDS, ' ').replace(/[()[\]|:]/g, ' ');
  const key = {}, over = [], multi = []; let p = 1, extra = 0;
  const put = v => {
    if (p > q) { extra++; return; }
    const a = digits(v), max = spec.nch[p] || 5;
    if (v === MULTI) { key[p] = ''; multi.push(p); }
    else if (!/^\d{1,4}$/.test(a)) key[p] = ''; // -, x, ? = 모르는 문항
    else if (spec.short.includes(p)) key[p] = String(+a);
    else if (+a >= 1 && +a <= max) key[p] = String(+a);
    else { key[p] = ''; if (+a) over.push(p); }
    p++;
  };
  if (spec.short.length && /[,，\s]/.test(list.trim())) {
    for (const w of list.trim().split(/[,，\s]+/).filter(Boolean)) {
      let r = digits(w);
      // 객관식 자리에 "13524"처럼 붙여 쓴 덩어리는 한 글자에 한 문항. 단답형 자리에 닿으면 남은 글자가 그 답이에요
      while (r.length > 1 && p <= q && !spec.short.includes(p) && /^[\d\-xX?]+$/.test(r)) { put(r[0]); r = r.slice(1); }
      if (r) put(r);
    }
  } else for (const c of digits(list).replace(/[,，\s]/g, '')) put(c);
  return { key, pts: {}, over, extra, table: false, multi };
}

// 읽은 결과를 한 줄로 알려 줘요. 문제가 없으면 읽은 개수만
export function keyNote(r, q) {
  const n = Object.values(r.key).filter(Boolean).length, few = a => a.slice(0, 5).join(', ') + (a.length > 5 ? ` 외 ${a.length - 5}개` : '');
  if (r.why) return r.why;
  const both = r.multi?.length ? `${few(r.multi)}번은 복수 정답이라 비워 두었습니다. 내 답이 정답에 들면 그 번호를 고르세요` : '';
  if (!n) return both || '정답을 읽을 수 없습니다. 예: 13524 13524';
  return [`${r.table ? '정답표에서 ' : ''}${n}문항을 읽었습니다${Object.keys(r.pts).length ? '(배점 포함)' : ''}`, both,
    r.over.length && `${few(r.over)}번은 보기에 없는 숫자라 비워 두었습니다`, r.extra && `문항 수(${q})보다 ${r.extra}개 더 입력되었습니다`].filter(Boolean).join(' · ');
}
