// 학원용 계산 모음: 화면(DOM)도 서버도 모르는 순수 함수만 둬요. 화면은 여기서 계산하고 그리기만 해요.
// 테스트: node scripts/test-academy.mjs
import { grade } from '../lib/academy.js';

import { isRight, CROWD, wrongCrowd, KEY_MIN, keyCheck, RUSH_MIN, rushTail, blankNote } from './academy-check.js';

import { digitOf } from './academy-key.js';
import { beforeKey, byExam, evenPoints, liveResult, mendExam, mendResult } from './academy-book.js';
export { byExam, liveResult, mendExam, mendResult, grade, isRight, CROWD, wrongCrowd, KEY_MIN, keyCheck, RUSH_MIN, rushTail, blankNote };
export const r1 = v => Math.round(v * 10) / 10;

// ───── 입력 읽기 ─────
// "13524 21..." 같은 글자 → [1,3,5,2,4,...] (숫자 말고는 건너뛰고, 0·-·.은 빈칸). 전각 숫자·①②③도 읽어요(digitOf)
export const parseAns = (s, n, k = 5) => {
  const out = [];
  for (const ch of String(s || '')) { if (out.length >= n) break; const v = digitOf(ch); if (v >= 0) out.push(v <= k ? v : 0); }
  return out;
};
// 모자라는 칸은 빈칸(0)으로 채워 길이 n
export const fullAns = (s, n, k = 5) => { const a = parseAns(s, n, k); while (a.length < n) a.push(0); return a; };
export const ansStr = a => (a || []).map(v => (+v ? v : '-')).join('');

// 명단 붙여넣기 읽기(머리글·번호 칸·따옴표)는 academy-paste.js에 있어요
export { oddNames, parseRoster } from './academy-paste.js';

// 같은 이름 학생을 화면·답안지에서 구분할 이름: 학년이 서로 다르면 학년, 아니면 연락처 뒤 4자리, 그것도 같으면 A·B.
// 이름이 하나뿐이면 이름 그대로예요. { 학생id: '김민준 (중2)' }
// 나눠 주는 답안지(shared)에는 다른 학생이 볼 수 있으므로 연락처 숫자를 쓰지 않아요. 이름·학년 칸에 잘못 들어간 전화번호도 빼요
const noTel = t => t.replace(/[\s(]*\+?\d(?:[\s().-]*\d){7,}\)?/g, '').trim();
function baseNameLabels(st, shared = false) {
  const by = new Map(), out = {}, safe = v => (shared ? noTel(String(v || '')) : String(v || '').trim());
  for (const s of st || []) { const k = safe(s.name).replace(/\s+/g, '').toLowerCase(); if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
  for (const g of by.values()) {
    if (g.length < 2) { out[g[0].id] = shared ? safe(g[0].name) : g[0].name; continue; }
    const uniq = f => { const v = g.map(f); return v.every(Boolean) && new Set(v).size === g.length ? v : null; };
    const ids = g.map(s => String(s.id)).sort();
    const v = uniq(s => safe(s.grade)) || (!shared && uniq(s => (/\d{4}$/.exec(String(s.parent_contact || '').replace(/\D/g, '')) || [''])[0])) || g.map(s => String.fromCharCode(65 + ids.indexOf(String(s.id)) % 26));
    g.forEach((s, i) => { out[s.id] = `${shared ? safe(s.name) : s.name} (${v[i]})`; });
  }
  return out;
}
// A generated suffix can collide with another student's literal name, or
// with a different public/private label. Old printed labels also wrap at
// 26. Keep ordinary labels unchanged but give every colliding current row
// a distinct, stable suffix without introducing contact information.
const labelKey=v=>String(v||'').replace(/[０-９－]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0)).replace(/[①-⑨]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x245f)).replace(/\s+/g,'').toLowerCase();
export function nameLabels(st,shared=false,legacy=false){
  const out=baseNameLabels(st,shared);if(legacy)return out;
  const other=baseNameLabels(st,!shared),aliases=new Map(),rows=st||[],ids=rows.map(s=>String(s.id)).sort();
  const add=(v,id)=>{const k=labelKey(v),set=aliases.get(k)||new Set();set.add(id);aliases.set(k,set);};
  for(const s of rows){add(s.name,s.id);add(out[s.id],s.id);add(other[s.id],s.id);}
  for(const s of rows){const old=out[s.id],k=labelKey(old);if((aliases.get(k)?.size||0)<2)continue;const ordinal=ids.indexOf(String(s.id))+1;let attempt=0,label;
    do{label=`${old} · 구분 ${ordinal}${attempt?`-${attempt}`:''}`;attempt++;}while(aliases.has(labelKey(label)));
    out[s.id]=label;add(label,s.id);
  }
  return out;
}

