// 붙여 넣은 정답 읽기 (화면 없음, 순수 함수)
// 1) 정답표 통째로: "문항번호 정답 배점 1 ② 2 16 ③ 3 …" 처럼 번호가 같이 있으면 번호에 맞춰 넣어요. 배점이 있으면 배점도 읽어요
// 2) 한 줄 정답: "13524 13524" 또는 단답형이 섞이면 "135241352413524 12 3 24 …" (객관식은 붙여 써도 돼요)
const CIRC = '①②③④⑤';
const digits = s => String(s ?? '').replace(/[①-⑤]/g, c => CIRC.indexOf(c) + 1);
const MULTI = '\u0001'; // 복수 정답 자리 표시. 앱은 정답을 하나만 채점해서 그 문항은 비워 둬요

// 평가원 2028 예시문항 자료집의 홀수 쪽에는 세로 목차가 있습니다. PDF에서 페이지 전체를
// 복사하면 그 글자가 표의 오른쪽에 함께 붙거나 숫자 2/0/2/8이 별도 행으로 들어옵니다.
// 확인된 제목·사이트·정답표와 세로 목차 전체가 일치하는 경우에만 해당 목차를 제거합니다.
function removeSampleMargin(input) {
  if (!/2028학년도\s+대학수학능력시험\s+예시문항/.test(input) || !/정\s*답\s*표/.test(input)
    || !input.includes('www.kice.re.kr') || !input.includes('www.suneung.re.kr')) return input;
  const expected = ['Ⅰ', 'Ⅱ', '부록', ...'2028학년도수능예시문항문제지・정답표'];
  const norm = s => s.trim().replace(/[ㆍ·]/g, '・');
  const lines = input.split(/\r\n|\r|\n/);
  // 읽기 순서로 복사한 PDF: 세로 목차가 연속한 한 글자 행으로 나옵니다.
  const from = lines.findIndex((s, i) => expected.every((v, k) => norm(lines[i + k] || '') === v));
  if (from >= 0) return [...lines.slice(0, from), ...lines.slice(from + expected.length)].join('\n');
  // 레이아웃 복사: 정확히 같은 오른쪽 열에 목차가 나오는 경우, 나머지 표는 그대로 유지합니다.
  const col = lines.find(s => / {5,}부록\s*$/.test(s))?.lastIndexOf('부록') ?? -1;
  if (col < 60) return input;
  const margin = lines.map((s, i) => ({ i, v: norm(s.slice(col)), separated: /\s/.test(s[col - 1] || '') }))
    .filter(x => x.separated && expected.includes(x.v));
  if (margin.length !== expected.length || !margin.every((x, i) => x.v === expected[i])) return input;
  for (const { i } of margin) lines[i] = lines[i].slice(0, col).trimEnd();
  return lines.join('\n');
}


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
  if (after([...s.matchAll(/(?<![\d.])(\d{1,3})[ \t]*[).:]?[ \t]*[①-⑤]/g)].map(m => +m[1]))) return true;
  // 줄마다 첫 숫자가 하나씩 커지는지. 답을 한 줄에 5개씩 적은 것과 헷갈리지 않게, 한 줄이 2~3칸이거나 답일 수 없는 숫자(6 이상)일 때만 봐요
  const rows = s.split('\n').map(l => l.match(/^[ \t]*(\d{1,3})[).:]?[ \t]+\S/) && l.match(/[①-⑤]|\d+(?:\.\d+)?/g)).filter(Boolean);
  const up = rows.slice(1).filter((r, i) => +r[0] === +rows[i][0] + 1);
  return up.filter(r => +r[0] > 5).length >= 2 || (rows.length >= 3 && up.length >= (rows.length - 1) * .8 && rows.every(r => r.length <= 3));
}
// 가로로 된 표("문항 1 2 3 … / 정답 ③ ① ⑤ … / 배점 2 2 3 …")를 "번호 정답 배점" 줄로 바꿔요. 가로 표가 아니면 ''
const NUMS = /(?:문항|문번|번호)[^\d①-⑤]*((?:\d{1,3}[ \t,|]+){2,}\d{1,3})/;
const tokens = l => l.match(/[①-⑤\u0001]|\d+(?:\.\d+)?/g) || [];
const runs = t => t.length >= 3 && t.every((x, i) => /^\d{1,3}$/.test(x) && +x === +t[0] + i);
function sideways(raw, spec) {
  const L = raw.filter(l => !junk(l)).join('\n').replace(/(?=문항|문번|번호|정답|배점)/g, '\n').split('\n').filter(l => /[①-⑤\d]/.test(l));
  const out = []; let next = 1, heads = 0, named = false;
  for (let i = 0; i < L.length;) {
    if (/정답/.test(L[i]) && /문항|문번|번호/.test(L[i + 1] || '')) [L[i], L[i + 1]] = [L[i + 1], L[i]]; // 정답 줄이 위에 있는 표
    const h = tokens(L[i]); if (!runs(h) || +h[0] !== next || i + 1 >= L.length || /배점/.test(L[i + 1])) return '';
    const hasShort = h.some(q => spec.short.includes(+q));
    const fit = l => { const a = tokens(l); return !hasShort && a.length === 1 && a[0].length === h.length ? [...a[0]] : a; };
    const a = [L[i + 1].replace(IN_TABLE, ` ${MULTI} `), L[i + 1]].map(fit).find(x => x.length === h.length);
    if (!a) return hasShort && (/문항|문번|번호/.test(L[i]) || named || heads > 0 || +h.at(-1) > 5) ? null : '';
    named ||= /문항|문번|번호/.test(L[i]); heads++; i += 2;
    const p = /배점/.test(L[i] || '') ? tokens(L[i++]) : null; if (p && p.length !== h.length) return '';
    h.forEach((q, k) => out.push([q, a[k], ...(p ? [p[k]] : [])].join(' '))); next += h.length;
  }
  // 이름이 없어도 1부터 6 넘게 이어지면 답일 수 없으니 번호 줄이에요
  // 다섯 문항 시험은 번호 줄이 문항 수와 꼭 맞고 아래에 답이 같은 개수로 있을 때 번호 줄이에요
  return named || heads >= 2 || next > 6 || next - 1 === spec.q ? out.join('\n') : '';
}

