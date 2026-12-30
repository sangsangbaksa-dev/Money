// AI가 준 답을 다듬는 도구 (api/ai.js가 씀). 파일 이름이 _ 로 시작해서 Vercel이 따로 서버 함수로 만들지 않아요.
// 1) LaTeX → 보통 글자  2) 깨지거나 잘린 JSON 읽기  3) 끝난 이유 읽기  4) 잘린 글 다듬기  5) 풀이와 정답이 맞는지 보기

// ───────── 1) 수식을 보통 글자로 ─────────
const SYM = {
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', ast: '*', star: '*', bullet: '·', le: '≤', leq: '≤', leqq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqq: '≥', geqslant: '≥', ne: '≠', neq: '≠', lt: '<', gt: '>', ll: '≪', gg: '≫',
  approx: '≈', fallingdotseq: '≒', equiv: '≡', sim: '~', simeq: '≃', cong: '≅', propto: '∝', infty: '∞', partial: '∂', nabla: '∇', int: '∫', iint: '∬', oint: '∮', sum: 'Σ', prod: 'Π', to: '→', rightarrow: '→', longrightarrow: '→', leftarrow: '←', leftrightarrow: '↔', mapsto: '↦',
  Rightarrow: '⇒', implies: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', iff: '⇔', therefore: '∴', because: '∵', in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨', mid: '|', vert: '|', Vert: '‖',
  angle: '∠', triangle: '△', perp: '⊥', parallel: '∥', circ: '∘', degree: '°', prime: "'", ldots: '…', dots: '…', cdots: '⋯', vdots: '⋮', quad: ' ', qquad: ' ', square: '□', blacksquare: '', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', langle: '⟨', rangle: '⟩',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};
const FN = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'log', 'ln', 'lim', 'max', 'min', 'exp', 'gcd', 'arcsin', 'arccos', 'arctan']);
const BOX = new Set(['text', 'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathbb', 'mathcal', 'textbf', 'textit', 'textrm', 'operatorname', 'boldsymbol', 'mbox', 'boxed', 'underline', 'overline', 'widehat', 'widetilde', 'dot', 'tilde', 'underbrace', 'overbrace']);
const DROP = new Set(['left', 'right', 'big', 'Big', 'bigl', 'bigr', 'Bigl', 'Bigr', 'bigg', 'Bigg', 'displaystyle', 'textstyle', 'limits', 'nolimits', 'rm', 'bf', 'it', 'hline', 'nonumber']);
const ROOT = { 2: '', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', n: 'ⁿ' };

// i 자리의 {…} 안쪽과 그 다음 자리. {가 없으면 글자 하나(또는 \명령 하나). 닫는 괄호가 잘려 나갔으면 끝까지
function group(s, i) {
  while (s[i] === ' ') i++;
  if (s[i] !== '{') { const m = /^(?:\\[A-Za-z]+|[\s\S])/.exec(s.slice(i)); return m ? [m[0], i + m[0].length] : ['', i]; }
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === '\\') k++;
    else if (s[k] === '{') d++;
    else if (s[k] === '}' && !--d) return [s.slice(i + 1, k), k + 1];
  }
  return [s.slice(i + 1), s.length];
}
const whole = t => { // (…) 하나로 온통 감싸였는지
  if (t[0] !== '(' || t.at(-1) !== ')') return false;
  let d = 0; for (let i = 0; i < t.length; i++) { if (t[i] === '(') d++; else if (t[i] === ')' && !--d) return i === t.length - 1; } return false;
};
const par = (t, re) => (re.test(t) || whole(t) ? t : `(${t})`);
const TOP = /^-?[\dA-Za-z.π√α-ω]+$/, UNDER = /^(?:\d+(?:\.\d+)?|[A-Za-zπα-ω]|√\d+)$/, UP = /^(?:\d+|[A-Za-z가-힣α-ω°'])$/, IN = /^(?:\d+|[A-Za-zα-ω])$/;
const glue = c => !!c && /[\dA-Za-z)π√α-ω]/.test(c);

// math: $…$ 안쪽이면 true. 그 안에서만 { } 를 묶음 괄호로 봐요(밖의 A={1, 2}는 집합이라 그대로)
function tex(s, math) {
  let out = '';
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '\\') {
      const name = /^\\([A-Za-z]+)/.exec(s.slice(i, i + 30))?.[1];
      if (!name) { // \\ 줄바꿈, \, \; 띄어쓰기, \{ \% 는 그 글자
        const n = s[i + 1] ?? ''; i += 2;
        out += n === '\\' ? '\n' : n && ',;: '.includes(n) ? ' ' : n && '!()[]'.includes(n) ? '' : n; continue;
      }
      i += name.length + 1;
      if (/^[dtc]?frac$/.test(name)) {
        const [a, p] = group(s, i), [b, q] = group(s, p), t = par(tex(a, true).trim(), TOP) + '/' + par(tex(b, true).trim(), UNDER);
        const next = s[q] === '\\' && !/^\\(?:times|cdot|div|pm|mp|le|ge|ne|lt|gt|right|quad|,|;|\)|\]|\\)/.test(s.slice(q)) ? 'x' : s[q];
        out += glue(out.at(-1)) || glue(next) || next === '^' || next === '(' ? `(${t})` : t; i = q; continue;
      }
      if (name === 'sqrt') {
        const m = /^\s*\[([^\]]*)\]/.exec(s.slice(i)), k = m ? m[1].trim() : '2'; if (m) i += m[0].length;
        const [a, p] = group(s, i); out += (ROOT[k] ?? `(${k}제곱근)`) + '√' + par(tex(a, true).trim(), IN); i = p; continue;
      }
      if (/^[dt]?binom$/.test(name)) { const [a, p] = group(s, i), [b, q] = group(s, p), A = tex(a, true).trim(), B = tex(b, true).trim(); out += IN.test(A) && IN.test(B) ? `${A}C${B}` : `C(${A}, ${B})`; i = q; continue; }
      if (name === 'vec' || name === 'overrightarrow') { const [a, p] = group(s, i); out += (/벡터\s*$/.test(out) ? '' : '벡터 ') + tex(a, true).trim(); i = p; continue; }
      if (name === 'bar' || name === 'hat') { const [a, p] = group(s, i), t = tex(a, true).trim(); out += [...t].length === 1 ? t + (name === 'bar' ? '\u0304' : '\u0302') : t; i = p; continue; }
      if (BOX.has(name)) { const [a, p] = group(s, i); out += tex(a, true); i = p; continue; }
      if (name === 'begin' || name === 'end') { const [a, p] = group(s, i); i = p; if (name === 'begin' && /^(array|tabular)/.test(a)) i = group(s, i)[1]; if (name === 'begin' && a === 'cases') out += '{ '; continue; }
      if (DROP.has(name)) { if (/^(left|right)$/.test(name) && s[i] === '.') i++; continue; }
      if (FN.has(name)) { out += (/[A-Za-z]$/.test(out) ? ' ' : '') + name + (/[\sA-Z(^_]/.test(s[i] ?? ' ') ? '' : ' '); continue; }
      if (name === 'n') { out += '\n'; continue; } // "\n"을 글자로 두 번 쓴 경우
      if (/^[×·÷±≤≥≠<>≈≡→⇒⇔∈⊂∪∩]$/.test(SYM[name]) && s[i] === ' ' && /\S$/.test(out)) out += ' ';
      out += SYM[name] ?? name; continue;
    }
    if ((c === '^' || c === '_') && (s[i + 1] === '{' || s[i + 1] === '\\')) {
      const [g, p] = group(s, i + 1), t = tex(g, true).trim(); i = p;
      if (!t) continue;
      if (t === '∘' || t === '°') { out += '°'; continue; }
      out += /^'+$/.test(t) ? t : c + par(t, UP);
      if (/^(?:[\dA-Za-z]|\\(?!right|end)[A-Za-z])/.test(s.slice(i, i + 8))) out += ' '; // log_{2}8이 log_28로 붙지 않게
      continue;
    }
    if (c === '{' && s[i + 1] === '}') { i += 2; continue; }
    if (math && (c === '{' || c === '}')) { i++; continue; }
    if (math && c === '&') { out += ' '; i++; continue; }
    out += c; i++;
  }
  return out;
}
// $…$ 는 앞뒤가 붙어 있고 뒤에 숫자가 오지 않을 때만 수식으로 봐요("$5 and $10" 같은 값은 그대로)
const INLINE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?![\s$])([^$\n]{1,400}?)(?<!\s)\$(?!\d)/g;
export function plainMath(v) {
  const s = String(v ?? '').replace(/<u>(?:\s|&nbsp;)*<\/u>/g, '____').replace(/\\underline\s*\{(?:\s|~|\\[,;: ]|\\q?quad|\\[hv]space\*?\s*\{[^{}]*\}|\\h?phantom\s*\{[^{}]*\})*\}/g, '____').replace(/(?<![A-Za-z\d}])(?:\\?_){2,}/g, m => '_'.repeat(Math.max(4, m.replace(/\\/g, '').length))).replace(/\\[hv]space\*?\s*\{[^{}]*\}/g, ' '); // 빈칸(밑줄)은 지우지 않아요
  if (!/[\\$]|[\^_]\{/.test(s)) return s;
  let out = '', at = 0;
  for (const m of s.matchAll(INLINE)) { out += tex(s.slice(at, m.index), false) + tex(m[1] ?? m[2] ?? m[3] ?? m[4], true).trim(); at = m.index + m[0].length; }
  return (out + tex(s.slice(at), false)).replace(/\$(?!\s?\d)/g, '').replace(/_(\w) ?([CPH])_(\w)/g, '$1$2$3').replace(/(?<=\S) {2,}/g, ' ');
}
// 화면(rich)은 **굵게**만 알아요. 제목 기호(###)는 굵은 글씨로 바꿔요
export const plainText = v => plainMath(v).replace(/^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*$/gm, (m, t) => (t.includes('**') ? t : `**${t}**`));

