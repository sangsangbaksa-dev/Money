// 엑셀에서 붙여 넣은 학생 답과 명단 읽기 (화면 없음, 순수 함수)
// 한 줄 = 학생 한 명: "이름 ⇥ 13245" 또는 "이름 ⇥ 1 ⇥ 3 ⇥ 2 …" (탭이나 쉼표). 빈 칸·0·-는 안 칠한 문항.
// "이름, 1번, 2번 …" 같은 머리글 줄(맨 위 다섯 줄 안)이 있으면 그 칸 위치대로 읽어요(수능실전 성적 CSV도 그대로 돼요).
import { ansStr, fullAns, nameLabels, parseAns, tidyTel } from './academy.js';

const HEAD = /^(이름|성명|성 명|성함|학생|학생 ?(이름|성명)|학생명|원생명|name)$/i;
// 문항 칸 머리글: "1", "1번", "1번 답", "문1", "문항 1", "Q1"
const QHEAD = /^(?:문항?|문제|q)?\s*(\d{1,3})\s*번?\s*(?:답|문항?|문제)?$/i;
const AHEAD = /^(학생\s*)?(답|답안|마킹|응답)$/; // 답을 한 칸에 이어 적은 표의 머리글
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
export const cellsToAns = (cs, n, k = 5) => readCells(cs, n, k).ans;
// over: 답이 문항 수보다 많은 줄. 앞에 한 글자짜리 반·번호 칸이 끼었거나 한 문항을 더 친 것이라, 앞에서부터 잘라 읽으면
// 모든 문항이 한 칸씩 밀려요. 잘라 읽지 않고 비워 둔 채 알려요
function readCells(cs, n, k) {
  const filled = cs.filter(c => c !== ''), one = c => c.length <= 1, none = { ans: [], over: false };
  const str = c => { const a = parseAns(c, n + 1, k); return a.length > n ? { ans: [], over: true } : { ans: a, over: false }; };
  if (!filled.length) return none;
  if (filled.length === 1) return str(filled[0]);
  let s = 0; while (s < cs.length && cs[s] !== '' && !one(cs[s])) s++;
  // 답 칸 뒤의 점수·등수 같은 여러 글자 칸("85")은 한 글자 칸이 문항 수만큼 있을 때만 떼어 내요
  let t = cs.length; while (t > s && cs[t - 1] === '') t--;
  while (t > s && !one(cs[t - 1])) t--;
  const rest = cs.slice(s, t - s >= n ? t : cs.length);
  if (rest.some(c => c !== '') && rest.every(one)) {
    let end = rest.length, b = 0; while (end && rest[end - 1] === '') end--; // 줄 끝 빈 칸은 문항이 아니에요
    while (end - b > n && rest[b] === '') b++; // 칸이 문항 수보다 많으면 앞쪽 빈 칸(빈 학년·틀린 문항 칸)은 문항이 아니에요
    if (end - b > n) return { ans: [], over: true };
    return { ans: rest.slice(b, end).map(c => parseAns(c || '0', 1, k)[0] ?? 0), over: false };
  }
  const long = filled.filter(c => /^[\d\s-]{2,}$/.test(c));
  return long.length === 1 && long[0] === filled.at(-1) ? str(long[0]) : none;
}