// 배점 칸: 비우면 100점을 나눠요(끝 문항들이 0.1점씩 더 받아 합이 딱 100). 숫자 하나면 모두 같은 점수,
// 쉼표로 n개면 하나씩. 개수가 안 맞으면 ok:false
export function parsePoints(raw, n) {
  const even = () => evenPoints(n);
  const t = String(raw ?? '').trim();
  if (!t) return { ok: true, points: even() };
  const ps = t.split(/[,，\s]+/).filter(Boolean).map(Number); // 엑셀에서 복사한 탭·띄어쓰기 구분도 돼요
  if (ps.some(v => !Number.isFinite(v) || v < 0)) return { ok: false, points: even(), why: '배점에 숫자가 아닌 값이 있습니다' };
  if (ps.length === 1) return { ok: true, points: Array(n).fill(ps[0]) };
  if (ps.length === n) return { ok: true, points: ps };
  return { ok: false, points: even(), why: `배점이 ${ps.length}개입니다. 문항 수(${n})와 같아야 합니다` };
}

// ───── 문항 유형 ─────
// "이차함수: 1-4, 9" 줄들 → 문항마다 유형 이름(빈칸이면 ''). "1 - 4", "1~4", "1번, 3~4번"도 돼요
export const TAG_MAX = 30;
export function parseTags(txt, n) {
  const out = Array(n).fill('');
  for (const line of String(txt || '').split(/\r?\n/)) {
    const m = /^\s*([^:：]{1,40})\s*[:：]\s*(.+)$/.exec(line); if (!m) continue;
    const name = m[1].trim().slice(0, TAG_MAX); if (!name) continue;
    for (const part of m[2].replace(/(\d)\s*번/g, '$1').replace(/\s*[-~–—∼〜～]\s*/g, '-').split(/[,\s]+/)) {
      const r = /^(\d{1,3})(?:[-~](\d{1,3}))?$/.exec(part.trim()); if (!r) continue;
      const a = +r[1], b = r[2] ? +r[2] : a;
      for (let q = Math.min(a, b); q <= Math.max(a, b); q++) if (q >= 1 && q <= n) out[q - 1] = name;
    }
  }
  return out;
}
export const span = qs => { const o = []; for (let i = 0; i < qs.length; i++) { let j = i; while (j + 1 < qs.length && qs[j + 1] === qs[j] + 1) j++; o.push(j > i + 1 ? `${qs[i]}-${qs[j]}` : j === i + 1 ? `${qs[i]}, ${qs[j]}` : `${qs[i]}`); i = j; } return o.join(', '); };
export function tagsText(tags) {
  const by = new Map(); (tags || []).forEach((t, i) => { if (t) { if (!by.has(t)) by.set(t, []); by.get(t).push(i + 1); } });
  return [...by].map(([t, qs]) => `${t}: ${span(qs)}`).join('\n');
}

