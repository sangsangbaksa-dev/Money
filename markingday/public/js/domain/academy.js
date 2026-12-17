// 학원용 계산 모음: 화면(DOM)도 서버도 모르는 순수 함수만 둬요. 화면은 여기서 계산하고 그리기만 해요.
// 테스트: node scripts/test-academy.mjs
import { grade } from '../lib/academy.js';

export { grade };
export const r1 = v => Math.round(v * 10) / 10;

// ───── 입력 읽기 ─────
// "13524 21..." 같은 글자 → [1,3,5,2,4,...] (숫자 말고는 건너뛰고, 0·-·.은 빈칸)
export const parseAns = (s, n, k = 5) => {
  const out = [];
  for (const ch of String(s || '')) { if (out.length >= n) break; if (/[1-9]/.test(ch)) out.push(+ch <= k ? +ch : 0); else if (/[0.\-_xX?]/.test(ch)) out.push(0); }
  return out;
};
// 모자라는 칸은 빈칸(0)으로 채워 길이 n
export const fullAns = (s, n, k = 5) => { const a = parseAns(s, n, k); while (a.length < n) a.push(0); return a; };
export const ansStr = a => (a || []).map(v => (+v ? v : '-')).join('');

// 붙여넣기 한 줄 = 학생 한 명: "이름, 학년, 학부모 연락처" (쉼표·탭 모두 돼요)
export const parseRoster = txt => String(txt || '').split(/\r?\n/).map(l => l.split(/\t|,/).map(s => s.trim())).filter(c => c[0])
  .filter((c, i) => !(i === 0 && /^(이름|성명|학생|학생 ?이름|name)$/i.test(c[0])))
  .map(([name, grade = '', contact = '']) => ({ name: name.slice(0, 30), grade: grade.slice(0, 20), contact: contact.slice(0, 60) }));

// 배점 칸: 비우면 100점을 나눠요(끝 문항이 나머지를 받아 합이 딱 100). 숫자 하나면 모두 같은 점수,
// 쉼표로 n개면 하나씩. 개수가 안 맞으면 ok:false
export function parsePoints(raw, n) {
  const even = () => { const b = r1(100 / n), p = Array(n).fill(b); p[n - 1] = r1(100 - b * (n - 1)); return p; };
  const t = String(raw ?? '').trim();
  if (!t) return { ok: true, points: even() };
  const ps = t.split(',').map(s => s.trim()).filter(Boolean).map(Number);
  if (ps.some(v => !Number.isFinite(v) || v < 0)) return { ok: false, points: even(), why: '배점에 숫자가 아닌 값이 있어요' };
  if (ps.length === 1) return { ok: true, points: Array(n).fill(ps[0]) };
  if (ps.length === n) return { ok: true, points: ps };
  return { ok: false, points: even(), why: `배점이 ${ps.length}개예요. 문항 수(${n})와 같아야 해요` };
}