const SEP = '[ \\t]*(?:[,，/·&]|또는)[ \\t]*';
// 정답표 안: "①, ③" "①③" "1/3"
const IN_TABLE = new RegExp(`[①-⑤](?:(?:${SEP})?[①-⑤])+|(?<![\\d.])[1-5](?:${SEP}[1-5])+(?![\\d.])`, 'g');
// 한 줄 정답: 쉼표는 문항을 나누는 뜻일 수 있어서 /, &, 또는만 복수 정답으로 봐요
const IN_LIST = /(?:[①-⑤]|(?<![\d.])[1-5])(?:(?:\/|&|[ \t]*또는[ \t]*)(?:[①-⑤]|[1-5](?![\d.])))+/g;
const size = s => (s.match(/[①-⑤\u0001]|\d+/g) || []).length;
// "1~5 13524", "6-10 ③①②⑤④"처럼 범위 뒤에 답을 적은 것을 "번호 정답" 줄로 바꿔요. 범위가 아니면 '', 개수가 안 맞으면 null
const RANGE = /(?<![\d.])(\d{1,3})(?:[ \t]*번?[ \t]*([~∼～])[ \t]*|-)(\d{1,3})(?!\d)[ \t]*번?[ \t]*[:.)\]]?/g;
function ranges(raw, spec) {
  // "1 13524 / 6 24135 / 11 …"처럼 줄마다 시작 번호만 적은 것도 범위로 바꿔서 읽어요
  const rows = raw.filter(l => !junk(l) && /[①-⑤\d]/.test(l)).map(l => l.match(/^\s*(\d{1,3})\s*번?\s*[).:]?\s+(.*\S)\s*$/)), size5 = m => { const t = tokens(m[2]); return t.length === 1 ? t[0].length : t.length; };
  if (rows.length > 1 && rows.every((m, i) => m && +m[1] === i * 5 + 1 && (i < rows.length - 1 ? size5(m) === 5 : size5(m) <= 5))) raw = rows.map(m => `${m[1]}~${+m[1] + size5(m) - 1} ${m[2]}`);
  const s = raw.filter(l => !junk(l)).join('\n'), ms = [...s.matchAll(RANGE)], out = []; let next = 1;
  // "1-45번 정답: …"처럼 줄표로 전체 범위를 적은 제목도 범위예요
  const no = ms.some(m => m[2] || (spec.q > 5 && +m[1] === 1 && +m[3] === spec.q)) ? null : '';
  for (const [i, m] of ms.entries()) {
    const from = +m[1], n = +m[3] - from + 1, body = s.slice(m.index + m[0].length, ms[i + 1]?.index ?? s.length).replace(WORDS, ' ');
    if (!tokens(body).length) continue; // "1~45번 정답" 같은 제목
    if (from !== next || n < 1) return no;
    const hasShort = spec.short.some(q => q >= from && q < from + n);
    const a = [body.replace(IN_TABLE, ` ${MULTI} `), body].map(x => { const t = tokens(x), j = t.join(''); return !hasShort && t.length !== n && j.length === n && /^[1-5①-⑤]+$/.test(j) ? [...j] : t; }).find(t => t.length === n);
    if (!a) return hasShort ? null : no;
    a.forEach((v, k) => out.push(`${from + k} ${v}`)); next += n;
  }
  return out.length && (no === null || ms.length > 1 || next - 1 === spec.q) ? out.join('\n') : '';
}
function listMulti(s, q) {
  // "①③⑤②④/①③⑤②④"처럼 붙여 쓴 묶음 사이의 빗금은 나누는 뜻이에요
  s = s.replace(/([①-⑤]{2,})[ \t]*[/&][ \t]*(?=[①-⑤]{2,})/g, '$1 ')
    // "1/3/5/2/4/…"처럼 빗금·가운뎃점·마침표·세미콜론으로 하나씩 나눈 것도요
    .replace(/(?:[①-⑤]|\d+)(?:[ \t]*[/·.;；、][ \t]*(?:[①-⑤]|\d+)){5,}/g, m => m.replace(/[/·.;；、]/g, ' ')).replace(IN_LIST, ` ${MULTI} `);
  // 다른 답은 쉼표 없이 띄어 적었는데 군데군데 "①, ③"이면 그 문항의 복수 정답이에요
  const PAIR = /(?<![,，][ \t]*|[①-⑤])[①-⑤](?:[ \t]*[,，][ \t]*[①-⑤]){1,2}(?![ \t]*[,，]|[①-⑤])/g;
  const ps = [...s.matchAll(PAIR)], merged = s.replace(PAIR, ` ${MULTI} `), n = size(s);
  if (!ps.length || /[,，]/.test(merged) || size(merged) === ps.length || n === q) return s;
  if (size(merged) === q) return merged;
  // "① ③ ⑤ ② ④, ① ③ …"처럼 묶음을 나눈 쉼표일 수도 있어요. 문항 수로 못 가리고 같은 간격으로 끊겼으면 넘겨짚지 않아요(null)
  const cut = ps.map(m => size(s.slice(0, m.index)) + 1), group = cut.every((c, i) => c % 5 === 0 && c === cut[0] * (i + 1)) && ps.every(m => size(m[0]) === 2) && n - cut.at(-1) <= cut[0];
  return !group ? merged : ps.length > 2 ? s : null;
}

