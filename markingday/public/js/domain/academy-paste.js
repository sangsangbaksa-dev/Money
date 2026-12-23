// 엑셀에서 붙여 넣은 학생 답 읽기 (화면 없음, 순수 함수)
// 한 줄 = 학생 한 명: "이름 ⇥ 13245" 또는 "이름 ⇥ 1 ⇥ 3 ⇥ 2 …" (탭이나 쉼표). 빈 칸·0·-는 안 칠한 문항.
// "이름, 1번, 2번 …" 같은 머리글 줄(맨 위 다섯 줄 안)이 있으면 그 칸 위치대로 읽어요(마킹데이 성적 CSV도 그대로 돼요).
import { ansStr, fullAns, parseAns } from './academy.js';

const HEAD = /^(이름|성명|성 명|성함|학생|학생 ?이름|학생명|name)$/i;
const SKIP = /^(정답|정답률.*|평균|합계)$/; // 엑셀 표 아래쪽 요약 줄
// 전각 숫자(１２３)·전각 빼기(－)·①～⑨는 보통 숫자로 바꿔 읽어요(한글·일본어 자판, 한글 문서 정답표)
const fold = s => String(s || '').replace(/[０-９－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[①-⑨]/g, c => String(c.charCodeAt(0) - 0x245f));
const key = s => fold(s).replace(/\s+/g, '').toLowerCase(); // 명단 탭처럼 띄어쓰기·영문 대소문자는 안 가려요
const unq = s => s.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/""/g, '"').trim();
// 쉼표 줄은 CSV처럼 따옴표 안 쉼표("중2, 3반")를 칸 나눔으로 보지 않아요
const csv = l => { const out = []; let c = '', q = false;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (q) { if (ch === '"' && l[i + 1] === '"') { c += '""'; i++; } else { if (ch === '"') q = false; c += ch; } }
    else if (ch === '"' && !c.trim()) { q = true; c += ch; }
    else if (ch === ',' || ch === '，') { out.push(c); c = ''; } else c += ch;
  }
  out.push(c); return q ? l.split(/[,，]/) : out; }; // 따옴표가 안 닫혔으면 예전처럼 쉼표마다 나눠요
// 탭·쉼표가 없으면("김민준 13245", "김민준 1 3 2 4 5") 숫자가 아닌 글자가 든 마지막 낱말까지를 이름으로 봐요("김민준2 13245"도 이름은 김민준2)
// 정규식으로 하면 띄어쓰기가 아주 많은 줄에서 오래 걸려서 한 글자씩 봐요
const sp = l => { const t = l.trim(); let j = t.length - 1; while (j >= 0 && /[\d\s-]/.test(t[j])) j--;
  let e = j + 1; while (j >= 0 && e < t.length && !/\s/.test(t[e])) e++;
  return j >= 0 && e < t.length ? [t.slice(0, e), t.slice(e).trimStart()] : [l]; };
