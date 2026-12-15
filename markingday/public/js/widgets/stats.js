// 성적 분석 모듈: 등급컷 · 하루 성적표 · 오답 유형 태그 · 문항 번호별 오답 지도 · 시험 일정
// 화면 모듈에서 아무것도 가져오지 않아요(순환 참조 방지). 저장소 키는 app.js와 같은 'md.' 접두사.
import { TAMGU } from '../domain/data.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mem = {};
const store = {
  get: (k, d) => { try { const v = JSON.parse(localStorage.getItem('md.' + k)); return v ?? mem[k] ?? d; } catch { return mem[k] ?? d; } },
  set: (k, v) => { try { localStorage.setItem('md.' + k, JSON.stringify(v)); } catch { mem[k] = v; } },
};
const pad = n => String(n).padStart(2, '0');
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const fin = v => v !== '' && v != null && Number.isFinite(+v);
const r1 = n => Math.round(n * 10) / 10;
const dayDiff = s => { const [y, m, d] = s.split('-').map(Number); const t = new Date(); return Math.round((new Date(y, m - 1, d) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5); };
const ddLabel = n => (n > 0 ? `D-${n}` : n === 0 ? 'D-DAY' : `D+${-n}`);
const signed = n => (n > 0 ? `+${r1(n)}` : n < 0 ? `${r1(n)}` : '±0');
const TAM = new Set([...TAMGU['사회탐구'], ...TAMGU['과학탐구'], '통합사회', '통합과학']);
const ORDER = ['국어', '수학', '영어', '한국사'];
const isTam = s => TAM.has(s);
const subOrder = s => { const i = ORDER.indexOf(s); return i >= 0 ? i : isTam(s) ? 4 : 5; };
const readRecs = () => { const R = store.get('records', []); return Array.isArray(R) ? R.filter(isObj) : []; };
const wrongQs = r => (Array.isArray(r.wrong) ? r.wrong : []).filter(isObj).map(w => +w.q).filter(q => Number.isInteger(q) && q > 0);

// ───────── 1. 등급컷 ─────────
export const getCuts = recId => { const all = store.get('cuts', {}); const c = isObj(all) ? all[recId] : null; return Array.isArray(c) ? c : null; };
const normCuts = cuts => [...Array(8)].map((_, i) => (Array.isArray(cuts) && fin(cuts[i]) ? +cuts[i] : null));
// 컷은 위 등급일수록 높아야 해요(같은 값 허용 안 함). 빈 칸은 건너뛰어요.
export function cutsValid(cuts) {
  const c = normCuts(cuts).filter(v => v !== null);
  return c.every((v, i) => v >= 0 && (i === 0 || v < c[i - 1]));
}
// cuts[k-1] = k등급 최저 원점수. 확실히 정해질 때만 등급을, 아니면 null을 돌려줘요.
export function gradeFromCuts(score, cuts) {
  if (!fin(score) || !Array.isArray(cuts)) return null;
  const c = normCuts(cuts), s = +score;
  if (!c.some(v => v !== null) || !cutsValid(c)) return null;
  for (let k = 1; k <= 8; k++) {
    if (c[k - 1] === null || s < c[k - 1]) continue;
    return k === 1 || c[k - 2] !== null ? k : null; // 바로 위 등급 컷이 비어 있으면 몇 등급인지 확정할 수 없어요
  }
  return c[7] !== null ? 9 : null;
}
export const gradeOf = rec => (rec && fin(rec.grade) && +rec.grade >= 1 && +rec.grade <= 9 ? Math.round(+rec.grade) : rec ? gradeFromCuts(rec.score, getCuts(rec.id)) : null);

export function renderCutEditor(container, rec, onSave) {
  const max = fin(rec.max) ? +rec.max : 100, saved = normCuts(getCuts(rec.id));
  container.innerHTML = `<form class="cutf" novalidate>
    <p class="muted">이 시험의 등급컷(원점수)을 아는 만큼 넣으면 등급을 계산해 드려요.</p>
    <div class="cutgrid">${saved.map((v, i) => `<label><span>${i + 1}등급</span><input name="c${i + 1}" type="number" min="0" max="${esc(max)}" step="0.1" inputmode="decimal" value="${v ?? ''}" placeholder="-" aria-label="${i + 1}등급 컷"></label>`).join('')}</div>
    <p class="cutres" aria-live="polite"></p>
    <div class="cutact"><button type="submit" class="btn pri">등급 저장</button>${saved.some(v => v !== null) ? '<button type="button" class="btn" data-clear="1">컷 지우기</button>' : ''}</div>
  </form>`;
  const form = container.querySelector('form'), out = container.querySelector('.cutres');
  const read = () => [...Array(8)].map((_, i) => { const v = form.elements['c' + (i + 1)].value.trim(); return v === '' || !Number.isFinite(+v) ? null : +v; });
  const show = () => {
    const c = read(), bad = !cutsValid(c) || c.some(v => v !== null && v > max), g = gradeFromCuts(rec.score, c);
    out.className = 'cutres' + (bad ? ' bad' : '');
    out.textContent = bad ? `위 등급 컷이 더 높아야 해요 (0~${max}점)` : !c.some(v => v !== null) ? '' : g ? `원점수 ${rec.score}점 → ${g}등급` : '컷을 더 넣으면 등급이 정해져요';
    form.querySelector('[type=submit]').disabled = bad;
    return { c, g, bad };
  };
  form.oninput = show;
  form.onsubmit = e => {
    e.preventDefault();
    const { c, g, bad } = show(); if (bad) return null;
    const all = store.get('cuts', {}), next = isObj(all) ? all : {};
    if (c.some(v => v !== null)) next[rec.id] = c; else delete next[rec.id];
    store.set('cuts', next);
    out.textContent = g ? `저장했어요 · ${g}등급` : '저장했어요';
    onSave?.(g, c);
    return g;
  };
  form.onclick = e => {
    if (!e.target.closest('[data-clear]')) return;
    const all = store.get('cuts', {}); if (isObj(all)) { delete all[rec.id]; store.set('cuts', all); }
    renderCutEditor(container, rec, onSave);
    onSave?.(null, null);
  };
  show();
}

// ───────── 2. 하루 모의고사 성적표 ─────────
function dayGroups(records, type) {
  const g = {};
  for (const r of records) if (isObj(r) && r.type === type && isDay(r.date)) (g[r.date] ||= {})[r.subject] = r; // 같은 날 같은 과목은 마지막 기록
  return g;
}
// 최근 5회 점수(만점 대비 %)를 작은 꺾은선으로, 지금까지 최고 점수와 함께
function trendCell(hist) {
  const h = Array.isArray(hist) ? hist : [];
  if (!h.length) return '<td class="rctr">-</td>';
  const best = r1(Math.max(...h.map(r => +r.score))), last = h.slice(-5), pc = last.map(r => Math.max(0, Math.min(100, (+r.score / +r.max) * 100)));
  const label = `최근 ${last.length}회 ${last.map(r => r1(+r.score)).join('→')}점, 최고 ${best}점`;
  if (pc.length < 2) return `<td class="rctr" aria-label="${esc(label)}"><small>최고 ${best}</small></td>`;
  const W = 56, H = 18, lo = Math.min(...pc), hi = Math.max(...pc), span = hi - lo || 1;
  const pts = pc.map((v, i) => [r1((i * (W - 4)) / (pc.length - 1) + 2), r1(hi === lo ? H / 2 : H - 3 - ((v - lo) / span) * (H - 6))]);
  const dir = pc[pc.length - 1] - pc[0], cls = dir > 0 ? 'up' : dir < 0 ? 'down' : '';
  const [lx, ly] = pts[pts.length - 1];
  return `<td class="rctr"><span class="spark ${cls}" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false"><polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${lx}" cy="${ly}" r="2.2"/></svg></span><small>최고 ${best}</small></td>`;
}
export function renderReportCard(container, records, { type = 'suneung', date } = {}) {
  const G = dayGroups(Array.isArray(records) ? records : [], type), days = Object.keys(G).sort();
  if (!days.length) { container.innerHTML = `<div class="card rcard empty"><p>수능 모의고사를 치르고 채점하면 날짜별 성적표를 만들어 드려요.</p></div>`; return; }
  const pick = days.includes(date) ? date : days.includes(container.dataset.rcDate) ? container.dataset.rcDate : days[days.length - 1];
  container.dataset.rcDate = pick;
  const subs = Object.keys(G[pick]).sort((a, b) => subOrder(a) - subOrder(b) || a.localeCompare(b));
  const prevOf = s => { for (let i = days.indexOf(pick) - 1; i >= 0; i--) if (G[days[i]][s]) return G[days[i]][s]; return null; };
  const histOf = s => days.slice(0, days.indexOf(pick) + 1).map(d => G[d][s]).filter(r => r && fin(r.score) && +r.max > 0);
  const rows = subs.map(s => { const r = G[pick][s], p = prevOf(s); return { s, r, p, g: gradeOf(r), d: p ? +r.score - +p.score : null, h: histOf(s) }; });
  const sum = list => ({ cur: list.reduce((a, x) => a + (+x.r.score || 0), 0), max: list.reduce((a, x) => a + (+x.r.max || 0), 0), d: list.some(x => x.d !== null) ? list.reduce((a, x) => a + (x.d ?? 0), 0) : null, n: list.filter(x => x.d !== null).length });
  const kst = rows.filter(x => x.s === '국어' || x.s === '수학' || isTam(x.s)), tot = sum(rows), k = sum(kst);
  const graded = rows.filter(x => x.g), avgG = graded.length ? r1(graded.reduce((a, x) => a + x.g, 0) / graded.length) : null;
  const dcell = d => (d === null ? '<td class="rcd">-</td>' : `<td class="rcd ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${signed(d)}</td>`);
  const name = store.get('name', '');
  container.innerHTML = `<div class="card rcard">
    <div class="ch noprint"><h3>모의고사 성적표</h3>${days.length > 1 ? `<label class="rcpick"><span class="muted">날짜</span><select aria-label="성적표 날짜">${days.slice().reverse().map(d => `<option value="${esc(d)}" ${d === pick ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select></label>` : ''}</div>
    <div class="rchead"><b>${esc(pick)} 모의고사 성적표</b>${name ? `<span>성명 ${esc(name)}</span>` : ''}</div>
    <div class="rcwrap"><table class="rctbl">
      <thead><tr><th scope="col">과목</th><th scope="col">원점수</th><th scope="col">등급</th><th scope="col">지난번</th><th scope="col">추이</th></tr></thead>
      <tbody>${rows.map(x => `<tr><th scope="row">${esc(x.s)}${x.r.choice && x.r.choice !== x.s ? `<small>${esc(x.r.choice)}</small>` : ''}</th><td><b>${esc(r1(+x.r.score || 0))}</b><small>/${esc(x.r.max)}</small></td><td>${x.g ? `${x.g}<small>등급</small>` : '-'}</td>${dcell(x.d)}${trendCell(x.h)}</tr>`).join('')}</tbody>
      <tfoot>${kst.length ? `<tr><th scope="row">국수탐 합</th><td><b>${r1(k.cur)}</b><small>/${r1(k.max)}</small></td><td></td>${dcell(k.d)}<td></td></tr>` : ''}
        <tr><th scope="row">전체 합</th><td><b>${r1(tot.cur)}</b><small>/${r1(tot.max)}</small></td><td>${avgG ? `<small>평균 ${avgG}</small>` : ''}</td>${dcell(tot.d)}<td></td></tr></tfoot>
    </table></div>
    <p class="muted rcnote">지난번 칸은 과목마다 바로 전 모의고사와 비교해요 · 추이는 최근 5회 백분율${tot.n ? ` · 합계는 비교할 수 있는 ${tot.n}과목만 더했어요` : ''}.</p>
  </div>`;
  const sel = container.querySelector('select');
  if (sel) sel.onchange = () => renderReportCard(container, records, { type, date: sel.value });
}

// ───────── 3. 오답 유형 태그 ─────────
export const TAGS = ['개념 부족', '계산 실수', '문제 잘못 읽음', '시간 부족', '마킹 실수', '찍음'];
const TIPS = {
  '개념 부족': '교과서 개념부터 다시 정리해 보세요.',
  '계산 실수': '검산할 시간을 마지막에 5분 남겨 두세요.',
  '문제 잘못 읽음': '발문의 "옳지 않은 것"·조건에 밑줄을 그어 보세요.',
  '시간 부족': '쉬운 문항부터 풀고 어려운 문항은 표시 후 넘기세요.',
  '마킹 실수': '마킹은 다섯 문항마다 바로바로 옮기세요.',
  '찍음': '찍은 문항 단원을 오답노트에 적어 두면 약점이 보여요.',
};
const josa = w => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 ? '이' : '가'; };
export const cleanTags = v => (Array.isArray(v) ? [...new Set(v.filter(t => TAGS.includes(t)))] : []);
export const getTags = noteId => { const st = store.get('notes', {}); return isObj(st) && isObj(st[noteId]) ? cleanTags(st[noteId].tags) : []; };
export function toggleTag(noteId, tag) {
  if (!TAGS.includes(tag)) return getTags(noteId);
  const st = store.get('notes', {}), all = isObj(st) ? st : {}, cur = isObj(all[noteId]) ? all[noteId] : {};
  const tags = cleanTags(cur.tags), next = tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag];
  all[noteId] = { ...cur, tags: next }; // 다른 칸(status·unit·memo·ai…)은 그대로 둬요
  store.set('notes', all);
  return next;
}
export function renderTagPicker(container, noteId) {
  const on = getTags(noteId);
  container.innerHTML = `<div class="tagp" role="group" aria-label="틀린 이유">${TAGS.map(t => `<button type="button" class="tagb ${on.includes(t) ? 'on' : ''}" data-tag="${esc(t)}" aria-pressed="${on.includes(t)}">${esc(t)}</button>`).join('')}</div>`;
  container.querySelector('.tagp').onclick = e => {
    const b = e.target.closest('[data-tag]'); if (!b) return;
    e.stopPropagation();
    const next = toggleTag(noteId, b.dataset.tag), now = next.includes(b.dataset.tag);
    b.classList.toggle('on', now); b.setAttribute('aria-pressed', String(now));
  };
}
export function tagCounts(subject = '전체', records = readRecs()) {
  const st = store.get('notes', {}), bySub = {}, counts = Object.fromEntries(TAGS.map(t => [t, 0]));
  for (const r of records) if (isObj(r)) bySub[String(r.id)] = r.subject;
  let notes = 0;
  if (isObj(st)) for (const [id, n] of Object.entries(st)) {
    const rid = id.slice(0, id.lastIndexOf(':'));
    if (!isObj(n) || !(rid in bySub) || (subject !== '전체' && bySub[rid] !== subject)) continue;
    const tags = cleanTags(n.tags); if (!tags.length) continue;
    notes++; tags.forEach(t => counts[t]++);
  }
  return { counts, notes };
}
export function renderTagStats(container, subject = '전체', records) {
  const { counts, notes } = tagCounts(subject, Array.isArray(records) ? records : readRecs());
  if (!notes) { container.innerHTML = `<div class="tagst"><p class="muted">오답노트에서 틀린 이유를 고르면 ${subject === '전체' ? '' : `${esc(subject)} `}실수 유형을 모아 보여 드려요.</p></div>`; return; }
  const list = TAGS.map(t => [t, counts[t]]).sort((a, b) => b[1] - a[1]), top = list.filter(x => x[1] === list[0][1]).map(x => x[0]);
  container.innerHTML = `<div class="tagst"><p class="tagtake"><b>${esc(top.join('·'))}</b>${josa(top[top.length - 1])} 가장 많아요.</p>
    <ol class="tagtips" aria-label="많이 나온 실수와 고치는 법">${list.filter(x => x[1] > 0).slice(0, 3).map(([t, n]) => `<li><b>${esc(t)}<small> ${n}문항</small></b><span>${esc(TIPS[t])}</span></li>`).join('')}</ol>
    ${list.map(([t, n]) => { const p = Math.round((n / notes) * 100); return `<div class="goalrow"><span>${esc(t)}</span><div class="meter warn"><i style="width:${p}%"></i></div><b>${n}<small> · ${p}%</small></b></div>`; }).join('')}
    <p class="muted">이유를 고른 ${notes}문항 기준 · 한 문항에 여러 이유를 고를 수 있어요</p></div>`;
}

// ───────── 4. 문항 번호별 오답 지도 ─────────
export function heatData(records, subject) {
  const rs = (Array.isArray(records) ? records : []).filter(r => isObj(r) && r.subject === subject && +r.total > 0);
  const total = Math.min(200, Math.max(0, ...rs.map(r => Math.round(+r.total)))), cells = [];
  for (let q = 1; q <= total; q++) {
    const n = rs.filter(r => +r.total >= q).length, w = rs.filter(r => +r.total >= q && wrongQs(r).includes(q)).length;
    cells.push({ q, n, w, rate: n ? w / n : 0 });
  }
  return { n: rs.length, cells, top: cells.filter(c => c.w).sort((a, b) => b.w - a.w || b.rate - a.rate || a.q - b.q).slice(0, 5) };
}
const level = rate => (rate <= 0 ? 0 : Math.min(5, Math.ceil(rate * 5)));
// 10문항씩 묶은 구간별 오답률: 어느 구간(후반 고난도 등)에서 자주 무너지는지
const SEC_TIP = ['앞 번호 쉬운 문항부터 실수 없이 확실히 가져가세요.', '중반 문항은 풀이 시간을 재며 연습해 보세요.', '후반 고난도 구간에 시간을 남기도록 앞을 빠르게 풀어 보세요.'];
function secHtml(cells) {
  const secs = [];
  for (let i = 0; i < cells.length; i += 10) {
    const g = cells.slice(i, i + 10), n = g.reduce((a, c) => a + c.n, 0), w = g.reduce((a, c) => a + c.w, 0);
    secs.push({ a: g[0].q, b: g[g.length - 1].q, rate: n ? w / n : 0, w });
  }
  if (secs.length < 2 || !secs.some(x => x.w)) return '';
  const worst = secs.reduce((m, x) => (x.rate > m.rate ? x : m)), wi = secs.indexOf(worst);
  const tip = SEC_TIP[wi === 0 ? 0 : wi === secs.length - 1 ? 2 : 1];
  return `<div class="heatsec"><p class="heatsecmsg"><b>${worst.a}~${worst.b}번</b> 구간 오답률이 가장 높아요 (${Math.round(worst.rate * 100)}%). ${esc(tip)}</p>
    <div class="secbars">${secs.map(x => { const p = Math.round(x.rate * 100); return `<div class="secbar ${x === worst ? 'worst' : ''}" aria-label="${x.a}~${x.b}번 오답률 ${p}%"><i style="height:${Math.max(4, p)}%"></i><span>${x.a}~${x.b}</span><b>${p}%</b></div>`; }).join('')}</div></div>`;
}
export function renderHeatmap(container, records, subject) {
  const { n, cells, top } = heatData(records, subject);
  if (!n) { container.innerHTML = `<div class="heatw"><p class="muted">${esc(subject)} 기록이 쌓이면 번호별로 얼마나 자주 틀리는지 보여 드려요.</p></div>`; return; }
  container.innerHTML = `<div class="heatw">
    <p class="muted">${esc(subject)} ${n}회 기준 · 진할수록 자주 틀린 번호</p>
    <div class="heat" role="list">${cells.map(c => `<span role="listitem" class="hc l${level(c.rate)}" title="${c.q}번 · ${c.n}회 중 ${c.w}회 틀림 (${Math.round(c.rate * 100)}%)" aria-label="${c.q}번 ${c.n}회 중 ${c.w}회 틀림">${c.q}</span>`).join('')}</div>
    ${secHtml(cells)}
    <div class="heatleg" aria-hidden="true"><span>안 틀림</span>${[0, 1, 2, 3, 4, 5].map(l => `<i class="hc l${l}"></i>`).join('')}<span>매번 틀림</span></div>
    <h3 class="mt">가장 자주 틀리는 번호</h3>
    ${top.length ? `<ol class="heattop">${top.map(c => `<li><b>${c.q}번</b><span>${c.n}회 중 ${c.w}회 · ${Math.round(c.rate * 100)}%</span></li>`).join('')}</ol>` : '<p class="muted">아직 틀린 번호가 없어요. 지금처럼만 가요!</p>'}
  </div>`;
}

// ───────── 5. 다가오는 시험 일정 ─────────
export const EXAM_PRESETS = ['모의고사', '학력평가', '중간고사', '기말고사', '수능'];
export const examList = () => { const l = store.get('exams', []); return (Array.isArray(l) ? l : []).filter(x => isObj(x) && isDay(x.date) && x.name).sort((a, b) => a.date.localeCompare(b.date) || String(a.name).localeCompare(String(b.name))); };
export function nextExam() {
  const t = ymd(), x = examList().find(e => e.date >= t);
  return x ? { ...x, dday: dayDiff(x.date) } : null;
}
// 과목마다 최근 3회 평균(만점 대비 %)이 가장 낮은 과목. 과목이 2개 이상일 때만.
function weakest(records = readRecs()) {
  const by = {};
  for (const r of records) if (r.subject && fin(r.score) && +r.max > 0 && isDay(r.date)) (by[r.subject] ||= []).push(r);
  const avg = Object.entries(by).map(([s, l]) => { const last = l.sort((a, b) => a.date.localeCompare(b.date)).slice(-3); return { s, p: Math.round(last.reduce((a, r) => a + Math.min(100, (+r.score / +r.max) * 100), 0) / last.length) }; });
  if (avg.length < 2) return null;
  const m = avg.reduce((a, b) => (b.p < a.p ? b : a));
  return Number.isFinite(m.p) ? m : null;
}
export function renderNextExam(container) {
  const x = nextExam();
  if (!x) { container.innerHTML = ''; return; }
  const w = weakest(), soon = x.dday <= 7;
  const tip = w ? `약한 과목 <b>${esc(w.s)}</b>(최근 평균 ${w.p}%)부터 오답노트로 복습해 보세요` : soon ? '시험 시간에 맞춰 실전 연습을 한 번 더 해 보세요' : '';
  container.innerHTML = `<div class="nextex"><span class="muted">다음 시험</span><b>${esc(x.name)}</b><span class="pill ${soon ? 'soon' : ''}">${ddLabel(x.dday)}</span></div>${tip ? `<small class="nextrev">${x.dday > 0 ? `${x.dday}일 남았어요 · ` : '오늘이에요 · '}${tip}</small>` : ''}`;
}
export function renderExamCalendar(container) {
  const t = ymd(), all = examList(), up = all.filter(e => e.date >= t), past = all.filter(e => e.date < t).reverse();
  const item = e => { const d = dayDiff(e.date); return `<li class="exi ${d < 0 ? 'past' : ''}" data-id="${esc(e.id ?? '')}" data-k="${esc(e.date + '|' + e.name)}">
      <span class="exdd ${d >= 0 && d <= 7 ? 'soon' : ''}">${ddLabel(d)}</span>
      <div class="exbody"><b>${esc(e.name)}</b><small>${esc(e.date)}${e.memo ? ` · ${esc(e.memo)}` : ''}</small></div>
      <span class="exdel"><button type="button" class="link danger" data-ask="1">지우기</button><span class="exconf" hidden><span>지울까요?</span><button type="button" class="link danger" data-del="1">지우기</button><button type="button" class="link" data-no="1">취소</button></span></span></li>`; };
  container.innerHTML = `<div class="excal">
    <form class="exadd" novalidate>
      <div class="chips exchips">${EXAM_PRESETS.map(p => `<button type="button" class="chipb" data-preset="${esc(p)}">${esc(p)}</button>`).join('')}</div>
      <div class="row"><label>시험 이름 <input name="name" maxlength="20" placeholder="예: 6월 모의평가" required></label><label>날짜 <input name="date" type="date" min="${t}" required></label></div>
      <label>메모 (선택) <input name="memo" maxlength="40" placeholder="예: 시험 범위 수열까지"></label>
      <p class="exmsg" aria-live="polite"></p>
      <button type="submit" class="btn pri">시험 추가</button>
    </form>
    ${up.length ? `<ul class="exlist">${up.map(item).join('')}</ul>` : '<p class="muted">다가오는 시험을 추가하면 D-day를 세어 드려요.</p>'}
    ${past.length ? `<details class="expast"><summary class="muted">지난 시험 ${past.length}개</summary><ul class="exlist">${past.map(item).join('')}</ul></details>` : ''}
  </div>`;
  const form = container.querySelector('form'), msg = container.querySelector('.exmsg');
  form.onclick = e => { const b = e.target.closest('[data-preset]'); if (!b) return; form.elements.name.value = b.dataset.preset; form.elements.name.focus?.(); };
  form.onsubmit = e => {
    e.preventDefault();
    const name = form.elements.name.value.trim().slice(0, 20), date = form.elements.date.value, memo = form.elements.memo.value.trim().slice(0, 40);
    if (!name) { msg.textContent = '시험 이름을 적어 주세요'; return; }
    if (!isDay(date)) { msg.textContent = '날짜를 골라 주세요'; return; }
    if (date < t) { msg.textContent = '오늘이나 그 뒤 날짜를 골라 주세요'; return; }
    const l = store.get('exams', []);
    const list = (Array.isArray(l) ? l : []).filter(isObj).slice(-99);
    list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, date, memo });
    store.set('exams', list);
    renderExamCalendar(container);
  };
  container.querySelectorAll('.exi').forEach(li => li.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const conf = li.querySelector('.exconf'), ask = li.querySelector('[data-ask]');
    if (b.dataset.ask) { conf.hidden = false; ask.hidden = true; }
    if (b.dataset.no) { conf.hidden = true; ask.hidden = false; }
    if (b.dataset.del) { const l = store.get('exams', []), id = li.dataset.id, k = li.dataset.k; store.set('exams', (Array.isArray(l) ? l : []).filter(x => !isObj(x) || (id ? String(x.id ?? '') !== id : x.id != null || `${x.date}|${x.name}` !== k))); renderExamCalendar(container); }
  });
}

// ───────── 백업 ─────────
// 백업 파일에 { cuts, exams }를 더하고, 불러올 때 형식이 맞는 것만 받아요.
export const exportStats = () => ({ cuts: store.get('cuts', {}), exams: examList() });
export function importStats(d) {
  if (!isObj(d)) return;
  if (isObj(d.cuts)) {
    const cur = store.get('cuts', {}), add = {};
    for (const [k, v] of Object.entries(d.cuts)) if (k.length <= 40 && Array.isArray(v) && cutsValid(v)) add[k] = normCuts(v);
    store.set('cuts', { ...add, ...(isObj(cur) ? cur : {}) });
  }
  if (Array.isArray(d.exams)) {
    const cur = examList(), ids = new Set(cur.map(x => String(x.id)));
    const add = d.exams.filter(x => isObj(x) && isDay(x.date) && x.name && x.id != null && !ids.has(String(x.id)) && ids.add(String(x.id)))
      .map(x => ({ id: String(x.id).slice(0, 40), name: String(x.name).slice(0, 20), date: x.date, memo: String(x.memo ?? '').slice(0, 40) }));
    store.set('exams', cur.concat(add).slice(-100));
  }
}