// txt와 명단(roster: [{id, name}])을 받아 누구에게 어떤 답을 넣을지 정해요
export function parsePasted(txt, roster, n, k = 5) {
  const count = Object.create(null), byKey = Object.create(null); // "constructor" 같은 이름이 명단에 있는 것처럼 보이지 않게
  for (const s of roster || []) { const q = key(s.name); count[q] = (count[q] || 0) + 1; byKey[q] = s; }
  // 같은 이름 학생은 화면·성적 CSV에 나오는 "김민준 (중2)"로 적으면 누구인지 알 수 있어요
  const names = nameLabels(roster);
  for (const s of roster || []) { const q = key(names[s.id]); if (!count[q]) { count[q] = 1; byKey[q] = s; } }
  const lines = joinCells(fold(txt).split(/\r?\n/)).map(l => l.trimEnd()).filter(l => l.trim()).map(cut);
  let nameCol = -1, qCols = null, aCol = -1;
  // 머리글은 첫 줄이 아니어도 돼요(맨 위에 "1학기 중간고사" 같은 제목 줄). 그 위 줄은 머리글 없이 읽어요
  // 명단에 있는 이름이 든 줄은 학생 줄이에요(이름이 "이름"인 학생, "구분: 학생" 같은 칸이 있는 줄)
  const hi = lines.slice(0, 5).findIndex(cs => cs.some(c => HEAD.test(c)) && !cs.some(c => count[key(c)]));
  const head = hi >= 0 ? lines.splice(hi, 1)[0] : null, before = hi > 0 ? lines.splice(0, hi) : [];
  if (head) {
    nameCol = head.findIndex(c => HEAD.test(c));
    const qs = head.map((c, i) => [c.match(QHEAD), i]).filter(([m]) => m && +m[1] >= 1 && +m[1] <= n);
    if (qs.length) { qCols = []; for (const [m, i] of qs) qCols[+m[1] - 1] = i; }
    else aCol = head.findIndex(c => AHEAD.test(c));
  }
  const rows = new Map(), unknown = [], dup = [], twice = [], noAns = [], over = [];
  const add = (list, v) => { if (!list.includes(v)) list.push(v); };
  // hd: 머리글 아래 줄인지. 머리글 위 줄(제목 등)은 명단에 있는 이름일 때만 읽고, 없는 이름이라고 알리지 않아요
  const take = (cs, hd) => {
    const ni = hd && nameCol >= 0 ? nameCol : cs.findIndex(isName);
    const name = ni >= 0 ? (cs[ni] || '').replace(/\s+/g, ' ').trim() : '';
    if (!name || SKIP.test(key(name))) return;
    const { ans, over: many } = hd && qCols ? { ans: Array.from({ length: n }, (_, q) => (qCols[q] == null ? 0 : parseAns(cs[qCols[q]] || '0', 1, k)[0] ?? 0)) }
      : readCells(hd && aCol >= 0 ? [cs[aCol] || ''] : cs.slice(ni + 1), n, k);
    const q = key(name);
    if (!count[q]) { if (hd) add(unknown, name); return; }
    if (count[q] > 1) return add(dup, name);
    if (many) return add(over, name);
    if (!ans.some(v => v)) return add(noAns, name);
    const s = byKey[q];
    if (rows.has(s.id)) add(twice, s.name);
    rows.set(s.id, { sid: s.id, name: s.name, ans });
  };
  for (const cs of before) take(cs, false);
  for (const cs of lines) take(cs, true);
  return { rows: [...rows.values()], unknown, dup, twice, noAns, over };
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
  if (p.over?.length) out.push(`답이 문항 수보다 많아 채우지 않는 줄: ${few(p.over)} (이름과 답 칸만 복사해 주세요)`);
  return out.join(' · ');
}