// 배점이 정답보다 앞에 오는 표인지("번호 배점 정답", "1번(2점) 3"). 모르고 읽으면 배점이 정답으로 들어가요
function pointsFirst(s) {
  const head = s.slice(0, Math.max(0, s.search(/[①-⑤\d]/))).split('\n').filter(l => l.includes('배점') && l.includes('정답')).sort((a, b) => /문항|문번|번호/.test(b) - /문항|문번|번호/.test(a))[0];
  if (!head && /배점\s+정답\s*$/.test(s.slice(0, Math.max(0, s.search(/[①-⑤\d]/))))) return true; // 머리글이 칸마다 한 줄씩 복사된 표
  return head ? head.indexOf('배점') < head.indexOf('정답') : /^\D*\d{1,3}[ \t]*번?[).:]?[ \t]*[([]?[ \t]*\d+(?:\.\d+)?[ \t]*점/.test(s);
}
// 머리글도 '점'도 없이 "번호 배점 정답"만 복사한 표인지. 셋째 칸만 동그라미이거나, 둘째 칸 합계만 만점일 때 그렇게 봐요
// (둘째 칸에 1과 5가 다 있으면 우연히 합계가 맞은 정답 칸이에요)
function pointsMiddle(tok, max) {
  const col = k => tok.filter((_, i) => i % 3 === k), circ = a => a.some(x => /[①-⑤]/.test(x)), a = col(1), b = col(2);
  if (circ(a) || circ(b)) return !circ(a) && !a.includes(MULTI);
  const full = c => max > 0 && Math.abs(c.reduce((t, x) => t + +x, 0) - max) < .001;
  return full(a) && !full(b) && !(a.some(x => +x === 1) && a.some(x => +x === 5));
}
// "1.3 2.5 3.1"처럼 번호와 답을 점으로 붙여 적은 것. 점 앞 숫자가 계속 커질 때만 띄어 줘요(소수 배점은 그렇지 않아요). 아니면 ''
function dotted(s) {
  const at = /(?<![\d.])(\d{1,3})\.(\d{1,3})(?![\d.])/g, qs = [...s.matchAll(at)].map(m => +m[1]);
  return qs.length >= 3 && qs.every((q, i) => !i || q > qs[i - 1]) ? s.replace(at, '$1 $2') : '';
}
// 번호 붙은 정답표인지 보고, 맞으면 { key, pts }를 돌려줘요. step 3 = 번호·정답·배점, 2 = 번호·정답
function table(tok, spec, step) {
  const n = tok.length / step; if (!Number.isInteger(n) || n < Math.min(6, spec.q)) return null;
  const key = {}, pts = {}, multi = [];
  for (let i = 0; i < tok.length; i += step) {
    const q = tok[i], a = digits(tok[i + 1]);
    if (!/^\d{1,3}$/.test(q) || +q < 1 || +q > spec.q || key[+q] != null) return null;
    if (a === MULTI) { key[+q] = ''; multi.push(+q); }
    else if (/^[-xX?]$/.test(a)) key[+q] = '';
    else {
      if (!/^\d{1,3}$/.test(a)) return null;
      if (!spec.short.includes(+q) && !(+a >= 1 && +a <= (spec.nch?.[+q] || 5))) return null;
      key[+q] = String(+a);
    }
    if (step === 3) { const p = tok[i + 2]; if (!/^\d+(?:\.\d{1,2})?$/.test(p) || !(+p >= (spec.explicitPoints ? 0 : .01) && +p <= (spec.explicitPoints ? 1000 : 10))) return null; pts[+q] = +p; }
  }
  return { key, pts, multi };
}

// "1 13524 6 24135 11 …"처럼 5개(10개)마다 시작 번호를 끼워 적은 것. 시작 번호와 개수가 끝까지 맞을 때만 "번호 정답" 순서로 바꿔요. 아니면 []
function everyFive(tok, { q, short }, size) {
  const out = []; let p = 1;
  for (let i = 0; i < tok.length;) {
    if (p > q || +tok[i++] !== p) return [];
    for (const end = Math.min(q + 1, p + size); p < end;) {
      const t = tok[i++] ?? '', glued = !short.includes(p) && /^[1-5]{2,10}$/.test(t);
      if (!t || (glued && (p + t.length > end || short.some(n => n > p && n < p + t.length)))) return [];
      for (const c of glued ? t : [t]) out.push(String(p++), c);
    }
  }
  return p === q + 1 ? out : [];
}

// Tabs are cell boundaries, including an empty trailing answer. Do not flatten
// a numbered table with missing cells: the next question number is not an answer.
// If the position of a missing point cell is unknown, refuse the table.
function numberedEmptyRows(raw,spec){
  const header=raw.find(l=>/문항|문번|번호/.test(l)&&/정답|내\s*답|답안/.test(l));
  const markedPoints=!!header&&/배점/.test(header);
  const rows=raw.filter(l=>/^\s*\d{1,3}(?:\s*번)?(?:[).:]?)(?:\s|$)/.test(l));
  const rowCells=l=>l.includes('\t')?l.trimStart().split('\t').map(x=>x.trim()):l.trim().split(/\s+/);
  const parsed=rows.map(rowCells);
  // 빈 답을 -나 x로 적은 줄. "1 - 3"(1번 답 3)과 헷갈리지 않게, 줄마다 칸 수가 같고 번호가 하나씩 커지며 그런 줄이 절반보다 적을 때만 봐요
  const dash=parsed.filter(c=>c.slice(1).some(x=>/^[-xX?]$/.test(x))).length;
  const hasEmpty=parsed.some(c=>c.length===1||c.some(x=>x===''))||dash>0&&dash*2<parsed.length&&parsed.every((c,i)=>c.length===parsed[0].length&&(!i||parseInt(c[0])===parseInt(parsed[i-1][0])+1));
  const hasTab=rows.some(l=>l.includes('\t'));
  const min=Math.min(6,spec.q);
  if(rows.length<min||(!header&&!hasTab)||!hasEmpty)return undefined;
  // A headerless mixed list of answers may contain tabs too. Only treat
  // it as numbered rows when those first cells are a coherent sequence.
  if(!header&&!parsed.every((c,i)=>i===0||+c[0]===+parsed[i-1][0]+1))return undefined;
  // A multi-column layout is not a single-question row. When real blank
  // tab cells appear in it, decline rather than shifting into another row.
  if(!hasTab&&parsed.some(c=>c.length>3))return undefined;
  const points=markedPoints||parsed.some(c=>c.length===3);
  const cols=points?3:2,flip=points&&pointsFirst(raw.join('\n'));
  if(points&&!markedPoints&&!/\d+(?:\.\d+)?[ \t]*점/.test(raw.join('\n')))return null;
  const key={},pts={},multi=[];
  for(let i=0;i<rows.length;i++){
    let cells=parsed[i],n=cells.length;
    if(n===1&&!points)cells=[cells[0],''];
    if(cells.length!==cols)return null;
    const q=+(cells[0].replace(/\s*(?:번)?[).:]?$/,''));
    if(!Number.isInteger(q)||q<1||q>spec.q||Object.hasOwn(key,q))return null;
    const a0=cells[flip?2:1],p0=points?cells[flip?1:2]:null;
    const a=digits(a0);
    if(a===''||/^[-xX?]$/.test(a)||a==='0'&&!spec.short.includes(q))key[q]='';
    else if(/^\d{1,3}$/.test(a)&&(spec.short.includes(q)||(+a>=1&&+a<=(spec.nch?.[q]||5))))key[q]=String(+a);
    else if(a0.replace(IN_TABLE,MULTI)===MULTI){key[q]='';multi.push(q);}
    else return null;
    if(points){
      const b=p0.replace(/^\(?(\d+(?:\.\d{1,2})?)\s*점\)?$/,'$1');
      if(!/^\d+(?:\.\d{1,2})?$/.test(b)||+b<(spec.explicitPoints?0:.01)||+b>(spec.explicitPoints?1000:10))return null;
      pts[q]=+b;
    }
  }
  return {key,pts,multi,over:[],extra:0,table:true};
}

