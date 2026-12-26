// AI가 만든 문항 하나를 규칙으로 다듬는 도구 (api/_check.js·_practice.js가 씀). 여기서는 AI를 부르지 않아요
// 1) 빈칸 표시  2) 맞는 보기가 둘인 문항  3) 지어낸 사료  4) 풀이 고르기  5) 정답 자리 고르게
import { toNum } from './_answer.js';

export const bare = s => String(s).toLowerCase().replace(/[\s,'"‘’“”?()·]|\.(?!\d)/g, '');
// 보기끼리 견줄 때 쓰는 모양. its와 it's, 2(x+1)과 2x+1, Co와 CO는 서로 다른 보기라 괄호·쉼표·대문자를 지우지 않아요. 띄어쓰기를 묻는 문항은 띄어쓰기도 봐요
const shapeOf = (s, gap) => String(s).trim().replace(/[‘’]/g, "'").replace(/^["'“”]+|["'“”]+$|[.。]$/g, '').replace(/\s+/g, gap ? ' ' : '');
export const isGap = q => /띄어/.test(String(q ?? ''));
export const placeSame = (v, choices, q) => { const k = shapeOf(v, isGap(q)); return choices.map((c, i) => (shapeOf(c, isGap(q)) === k ? i + 1 : 0)).filter(Boolean); };
export const allDiffer = (choices, q) => new Set(choices.map(c => shapeOf(c, isGap(q)))).size === choices.length;
const lit = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ───────── 1) 빈칸 ─────────
// 빈칸으로 볼 수 있는 표시: ____, (   ), [   ], (?), □, ○○, (A), (가), ㉠
const MARK = /_{2,}|[([]\s*\?\s*[)\]]|〈\s*〉|<\s{2,}>|‘\s+’|“\s+”|＿+|(?<!\w)_(?!\w)|[([{（〔【]\s*[)\]}）〕】]|[□☐▢◯]|[○●]{2,}|…{2,}|-{4,}|[([]\s*(?:[A-E]|[가-마])\s*[)\]]|[㉠-㉭ⓐ-ⓩ]/;
const LABEL = /빈\s*칸\s*(?:[([]?\s*(?:[㉠-㉭ⓐ-ⓩ]|[A-E](?![A-Za-z])|(?<=[([]\s*)[가-마](?=\s*[)\]]))\s*[)\]]?\s*(?:,|와|과|·)?\s*)*/g; // "빈칸 (가)에"의 (가)는 이름이지 빈칸이 아니에요
const NAMED = /빈\s*칸\s*((?:(?:[A-EX-Z](?![A-Za-z])|[①-⑤]|\([1-5]\))\s*(?:,|와|과|·)?\s*)+)/g; // "빈칸 A, B에", "빈칸 ①에"
const JOSA = '(?:은|는|이|가|을|를|의|에|에서|에게|로|으로|와|과|도|만|라는|이라는|라고|이라고|이다|이며|이고|였다|이었다|입니다)';
const BLANK = '_____';
export function hasBlank(q) {
  const s = String(q), names = [...s.matchAll(NAMED)].flatMap(m => m[1].match(/[A-EX-Z①-⑤]|\([1-5]\)/g) || []), rest = s.replace(NAMED, ' ').replace(LABEL, ' ');
  return MARK.test(rest) || names.some(n => new RegExp(/[A-Z]/.test(n) ? `(?<=[a-z가-힣,;]\\s*)${n}(?![A-Za-z])|(?<![A-Za-z])${n}(?=[가-힣])` : lit(n)).test(rest)); // "He studied hard, A he passed"처럼 이름만 적은 빈칸
}
// "빈칸"을 묻는데 빈칸이 없는 문항. 정답이 글에 낱말로 딱 한 번 적혀 있으면 그 자리를 비우고, 아니면 버려요(null)
export function fixBlank(x) {
  const said = /빈\s*칸/.test(x.q) || (/괄호/.test(x.q) && !/[([]/.test(x.q)), asks = said || /들어갈|알맞은 (?:말|낱말|단어|표현|형태|동사|전치사|접속사|관계)/.test(x.q);
  if (!asks || hasBlank(x.q) || x.choices?.some(c => MARK.test(c))) return x;
  const no = said ? null : x, a = String(x.choices ? x.choices[x.answer - 1] : '').trim(); // '빈칸'이라는 말이 없으면 못 고쳐도 그대로 둬요
  if (!/[A-Za-z가-힣]/.test(a)) return no; // 숫자는 다른 자리의 숫자와 헷갈려서 고치지 않아요
  const w = lit(a).replace(/\s+/g, '\\s+'), en = /[A-Za-z]/.test(a), hit = [...x.q.matchAll(new RegExp(en ? `(?<![A-Za-z'’-])${w}(?![A-Za-z'’-])` : `(?<![가-힣A-Za-z\\d])${w}(?=${JOSA}?(?![가-힣A-Za-z\\d]))`, 'gi'))];
  if (hit.length !== 1) return no;
  const at = hit[0].index, ask = /(?:빈\s*칸|괄호|들어갈)[^?.!\n:"'“‘]*$|[([][^)\]]*$/.test(x.q.slice(0, at)); // 묻는 말이나 "(who / which)" 안의 낱말은 빈칸 자리가 아니에요
  return ask || (!said && !en) ? no : { ...x, q: x.q.slice(0, at) + BLANK + x.q.slice(at + hit[0][0].length) };
}

// ───────── 2) 맞는 보기가 둘 ─────────
// 관계대명사: 쉼표나 전치사 뒤가 아니면 who·whom·which 자리에 that도 맞고, 사람 뒤의 that 자리에는 who도 맞아요
const PREP = /\b(?:in|on|at|to|for|with|of|by|from|about|into|through|under|over|without|among|between)\s*$/i;
const PERSON = /\b(?:person|people|m[ae]n|wom[ae]n|boys?|girls?|students?|teachers?|friends?|child(?:ren)?|doctors?|players?|singers?|scientists?|writers?|artists?|actors?|neighbors?|some(?:one|body)|any(?:one|body)|every(?:one|body)|no(?:body| one))\s*$/i;
export function twoRight(x, unit = '') {
  if (!x.choices || !/관계\s*(?:대명)?사/.test(`${x.q} ${unit}`)) return false;
  const m = /_{2,}|[([]\s*[)\]]/.exec(x.q); if (!m) return false;
  const c = x.choices.map(v => v.toLowerCase().trim()), a = c[x.answer - 1], before = x.q.slice(0, m.index).trimEnd();
  if (!/[A-Za-z]$/.test(before) || PREP.test(before)) return false;
  return (/^(?:who|whom|which)$/.test(a) && c.includes('that')) || (a === 'whom' && c.includes('who')) || (a === 'that' && c.includes('who') && PERSON.test(before));
}

// ───────── 3) 지어낸 사료 ─────────
// 줄여 적은 과목 이름(생윤·사문·한지)도 봐요. '동사'는 영어 문법 말이기도 해서 과목 이름이 그것뿐일 때만 동아시아사로 봐요
export const isFact = s => /한국사|역사|세계사|동아시아|사회|윤리|지리|정치|경제|사탐|^\s*동사\s*$|(?<![가-힣])(?:국사|생윤|윤사|사문|정법|한지|세지|세사|통사)(?![가-힣])|(?<![문화어작용방수기])법|문화/.test(String(s ?? ''));
const isPast = s => /한국사|역사|세계사|동아시아|^\s*동사\s*$|(?<![가-힣])(?:국사|세사)(?![가-힣])/.test(String(s ?? ''));
export const FACT = '사건·인물·단체·책의 이름과 연도는 교과서에 나오는 확실한 것만 써요. 조금이라도 헷갈리는 이름은 빼요. 사료, 선언문, 신문 기사를 옮겨 적은 것처럼 지어내지 않아요. 따옴표로 긴 글을 인용하거나 (중략)을 쓰지 말고, 사실을 설명하는 문장으로 물어요. 적힌 단원 밖의 사건을 묻지 않아요(동학 농민 운동이면 을미의병은 묻지 않아요).';
// 따옴표는 여는 것과 닫는 것을 차례대로 짝지어요. "가"와 "나" 사이의 글을 인용으로 보지 않게요
const longQuote = q => [...q.matchAll(/“([^”\n]*)”|"([^"\n]*)"|「([^」\n]*)」|『([^』\n]*)』/g)].some(m => (m[1] ?? m[2] ?? m[3] ?? m[4]).length >= 40);
const fakeQuote = (q, subject) => (isFact(subject) && /[([]\s*(?:중략|전략|후략|하략)\s*[)\]]/.test(q)) || (isPast(subject) && longQuote(q));

// "시몬oseki 조약"처럼 한 낱말 안에서 한글이 로마자로 이어지면 이름이 깨진 거예요. 영어·수학에는 "동사 run", "함수 sin"이 붙어 나올 수 있어서 사실을 묻는 과목만 봐요
const broken = (x, subject) => isFact(subject) && [x.q, ...(x.choices || [])].some(t => /[가-힣][a-z]{2,}/.test(String(t)));

// "보기에서 모두 고른 것은?"인데 ㄱ·ㄴ 목록이 없는 문항
const noList = q => /보기\s*[>〉》]?\s*에서[^?\n]{0,12}(?:모두|있는 대로)[^?\n]{0,6}고른/.test(q) && !/[ㄱㄴ]\s*[.,)：:]/.test(q);

// 빈칸을 채우라는 말이 없는데 _____가 끼어 있는 문항. 영어는 빈칸만 두고 묻기도 해서 빼요
const strayBlank = (q, subject) => !/영어/.test(String(subject ?? '')) && /_{3,}/.test(q) && !/빈\s*칸|들어갈|채우|완성|알맞은|□|괄호/.test(q);

// 검산에 보내기 전에 고칠 것은 고치고, 못 쓸 문항은 버려요(null)
export function ready(x, meta) {
  const y = fixBlank(x); return !y || twoRight(y, meta.unit) || fakeQuote(y.q, meta.subject) || broken(y, meta.subject) || noList(y.q) || strayBlank(y.q, meta.subject) ? null : y;
}

// ───────── 4) 풀이 ─────────
// 풀다가 고쳐 쓴 흔적이나 혼잣말. "잘못 계산하면 5가 나와요"처럼 오답을 설명하는 말은 걸리지 않게 해요
// 바르게 쓴 말도 있어요: "1882년이 아니라 1884년이고, 온건 개화파가 아니라 급진 개화파", "물체가 잠깐 멈춰요", "부호가 양, 음, 양", "잘못 계산했을 때", let me know, wait for
const TALK = /아니라[^.,\n]{0,12}아니라|(?:^|[\s(,.])(?:아니,|아니다,|(?:잠깐|잠시)만?(?:요|[,.!…])|(?:흠|아차|어라)(?![가-힣]))|(?:^|[.!?\n]\s*)음[,.…]|다시 (?:계산|풀어|풀|구하|구해|세어|세|생각|검토)(?:하면|해 ?보면|해 ?보니|보면|보니|면|해야|하자)|(?:계산|풀이)(?:이|가)? 틀렸(?!을|다면|던)|잘못 (?:(?:계산|생각|구|세|적|썼|봤)(?:했|었|았)(?!을|다면|던)|(?:계산|생각|구|세|적|썼|봤)(?:네|음|은 것))|착각했(?!을|다면|던)|정정(?:하면|합니다|해요)|재계산|재검토|(?:맞나|인가|일까|아닌가|되나|맞을까)\?(?!["'”’])|이상하(?:다|네|므로)|\b[Hh]mm\b|\b[Ww]ait[,.!…]|(?:^|[.!?\n]\s*)(?:Actually,|Let me (?:re|check|think|see|try|verify|calc))/;
export const talky = t => TALK.test(String(t ?? ''));
const sentences = t => String(t).split(/(?<=[.!?。])\s+|\n+/).map(s => s.trim()).filter(Boolean);
// 숫자만으로 된 식의 값. 읽을 수 없으면 NaN
function calc(src) {
  const s = src.replace(/\s+/g, ' ').trim().replace(/[−–]/g, '-').replace(/[×·*]/g, '*').replace(/÷/g, '/'); let i = 0;
  if (!s || /\d \d/.test(s)) return NaN;
  const t = s.replace(/ /g, ''), num = () => { const m = /^\d+(?:\.\d+)?/.exec(t.slice(i)); if (!m) return NaN; i += m[0].length; return +m[0]; };
  const atom = () => { if (t[i] === '-') { i++; return -pow(); } if (t[i] === '+') { i++; return pow(); } if (t[i] === '(') { i++; const v = sum(); if (t[i++] !== ')') return NaN; return v; } return num(); };
  const pow = () => { const neg = t[i] === '-', a = atom(); if (t[i] !== '^') return a; i++; const b = pow(); return neg ? -((-a) ** b) : a ** b; };
  const mul = () => { let a = pow(); for (;;) { if (t[i] === '*') { i++; a *= pow(); } else if (t[i] === '/') { i++; a /= pow(); } else if (t[i] === '(') a *= pow(); else return a; } };
  const sum = () => { let a = mul(); for (;;) { if (t[i] === '+') { i++; a += mul(); } else if (t[i] === '-') { i++; a -= mul(); } else return a; } };
  const v = sum(); return i === t.length ? v : NaN;
}
// 풀이에 적힌 숫자 계산이 맞는지. "2×3+1=8"처럼 확실히 틀린 것만 잡아요. 글자나 근호가 붙은 식, "5×4/2×1"처럼 두 가지로 읽히는 식은 건너뛰어요
export function sumsOk(text) {
  const s = String(text ?? '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/^\s*(?:\d\)|\(\d\))\s+/gm, ''); if (/나머지|몫/.test(s)) return true;
  for (const m of s.matchAll(/(?:[-−–\d+×·*/÷^()= ]|\.(?=\d))*=(?:[-−–\d+×·*/÷^()= ]|\.(?=\d))*/g)) {
    const pre = s.slice(0, m.index).trimEnd().at(-1) ?? '', post = s.slice(m.index + m[0].length).at(0) ?? '', seg = m[0].replace(/[. ]+$/, '').split('=');
    const joined = c => /[A-Za-zα-ωΑ-ΩπΣ∫√^_|°²³!:%\]'₀-₉⁰-⁹∞…⋯]/.test(c), v = seg.map((x, i) => ((!i && (joined(pre) || /^[ ]*[+×·*/÷^)]/.test(x) || (/[가-힣)]/.test(pre) && /^[ ]*[-−–]/.test(x)))) || (i === seg.length - 1 && joined(post)) || /[/÷]\s*[\d.]+\s*[×·*]/.test(x) ? NaN : calc(x)));
    for (let i = 1; i < seg.length; i++) {
      const a = v[i - 1], b = v[i]; if (!Number.isFinite(a) || !Number.isFinite(b) || !/\d\s*[-−–+×·*/÷^(]/.test(seg[i - 1] + ' ' + seg[i])) continue;
      if (Math.abs(a - b) > (/\./.test(seg[i - 1] + seg[i]) ? 0.02 * Math.max(1, Math.abs(a)) : 1e-6)) return false;
    }
  }
  return true;
}
// "f(3)=2"처럼 적힌 값들. 만든 풀이와 검산의 풀이에서 같은 것이 다르면 어느 하나는 틀렸어요
const valuesOf = t => new Map([...String(t ?? '').matchAll(/([A-Za-z]'{0,2}\(\s*-?[\d./]+\s*\))((?:\s*=\s*[-−\d.+×·*/÷^() ]+)+)(?!\s*[\dA-Za-zα-ωπ√^!²³/×·*+=])/g)].map(m => [bare(m[1]), toNum(m[2].split('=').at(-1).trim().replace(/[.\s]+$/, ''))]).filter(([, v]) => Number.isFinite(v)));
export const clash = (a, b) => { const A = valuesOf(a), B = valuesOf(b); return [...A].some(([k, v]) => B.has(k) && Math.abs(B.get(k) - v) > 1e-6); };
const grams = t => { const s = bare(t), g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };
// 짧은 쪽의 글자가 긴 쪽에 거의 다 들어 있으면 같은 말이에요
export const alike = (a, b) => { const A = grams(a), B = grams(b), [s, l] = A.size < B.size ? [A, B] : [B, A]; return s.size > 0 && [...s].filter(x => l.has(x)).length / s.size >= 0.6; };
export const FORMULA = /[=<>≤≥→⇒]|\d\s*[+×÷*/^-]\s*\d/;
// 검산이 남긴 풀이를 학생에게 보여 줘도 되는지. 보기 번호를 말하거나 너무 짧으면 안 써요
const usable = (w, math) => w.length >= 8 && !/[①-⑤]|(?:^|\s)\d\)|\d\s*번|보기|선택지|맞는 것|둘 다/.test(w) && (!math || FORMULA.test(w));
// 풀이 후보 가운데 흠(혼잣말·틀린 계산·검산과 다른 값)이 없는 첫 번째. 모두 흠이 있으면 그 문장만 빼요
export function bestExplain(list, checked = '', math = false) {
  const w = String(checked ?? '').trim(), all = [...list.filter(Boolean), ...(usable(w, math) ? [w] : [])], ok = t => !talky(t) && sumsOk(t);
  const good = all.find(t => ok(t) && !(t !== w && ok(w) && clash(t, w))); if (good) return good;
  const s = sentences(all[0] || ''), last = s.findLastIndex(x => !ok(x)), after = s.slice(last + 1).join(' '), before = s.filter(ok).join(' ');
  return after.length >= 15 ? after : before.length >= 8 ? before : '';
}
// 글로 된 연습 문제("문제 → --- → 풀이 → 정답: ③")의 풀이를 같은 방법으로 봐요
export function mendSolution(text, checked, math) {
  const at = text.lastIndexOf('\n---\n'); if (at < 0) return text;
  const sol = text.slice(at + 5), m = [...sol.matchAll(/^[ \t*]*정답[^\n]*/gm)].at(-1); if (!m) return text;
  const body = sol.slice(0, m.index).trim(), label = /^풀이\s*[:：]\s*/.exec(body)?.[0] || '', src = body.slice(label.length), best = src ? bestExplain([src], checked, math) : '';
  return best === src ? text : `${text.slice(0, at)}\n---\n${best ? label + best + '\n' : ''}${sol.slice(m.index)}`;
}

// ───────── 5) 정답 자리 ─────────
// 같은 문항이면 늘 같은 자리가 나오게 글자로 씨앗을 정해요
const seedOf = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h; };
const rand = seed => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// 순서에 뜻이 있는 보기(크기 순 숫자, ㄱ·ㄴ 조합, 모두/없다, 순서 배열)와 번호로 보기를 가리키는 글은 그대로 둬요
export function movable(x) {
  const c = x.choices || []; if (c.length !== 5) return false;
  if (/[①-⑤]|[1-5]\s*번(?!째)|(?:보기|선택지)\s*\(?[1-5](?!\d)|(?<!\d)[1-5]\)\s*(?:은|는|이|가|을|를|의|도|처럼)(?![가-힣])|(?:첫|두|세|네|다섯) ?번째 (?:보기|선택지)|마지막 (?:보기|선택지)/.test(`${x.q}\n${x.explain || ''}\n${c.join('\n')}`)) return false;
  if (c.filter(v => Number.isFinite(toNum(v)) || /^[-−(√]?\s*[\dπ√]/.test(v)).length >= 3) return false;
  return !c.some(v => /(?:^|[\s,·])[ㄱ-ㅎ](?=$|[\s,·])|[ⓐ-ⓩ㉠-㉭]/.test(v) || /모두|전부|^위의? |^(?:정답|해당)|^[([]?[A-E가-마][)\]]?\s*[-–→]/.test(v) || (v.length <= 14 && /없(?:다|음|습니다|어요)/.test(v)));
}
export function spread(list, seed = seedOf(list.map(x => x.q).join('|'))) {
  const used = [0, 0, 0, 0, 0], next = rand(seed), free = list.map(movable);
  list.forEach((x, i) => { if (!free[i]) used[x.answer - 1]++; });
  return list.map((x, i) => {
    if (!free[i]) return x;
    const low = Math.min(...used), at = used.flatMap((n, k) => (n === low ? [k] : [])), to = at[Math.floor(next() * at.length)], c = [...x.choices];
    used[to]++; [c[to], c[x.answer - 1]] = [c[x.answer - 1], c[to]];
    return { ...x, choices: c, answer: to + 1 };
  });
}
