// 엑셀에서 붙여 넣은 학생 답 읽기 (화면 없음, 순수 함수)
// 한 줄 = 학생 한 명: "이름 ⇥ 13245" 또는 "이름 ⇥ 1 ⇥ 3 ⇥ 2 …" (탭이나 쉼표). 빈 칸·0·-는 안 칠한 문항.
// 첫 줄이 "이름, 1번, 2번 …" 같은 머리글이면 그 칸 위치대로 읽어요(마킹데이 성적 CSV도 그대로 돼요).
import { ansStr, fullAns, parseAns } from './academy.js';

const HEAD = /^(이름|성명|성 명|학생|학생 ?이름|학생명|name)$/i;
const SKIP = /^(정답|정답률.*|평균|합계)$/; // 엑셀 표 아래쪽 요약 줄
const key = s => String(s || '').replace(/\s+/g, '');
const unq = s => s.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/""/g, '"').trim();
// 탭·쉼표가 없으면("김민준 13245", "김민준 1 3 2 4 5") 숫자가 아닌 마지막 글자까지를 이름으로 봐요
const cut = l => (/[\t,，]/.test(l) ? l.split(l.includes('\t') ? '\t' : /[,，]/) : l.trim().match(/^(.*[^\d\s-])\s+([\d\s-]+)$/)?.slice(1) || [l]).map(unq);
const isName = c => /[가-힣a-zA-Z]/.test(c);

// 답 칸들 → 답 배열. 답이 한 칸에 이어져 있으면("13245") 그 칸을 읽고, 칸마다 한 글자면 한 칸 = 한 문항(빈 칸은 0).
// 답 앞의 학년·반·점수 같은 여러 글자 칸은 건너뛰어요. 그래도 애매하면(중간에 "3,4" 같은 칸) 답을 밀려 읽지 않게 비워 둬요
export function cellsToAns(cs, n, k = 5) {
  const filled = cs.filter(c => c !== ''), one = c => c.length <= 1;
  if (!filled.length) return [];
  if (filled.length === 1) return parseAns(filled[0], n, k);
  let s = 0; while (s < cs.length && cs[s] !== '' && !one(cs[s])) s++;
  const rest = cs.slice(s);
  if (rest.some(c => c !== '') && rest.every(one)) {
    let end = rest.length; while (end && rest[end - 1] === '') end--; // 줄 끝 빈 칸은 문항이 아니에요
    return rest.slice(0, Math.min(end, n)).map(c => parseAns(c || '0', 1, k)[0] ?? 0);
  }
  const long = filled.filter(c => /^[\d\s-]{2,}$/.test(c));
  return long.length === 1 && long[0] === filled.at(-1) ? parseAns(long[0], n, k) : [];
}

// txt와 명단(roster: [{id, name}])을 받아 누구에게 어떤 답을 넣을지 정해요
export function parsePasted(txt, roster, n, k = 5) {
  const count = {}, byKey = {};
  for (const s of roster || []) { const q = key(s.name); count[q] = (count[q] || 0) + 1; byKey[q] = s; }
  const lines = String(txt || '').split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim()).map(cut);
  let nameCol = -1, qCols = null;
  const h = lines[0] && lines[0].findIndex(c => HEAD.test(c));
  if (lines.length && h >= 0) {
    nameCol = h;
    const qs = lines[0].map((c, i) => [c.match(/^(\d{1,3})\s*번?$/), i]).filter(([m]) => m && +m[1] >= 1 && +m[1] <= n);
    if (qs.length) { qCols = []; for (const [m, i] of qs) qCols[+m[1] - 1] = i; }
    lines.shift();
  }
  const rows = new Map(), unknown = [], dup = [], twice = [], noAns = [];
  const add = (list, v) => { if (!list.includes(v)) list.push(v); };
  for (const cs of lines) {
    const ni = nameCol >= 0 ? nameCol : cs.findIndex(isName);
    const name = ni >= 0 ? (cs[ni] || '').replace(/\s+/g, ' ').trim() : '';
    if (!name || SKIP.test(key(name))) continue;
    const ans = qCols ? Array.from({ length: n }, (_, q) => (qCols[q] == null ? 0 : parseAns(cs[qCols[q]] || '0', 1, k)[0] ?? 0)) : cellsToAns(cs.slice(ni + 1), n, k);
    const q = key(name);
    if (!count[q]) { add(unknown, name); continue; }
    if (count[q] > 1) { add(dup, name); continue; }
    if (!ans.some(v => v)) { add(noAns, name); continue; }
    const s = byKey[q];
    if (rows.has(s.id)) add(twice, s.name);
    rows.set(s.id, { sid: s.id, name: s.name, ans });
  }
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
