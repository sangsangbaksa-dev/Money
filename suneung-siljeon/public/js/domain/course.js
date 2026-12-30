import {hasVerifiedScore} from '../lib/exam-record.js';
// 고교학점제 과목 선택: 학교가 여는 과목·희망 학과·수능실전 성적으로 학기별 과목 조합 2~3안을 만들어요 (화면 없음, 순수 계산)
// data = public/data/course-reco.json (대학별 권장 과목은 출처 있는 것만, 없으면 '미확인')

// 앞 과목을 먼저 들어야 이해하기 쉬운 과목 (2022 개정 교육과정 과목 위계)
export const PREREQ = {
  '미적분Ⅰ': '대수', '미적분Ⅱ': '미적분Ⅰ', '영어Ⅱ': '영어Ⅰ',
  '역학과 에너지': '물리학', '전자기와 양자': '물리학', '물질과 에너지': '화학', '화학 반응의 세계': '화학',
  '세포와 물질대사': '생명과학', '생물의 유전': '생명과학', '지구시스템과학': '지구과학', '행성우주과학': '지구과학',
};
// 수학 진로선택 중 '심화' 과목: 자연계열 권장이 많지만 2028 수능에는 없어요
export const DEEP_MATH = ['미적분Ⅱ', '기하'];
const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const key = s => norm(s).replace(/\s/g, '').replace(/II$/i, 'Ⅱ').replace(/I$/i, 'Ⅰ').replace(/2$/, 'Ⅱ').replace(/1$/, 'Ⅰ').toLowerCase();

// 붙여 넣은 과목 목록 → 이름 배열. 줄바꿈·탭(엑셀·한글 표에서 복사)·쉼표·세미콜론·슬래시로 나누고 번호·글머리표·학점 표시는 지워요.
// catalog 이름과 띄어쓰기·로마 숫자 표기만 다르면 catalog 이름으로 맞춰요 (예: 미적분2 → 미적분Ⅱ)
export function parseOffered(text, names = []) {
  const by = new Map(names.map(n => [key(n), n]));
  const out = [], seen = new Set();
  // 맥에서 PDF를 복사하면 한글 자모가 풀려서 와요. 붙여 놓지 않으면 목록의 과목과 하나도 맞지 않아요
  for (let s of String(text ?? '').normalize('NFC').split(/[\n\t,;/、]+/)) {
    // 학점 표시를 먼저 지워요. 번호를 먼저 지우면 "3학점" 칸이 "학점"이라는 과목으로 남아요
    s = norm(s.replace(/\(\s*\d+\s*학점\s*\)|\d+\s*학점/g, '').replace(/^[\s\-*•·○●▪︎\d.)]+/, ''));
    if (!s || s.length > 30) continue;
    // 끝에 붙은 학점 '(4)' '[4]' ' 4'는 떼고 맞춰요. '영어 1'처럼 이름에 숫자가 있으면 원래 이름이 먼저예요
    let name = by.get(key(s));
    if (!name) {
      const bare = s.replace(/\s*(\(\s*\d{1,2}\s*\)|\[\s*\d{1,2}\s*\])$/, ''), plain = bare.replace(/\s+\d{1,2}$/, '');
      name = by.get(key(bare)) || by.get(key(plain)) || bare;
    }
    const k = key(name);
    if (!seen.has(k)) { seen.add(k); out.push(name); }
  }
  return out;
}

// 희망 학과 글 → 학과 묶음(majors[].id). 먼저 적힌 묶음이 우선이에요(화학공학이 화학보다 먼저 맞게 순서를 둬요)
export function matchMajor(text, majors = []) {
  const t = norm(text).toLowerCase();
  if (!t) return null;
  return majors.find(m => (m.keys || []).some(k => t.includes(String(k).toLowerCase()))) || null;
}

// 그 학과 묶음의 대학별 권장 행. '*nat'은 자연계열 전체에 해당하는 행이에요
export function recoFor(data, major) {
  if (!major) return [];
  return (data?.reco || []).filter(r => r.major === major.id || (r.major === '*nat' && major.track === 'nat'));
}