// ───── 결과 읽기 ─────
// 서버에 저장된 틀린 문항은 숫자만 믿어요(화면에 그대로 넣기 때문)
export const wrongOf = r => (Array.isArray(r?.wrong) ? r.wrong : []).map(Number).filter(q => Number.isInteger(q) && q > 0);
// 학생·학부모에게 보여 줄 틀린 문항: 정답을 넣지 않은 문항(서술형 등)은 아무도 맞힐 수 없으니 빼요. 점수 계산은 wrongOf 그대로예요
export const missOf = (x, r) => (Array.isArray(x?.answers) ? wrongOf(r).filter(q => +x.answers[q - 1] > 0) : wrongOf(r));
// 정답을 아직 넣지 않은 문항 번호
export const noKeyOf = x => Array.from({ length: Math.max(0, +x?.n || 0) }, (_, i) => i + 1).filter(q => !(+x.answers?.[q - 1] > 0));
// 점수 읽기: 문자열("85")도 숫자로, 없거나 숫자가 아니면 NaN(0점으로 치지 않아요)
export const num = v => (v == null || v === '' ? NaN : +v);
const byScore = (a, b) => { const p = num(a.r?.score), q = num(b.r?.score); return (Number.isFinite(q) ? q : -Infinity) - (Number.isFinite(p) ? p : -Infinity) || 0; };
// 공동 등수: 같은 점수는 같은 등수. "85"와 85는 같은 점수, 점수가 없으면 등수도 빈칸('')
export const rankOf = (sorted, score) => {
  const v = num(score);
  if (!Number.isFinite(v)) return '';
  return sorted.findIndex(g => num(g.r?.score) === v) + 1 || '';
};

// 반 성적: 점수순 학생, 평균·최고·최저, 문항별 정답률
export function classStats(x, st, byR) {
  const got = st.filter(s => byR[s.id]).map(s => ({ s, r: mendResult(x, byR[s.id]) })).sort(byScore);
  const sc = got.map(g => num(g.r.score)).filter(Number.isFinite), avg = sc.length ? r1(sc.reduce((a, b) => a + b, 0) / sc.length) : 0;
  const rate = Array.from({ length: x.n }, (_, i) => (got.length ? Math.round(100 * got.filter(g => isRight(x, g.r, i)).length / got.length) : 0));
  return { got, avg, hi: sc.length ? Math.max(...sc) : 0, lo: sc.length ? Math.min(...sc) : 0, rate, max: grade(mendExam(x), []).max };
}


// 유형 분석: 반에서 약한 유형(정답률 낮은 순), 학생마다 60% 아래인 유형 중 낮은 2개
export const WEAK = 60;
export function typeAnalysis(x, st, byR) {
  const tags = (x.tags || []).slice(0, x.n), names = [...new Set(tags.filter(Boolean))];
  // 정답이 없는 문항(빈칸)은 모두 틀린 것처럼 보여 유형 정답률을 끌어내리니 빼고 세요
  const keyed = i => !!+x.answers?.[i], got = st.filter(s => byR[s.id]);
  const pct = (r, qs) => Math.round(100 * qs.filter(i => isRight(x, r, i)).length / qs.length);
  const types = names.map(t => {
    const qs = tags.map((v, i) => (v === t && keyed(i) ? i : -1)).filter(i => i >= 0);
    const right = got.reduce((a, s) => a + qs.filter(i => isRight(x, byR[s.id], i)).length, 0);
    return { t, qs, rate: got.length && qs.length ? Math.round(100 * right / (got.length * qs.length)) : 0 };
  }).filter(T => T.qs.length).sort((a, b) => a.rate - b.rate || b.qs.length - a.qs.length);
  types.forEach(T => { T.low = got.filter(s => pct(byR[s.id], T.qs) < WEAK).length; });
  const people = got.map(s => {
    const r = byR[s.id];
    const weak = types.map(T => ({ ...T, mine: pct(r, T.qs) })).filter(m => m.mine < WEAK).sort((a, b) => a.mine - b.mine || a.rate - b.rate).slice(0, 2);
    return { s, r, weak };
  });
  return { names, types, got, people, untagged: tags.filter(v => !v).length + Math.max(0, x.n - tags.length), nokey: tags.filter((v, i) => v && !keyed(i)).length };
}