// "2pi", "파이/3"처럼 글자로 쓴 원주율을 π로(계산 과목에만 써요). "파이 2개"나 영어 낱말 속 pi는 그대로 둬요
export const piSign = v => String(v ?? '').replace(/(?<![A-Za-z])pi(?![A-Za-z])/g, 'π').replace(/(?<=[\d=/+\-×·*√<>≤≥][ ]?|원주율[ ]?)파이(?![가-힣]*(?:썬|프))|(?<![가-힣])파이(?=[ ]?[/×·*+\-=<>≤≥^)]| ?라디안)/g, 'π');

// ───────── 2) JSON 읽기 ─────────
// "\frac"을 한 번만 적으면 JSON이 \f(쪽 넘김)로 읽어요. 수식 이름이 이어질 때만 되돌려요
const back = s => s.replace(/\f(?=rac|orall)/g, '\\f').replace(/\t(?=imes|heta|ext|riangle|herefore|an[^a-z]|o[^a-z])/g, '\\t').replace(/\x08(?=eta|ar\W|inom|oxed|egin|ecause)/g, '\\b').replace(/\r(?=ight|ho\W)/g, '\\r').replace(/\n(?=eq\W|otin\W|abla\W)/g, '\\n');
export const deep = (v, f, d = 0) => (typeof v === 'string' ? f(v) : d > 6 || !v || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(x => deep(x, f, d + 1)) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, f, d + 1)])));
// 잘린 JSON에서 끝까지 적힌 항목만 살려요({"cards":[{…},{…},{"fro → 앞 두 장)
function salvage(t) {
  const st = []; let str = false, end = -1, tail = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === '{' || c === '[') st.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') { st.pop(); if (c === '}' && st.at(-1) === ']') { end = i + 1; tail = [...st].reverse().join(''); } }
  }
  return end > 0 ? t.slice(0, end) + tail : '';
}
export function readJson(text, cut = false) {
  const t = String(text).trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  const esc = s => s.replace(/\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})|\\/g, m => (m.length > 1 ? m : '\\\\')); // \sqrt처럼 JSON에 없는 \ 를 고쳐요
  for (const f of [() => t, () => esc(t), ...(cut ? [() => salvage(t), () => salvage(esc(t))] : [])]) {
    try { const o = JSON.parse(f()); if (o && typeof o === 'object') return deep(o, s => plainMath(back(s))); } catch {}
  }
  return null;
}