// 권장 과목 이름 모으기: core(핵심)·rec(권장)·note 글 속에 나온 과목 이름까지
export function recoSubjects(rows, names = []) {
  const core = new Set(), rec = new Set();
  for (const r of rows) {
    (r.core || []).forEach(s => core.add(s));
    (r.rec || []).forEach(s => rec.add(s));
    for (const n of names) if (n.length > 1 && String(r.note || '').includes(n)) rec.add(n);
  }
  for (const s of core) rec.delete(s);
  return { core, rec };
}

export const suneungSet = data => new Set((data?.suneung?.areas || []).flatMap(a => a.subjects || []));
export const catalogNames = data => (data?.catalog?.groups || []).flatMap(g => g.names || []);
export function kindOf(data, name) {
  const g = (data?.catalog?.groups || []).find(x => (x.names || []).includes(name));
  return g ? { area: g.area, kind: g.kind } : { area: '기타', kind: '선택' };
}

// 수능실전 시험 기록 → 국어·수학·영어 최근 5회 평균(%)과 가장 약한 영역
export function scoreSummary(records = []) {
  const out = {};
  for (const area of ['국어', '수학', '영어']) {
    // 뒤집고 나서 날짜로 정렬해야 같은 날 여러 번 본 시험도 나중 것부터 세요
    const l = records.filter(r => String(r.subject||'').includes(area)&&hasVerifiedScore(r)).reverse().sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5);
    if (l.length) out[area] = { n: l.length, pct: Math.round(l.reduce((s, r) => s + (+r.score / +r.max) * 100, 0) / l.length) };
  }
  const areas = Object.keys(out).sort((a, b) => out[a].pct - out[b].pct);
  return { by: out, weak: areas.length > 1 && out[areas[0]].pct < out[areas[areas.length - 1]].pct ? areas[0] : areas.length === 1 ? areas[0] : '' };
}

// 남은 학기: 1학년 → 2·3학년 네 학기, 2학년 → 3학년 두 학기, 3학년 → 마지막 학기
export const semestersFor = grade => (+grade === 3 ? ['3-2'] : +grade === 2 ? ['3-1', '3-2'] : ['2-1', '2-2', '3-1', '3-2']);

const HUM_AREAS = new Set(['국어', '영어', '사회']), NAT_AREAS = new Set(['수학', '과학', '정보']);
// 과목마다 점수 매기기. w = 그 안이 무엇을 더 중요하게 보는지
function scoreOf(name, ctx, w) {
  const { area, kind } = kindOf(ctx.data, name);
  const sun = ctx.sun.has(name) ? 1 : 0, core = ctx.reco.core.has(name) ? 1 : 0, rec = ctx.reco.rec.has(name) ? 1 : 0;
  // 계열에 맞는 교과는 +1, 반대 계열의 진로 과목(물리·화학 진로선택 같은)은 -1. 경제 수학·실용 통계는 인문·상경에도 맞아요
  const humMath = ['경제 수학', '실용 통계'].includes(name);
  const fit = ctx.track === 'nat' ? (NAT_AREAS.has(area) ? 1 : kind !== '일반' && HUM_AREAS.has(area) ? -1 : 0)
    : ctx.track === 'hum' ? (HUM_AREAS.has(area) || humMath ? 1 : kind !== '일반' && NAT_AREAS.has(area) ? -1 : 0) : 0;
  const weak = sun && ctx.weak && area === ctx.weak ? 1 : 0;
  const general = kind === '일반' ? 1 : 0;
  return w.sun * sun + w.core * core + w.rec * rec + w.fit * fit + w.weak * weak + w.gen * general;
}
const depth = n => (PREREQ[n] ? 1 + depth(PREREQ[n]) : 0);