// ───── 학부모 리포트 ─────
// 한 학생의 여러 시험을 모아 "지금 어디까지 왔고, 다음 4주 무엇을 하면 되는지"를 만들어요.
// exams: 이 반 시험들(최신순 아무거나), results: { [examId]: { [rosterId]: result } }
// 고교학점제 공통과목은 학업성취율 40%가 최소 성취수준이라, 최근 평균이 이 선 아래면 따로 알려요
export const FLOOR = 40;
// 채점한 학생이 1~2명이면 반 평균으로 다른 학생의 점수를 알 수 있어, 학부모께 나가는 글과 종이에는 반 평균을 넣지 않아요(시험 결과 문자·반 공지와 같은 기준)
export const AVG_MIN = 3;
const pctOf = r => (+r?.max > 0 && Number.isFinite(num(r.score)) ? Math.round(100 * num(r.score) / +r.max) : null);
// roster(선택): 지금 반 명단. 주면 반 평균·몰아 칠함 비교를 지금 명단 학생으로만 해요(누적 성적표 평균과 같게).
// 안 주면 예전처럼 그 시험을 본 모든 학생으로 계산해요.
// memo(선택): 한 반을 이어서 볼 때 시험별 반 평균과 몰아 칠한 학생을 한 번만 세게 하는 Map. 같은 시험·결과·명단으로 부르는 동안에만 같이 써요
export function parentReport(student, exams, results, roster, memo = null) {
  const sid = student?.id;
  const inClass = Array.isArray(roster) && (memo ? memo.ids ||= new Set(roster.map(s => s?.id)) : new Set(roster.map(s => s?.id)));
  // 명단에 없는 학생은 그 학생까지 넣어 따로 세요
  const ids = !inClass || inClass.has(sid) ? inClass : new Set([...inClass, sid]), keep = memo && ids === inClass ? memo : new Map();
  const of = x => {
    if (keep.has(x)) return keep.get(x);
    const all = Object.entries(results[x.id]).filter(([id, r]) => (!ids || ids.has(id)) && !beforeKey(x, r)).map(([id, r]) => [id, liveResult(x, r)]), pct = all.map(([, r]) => pctOf(r)).filter(v => v != null);
    const v = { avg: pct.length ? Math.round(pct.reduce((a, b) => a + b, 0) / pct.length) : 0, showAvg: pct.length >= AVG_MIN, rush: new Set(rushTail(x, all.map(([id, r]) => ({ s: { id }, r }))).map(o => o.s.id)) };
    keep.set(x, v); return v;
  };
  // 점수가 없는 결과(깨진 옛 기록)는 0%로 치지 않고 빼요
  const rows = (exams || []).filter(x => x && results?.[x.id]?.[sid] && !beforeKey(x, results[x.id][sid]) && pctOf(liveResult(x, results[x.id][sid])) != null)
    .sort(byExam);
  const tries = rows.map(x => {
    const r = liveResult(x, results[x.id][sid]);
    return { x, r, pct: pctOf(r), avg: of(x).avg, showAvg: of(x).showAvg };
  });
  // 유형별 누적 정답률(여러 시험에 걸쳐 같은 이름의 유형은 합쳐요)
  const by = new Map();
  for (const { x, r } of tries) (x.tags || []).slice(0, x.n).forEach((t, i) => {
    if (!t || !+x.answers?.[i]) return;
    const o = by.get(t) || { t, n: 0, ok: 0, last: '' }; o.n++; if (isRight(x, r, i)) o.ok++; o.last = x.exam_date; by.set(t, o);
  });
  const types = [...by.values()].map(o => ({ ...o, rate: Math.round(100 * o.ok / o.n) })).sort((a, b) => a.rate - b.rate || b.n - a.n);
  const weak = types.filter(T => T.rate < WEAK).slice(0, 3), strong = types.filter(T => T.rate >= 80).sort((a, b) => b.rate - a.rate).slice(0, 2);
  const recent = tries.slice(-3), now = recent.length ? Math.round(recent.reduce((a, t) => a + t.pct, 0) / recent.length) : null;
  const first = tries[0]?.pct, last = tries.at(-1)?.pct;
  const trend = tries.length < 2 ? 'one' : last - first >= 5 ? 'up' : first - last >= 5 ? 'down' : 'flat';
  const plan = planWeeks(weak, types);
  // 이 반 시험 중 이 학생이 결과가 없는 시험(안 봤거나 아직 채점하지 않은 시험). 첫 응시 전 시험은 세지 않아요(늦게 들어온 학생)
  const since = tries[0]?.x;
  const missed = !since ? [] : (exams || []).filter(x => x && !results?.[x.id]?.[sid] && byExam(x, since) > 0 && Object.values(results?.[x.id] || {}).some(r => !beforeKey(x, r)))
    .sort(byExam);
  // 끝부분을 몰아 칠했거나 비운 시험 수(시간 부족 의심). 반 전체로 봐야 반 모두가 같은 자리부터 빈 경우
  // (문항 수를 늘리고 다시 채점한 경우 등)를 빼고, 반 성적표 카드와 같은 학생만 세요.
  const rush = tries.filter(t => of(t.x).rush.has(sid)).length;
  return { student, tries, types, weak, strong, now, trend, floor: now != null && now < FLOOR, plan, missed, rush };
}
// 반 학생 모두의 리포트 [{ s, rep }]. 시험별 반 평균을 학생마다 다시 세지 않아요
export const classReports = (st, exams, results) => { const memo = new Map(); return st.map(s => ({ s, rep: parentReport(s, exams, results, st, memo) })); };
// 4주 계획: 1주 가장 약한 유형 개념 다시, 2주 두 번째, 3주 섞어서, 4주 확인 시험. 약한 유형이 없으면 실력 올리기
export function planWeeks(weak, types = []) {
  const [a, b, c] = weak.map(w => w.t);
  if (!a) {
    const top = types.length ? `${types[0].t} 고난도 문항` : '심화 문항';
    return [
      { w: 1, focus: top, todo: '지금 실력을 지키면서 한 단계 어려운 문항에 도전합니다' },
      { w: 2, focus: '실수 줄이기', todo: '시간을 재고 풀고, 틀린 문항은 왜 틀렸는지 한 줄로 적습니다' },
      { w: 3, focus: '다음 단원 미리 보기', todo: '다음 단원 기본 문제로 미리 익힙니다' },
      { w: 4, focus: '확인 시험', todo: '학원 시험으로 실력이 유지되는지 확인합니다' },
    ];
  }
  return [
    { w: 1, focus: a, todo: `${a} 개념을 다시 정리하고 틀린 문항을 다시 풉니다` },
    { w: 2, focus: b || a, todo: b ? `${b} 개념을 다시 정리하고, ${a} 비슷한 문항을 다시 풉니다` : `${a} 비슷한 문항을 다시 풀고, 틀리면 바로 풀이를 확인합니다` },
    { w: 3, focus: [a, b, c].filter(Boolean).join(' · '), todo: '약한 유형을 섞어서 시간을 재고 풉니다' },
    { w: 4, focus: '확인 시험', todo: '학원 시험으로 약한 유형 정답률이 60%를 넘었는지 확인합니다' },
  ];
}
// 학부모에게 문자·카톡으로 보낼 글(사람이 쓴 것처럼 짧게)
export function parentText(rep, { org = '', cls = '', teacher = '', note = '' } = {}) {
  const n = rep.student?.name || '학생', L = [];
  L.push(`[${org || '학원'}] ${n} 학생 학습 리포트`);
  if (!rep.tries.length) { L.push('아직 채점한 시험이 없습니다.'); return L.join('\n'); }
  const t = rep.tries.at(-1);
  L.push(`최근 시험: ${t.x.title} ${r1(t.r.score)}/${r1(t.r.max)}점${t.showAvg ? ` (반 평균 ${t.avg}%)` : ''}`);
  if (rep.tries.length > 1) L.push(`최근 ${rep.tries.length}번 시험 흐름: ${rep.tries.map(q => q.pct + '%').join(' → ')}`);
  if (rep.strong.length) L.push(`잘하는 부분: ${rep.strong.map(s => s.t).join(', ')}`);
  if (rep.weak.length) L.push(`보완할 부분: ${rep.weak.map(w => `${w.t}(${w.rate}%)`).join(', ')}`);
  if (rep.floor) L.push(`최근 평균이 ${rep.now}%입니다. 학교 공통과목 최소 성취수준(40%)보다 낮아 기초부터 함께 점검하겠습니다.`);
  L.push('', '다음 4주 계획');
  rep.plan.forEach(p => L.push(`${p.w}주: ${p.todo}`));
  if (note.trim()) L.push('', note.trim());
  const who = String(teacher || '').replace(/\s*선생님\s*$/, '').trim(); // 이름에 '선생님'을 적어 둔 계정은 두 번 붙이지 않아요
  L.push('', `${cls ? cls + ' ' : ''}${who ? who + ' 선생님' : ''}`.trim());
  return L.join('\n').trim();
}