// 한 줄에 "번호 답" 하나씩 적고 안 푼 문항은 x·-·?로 적거나 비워 둔 것("1-3 / 2-x / 3)5 / 4) ").
// 빈 자리를 건너뛰고 숫자만 이으면 다음 줄의 번호가 답이 되어 뒤가 밀려요. 번호가 하나씩 커지고 빈 줄이 있을 때만 번호와 답을 갈라 줘요
function oneByOne(raw,spec){
  const has=raw.filter(l=>/[①-⑤\d]/.test(l)),rows=has.map(l=>/^\s*(\d{1,3})\s*번?\s*[).:\-]?(?:\s*([①-⑤]|(?<!\d)\d{1,3})|\s*[-xX?])?\s*$/.exec(l));
  if(rows.length<Math.min(6,spec.q)||rows.some((m,i)=>!m||i>0&&+m[1]!==+rows[i-1][1]+1)||!rows.some(m=>m[2])||rows.every(m=>m[2]))return undefined;
  return numberedEmptyRows(['번호\t정답',...rows.map(m=>m[1]+'\t'+(m[2]??''))],spec);
}

// "1번 5, 2번 3"처럼 번호를 붙여 몇 문항만 적은 것인지. 표로 보기에는 짧아서 한 줄 정답으로 읽으면 번호가 답이 돼요
const PAIRS = /(?<![\d.])\d{1,3}[ \t]*(?:번[ \t]*[).:]?|[):]|\.(?!\d))[ \t]*(?:[①-⑤]|\d{1,3}|[xX?-])(?![\d.①-⑤])(?:[ \t]*번)?/g;
const onlyPairs = s => s.search(PAIRS) >= 0 && !/[^\s,，;/]/.test(s.replace(PAIRS, ''));