// 한 안 만들기: 점수 순으로 칸을 채우고, 고른 과목의 앞 과목이 학교에 있으면 같이 넣고, 앞 과목·일반선택부터 학기에 나눠요
function buildPlan(pool, ctx, w, slots) {
  const ranked = pool.map((n, i) => ({ n, s: scoreOf(n, ctx, w), i })).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.n);
  let pick = ranked.slice(0, slots);
  for (let guard = 0; guard < 10; guard++) {
    const need = pick.map(n => PREREQ[n]).filter(p => p && pool.includes(p) && !pick.includes(p));
    if (!need.length) break;
    const p = need[0], drop = [...pick].reverse().find(n => !pick.some(m => PREREQ[m] === n) && n !== p);
    if (pick.length >= slots && drop) pick = pick.filter(n => n !== drop);
    pick.push(p);
  }
  return pick;
}
function swapTail(pick, pool, ctx, w, seen) {
  const sc = n => scoreOf(n, ctx, w), rest = pool.filter(n => !pick.includes(n) && sc(n) >= 1).sort((a, b) => sc(b) - sc(a)); // 계열·권장·수능 어느 것에도 안 맞는 과목으로는 바꾸지 않아요
  const needed = new Set(pick.map(n => PREREQ[n]).filter(Boolean));
  const drop = pick.filter(n => !needed.has(n)).sort((a, b) => sc(a) - sc(b));
  for (let k = 1; k <= Math.min(2, rest.length, drop.length); k++) {
    const add = rest.slice(0, k).filter(n => !PREREQ[n] || pick.includes(PREREQ[n]) || !pool.includes(PREREQ[n]));
    if (!add.length) break;
    const cut = drop.filter(n => !add.some(m => PREREQ[m] === n)).slice(0, add.length); // 새로 넣을 과목의 앞 과목은 빼지 않아요
    if (cut.length < add.length) break;
    const out = pick.filter(n => !cut.includes(n)).concat(add);
    if (!seen.has([...out].sort().join('|'))) return out;
  }
  return pick;
}
function spread(pick, sems, per, ctx) {
  const lv = n => (kindOf(ctx.data, n).kind === '일반' ? 0 : 2) + depth(n) + (ctx.sun.has(n) ? 0 : 1);
  // 뒤 과목이 딸린 과목(영어Ⅰ → 영어Ⅱ)을 먼저 놓아야 둘이 같은 학기에 몰리지 않아요
  const below = n => Math.max(0, ...pick.filter(m => PREREQ[m] === n).map(m => 1 + below(m)));
  const order = [...pick].sort((a, b) => below(b) - below(a) || lv(a) - lv(b));
  const out = sems.map(label => ({ label, subjects: [] }));
  // 학기마다 per개까지 채워요. 앞 과목은 되도록 먼저 듣고, 뒤 학기에 자리가 모자랄 때만 같은 학기에 둬요
  const left = [...order], at = {};
  out.forEach((sem, k) => {
    const ready = (n, last) => { const p = PREREQ[n]; return !p || !pick.includes(p) || at[p] <= last; };
    while (left.length && sem.subjects.length < per) {
      let i = left.findIndex(n => ready(n, k - 1));
      if (i < 0 && left.length > per * (out.length - 1 - k)) i = left.findIndex(n => ready(n, k));
      if (i < 0) break;
      const [n] = left.splice(i, 1); sem.subjects.push(n); at[n] = k;
    }
  });
  out[out.length - 1].subjects.push(...left); // 고른 과목이 칸보다 많을 때도 빠뜨리지 않아요
  return out;
}

const PLANS = [
  { key: 'sun', title: '수능 함께 준비', w: { sun: 5, core: 3, rec: 1.5, fit: 1, weak: 2, gen: 0.5 } },
  { key: 'major', title: '전공 깊게', w: { sun: 2, core: 5, rec: 3, fit: 1.5, weak: 0.5, gen: 0.3 } },
  { key: 'mix', title: '균형', w: { sun: 3, core: 4, rec: 2, fit: 1.5, weak: 1, gen: 0.5 } },
];