// ───── 명단 ─────
// 한 줄 = 학생 한 명: "이름, 학년, 학부모 연락처" (쉼표·탭 모두 돼요)
// 엑셀에서 복사한 줄은 탭으로만 나눠요("중2, 3반" 같은 칸이 쪼개지지 않게). CSV 따옴표와 맨 앞 번호 칸(1, 2, 3…)은 떼고,
// 학년 자리에 전화번호만 있으면("김민준, 01012345678") 연락처로 옮겨요.
const isTel = s => /^[\d\s().+-]+$/.test(s) && s.replace(/\D/g, '').length >= 9;
// 탭·쉼표 없이 띄어쓰기로만 적은 줄은 끝의 전화번호와 학년을 떼어 내요
const TAIL_TEL = /\s+((?:\+82[\s.-]?|0)?\d{1,2}[\s.-]?\d{3,4}[\s.-]?\d{4})$/, TAIL_GRADE = /\s+((?:초|중|고)\s?[1-6](?:학년)?|[1-6]\s?학년|N수|재수)$/;
const spaced = line => {
  let name = line, grade = '', contact = '', m;
  for (;;) {
    if (!contact && (m = TAIL_TEL.exec(name)) && isTel(m[1])) contact = m[1];
    else if (!grade && (m = TAIL_GRADE.exec(name))) grade = m[1];
    else return [name, grade, contact];
    name = name.slice(0, m.index).trim();
  }
};
const noNum = c => (c.length > 1 && c[1] && /^(\d{1,3}|번호|no\.?)$/i.test(c[0]) ? c.slice(1) : c);
// 머리글 줄 위에 제목이 있으면 거기까지 버려요. 둘째 줄부터는 다른 머리글 칸도 있어야 머리글로 봐요
// 이름 칸이 첫 칸이 아니어도("학년, 이름, 연락처") 다른 머리글 칸이 같이 있으면 머리글이에요
const HEAD_REST = /학년|연락처|전화|휴대|학교|번호/;
const headAt = rows => rows.slice(0, 5).findIndex((r, i) => { const c = noNum(r);
  return (HEAD.test(c[0]) && (i === 0 || c.slice(1).some(h => HEAD_REST.test(h)))) || /^(이름|성명|학생명)(\s+(학년|연락처|전화번호|학부모 ?연락처))+$/.test(c[0])
    || r.some(h => HEAD.test(h) && h !== '학생' && r.some(o => o !== h && (o === '반' || HEAD_REST.test(o)) && !/\d/.test(o))); });
// 머리글로 학년·학부모 연락처 칸을 찾아요. "학생 연락처"는 학부모 문자가 학생에게 가지 않게 쓰지 않아요. 둘 다 없으면 null(칸 순서대로)
const TEL = /연락처|전화|휴대|핸드폰/, PARENT = /학부모|보호자|부모|어머|아버|^[모부](?=[\s(친연전핸휴]|$)/;
const colsOf = h => {
  if (!h || h.length < 2) return null;
  const name = h.findIndex(c => HEAD.test(c)), at = f => h.findIndex((c, i) => i !== name && f(c));
  const grade = at(c => /학년(?!도)/.test(c)), tel = [c => TEL.test(c) && PARENT.test(c), c => PARENT.test(c) && !/이름|성명|성함|관계/.test(c), c => TEL.test(c) && !/학생|본인|자녀/.test(c)].map(at).find(i => i >= 0) ?? -1;
  return name >= 0 && (grade >= 0 || tel >= 0) ? { name, grade, tel } : null;
};
// 머리글이 없는 줄: 셋째 칸이 전화번호가 아니고 줄 안에 전화번호가 하나뿐이면 그 칸을 연락처로 써요("이름, 중2, 3반, 010-…")
const byOrder = ([name, grade = '', contact = '', ...rest]) => {
  const tels = [grade, contact, ...rest].filter(isTel);
  if (isTel(contact) || tels.length !== 1) return [name, grade, contact];
  return [name, isTel(grade) ? contact : grade, tels[0]];
};
export const parseRoster = txt => {
  const rows = joinCells(String(txt || '').split(/\r?\n/)).map(l => (l.includes('\t') ? l.split('\t') : csv(l)).map(unq)).filter(c => c.some(Boolean));
  const hi = headAt(rows), at = colsOf(rows[hi]), pick = (c, i) => (i >= 0 && c[i]) || '';
  return rows.slice(hi + 1).map(c => (c.length === 1 ? spaced(c[0]) : at ? [pick(c, at.name), pick(c, at.grade), pick(c, at.tel)] : byOrder(noNum(c)))).filter(c => c[0])
    .map(([name, grade, contact]) => ({ name: name.replace(/\s+/g, ' ').slice(0, 30), grade: grade.slice(0, 20), contact: tidyTel(contact).slice(0, 60) }));
};
// 등록 전에 다시 볼 만한 이름: 숫자가 많거나 너무 길어요
export const oddNames = list => list.map(s => s.name).filter(n => n.length >= 20 || n.replace(/\D/g, '').length >= 3);