// 번호 없이 쉼표·탭·줄로 나눠 적은 답 가운데 빈 칸이 있으면 '-'로 채워요. 빈 칸을 건너뛰면 그 뒤의 답이 모두 앞으로 밀려요
// ("3,5,,2" · 표 프로그램에서 복사한 한 줄이나 한 열). 빈 칸이 없으면 s 그대로, 빈 칸의 자리를 알 수 없으면 null
function fillBlanks(s, { q, short }) {
  const L = s.replace(/\n$/, '').split('\n'), tab = s.includes('\t'), comma = !tab && /[,，]/.test(s);
  let cells;
  if (tab) cells = L.filter(l => l !== '').flatMap(l => l.split('\t'));
  else if (comma) {
    // 줄 끝 쉼표는 보통 다음 줄로 이어진다는 뜻이에요. 줄마다 칸 수가 같고 끝 칸이 찬 줄도 있으면 빈 칸이에요
    const rows = L.filter(l => l.trim()).map(l => l.split(/[,，]/)), grid = rows.length > 1 && rows.every(r => r.length === rows[0].length) && rows.some(r => r.at(-1).trim());
    cells = rows.flatMap(r => !grid && r.length > 1 && !r.at(-1).trim() ? r.slice(0, -1) : r);
  } else cells = L;
  cells = cells.map(c => c.trim().replace(tab ? IN_TABLE : IN_LIST, MULTI));
  const exact = cells.length === q || cells.length + 1 === q && s.endsWith('\n');
  while (cells.length && !cells.at(-1)) cells.pop();
  const n = cells.filter(Boolean).length;
  if (n === cells.length || n >= q || cells.some(c => c && !/^(?:[①-⑤]|\d{1,3}|[-xX?\u0001])$/.test(c))) return s;
  // 다섯 개씩 묶거나 한 줄씩 띄운 빈 칸은 나누는 뜻이에요
  const groups = cells.map(c => c ? 'o' : ' ').join('').split(' ').map(g => g.length), g = groups[0];
  if (groups.slice(0, -1).every(x => x === g) && groups.at(-1) <= g && (g && g % 5 === 0 ? groups.length > 2 || !comma && !exact : g === 1 && !comma)) return s;
  if (cells.length > q || !exact && !comma && !tab) return null;
  // 객관식 자리에 두 자리 이상이 오면 답을 묶어 적은 것이에요. 단답형이 있는 시험은 어디서 밀렸는지 알 수 없어요
  if (cells.some((c, i) => !short.includes(i + 1) && /^\d{2,}$/.test(c))) return short.length ? null : s;
  return cells.map(c => c || '-').join(' ');
}