// input: { grade, track('nat'|'hum'|''), major(majors[] 항목|null), offered:[이름], records:[기록], per(학기당 고를 과목 수) }
export function makePlans(data, input) {
  const names = catalogNames(data), sun = suneungSet(data);
  const rows = recoFor(data, input.major), reco = recoSubjects(rows, names);
  const sems = semestersFor(input.grade), per = Math.max(2, Math.min(8, +input.per || 4));
  const sc = scoreSummary(input.records || []);
  const pool = (input.offered?.length ? input.offered : names).filter(Boolean);
  const ctx = { data, sun, reco, track: input.track || input.major?.track || '', weak: sc.weak };
  const slots = Math.min(pool.length, sems.length * per);
  const seen = new Set(), plans = [];
  for (const p of PLANS) {
    let pick = buildPlan(pool, ctx, p.w, slots), sig = [...pick].sort().join('|');
    // 앞 안과 과목이 똑같으면, 이 안의 기준으로 덜 중요한 과목 2개를 고르지 않은 과목 중 나은 것으로 바꿔 봐요
    if (seen.has(sig)) { pick = swapTail(pick, pool, ctx, p.w, seen); sig = [...pick].sort().join('|'); }
    if (seen.has(sig)) continue; seen.add(sig);
    plans.push({ key: p.key, title: p.title, sems: spread(pick, sems, per, ctx), ...review(pick, ctx, pool) });
  }
  const recoAll = [...reco.core, ...reco.rec];
  return { plans, rows, reco, sems, score: sc, missing: recoAll.filter(n => !pool.includes(n)), pool };
}

// 장단점: 수능 겹침, 권장 과목 담은 정도, 심화 수학의 내신 부담, 약한 영역
function review(pick, ctx, pool) {
  const pros = [], cons = [];
  const sunIn = pick.filter(n => ctx.sun.has(n)), coreAll = [...ctx.reco.core], recAll = [...ctx.reco.rec];
  const coreIn = coreAll.filter(n => pick.includes(n)), recIn = recAll.filter(n => pick.includes(n));
  const sunOffered = pool.filter(n => ctx.sun.has(n));
  if (sunIn.length) pros.push(`2028 수능 범위 과목 ${sunIn.length}개(${sunIn.join(', ')})를 학교 수업으로 함께 공부할 수 있음`);
  const sunMiss = sunOffered.filter(n => !pick.includes(n));
  if (sunMiss.length) cons.push(`수능 범위인 ${sunMiss.join(', ')}을(를) 학교에서 듣지 않아 따로 공부해야 함`);
  if (coreAll.length) {
    if (coreIn.length === coreAll.filter(n => pool.includes(n)).length && coreIn.length) pros.push(`학교에 있는 핵심 과목 ${coreIn.length}개를 모두 포함`);
    else if (coreAll.some(n => pool.includes(n))) cons.push(`핵심 과목 중 ${coreAll.filter(n => pool.includes(n) && !pick.includes(n)).join(', ')}이(가) 빠져 있음`);
  }
  if (recIn.length) pros.push(`권장 과목 ${recIn.length}개(${recIn.slice(0, 4).join(', ')}${recIn.length > 4 ? ' 등' : ''})가 포함됨`);
  const deep = pick.filter(n => DEEP_MATH.includes(n));
  if (deep.length) cons.push(`${deep.join('·')}는 2028 수능에 없어 내신 공부 시간이 따로 필요함`);
  if (ctx.weak) {
    const w = pick.filter(n => ctx.sun.has(n) && kindOf(ctx.data, n).area === ctx.weak);
    if (w.length) pros.push(`수능실전 기록에서 가장 약한 ${ctx.weak}의 수능 과목(${w.join(', ')})이 포함됨`);
    else if (pool.some(n => ctx.sun.has(n) && kindOf(ctx.data, n).area === ctx.weak)) cons.push(`수능실전 기록에서 가장 약한 ${ctx.weak}의 수능 과목이 이 안에는 적음`);
  }
  if (!pros.length) pros.push('학교가 여는 과목 안에서 고르게 구성함');
  return { pros, cons, sunCount: sunIn.length, coreCount: coreIn.length, recCount: recIn.length };
}