const cut = l => (/[\t,，]/.test(l) ? (l.includes('\t') ? l.split('\t') : csv(l)) : sp(l)).map(unq);
// 엑셀 셀 안 줄바꿈(Alt+Enter)은 따옴표로 묶여 여러 줄로 와요. 칸 앞에서 열린 따옴표가 10줄 안에서 닫히면 한 줄로 이어요
const odd = l => (l.split('"').length - 1) % 2 === 1;
const joinCells = ls => { const out = [];
  for (let i = 0; i < ls.length; i++) {
    let l = ls[i];
    if (odd(l) && /(^|[\t,，])\s*"/.test(l)) for (let j = i + 1; j < ls.length && j <= i + 10; j++) {
      if (odd(ls[j])) { if (/"\s*($|[\t,，])/.test(ls[j])) { l = ls.slice(i, j + 1).join(' '); i = j; } break; }
    }
    out.push(l);
  }
  return out; };
const isName = c => /[가-힣a-zA-Z]/.test(c);

// 답 칸들 → 답 배열. 답이 한 칸에 이어져 있으면("13245") 그 칸을 읽고, 칸마다 한 글자면 한 칸 = 한 문항(빈 칸은 0).
// 답 앞의 학년·반·점수 같은 여러 글자 칸은 건너뛰어요. 그래도 애매하면(중간에 "3,4" 같은 칸) 답을 밀려 읽지 않게 비워 둬요
export function cellsToAns(cs, n, k = 5) {
  const filled = cs.filter(c => c !== ''), one = c => c.length <= 1;
  if (!filled.length) return [];
  if (filled.length === 1) return parseAns(filled[0], n, k);
  let s = 0; while (s < cs.length && cs[s] !== '' && !one(cs[s])) s++;
  // 답 칸 뒤의 점수·등수 같은 여러 글자 칸("85")은 한 글자 칸이 문항 수만큼 있을 때만 떼어 내요
  let t = cs.length; while (t > s && cs[t - 1] === '') t--;
  while (t > s && !one(cs[t - 1])) t--;
  const rest = cs.slice(s, t - s >= n ? t : cs.length);
  if (rest.some(c => c !== '') && rest.every(one)) {
    let end = rest.length, b = 0; while (end && rest[end - 1] === '') end--; // 줄 끝 빈 칸은 문항이 아니에요
    while (end - b > n && rest[b] === '') b++; // 칸이 문항 수보다 많으면 앞쪽 빈 칸(빈 학년·틀린 문항 칸)은 문항이 아니에요
    return rest.slice(b, b + Math.min(end - b, n)).map(c => parseAns(c || '0', 1, k)[0] ?? 0);
  }
  const long = filled.filter(c => /^[\d\s-]{2,}$/.test(c));
  return long.length === 1 && long[0] === filled.at(-1) ? parseAns(long[0], n, k) : [];
}

// txt와 명단(roster: [{id, name}])을 받아 누구에게 어떤 답을 넣을지 정해요
export function parsePasted(txt, roster, n, k = 5) {
  const count = Object.create(null), byKey = Object.create(null); // "constructor" 같은 이름이 명단에 있는 것처럼 보이지 않게
  for (const s of roster || []) { const q = key(s.name); count[q] = (count[q] || 0) + 1; byKey[q] = s; }
  const lines = joinCells(fold(txt).split(/\r?\n/)).map(l => l.trimEnd()).filter(l => l.trim()).map(cut);
  let nameCol = -1, qCols = null;
  // 머리글은 첫 줄이 아니어도 돼요(맨 위에 "1학기 중간고사" 같은 제목 줄). 그 위 줄은 머리글 없이 읽어요
  // 명단에 있는 이름이 든 줄은 학생 줄이에요(이름이 "이름"인 학생, "구분: 학생" 같은 칸이 있는 줄)
  const hi = lines.slice(0, 5).findIndex(cs => cs.some(c => HEAD.test(c)) && !cs.some(c => count[key(c)]));
  const head = hi >= 0 ? lines.splice(hi, 1)[0] : null, before = hi > 0 ? lines.splice(0, hi) : [];
  if (head) {
    nameCol = head.findIndex(c => HEAD.test(c));
    const qs = head.map((c, i) => [c.match(/^(\d{1,3})\s*번?$/), i]).filter(([m]) => m && +m[1] >= 1 && +m[1] <= n);
    if (qs.length) { qCols = []; for (const [m, i] of qs) qCols[+m[1] - 1] = i; }
  }
  const rows = new Map(), unknown = [], dup = [], twice = [], noAns = [];
  const add = (list, v) => { if (!list.includes(v)) list.push(v); };
  // hd: 머리글 아래 줄인지. 머리글 위 줄(제목 등)은 명단에 있는 이름일 때만 읽고, 없는 이름이라고 알리지 않아요
  const take = (cs, hd) => {
    const ni = hd && nameCol >= 0 ? nameCol : cs.findIndex(isName);
    const name = ni >= 0 ? (cs[ni] || '').replace(/\s+/g, ' ').trim() : '';
    if (!name || SKIP.test(key(name))) return;
    const ans = hd && qCols ? Array.from({ length: n }, (_, q) => (qCols[q] == null ? 0 : parseAns(cs[qCols[q]] || '0', 1, k)[0] ?? 0)) : cellsToAns(cs.slice(ni + 1), n, k);
    const q = key(name);
    if (!count[q]) { if (hd) add(unknown, name); return; }
    if (count[q] > 1) return add(dup, name);
    if (!ans.some(v => v)) return add(noAns, name);
    const s = byKey[q];
    if (rows.has(s.id)) add(twice, s.name);
    rows.set(s.id, { sid: s.id, name: s.name, ans });
  };
  for (const cs of before) take(cs, false);
  for (const cs of lines) take(cs, true);
  return { rows: [...rows.values()], unknown, dup, twice, noAns };
}

// 지금 칸에 든 값(cur: {학생id: 글자})과 견줘서 실제로 채울 줄만 골라요. 같은 답이면 건드리지 않아요
export function planFill(parsed, cur, n, k = 5) {
  const fill = []; let changed = 0, same = 0;
  for (const r of parsed.rows) {
    const next = ansStr(fullAns(r.ans.map(v => v || 0).join(''), n, k)), now = String(cur?.[r.sid] || '').trim();
    if (now && ansStr(fullAns(now, n, k)) === next) { same++; continue; }
    if (now) changed++;
    fill.push({ sid: r.sid, value: next });
  }
  return { fill, changed, same };
}

// 미리보기 한 줄: "3명 채워요 · 바뀌는 학생 1명 · 명단에 없는 이름: 박서준 · 같은 이름이 둘: 김민준"
export function pasteSummary(p, plan) {
  const few = a => (a.length > 5 ? `${a.slice(0, 5).join(', ')} 외 ${a.length - 5}명` : a.join(', '));
  const out = [plan.fill.length ? `${plan.fill.length}명 입력 예정` : p.rows.length ? '채울 학생이 없습니다(이미 같은 답입니다)' : '채울 학생이 없습니다'];
  if (plan.changed) out.push(`바뀌는 학생 ${plan.changed}명`);
  if (plan.same) out.push(`이미 같은 답 ${plan.same}명`);
  if (p.unknown.length) out.push(`명단에 없는 이름: ${few(p.unknown)}`);
  if (p.dup.length) out.push(`같은 이름이 둘: ${few(p.dup)} (직접 넣어 주세요)`);
  if (p.twice.length) out.push(`두 번 나온 이름: ${few(p.twice)} (아래 줄로 넣습니다)`);
  if (p.noAns.length) out.push(`답이 없는 줄: ${few(p.noAns)}`);
  return out.join(' · ');
}