// ───────── 3) 끝난 이유 ─────────
// Responses API의 최종 메시지만 읽습니다. 거절·필터링·미완성 출력은 서로 다르게 처리합니다.
export function readAnswer(data) {
  const reason = data?.incomplete_details?.reason;
  const parts = Array.isArray(data?.output)
    ? data.output.flatMap(m => m?.type === 'message' && m.role === 'assistant' && Array.isArray(m.content) ? m.content : [])
    : [];
  if (reason === 'content_filter' || parts.some(p => p?.type === 'refusal')) return { text: '', end: 'blocked' };
  const cut = data?.status === 'incomplete' && reason === 'max_output_tokens';
  if (!cut && data?.status !== 'completed') return { text: '', end: 'empty' };
  const text = parts.filter(p => p?.type === 'output_text' && typeof p.text === 'string').map(p => p.text).join('').trim();
  return { text, end: cut ? 'cut' : text ? 'ok' : 'empty' };
}

// ───────── 4) 잘린 글 다듬기 ─────────
export const CUT_NOTE = '(답변이 길어 여기까지만 표시합니다.)';
// 마지막으로 끝난 문장이나 줄까지만 남겨요. "1. " 같은 번호와 "3." 뒤에서 끊긴 소수는 문장 끝으로 보지 않아요
export function wholeSentences(text, max = Infinity) {
  let s = text.slice(0, max), at = -1;
  for (const m of s.matchAll(/([^\n]?)[.!?。…]["'”’)\]]*(?:\*\*)?(?=\s|$)|\n/g)) {
    if (m[0] === '\n') { at = m.index; continue; }
    const end = m.index + m[0].length;
    if (/\d/.test(m[1]) && (end === s.length || /(?:^|\n)[\s*]*\d{1,2}$/.test(s.slice(0, m.index + 1)))) continue;
    at = end;
  }
  s = at > s.length * 0.3 ? s.slice(0, at) : s.replace(/\s+\S*$/, '') + '…';
  // 제목이나 구분 줄만 남은 끝줄은 빼고, 짝이 안 맞는 ** 도 지워요
  for (let p = ''; p !== s;) { p = s; s = s.trimEnd().replace(/\n\s*(?:\*\*[^*\n]+\*\*\s*[:：]?|-{2,}|={2,}|\*\*)\s*$/, ''); }
  if ((s.match(/\*\*/g) || []).length % 2) { const i = s.lastIndexOf('**'); s = s.slice(0, i) + s.slice(i + 2); }
  return s.trimEnd();
}
export function trimText(text, max, cut) {
  if (!cut && text.length <= max) return { text, cut: false };
  return { text: `${wholeSentences(text, max)}\n\n${CUT_NOTE}`, cut: true };
}

// ───────── 5) 풀이와 정답이 맞는지 ─────────
const CIR = '①②③④⑤';
export const tidy = v => plainMath(v).replace(/[*`\s]/g, '').replace(/(?<![A-Za-z])pi(?![A-Za-z])|(?<![가-힣])파이(?![가-힣])/g, 'π').replace(/[−–—]/g, '-').replace(/^(?:[A-Za-z]|답|정답)[=:：]/, '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/(?:입니다|이에요|예요|이다)?[.。]?$/, '');
export const toNum = v => {
  const t = tidy(v).replace(/(?:cm|mm|km|kg|개|명|점|원|번|도|°|%|가지|m|g)$/, ''), f = /^(-?)\(?(-?\d+(?:\.\d+)?)\)?\/\(?(-?\d+(?:\.\d+)?)\)?$/.exec(t);
  if (f) return +f[3] ? (f[1] ? -1 : 1) * f[2] / f[3] : NaN;
  return /^-?\d+(?:\.\d+)?$/.test(t) ? +t : NaN;
};
const unitOf = t => /\d(cm|mm|km|kg|m|g|%)$/.exec(t)?.[1] || ''; // 5 g과 5 kg은 다른 값이에요
export const sameValue = (a, b) => { const x = tidy(a), y = tidy(b); if (!x || !y) return false; if (x === y) return true; const u = unitOf(x), w = unitOf(y); if (u && w && u !== w) return false; const m = toNum(a), n = toNum(b); return Number.isFinite(m) && Number.isFinite(n) && Math.abs(m - n) < 1e-6; };
// 풀이에서 나온 값과 고른 보기가 같은지. ok · other(다른 보기와 같음) · dup(같은 값의 보기가 둘) · none(보기에 없는 값) · ''(알 수 없음)
export function pickCheck(value, choices, n) {
  if (!tidy(value) || choices?.length !== 5) return { why: '' };
  const hit = choices.map((c, i) => (sameValue(value, c) ? i + 1 : 0)).filter(Boolean);
  if (hit.length > 1) return { why: 'dup' };
  if (hit[0] === n) return { why: 'ok' };
  if (hit.length) return { why: 'other', at: hit[0] };
  return { why: [value, ...choices].every(v => Number.isFinite(toNum(v))) ? 'none' : '' };
}
const rowOf = (s, name) => { const m = [...s.matchAll(new RegExp(String.raw`^[ \t*]*${name}[ \t*]*[:：][ \t*]*(.+)$`, 'gm'))].at(-1); return m ? m[1].replace(/\*+\s*$/, '').trim() : ''; };
const choicesOf = s => { const m = [...s.matchAll(/①([^①-⑤]*)②([^①-⑤]*)③([^①-⑤]*)④([^①-⑤]*)⑤([^\n①-⑤]*)/g)].at(-1); return m ? m.slice(1).map(x => x.trim()) : null; };
// 줄 맨 앞의 마지막 "정답": { n: 보기 번호 } 또는 { v: 숫자 }
const ANSWER = /^([ \t>*-]*(?:최종[ \t]*)?정답[ \t*]*(?:은|는|[:：])?[ \t*]*)([①-⑤]|\(?[1-5]\)?[ \t]*번|\([1-5]\)|[-−]?\d[\d,]*(?:\.\d+)?(?:[ \t]*\/[ \t]*\d+)?)/gm;
function answerOf(s) {
  const m = [...s.matchAll(ANSWER)].at(-1); if (!m) return null;
  const c = CIR.indexOf(m[2]); if (c >= 0) return { n: c + 1 };
  return /번$|^\(/.test(m[2]) ? { n: +m[2].match(/[1-5]/)[0] } : { v: m[2].replace(/,/g, '') };
}
// "정답: 3"이 3번 보기인지 값 3인지 가려요. 풀이에서 나온 값(v)이 있으면 그것과 맞는 쪽, 없으면 보기에 그 값이 있는지로 봐요
function pickNo(a, list, v) {
  if (!a?.v || !list) return a;
  const at = w => list.findIndex(c => sameValue(w, c)) + 1, no = /^[1-5]$/.test(a.v) ? +a.v : 0, byVal = at(a.v), out = v ? at(v) : 0;
  if (out && (out === no || out === byVal)) return { n: out };
  if (v && out) return a; // 번호로 봐도 값으로 봐도 풀이와 다름
  return no && !byVal ? { n: no } : byVal && (!no || no === byVal) ? { n: byVal } : a;
}
// 정답 줄을 "정답: ③ (9/11)"처럼 번호와 값으로 보여 줘요. 긴 보기는 번호만
// plain: 숫자 값만 붙여요. 사진 풀이의 정답 줄은 앱(domain/photo.js)이 다시 읽는데 "③ (x<2 또는 x>3)"은 답이 둘인 줄 알고 비워요
function showNo(s, n, list, plain = false) {
  const m = [...s.matchAll(ANSWER)].at(-1); if (!m || !n) return s;
  const at = m.index + m[1].length, rest = s.slice(at + m[2].length), c = (list?.[n - 1] || '').replace(/[.,;]$/, ''), row = rest.split('\n')[0];
  return s.slice(0, at) + CIR[n - 1] + (c && c.length <= 20 && (!plain || /^-?\d+(?:\.\d+)?(?:\/\d+)?$/.test(c)) && !/^[ \t]*[(（]/.test(row) && !row.includes(c) ? ` (${c})` : '') + rest;
}
export const NOTE = {
  other: '확인 필요: 풀이에서 나온 값과 고른 정답이 서로 다릅니다. 직접 계산해서 확인해 주세요.',
  none: '확인 필요: 풀이에서 나온 값이 보기에 없습니다. 계산이 틀렸을 수 있으니 직접 확인해 주세요.',
  practice: '확인 필요: 이 문제의 풀이와 정답이 서로 다릅니다. 직접 풀어 본 뒤 비교해 주세요.',
  unsure: '확인 필요: 이 문제는 정답을 검산하지 못했습니다. 직접 풀어 본 뒤 비교해 주세요.',
};
// "지수함수의 새로운 문제를 만들어요." 같은 머리말과 "[연습 문제]" 같은 제목 줄
const LEAD = /^[ \t*#>]*[^\n.?!]{0,80}(?:문제|문항)(?:를|을)?[^\n.?!]{0,30}(?:만들(?:어요|었어요|게요|겠습니다|어 ?(?:보았|봤|볼|드)[^\n.?!]{0,8})|드릴게요|드려요|준비했어요|낼게요|풀어 ?(?:봐요|보세요|볼게요))[.!:]*\**\s+(?=\S)|^[ \t*#>]*[[<【]?(?:새(?:로운)? ?|비슷한 ?|변형 ?|수능형 ?)?(?:연습 ?)?(?:문제|문항)(?: ?1)?[\]>】]?[ \t*]*(?:[:：][ \t*]*|\n\s*)(?=\S)/;
const dropLead = s => { let t = s.trim(); for (let i = 0; i < 2; i++) t = t.replace(LEAD, ''); return t; };
const drop = s => s.replace(/^[ \t*]*(?:검산[ \t*]*[:：].*|보기[ \t*]*[:：][^\n]*①.*)(?:\n|$)/gm, '').replace(/\n{3,}/g, '\n\n').trim();
// 문제 하나의 풀이(s)와 보기(list)를 봐요
function judge(s, list) {
  const v = rowOf(s, '검산'), a = pickNo(answerOf(s), list, v); if (!a || !v) return '';
  if (a.n || list) return pickCheck(v, list, a.n || 0).why;
  return Number.isFinite(toNum(v)) && Math.abs(toNum(v) - toNum(a.v)) > 1e-6 ? 'other' : '';
}
const BAD = new Set(['other', 'none', 'dup']);
// 새로 만든 문제: "문제 → --- → 풀이·검산·정답". 풀다가 문제를 바꾼다는 말이 있으면 앞에 보인 문제와 풀이가 서로 안 맞아요
const SWAP = /(문제|문항|보기|선택지)(을|를) (바꿔|바꾸겠|바꿉니다|고쳐|고치겠|고칩니다|수정|변경)/;
function practice(s) {
  const [q0, ...r] = s.split(/\n[ \t]*-{3,}[ \t]*(?:\n|$)/), q = dropLead(q0), sol = r.join('\n'), list = choicesOf(q), bad = !!sol && (SWAP.test(sol) || BAD.has(judge(sol, list)));
  const a = sol && list ? pickNo(answerOf(sol), list, rowOf(sol, '검산')) : null;
  return { text: sol ? `${q.trim()}\n---\n${bad ? NOTE.practice + '\n' : ''}${drop(a?.n ? showNo(sol, a.n, list) : sol)}` : q.trim(), bad, open: !sol, item: bad ? null : itemOf(q, sol, list) };
}
// 새로 만든 문제를 검산(_check.js)에 보낼 모양: { q, choices, answer } 또는 단답형 { q, value }. 보기나 정답을 읽을 수 없으면 null
function itemOf(s, sol, list) {
  const q = s.split(/^[ \t*#]*(?:\d\.[ \t*]*)?(?:확인 문항|비슷한 (?:연습 )?문제)[ \t*]*[:：]?[ \t*]*/m).at(-1).trim(), a = pickNo(answerOf(sol), list, rowOf(sol, '검산')), at = q.lastIndexOf('①'), explain = drop(sol);
  if (list) return a?.n && at > 0 ? { q: q.slice(0, at).trim(), choices: list.map(c => c.replace(/\*+/g, '').trim()), answer: a.n, explain } : null;
  return a?.v && at < 0 && q ? { q, choices: null, value: a.v, explain } : null;
}
export const PRAC = /\n[ \t*#]*(?:4\.[ \t*]*비슷한|비슷한 (?:연습 )?문제[ \t*]*[:：])/; // 오답 해설에서 연습 문제가 시작되는 곳
// 글로 받은 풀이를 확인하고, 확인용 줄(검산·보기)은 지워요. why가 있으면 한 번 더 풀거나 안내를 붙여요
export function checkSolve(kind, text, key = '') {
  if (kind === 'similar') { const p = practice(text); return { text: p.text, why: p.bad ? 'practice' : p.open ? 'open' : '', item: p.item }; }
  if (kind === 'photosolve') {
    const [head, ...r] = text.split(/\n[ \t]*={2,}[ \t]*(?:\n|$)/), rest = r.join('\n').trim();
    const list = choicesOf(rowOf(head, '보기')), a = pickNo(answerOf(head), list, rowOf(head, '검산')), j = judge(head, list), why = BAD.has(j) ? (j === 'none' ? 'none' : 'other') : '';
    const sim = rest ? practice(rest) : null;
    return { text: drop(list && a?.n ? showNo(head, a.n, list, true) : head) + (why ? `\n${NOTE[why]}` : '') + (sim && !sim.open ? `\n===\n${sim.text}` : ''), why, ans: a, item: sim && !sim.open ? sim.item : undefined };
  }
  // explain: 채점에 쓴 정답(key)과도 견줘요
  const i = text.search(/\n[ \t]*-{3,}[ \t]*(?:\n|$)/), head = i < 0 ? text : text.slice(0, i), tail = i < 0 ? '' : text.slice(i);
  const core = head.split(PRAC)[0]; // 연습 문제의 정답을 원래 문제의 정답으로 읽지 않게
  const list = choicesOf(rowOf(core, '보기')), j = judge(core, list), k = String(key).trim(); let a = pickNo(answerOf(core), list, rowOf(core, '검산'));
  if (a?.v && list) a = null; // 객관식인데 몇 번인지 알 수 없으면 견주지 않아요
  const off = a && /^\d{1,4}$/.test(k) && (a.n ? /^[1-5]$/.test(k) && a.n !== +k : toNum(a.v) !== +k && (+k > 5 || /^[1-5]$/.test(a.v))), why = off ? 'key' : BAD.has(j) ? (j === 'none' ? 'none' : 'other') : '';
  const show = a?.n ? CIR[a.n - 1] : a?.v, keyShow = a?.n ? CIR[+k - 1] : k;
  const note = why === 'key' ? `확인 필요: 이 풀이의 답(${show})이 채점에 쓴 정답(${keyShow})과 다릅니다. 정답표와 해설지를 먼저 확인해 주세요.` : NOTE[why];
  return { text: (note ? note + '\n\n' : '') + drop(head) + drop(tail).replace(/^-{3,}/, '\n---'), why, ans: a, item: PRAC.test(head) && tail ? practice(text.slice(head.search(PRAC))).item : undefined };
}