// ───── 문항 유형 ─────
// "이차함수: 1-4, 9" 줄들 → 문항마다 유형 이름(빈칸이면 ''). "1 - 4", "1~4"도 돼요
export const TAG_MAX = 30;
export function parseTags(txt, n) {
  const out = Array(n).fill('');
  for (const line of String(txt || '').split(/\r?\n/)) {
    const m = /^\s*([^:：]{1,40})\s*[:：]\s*(.+)$/.exec(line); if (!m) continue;
    const name = m[1].trim().slice(0, TAG_MAX); if (!name) continue;
    for (const part of m[2].replace(/\s*([-~])\s*/g, '$1').split(/[,\s]+/)) {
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
export const isRight = (x, r, i) => !!(+x.answers?.[i]) && +r?.answers?.[i] === +x.answers[i];
// 공동 등수: 같은 점수는 같은 등수
export const rankOf = (sorted, score) => sorted.findIndex(g => g.r.score === score) + 1;

// 반 성적: 점수순 학생, 평균·최고·최저, 문항별 정답률
export function classStats(x, st, byR) {
  const got = st.filter(s => byR[s.id]).map(s => ({ s, r: byR[s.id] })).sort((a, b) => b.r.score - a.r.score);
  const sc = got.map(g => +g.r.score), avg = sc.length ? r1(sc.reduce((a, b) => a + b, 0) / sc.length) : 0;
  const rate = Array.from({ length: x.n }, (_, i) => (got.length ? Math.round(100 * got.filter(g => isRight(x, g.r, i)).length / got.length) : 0));
  return { got, avg, hi: sc.length ? Math.max(...sc) : 0, lo: sc.length ? Math.min(...sc) : 0, rate, max: grade(x, []).max };
}

// 오답 쏠림: 틀린 학생 여럿이 같은 오답을 골랐다면 같은 오해일 가능성이 커요(정답률만으로는 안 보여요).
// got: classStats의 got. 한 오답을 2명 이상, 응시자의 30% 이상이 고른 문항만, 많이 몰린 순으로
export const CROWD = 30;
export function wrongCrowd(x, got) {
  const n = got.length, out = [];
  if (n < 3) return out;
  for (let i = 0; i < x.n; i++) {
    const ans = +x.answers?.[i];
    if (!ans) continue;
    const c = new Map();
    for (const g of got) { const v = +g.r?.answers?.[i]; if (v && v !== ans) c.set(v, (c.get(v) || 0) + 1); }
    let pick = 0, k = 0;
    for (const [v, m] of c) if (m > k || (m === k && v < pick)) { pick = v; k = m; }
    const share = Math.round(100 * k / n);
    if (k >= 2 && share >= CROWD) out.push({ q: i + 1, ans, pick, k, n, share, who: got.filter(g => +g.r?.answers?.[i] === pick).map(g => g.s) });
  }
  return out.sort((a, b) => b.share - a.share || a.q - b.q);
}

// 정답 확인: 정답을 잘못 넣었거나 문항에 오류가 있으면 점수 높은 학생들이 오히려 더 틀려요.
// got: classStats의 got(점수 높은 순). 응시 10명 이상일 때, 상위·하위 27%(3명 이상)를 나눠 봐요.
// 하위권이 상위권보다 2명 이상 더 맞힌 문항만 알려 줘요. 상위권 절반 이상이 같은 오답을 골랐으면 그 답도 같이.
export const KEY_MIN = 10;
export function keyCheck(x, got) {
  const n = got.length, out = [];
  if (n < KEY_MIN) return out;
  const m = Math.max(2, Math.round(n * 0.27)), top = got.slice(0, m), low = got.slice(-m);
  // 위·아래 점수가 겹치면(동점이 많으면) 나눈 게 의미가 없어요
  if ((+top[m - 1].r?.score || 0) <= (+low[0].r?.score || 0)) return out;
  const right = (g, i) => g.filter(o => isRight(x, o.r, i)).length, pct = (g, i) => Math.round(100 * right(g, i) / g.length);
  for (let i = 0; i < x.n; i++) {
    const ans = +x.answers?.[i];
    if (!ans) continue;
    const c = new Map();
    for (const o of top) { const v = +o.r?.answers?.[i]; if (v && v !== ans) c.set(v, (c.get(v) || 0) + 1); }
    let pick = 0, k = 0;
    for (const [v, t] of c) if (t > k || (t === k && v < pick)) { pick = v; k = t; }
    // 우연히 하위권 한두 명이 맞힌 정도로는 알리지 않아요: 하위권이 2명 이상 더 맞히고, 상위권이 2명 이상 틀려야 해요
    const tr = right(top, i), lr = right(low, i), same = k >= 2 && k * 2 >= m;
    if (lr - tr >= 2 && m - tr >= 2) out.push({ q: i + 1, ans, hi: pct(top, i), lo: pct(low, i), m, pick: same ? pick : 0, k: same ? k : 0 });
  }
  return out.sort((a, b) => (a.hi - a.lo) - (b.hi - b.lo) || a.q - b.q);
}

// 시간 부족 의심: 끝 문항들을 한 번호로 몰아 칠했거나 비워 둔 학생. 끝에서부터 같은 답(또는 빈칸)이
// 4문항 이상이고 전체의 15% 이상 이어지면 알려 줘요. 정답이 원래 같은 번호로 이어지는 구간이면 빼요.
export const RUSH_MIN = 4;
export function rushTail(x, got) {
  const out = [];
  if (!(+x.n >= 10)) return out;
  const need = Math.max(RUSH_MIN, Math.ceil(x.n * 0.15));
  const key = Array.from({ length: x.n }, (_, i) => +x.answers?.[i] || 0);
  // 정답이 없는 끝 문항(서술형 등)은 빼고, 정답 있는 마지막 문항부터 거꾸로 봐요
  let end = x.n;
  while (end > 0 && !key[end - 1]) end--;
  for (const g of got) {
    const a = Array.from({ length: x.n }, (_, i) => +g.r?.answers?.[i] || 0), v = a[end - 1];
    let len = 0;
    while (len < end && key[end - 1 - len] && a[end - 1 - len] === v) len++;
    if (len < need) continue;
    // 그 구간 정답이 대부분 같은 번호라면 몰아 칠한 게 아니라 제대로 푼 것일 수 있어요
    const hit = key.slice(end - len, end).filter(k => k === v).length;
    if (v && hit * 2 >= len) continue;
    out.push({ s: g.s, from: end - len + 1, len, v });
  }
  // 반 절반 넘게 같은 자리부터 걸리면 학생 문제가 아니라 시험·입력 문제(문항 수를 늘린 뒤 다시 채점 등)라 알리지 않아요
  const same = new Map();
  for (const o of out) same.set(o.from, (same.get(o.from) || 0) + 1);
  if (got.length >= 2 && [...same.values()].some(c => c * 2 > got.length)) return [];
  return out.sort((p, q) => q.len - p.len);
}

// 유형 분석: 반에서 약한 유형(정답률 낮은 순), 학생마다 60% 아래인 유형 중 낮은 2개
export const WEAK = 60;
export function typeAnalysis(x, st, byR) {
  const tags = (x.tags || []).slice(0, x.n), names = [...new Set(tags.filter(Boolean))];
  const got = st.filter(s => byR[s.id]);
  const pct = (r, qs) => Math.round(100 * qs.filter(i => isRight(x, r, i)).length / qs.length);
  const types = names.map(t => {
    const qs = tags.map((v, i) => (v === t ? i : -1)).filter(i => i >= 0);
    const right = got.reduce((a, s) => a + qs.filter(i => isRight(x, byR[s.id], i)).length, 0);
    return { t, qs, rate: got.length ? Math.round(100 * right / (got.length * qs.length)) : 0 };
  }).sort((a, b) => a.rate - b.rate);
  types.forEach(T => { T.low = got.filter(s => pct(byR[s.id], T.qs) < WEAK).length; });
  const people = got.map(s => {
    const r = byR[s.id];
    const weak = types.map(T => ({ ...T, mine: pct(r, T.qs) })).filter(m => m.mine < WEAK).sort((a, b) => a.mine - b.mine || a.rate - b.rate).slice(0, 2);
    return { s, r, weak };
  });
  return { names, types, got, people, untagged: tags.filter(v => !v).length + Math.max(0, x.n - tags.length) };
}

// ───── 학부모 리포트 ─────
// 한 학생의 여러 시험을 모아 "지금 어디까지 왔고, 다음 4주 무엇을 하면 되는지"를 만들어요.
// exams: 이 반 시험들(최신순 아무거나), results: { [examId]: { [rosterId]: result } }
// 고교학점제 공통과목은 학업성취율 40%가 최소 성취수준이라, 최근 평균이 이 선 아래면 따로 알려요
export const FLOOR = 40;
const pctOf = r => (+r?.max > 0 ? Math.round(100 * +r.score / +r.max) : null);
export function parentReport(student, exams, results) {
  const sid = student?.id;
  const rows = (exams || []).filter(x => x && results?.[x.id]?.[sid])
    .sort((a, b) => String(a.exam_date).localeCompare(String(b.exam_date)));
  const tries = rows.map(x => {
    const r = results[x.id][sid], all = Object.values(results[x.id]).map(pctOf).filter(v => v != null);
    return { x, r, pct: pctOf(r) ?? 0, avg: all.length ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : 0 };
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
  // 이 반 시험 중 이 학생이 결과가 없는 시험(빠진 시험). 첫 응시 전 시험은 세지 않아요(늦게 들어온 학생)
  const since = tries[0]?.x.exam_date;
  const missed = since == null ? [] : (exams || []).filter(x => x && !results?.[x.id]?.[sid] && String(x.exam_date) >= String(since) && Object.keys(results?.[x.id] || {}).length)
    .sort((a, b) => String(a.exam_date).localeCompare(String(b.exam_date)));
  // 끝부분을 몰아 칠했거나 비운 시험 수(시간 부족 의심). 반 전체로 봐야 반 모두가 같은 자리부터 빈 경우
  // (문항 수를 늘리고 다시 채점한 경우 등)를 빼고, 반 성적표 카드와 같은 학생만 세요.
  const rush = tries.filter(t => rushTail(t.x, Object.entries(results[t.x.id]).map(([id, r]) => ({ s: { id }, r }))).some(o => o.s.id === sid)).length;
  return { student, tries, types, weak, strong, now, trend, floor: now != null && now < FLOOR, plan, missed, rush };
}
// 4주 계획: 1주 가장 약한 유형 개념 다시, 2주 두 번째, 3주 섞어서, 4주 확인 시험. 약한 유형이 없으면 실력 올리기
export function planWeeks(weak, types = []) {
  const [a, b, c] = weak.map(w => w.t);
  if (!a) {
    const top = types.length ? `${types[0].t} 고난도 문항` : '심화 문항';
    return [
      { w: 1, focus: top, todo: '지금 실력을 지키면서 한 단계 어려운 문항에 도전해요' },
      { w: 2, focus: '실수 줄이기', todo: '시간을 재고 풀고, 틀린 문항은 왜 틀렸는지 한 줄로 적어요' },
      { w: 3, focus: '다음 단원 미리 보기', todo: '다음 단원 기본 문제로 미리 익혀요' },
      { w: 4, focus: '확인 시험', todo: '학원 시험으로 실력이 유지되는지 봐요' },
    ];
  }
  return [
    { w: 1, focus: a, todo: `${a} 개념을 다시 정리하고 틀린 문항을 다시 풀어요` },
    { w: 2, focus: b || a, todo: b ? `${b} 개념을 다시 정리하고, ${a} 비슷한 문항 5개로 맞춤 재시험을 봐요` : `${a} 비슷한 문항 5개로 맞춤 재시험을 보고, 틀리면 바로 풀이를 봐요` },
    { w: 3, focus: [a, b, c].filter(Boolean).join(' · '), todo: '약한 유형을 섞어서 시간 재고 풀어요' },
    { w: 4, focus: '확인 시험', todo: '학원 시험으로 약한 유형 정답률이 60%를 넘었는지 확인해요' },
  ];
}
// 학부모에게 문자·카톡으로 보낼 글(사람이 쓴 것처럼 짧게)
export function parentText(rep, { org = '', cls = '', teacher = '', note = '' } = {}) {
  const n = rep.student?.name || '학생', L = [];
  L.push(`[${org || '학원'}] ${n} 학생 학습 리포트`);
  if (!rep.tries.length) { L.push('아직 채점한 시험이 없어요.'); return L.join('\n'); }
  const t = rep.tries.at(-1);
  L.push(`최근 시험: ${t.x.title} ${r1(t.r.score)}/${r1(t.r.max)}점 (반 평균 ${t.avg}%)`);
  if (rep.tries.length > 1) L.push(`최근 ${rep.tries.length}번 시험 흐름: ${rep.tries.map(q => q.pct + '%').join(' → ')}`);
  if (rep.strong.length) L.push(`잘하는 부분: ${rep.strong.map(s => s.t).join(', ')}`);
  if (rep.weak.length) L.push(`보완할 부분: ${rep.weak.map(w => `${w.t}(${w.rate}%)`).join(', ')}`);
  if (rep.floor) L.push(`최근 평균이 ${rep.now}%예요. 학교 공통과목 최소 성취수준(40%)보다 낮아서 기초부터 함께 잡을게요.`);
  L.push('', '다음 4주 계획');
  rep.plan.forEach(p => L.push(`${p.w}주: ${p.todo}`));
  if (note.trim()) L.push('', note.trim());
  L.push('', `${cls ? cls + ' ' : ''}${teacher ? teacher + ' 선생님' : ''}`.trim());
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
  if (rep.missed?.length) L.push(`${rep.missed.at(-1).title} 등 시험 ${rep.missed.length}번을 안 봤어요. 빠진 까닭을 여쭤보기`);
  if (rep.rush) L.push(`시험 ${rep.rush}번에서 끝 문항들을 몰아 칠했거나 비웠어요. 시간이 모자랐는지, 집에서 시간을 재고 푸는지 여쭤보기`);
  if (w) L.push(`${w.t} 숙제를 집에서도 확인해 주실 수 있는지 여쭤보기`);
  if (rep.trend === 'one') L.push('시험이 한 번뿐이라 다음 시험 뒤 흐름을 다시 알려 드리겠다고 하기');
  return L.slice(0, 3);
}

// 문자 길이: 문자 서비스는 한글 2byte·영문 숫자 1byte로 세요. 90byte까지 단문(SMS), 2,000byte까지 장문(LMS)
export const smsBytes = t => [...String(t || '')].reduce((n, ch) => n + (ch.charCodeAt(0) < 128 ? 1 : 2), 0);
export const smsKind = b => (b <= 90 ? '단문' : b <= 2000 ? '장문' : '너무 김');

// 01012345678·0212345678처럼 붙은 번호는 엑셀이 숫자로 읽어 앞 0을 지우니 하이픈을 넣어요
const phone = p => { const t = String(p || '').trim(), d = t.replace(/\D/g, ''); if (!/^0\d{8,10}$/.test(d) || !/^[\d\s-]+$/.test(t)) return t; return d.replace(/^(02|01\d|0\d\d)(\d{3,4})(\d{4})$/, '$1-$2-$3'); };

// 학부모 문자 일괄 발송용 표: 문자 서비스(엑셀 업로드)에 바로 올릴 수 있게 이름·연락처·문자 내용.
// 채점한 시험이 있는 학생만, 상담 먼저 할 학생부터
export function parentSmsRows(st, exams, results, opt = {}) {
  const rows = consultOrder(st.map(s => ({ s, rep: parentReport(s, exams, results) }))).filter(r => r.rep.tries.length);
  return [['이름', '학부모 연락처', '상담 이유', '문자 내용', '문자 길이'], ...rows.map(({ s, rep }) => { const t = parentText(rep, opt), b = smsBytes(t); return [s.name, phone(s.parent_contact), consultWhy(rep), t, `${smsKind(b)} ${b}byte`]; })];
}