// spec: { q: 문항 수, short: [단답형 번호], nch: {번호: 선지 수}, max: 만점(배점 칸을 가려낼 때만 써요) }
// 돌려주는 값: key {번호: 답}, pts {번호: 배점}, over 보기보다 큰 숫자를 넣은 번호, extra 문항 수보다 더 넣은 개수, table 정답표로 읽었는지,
// multi 복수 정답이라 비운 번호, filled 빈 칸을 -로 채운 한 줄, why 확신할 수 없어 아무것도 채우지 않은 이유
export function parseKey(text, { q, short = [], nch = {}, max = 0 }) {
  const refuse = why => ({ key: {}, pts: {}, over: [], extra: 0, table: false, multi: [], why });
  if (!Number.isInteger(q) || q < 1 || q > 200) return refuse('문항 수를 확인해 주세요');
  const original = typeof text === 'string' || typeof text === 'number' ? String(text) : '';
  if (original.length > 8000) return refuse('붙여넣은 글이 너무 깁니다. 정답표 부분만 복사해 다시 붙여 넣으세요');
  const input = removeSampleMargin(original.replace(/[０-９]/g, c => String(c.charCodeAt(0) - 0xff10)).replace(/[\u200B\uFEFF]/g, '').replaceAll('．', '.').replaceAll('－', '-').replaceAll('：', ':').replaceAll('=', ':'));
  const spec = { q, short: Array.isArray(short) ? short : [], nch: nch || {}, explicitPoints: /배점/.test(input) };
  // 최대 200문항의 번호·정답·배점 표보다 충분히 넉넉합니다. 문제지 전체나 긴 숫자 덩어리는 분석하지 않습니다.
  if (input.length > 8000 || /[0-9]{1025}/.test(input)) return refuse('붙여넣은 글이 너무 깁니다. 정답표 부분만 복사해 다시 붙여 넣으세요');
  // "1~45번 정답" 같은 제목 줄은 지워요. 문항 수보다 큰 "1-454"는 2번을 비운 답 다섯 개예요. 다음 줄이 "2-5"나 "6~10"으로 이어지면 제목이 아니라 "1-3"(1번 답 3)이나 범위예요
  const all = input.replaceAll(MULTI, '').split(/\r\n|\r|\n/), pairs = all.some(l => /^\s*2\s*번?\s*-\s*(?:[\d①-⑤]{1,3}|[-xX?])?\s*$/.test(l)); // 2번을 안 푼 표(2-x)도
  const starts = new Set(all.map(l => +(l.match(/^\s*(\d{1,3})\s*번?\s*[~∼～-]\s*\d/)?.[1] || 0))), goesOn = n => pairs || starts.has(+n + 1);
  const raw = all.map(l => l.replace(/^\s*1\s*번?\s*[~∼～-]\s*(\d{1,3})\s*번?\s*(?:정답|답)?\s*:?\s*$/, (m, n) => (goesOn(n) || +n > q && /^\s*1-\d+\s*$/.test(m) ? m : ''))), lines = raw.map(unlabel);
  if (lines.some(l => junk(l) && risky(l))) return refuse('답이 있는 줄에 다른 글자가 섞여 있어 채우지 않았습니다. 정답 부분만 붙여 넣으세요');
  const s = lines.filter(l => !junk(l)).join('\n');
  const PAIRUP = '번호와 정답을 짝지을 수 없어 채우지 않았습니다. 빠진 문항이나 잘못 적힌 칸이 있는지 확인하세요';
  const structured=oneByOne(raw,spec)||numberedEmptyRows(raw,spec);
  if(structured===null)return refuse('번호가 있는 표의 빈 칸이나 배점 열을 구분할 수 없어 채우지 않았습니다. 머리글과 빈 칸을 유지하거나 빈 답은 -로 표시해 다시 붙여 넣으세요');
  if(structured)return structured;
  const rg = ranges(raw, spec), byRange = rg && table(tokens(rg), spec, 2); if (byRange) return { ...byRange, over: [], extra: 0, table: true };
  if (rg !== '') return refuse(PAIRUP);
  const horizontal = sideways(raw, spec); if (horizontal === null) return refuse(PAIRUP);
  const side = horizontal.match(/[①-⑤\u0001]|\d+(?:\.\d+)?/g), across = side && (table(side, spec, 3) || table(side, spec, 2));
  if (across) return { ...across, over: [], extra: 0, table: true };
  if (raw.some(l => runs(tokens(l.match(NUMS)?.[1] || '')))) return refuse(PAIRUP);
  // 한 줄로 붙은 표는 unlabel이 머리글을 떼어 내니 원래 줄에서 머리글을 찾아요
  const named = raw.filter((l, i) => !junk(lines[i])).join('\n'), flip = pointsFirst(named), headed = /배점/.test(named);
  const explicitOrder=headed||flip||/\d+(?:\.\d+)?[ \t]*점/.test(named);
  const swap = tok => tok.map((x, i) => tok[i % 3 ? i + 3 - 2 * (i % 3) : i]);
  const order = tok => tok.length % 3 === 0 && (flip || (!explicitOrder && pointsMiddle(tok, max))) ? swap(tok) : tok;
  // "1-2, 2-5, …"는 쉼표 앞뒤의 답과 번호가 복수 정답처럼 보여요. 1번부터 끝까지 번호와 답이 꼭 맞으면 그대로 읽어요
  const pair = tokens(s), whole = pair.length === q * 2 && pair.every((x, i) => i % 2 || +x === i / 2 + 1) && table(pair, spec, 2);
  if (whole) return { ...whole, over: [], extra: 0, table: true };
  for (const src of q > 5 ? [s.replace(IN_TABLE, ` ${MULTI} `), s] : []) for (const size of [5, 10]) {
    const t = table(everyFive(tokens(src), spec, size), spec, 2); if (t) return { ...t, over: [], extra: 0, table: true };
  }
  // 배점 있는 표인데 번호·정답만으로도 말이 되는 경우는 없어서(번호가 겹침) 3칸을 먼저 봐요
  for (const src of [s.replace(IN_TABLE, ` ${MULTI} `), s, dotted(s)]) {
    const tok = src.match(/[①-⑤\u0001]|\d+(?:\.\d+)?|(?<![\dA-Za-z])[xX?](?![\dA-Za-z])|(?<=(?:[).:]|번)\s*)-(?=\s|$)/g) || []; // x·?·-도 칸 하나로 세요. 건너뛰면 다음 번호가 답이 돼요
    let triple=table(order(tok),spec,3);
    // No heading/point marker: when both column orders are legal and the
    // scores don't identify one, guessing can silently grade the wrong key.
    // Keep the documented default order for callers with no known max;
    // real exam specs have one and must refuse genuine ambiguity.
    if(!explicitOrder&&max>0&&tok.length%3===0){
      const normal=table(tok,spec,3),reversed=table(swap(tok),spec,3);
      if(normal&&reversed){
        const different=Object.keys(normal.key).some(n=>normal.key[n]!==reversed.key[n]||normal.pts[n]!==reversed.pts[n]);
        if(different){
          const matches=t=>Object.keys(t.key).length===q&&Math.abs(Object.values(t.pts).reduce((n,v)=>n+v,0)-max)<.001;
          const a=matches(normal),b=matches(reversed);
          if(a===b)return refuse('정답과 배점의 열 순서를 구분할 수 없어 채우지 않았습니다. 번호·정답·배점 또는 번호·배점·정답 머리글까지 함께 붙여 넣으세요');
          triple=a?normal:reversed;
        }
      }else if(normal||reversed)triple=normal||reversed;
    }
    const t = triple || table(tok, spec, 2);
    if (t) return { ...t, over: [], extra: 0, table: true };
  }
  // 한 줄 정답은 순서가 전부라, 답 뒤에 숫자 있는 줄을 버리면 뒤가 밀려요
  const first = lines.findIndex(l => !junk(l) && /[①-⑤\d]/.test(l));
  if (first >= 0 && lines.slice(first).some(l => junk(l) && /[①-⑤\d]/.test(l))) return refuse('답 사이에 다른 글자가 있는 줄이 있어 채우지 않았습니다. 정답 부분만 붙여 넣으세요');
  // 번호 없이 정답·배점 두 칸만 복사한 표. 한 줄 정답으로 읽으면 배점이 다음 문항의 답이 돼요
  const cells = s.split('\n').map(l => tokens(l).length).filter(Boolean);
  if (looksTable(s) || onlyPairs(s) || (q >= 5 && cells.length === q && cells.every(n => n === 2))) return refuse(PAIRUP);
  // "13524-24135-…"처럼 묶음을 나눈 기호는 빈 문항이 아니에요. 앞의 세 묶음 크기가 같고, 띄어 읽어 문항 수와 꼭 맞을 때만 그렇게 봐요
  const parts = s.split(/[-_.·;；、]/).map(x => digits(x).replace(/\D/g, '').length);
  // 두세 묶음이어도 5·10개씩이고 기호를 빼야 문항 수와 꼭 맞으면 나눈 기호예요("1352413524-1352413524")
  const even = !spec.short.length && parts.length > 1 && parts.every((n, i) => n && (n % 5 === 0 || i === parts.length - 1)) && parts.reduce((a, n) => a + n, 0) === q;
  if (even || parts.length > 3 && parts[0] && parts[0] === parts[1] && parts[1] === parts[2]) {
    const r = parseKey(s.replace(/[-_.·;；、]/g, ' '), { q, short, nch, max });
    if (!r.why && !r.table && !r.extra && !r.over.length && Object.values(r.key).filter(Boolean).length + r.multi.length === q) return r;
  }
  const filled = fillBlanks(s, spec); if (filled === null) return refuse('빈 칸이 몇 번 문항인지 알 수 없어 채우지 않았습니다. 풀지 않았거나 모르는 문항은 -로 적어 다시 넣으세요');
  const lm = listMulti(filled, q); if (lm === null) return refuse('쉼표가 복수 정답인지 묶음을 나눈 것인지 알 수 없어 채우지 않았습니다. 쉼표를 지우고 다시 붙여 넣으세요');
  const list = lm.replace(WORDS, ' ').replace(/[()[\]|:/&]/g, ' ');
  const key = {}, over = [], multi = []; let p = 1, extra = 0, split = 0;
  const put = v => {
    if (p > q) { extra++; return; }
    const a = digits(v), max = spec.nch[p] || 5;
    if (v === MULTI) { key[p] = ''; multi.push(p); }
    else if (/^\d{5,}$/.test(a)) { key[p] = ''; over.push(p); } // 한 칸에 못 들어가는 덩어리
    else if (!/^\d{1,4}$/.test(a)) key[p] = ''; // -, x, ? = 모르는 문항
    else if (spec.short.includes(p)) { if (/^\d{1,3}$/.test(a)) key[p] = String(+a); else { key[p] = ''; over.push(p); } }
    else if (+a >= 1 && +a <= max) key[p] = String(+a);
    else { key[p] = ''; if (+a) over.push(p); }
    p++;
  };
  if (spec.short.length) {
    const words = list.trim().split(/[,，\s]+/).filter(Boolean);
    for (const w of words) {
      const startedAt = p; let r = digits(w);
      // 객관식 자리에 "13524"처럼 붙여 쓴 덩어리는 한 글자에 한 문항. 단답형 자리에 닿으면 남은 글자가 그 답이에요
      // 따로 띄어 적은 두세 자리(단답형으로 보이는 답)가 객관식 자리에서 쪼개지면 그 번호를 남겨요
      if (!split && r.length > 1 && r.length < 4 && p <= q && !spec.short.includes(p)) split = p;
      while (r.length > 1 && p <= q && !spec.short.includes(p) && /^[\d\-xX?]+$/.test(r)) { put(r[0]); r = r.slice(1); }
      // 단답형 자리의 "95-1"은 묶음을 나눈 줄표인지 빈 답인지 알 수 없어요. 비우고 넘어가면 뒤가 밀려요
      if (spec.short.includes(p) && /\d-|-\d/.test(r)) return refuse('단답형 답은 하나씩 띄어서 적어 주세요. 줄표로 붙은 숫자를 어느 문항의 답인지 구분할 수 없습니다');
      if (spec.short.includes(p) && /^\d{4,}$/.test(r) && (p !== startedAt || words.length === 1)) return refuse('단답형 답은 하나씩 띄어서 적어 주세요. 붙은 숫자를 어느 문항의 답인지 구분할 수 없습니다');
      if (r) put(r);
    }
  } else for (const c of digits(list).replace(/[,，\s]/g, '')) put(c);
  // 답이 문항 수의 두 배 이상이면 번호나 배점이 답 사이에 섞인 것이에요. 앞에서부터 채우면 모두 밀려요
  if (q >= 5 && extra >= q) return refuse('숫자가 문항 수의 두 배 이상이라 채우지 않았습니다. 번호나 배점, 다른 시험의 답이 섞이지 않았는지 확인하세요');
  return { key, pts: {}, over, extra, table: false, multi, ...(split ? { split } : {}), ...(filled !== s && !multi.length ? { filled } : {}) };
}