// 상담 먼저 할 학생 순서: 최근 평균 40% 아래 → 점수가 내려가는 중 → 나머지는 최근 평균 낮은 순. 채점 없는 학생은 맨 뒤.
// rows: [{ rep: parentReport 결과, ... }]
const consultRank = rep => (rep.now == null ? 3 : rep.floor ? 0 : rep.trend === 'down' ? 1 : 2);
export function consultOrder(rows) {
  return [...rows].sort((a, b) => consultRank(a.rep) - consultRank(b.rep) || (a.rep.now ?? 999) - (b.rep.now ?? 999));
}
// 상담 이유 한 줄 (목록에 보여 줘요)
export function consultWhy(rep) {
  if (rep.now == null) return '';
  if (rep.floor) return `최근 평균 ${FLOOR}% 아래`;
  if (rep.trend === 'down') return '점수가 내려가는 중';
  if (rep.weak.length) return `${rep.weak[0].t} 보완`;
  return rep.trend === 'up' ? '오르는 중, 칭찬' : '';
}

// 반 상담 요약(원장 보고용): 채점된 학생의 최근 평균, 40% 아래·내려가는·오르는 학생 수, 여러 학생이 약한 유형
export function classConsult(rows) {
  const g = rows.filter(r => r.rep.now != null), n = g.length, cnt = {};
  g.forEach(r => r.rep.weak.forEach(w => { cnt[w.t] = (cnt[w.t] || 0) + 1; }));
  return { n, avg: n ? Math.round(g.reduce((a, r) => a + r.rep.now, 0) / n) : null,
    floor: g.filter(r => r.rep.floor).length, down: g.filter(r => r.rep.trend === 'down').length, up: g.filter(r => r.rep.trend === 'up').length,
    weak: Object.entries(cnt).map(([t, k]) => ({ t, k })).sort((a, b) => b.k - a.k || a.t.localeCompare(b.t)).slice(0, 3) };
}

