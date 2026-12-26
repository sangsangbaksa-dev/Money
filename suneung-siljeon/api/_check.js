// 정답 검산 (퀴즈·재시험·비슷한 문제·확인 문항·연습 문제가 함께 씀)
// 앞에서 고른 정답은 알려 주지 않고 문제와 보기만 보내 처음부터 다시 풀게 한 뒤, 두 답을 서버가 견줘요
import { deep, pickCheck, readJson, sameValue, tidy } from './_answer.js';
import { clip, isMath, line } from './_kinds.js';

const STR = { type: 'STRING' }, INT = { type: 'INTEGER' }, BOOL = { type: 'BOOLEAN' }, list = items => ({ type: 'ARRAY', items });
const obj = (properties, required = Object.keys(properties)) => ({ type: 'OBJECT', properties, required });
const CHECK = obj({ items: list(obj({ n: INT, work: STR, value: STR, right: list(INT), fit: BOOL, leak: BOOL })), typos: list(obj({ wrong: STR, right: STR })) }, ['items']);

// 'n분의 m'처럼 말로 쓴 분수(가끔 '9지분의 4' 같은 오타도 나와요)를 m/n으로 통일해요
export const frac = t => clip(t, 1000).replace(/(\d+)\s*[가-힣]?분의\s*(\d+)/g, '$2/$1');
export const choice = c => line(frac(c).replace(/^\s*(?:[①-⑤]|\(?[1-5][).]\s)/, ''), 120);
export const bare = s => String(s).toLowerCase().replace(/[\s,'"‘’“”?()·]|\.(?!\d)/g, '');
// 풀이 도중에 문제를 바꾼 흔적. 앞에 적힌 문제와 풀이가 서로 안 맞아요
export const SWAP = /(문제|문항|보기|선택지|숫자|조건|상수|계수)(을|를) (다시 )?(바꿔|바꾸|바꿉|고쳐|고치|고칩|수정|변경|조정)|(문제|문항)로 (수정|변경|바꿔|바꾸|고쳐)|보기에 없|수정하거나|수정합니다|수정하겠|변경합니다|변경하겠|단순화하여/;
// 풀이에서 나온 값이 몇 번 보기인지. 0 보기에 없거나 같은 보기가 둘 · -1 글자만으로는 알 수 없음
export function placeOf(value, choices, n) {
  if (!tidy(value)) return 0;
  const c = pickCheck(value, choices, n), v = bare(choice(value));
  if (c.why) return c.why === 'ok' ? n : c.why === 'other' ? c.at : 0;
  const at = f => choices.map((x, i) => (f(bare(x)) ? i + 1 : 0)).filter(Boolean), same = at(x => x === v);
  if (same.length) return same.length === 1 ? same[0] : 0;
  const near = at(x => (x.length >= 4 && v.includes(x)) || (v.length >= 4 && x.includes(v))); // "전주 화약입니다"처럼 말이 덧붙은 값
  return near.length === 1 ? near[0] : -1;
}

// 해설에만 나온 낱말. 오타를 찾게 섞어서 보내되, 답을 짐작할 수 있는 말(문제나 보기에 나온 말)은 빼요
function wordsOf(qs) {
  const seen = qs.map(x => [x.q, ...(x.choices || [])].join(' ')).join(' ');
  return [...new Set(qs.map(x => x.explain || '').join(' ').match(/[가-힣]{2,}/g) || [])].filter(w => !seen.includes(w.slice(0, 2))).sort().slice(0, 80);
}
export function checkJob(meta, qs) {
  const math = isMath(meta.subject), words = math ? [] : wordsOf(qs), short = qs.some(x => !x.choices), unit = line(meta.unit, 40);
  return {
    parts: [{ text: `과목: ${line(meta.subject, 20) || '모름'}${unit ? `, 단원: ${unit}` : ''}
아래 문제 ${qs.length}개를 하나씩 처음부터 직접 풀어 주세요. 잘못 만든 문제가 섞여 있어요. 답이 보기에 없거나, 맞는 보기가 둘 이상이거나, 묻는 것과 보기가 어긋난 문제를 찾는 일이에요.

${qs.map((x, i) => `[${i + 1}] ${x.q}${x.choices ? '\n' + x.choices.map((c, k) => `${k + 1}) ${c}`).join('\n') : ''}`).join('\n\n')}

문제마다 아래 차례대로 써요.
- n: 문제 번호
- work: 짧은 풀이. ${math ? '보기를 보지 말고 끝까지 계산해서 식만 120자 안쪽으로 남겨요.' : '보기를 하나씩 맞는지 따지고 근거를 한두 마디로 남겨요. 계산이 있으면 보기를 보지 말고 끝까지 계산해요.'}
- value: 풀이에서 나온 답
- right: 맞는 보기의 번호를 모두. 없으면 빈 배열, 둘이 맞으면 둘 다 써요. 가장 가까운 것을 억지로 고르지 않아요.${short ? ' 보기가 없는 문제는 빈 배열로 두고 value에 답만 써요.' : ''}
- fit: 묻는 것과 보기의 종류가 맞고(지역을 물었는데 보기가 사건 이름이면 false), 답이 존재하며, 풀이에 자신이 있으면 true. 하나라도 아니면 false.
- leak: 알거나 풀지 않아도 문제 글에 적힌 말${qs.length > 1 ? '이나 다른 문제의 글' : ''}만 보고 답을 고를 수 있으면 true. 지문이나 자료를 읽고 찾는 문제는 false.
다 풀고 나서 typos에 글자가 빠져 없는 말이 된 낱말만 적어요(예: wrong "고등교", right "고등학교"). 뜻이 통하는 낱말은 적지 말고, 없으면 빈 배열로 둬요.${words.length ? `\n이 낱말들도 함께 봐요: ${words.join(', ')}` : ''}
JSON으로만 답하세요: {"items":[{"n":1,"work":"","value":"","right":[1],"fit":true,"leak":false}],"typos":[]}` }],
    sys: '한국 고등학교 시험 문항의 정답을 검산하는 선생님이에요. 시키는 JSON만 짧게 써요.',
    max: Math.min(3200, 500 + 420 * qs.length), json: true, schema: CHECK, think: math && !meta.quick ? 'medium' : 'low', // quick 풀이에 딸린 연습 문제는 빨리 확인하고, 어긋나면 그 문제만 빼요
  };
}

// 글자가 빠진 오타만 고쳐요("집소와" → "집강소와"). 다른 낱말로 바꾸면 사실이 달라질 수 있어서, 원래 글자가 차례대로 다 남고 한두 글자만 늘 때만 써요
function missing(wrong, right) {
  if (!/^[가-힣]{2,12}$/.test(wrong) || !/^[가-힣]{3,14}$/.test(right) || wrong[0] !== right[0] || right.length - wrong.length > 2 || wrong === '고려') return false;
  let i = 0, more = ''; for (const c of right) { if (c === wrong[i]) i++; else more += c; }
  return i === wrong.length && !!more && !/[않안못불비무]/.test(more);
}
function mender(typos, qs, meta) {
  const all = qs.map(x => [x.q, ...(x.choices || []), x.explain || ''].join('\n')).join('\n');
  const fix = (Array.isArray(typos) ? typos : []).slice(0, 10).map(x => [clip(x?.wrong, 20).trim(), clip(x?.right, 20).trim()]).filter(([w, r]) => missing(w, r) && all.split(w).length === 2);
  if (!fix.length || /국어|언어|문법/.test(String(meta.subject))) return x => x; // 국어는 일부러 틀리게 쓴 낱말을 묻기도 해요
  const one = s => fix.reduce((t, [w, r]) => t.replace(new RegExp(`(?<![가-힣])${w}`, 'g'), (m, at) => (t.startsWith(r, at) ? m : r)), s);
  return x => { const y = deep(x, one); return y?.choices && new Set(y.choices.map(bare)).size !== y.choices.length ? x : y; };
}
// 정답인 보기의 말이 문제 글에 그대로 나오고 다른 보기는 하나도 안 나오면, 풀지 않아도 답이 보여요
const tells = x => { const q = bare(x.q), c = (x.choices || []).map(bare), a = c[x.answer - 1] || ''; return a.length >= 2 && !/^[-\d./]+$/.test(a) && q.includes(a) && c.every(v => v === a || !v || !q.includes(v)); };

// 문항: { q, choices, answer(보기 번호) } 또는 { q, value(단답형 답) }, 있으면 explain
// 문항마다 ok 맞음 · leak 맞지만 답이 드러남 · bad 어긋남. 시간이 없거나 AI가 답하지 않아 검산을 못 했으면 null
export async function verify(meta, qs, call, left) {
  if (!qs.length) return { marks: [], mend: x => x };
  if (left() < 6000) return null;
  const a = await call(checkJob(meta, qs)), o = a?.text ? readJson(a.text, a.end === 'cut') : null, by = new Map();
  for (const x of Array.isArray(o?.items) ? o.items : []) {
    const n = Math.round(+x?.n), it = qs[n - 1]; if (!it || by.has(n)) continue;
    let ok;
    if (it.choices) {
      const right = [...new Set((Array.isArray(x?.right) ? x.right : []).map(v => Math.round(+v)))]; let at = right.length === 1 ? right[0] : 0;
      // 풀이의 값이 보기에 없는데 가까운 번호를 고른 것, 번호를 잘못 옮긴 것까지 가려요
      if (at) { const v = placeOf(frac(x?.value), it.choices, at); if (v >= 0 && tidy(x?.value)) at = v; }
      ok = at === it.answer;
    } else ok = sameValue(frac(x?.value), it.value);
    by.set(n, !ok || x?.fit === false ? 'bad' : x?.leak === true || tells(it) ? 'leak' : 'ok');
  }
  return by.size ? { marks: qs.map((_, i) => by.get(i + 1) || 'bad'), mend: mender(o.typos, qs, meta) } : null;
}

// 문항 묶음(퀴즈·재시험): 검산을 통과한 것만 남기고, min개보다 적으면 시간이 있을 때 한 번만 더 만들어요
// first 처음 받은 답 · clean(읽은 JSON) 쓸 수 있는 문항들 · again(만든 문제들) 다시 만들 요청 · call(요청) AI 한 번 더(못 부르면 null) · left() 남은 시간(밀리초)
export async function runSet({ meta, first, clean, again, min, max }, call, left) {
  const read = a => clean(a?.text ? readJson(a.text, a.end === 'cut') : null);
  // 답이 드러난 문항은 다른 문항이 넉넉할 때만 빼요
  const keep = (qs, v) => { const ok = qs.filter((_, i) => v.marks[i] === 'ok'); return (ok.length >= min ? ok : qs.filter((_, i) => v.marks[i] !== 'bad')).map(v.mend); };
  let made = read(first), v = await verify(meta, made, call, left), good = v ? keep(made, v) : [], skip = !v; // skip 검산을 못 함
  let log = `${skip ? '?' : good.length}/${made.length}`; // 배포 확인용: 남긴 문항/만든 문항
  if (!skip && good.length < min && left() > 12000) {
    const old = new Set(made.map(x => bare(x.q))), more = read(await call(again(made.map(x => x.q)))).filter(x => !old.has(bare(x.q)));
    v = await verify(meta, more, call, left); const ok = v ? keep(more, v) : null; log += `+${ok ? ok.length : '?'}/${more.length}`;
    if (ok) good = [...good, ...ok]; else if (!good.length && more.length) { made = more; skip = true; }
  }
  return { log, skip, list: (skip ? made : good).slice(0, max) };
}