// 수학처럼 단답형 번호가 두 가지인 과목에서, 붙여 넣은 답이 고른 배열(spec)과 맞는지 봐요.
// 다른 배열(other)로만 딱 맞으면 { swap: true, at }, 어긋나면 { at: 처음 안 맞는 번호 } 또는 { extra }, 괜찮으면 null
export function layoutCheck(text, spec, other) {
  if (!String(text ?? '').trim()) return null;
  const a = parseKey(text, spec), b = parseKey(text, other);
  const fits = r => !r.why && !r.over.length && !r.extra && Object.keys(r.key).length === spec.q;
  const diff = () => { for (let q = 1; q <= spec.q; q++) if ((a.key[q] ?? '') !== (b.key[q] ?? '')) return q; return 0; };
  if (fits(a)) return fits(b) && diff() ? { at: diff() } : null; // 둘 다 되는데 답이 다르면 어느 쪽인지 알 수 없어요
  // 번호 붙은 표는 고른 배열로 하나도 못 읽을 수 있어서, 두 배열의 단답형 자리가 처음 갈리는 번호를 알려 줘요
  if (fits(b)) { let at = 1; while (at < spec.q && spec.short.includes(at) === other.short.includes(at)) at++; return { swap: true, at }; }
  // 못 읽은 번호가 있는 정답표도, 고른 배열로는 한 줄도 못 읽고 다른 배열로만 읽히면 배열이 다른 거예요
  if (a.why && b.table) return { swap: true, at: Object.keys(b.key).map(Number).find(q => spec.short.includes(q) !== other.short.includes(q)) || 1 };
  const bad = [Object.keys(a.key).length !== spec.q && a.split, a.over[0]].filter(Boolean);
  return bad.length ? { at: Math.min(...bad) } : a.extra ? { extra: a.extra } : null;
}

// 읽은 결과를 한 줄로 알려 줘요. 문제가 없으면 읽은 개수만
export function keyNote(r, q) {
  const n = Object.values(r.key).filter(Boolean).length, few = a => a.slice(0, 5).join(', ') + (a.length > 5 ? ` 외 ${a.length - 5}개` : '');
  if (r.why) return r.why;
  const both = r.multi?.length ? `${few(r.multi)}번은 복수 정답이라 비워 두었습니다. 내 답이 정답에 들면 그 번호를 고르세요` : '';
  if (!n) return both || '정답을 읽을 수 없습니다. 예: 13524 13524';
  return [`${r.table ? '정답표에서 ' : ''}${n}문항을 읽었습니다${Object.keys(r.pts).length ? '(배점 포함)' : ''}`, both,
    r.over.length && `${few(r.over)}번은 보기에 없는 숫자 또는 단답형 범위를 벗어난 답이라 비워 두었습니다`, r.extra && `문항 수(${q})보다 ${r.extra}개 더 입력되었습니다`].filter(Boolean).join(' · ');
}