// 반 요약을 원장님께 카톡으로 보낼 글로. 2명 이상이 약한 유형만 적어요
export function classConsultText(c, { cls = '', date = '', names = [] } = {}) {
  if (!c?.n) return '';
  const L = [`[${cls || '반'}] 학부모 상담 요약${date ? ' (' + date + ')' : ''}`,
    `채점한 학생 ${c.n}명, 최근 평균 ${c.avg}%`,
    `${FLOOR}% 아래 ${c.floor}명 · 내려가는 중 ${c.down}명 · 오르는 중 ${c.up}명`];
  const w = (c.weak || []).filter(x => x.k > 1);
  if (w.length) L.push(`여러 학생이 약한 유형: ${w.map(x => `${x.t} ${x.k}명`).join(', ')}`);
  if (names.length) L.push(`먼저 상담할 학생: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` 외 ${names.length - 5}명` : ''}`);
  return L.join('\n');
}

// 상담 때 선생님이 꺼낼 이야기 3개까지: 칭찬 먼저, 걱정은 그다음, 끝은 집에서 도울 일 묻기
export function consultPoints(rep) {
  if (!rep?.tries?.length) return [];
  const L = [], w = rep.weak[0], s = rep.strong[0];
  if (rep.trend === 'up') L.push('최근 점수가 오른 것부터 알려 드리기');
  else if (s) L.push(`${s.t} 유형은 정답률 ${s.rate}%로 잘하고 있다고 먼저 말하기`);
  if (rep.floor) L.push(`최근 평균이 ${rep.now}%라 기초부터 다시 잡을지, 학교 진도에 맞출지 함께 정하기`);
  else if (rep.trend === 'down') L.push('점수가 내려간 시기에 결석·시험 준비 시간 변화가 있었는지 여쭤보기');
  if (rep.missed?.length) L.push(`${rep.missed.at(-1).title} 등 시험 ${rep.missed.length}번의 채점 기록이 없습니다. 시험을 보지 않았는지, 채점이 남았는지 먼저 확인하기`);
  if (rep.rush) L.push(`시험 ${rep.rush}번에서 끝 문항들을 몰아 칠했거나 비웠습니다. 시간이 모자랐는지, 집에서 시간을 재고 푸는지 여쭤보기`);
  if (w) L.push(`${w.t} 숙제를 집에서도 확인해 주실 수 있는지 여쭤보기`);
  if (rep.trend === 'one') L.push('시험이 한 번뿐이라 다음 시험 뒤 흐름을 다시 알려 드리겠다고 하기');
  return L.slice(0, 3);
}

// 문자 길이: 문자 서비스는 한글 2byte·영문 숫자 1byte로 세요. 90byte까지 단문(SMS), 2,000byte까지 장문(LMS)
export const smsBytes = t => [...String(t || '')].reduce((n, ch) => n + (ch.charCodeAt(0) < 128 ? 1 : 2), 0);
export const smsKind = b => (b <= 90 ? '단문' : b <= 2000 ? '장문' : '너무 김');

// 01012345678·0212345678처럼 붙은 번호는 엑셀이 숫자로 읽어 앞 0을 지우니 하이픈을 넣어요
const phone = p => { const t = String(p || '').trim(), d = t.replace(/\D/g, ''); if (!/^0\d{8,10}$/.test(d) || !/^[\d\s-]+$/.test(t)) return t; return d.replace(/^(02|01\d|0\d\d)(\d{3,4})(\d{4})$/, '$1-$2-$3'); };
// 엑셀이 앞 0을 지운 휴대폰 번호(1012345678)는 0을 다시 붙이고, 붙은 번호는 하이픈을 넣어요. 명단 넣기·고치기에서 써요
// +82 10-1234-5678처럼 나라 번호로 적힌 것도 010으로 바꿔요
export const tidyTel = p => { const t = String(p || '').trim().replace(/^\+\s?82[\s.-]*(?:\(0\))?0?/, '0'); return phone(/^1\d{8,9}$/.test(t) ? '0' + t : t); };

// 학부모 문자 일괄 발송용 표: 문자 서비스(엑셀 업로드)에 바로 올릴 수 있게 이름·연락처·문자 내용.
// 채점한 시험이 있는 학생만, 상담 먼저 할 학생부터
export function parentSmsRows(st, exams, results, opt = {}) {
  const rows = consultOrder(classReports(st, exams, results)).filter(r => r.rep.tries.length);
  return [['이름', '학부모 연락처', '상담 이유', '문자 내용', '문자 길이'], ...rows.map(({ s, rep }) => { const t = parentText(rep, opt), b = smsBytes(t); return [s.name, tidyTel(s.parent_contact), consultWhy(rep), t, `${smsKind(b)} ${b}byte`]; })];
}

// 반 단톡·알림장에 올릴 시험 결과 공지: 개인 점수와 이름은 넣지 않아요. S는 classStats 결과
export const PENDING_KEY = '아직 정답이 입력되지 않아 채점 결과를 안내할 수 없습니다.';
export function classNotice(x, S) {
  if (+x.n > 0 && noKeyOf(x).length === +x.n) return `[${x.title}] 결과 안내\n${PENDING_KEY}`;
  const keyed = i => +x.answers?.[i] > 0;
  const hard = (S.rate || []).map((r, i) => [r, i + 1]).filter(([, q]) => keyed(q - 1)).sort((a, b) => a[0] - b[0]).slice(0, 3).filter(([r]) => r < 60);
  // 채점한 학생이 1~2명이면 평균과 많이 틀린 문항이 곧 그 학생의 결과라 빼요. 채점이 덜 끝났을 수 있어 '응시'라고 쓰지 않아요
  const few = S.got.length < AVG_MIN, L = [`[${x.title}] 결과 안내`, few ? `채점한 학생 ${S.got.length}명` : `채점한 학생 ${S.got.length}명 · 반 평균 ${S.avg}점 (만점 ${S.max}점)`];
  if (!few && hard.length) L.push(`많이 틀린 문항: ${hard.map(([, q]) => q + '번').join(', ')}. 다음 수업에서 함께 다시 확인하겠습니다.`);
  else if (!few) L.push('대부분 문항을 잘 풀었습니다.');
  L.push('개인 점수와 틀린 문항은 따로 알려 드립니다.');
  return L.join('\n');
}
