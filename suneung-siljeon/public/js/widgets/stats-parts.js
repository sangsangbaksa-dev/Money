// 오답 유형 태그 · 문항 번호별 오답 지도 (stats.js에서 다시 내보내요)
// widgets끼리는 서로 import하지 않는 규칙이라 순수 공통 오답 키 도우미만 가져옵니다.
import { eachWrongNumber, noteState, noteStateById, legacyNoteIndex } from '../lib/note-record.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mem = {};
let store = {
  get: (k, d) => { if (k in mem) return mem[k] ?? d; try { const v = JSON.parse(localStorage.getItem('md.' + k)); return v ?? mem[k] ?? d; } catch { return mem[k] ?? d; } },
  set: (k, v) => { try { localStorage.setItem('md.' + k, JSON.stringify(v)); delete mem[k]; } catch { mem[k] = v; } },
};
// 앱이 시작할 때 core 저장소를 넘겨 줘요(계정 동기화·저장 공간 부족 안내를 같이 타도록). 안 넘기면 위의 작은 저장소를 써요
export const useStoreParts = s => { if (s?.get && s?.set) store = s; };
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const readRecs = () => { const R = store.get('records', []); return Array.isArray(R) ? R.filter(isObj) : []; };
const wrongQs = r => (Array.isArray(r.wrong) ? r.wrong : []).filter(isObj).map(w => +w.q).filter(q => Number.isInteger(q) && q > 0);

// ───────── 3. 오답 유형 태그 ─────────
export const TAGS = ['개념 부족', '계산 실수', '문제 잘못 읽음', '시간 부족', '마킹 실수', '찍음'];
const TIPS = {
  '개념 부족': '교과서 개념부터 다시 정리해 보세요.',
  '계산 실수': '검산할 시간을 마지막에 5분 남겨 두세요.',
  '문제 잘못 읽음': '발문의 "옳지 않은 것"·조건에 밑줄을 그어 보세요.',
  '시간 부족': '쉬운 문항부터 풀고 어려운 문항은 표시 후 넘기세요.',
  '마킹 실수': '마킹은 다섯 문항마다 바로바로 옮기세요.',
  '찍음': '찍은 문항 단원을 오답노트에 적어 두면 약점이 보입니다.',
};
const josa = w => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 ? '이' : '가'; };
export const cleanTags = v => (Array.isArray(v) ? [...new Set(v.filter(t => TAGS.includes(t)))] : []);
export const getTags = noteId => { const st = store.get('notes', {}); return cleanTags(noteStateById(st,noteId,readRecs()).tags); };
export function toggleTag(noteId, tag) {
  if (!TAGS.includes(tag)) return getTags(noteId);
  const st = store.get('notes', {}), all = isObj(st) ? st : {}, cur = noteStateById(all,noteId,readRecs());
  const tags = cleanTags(cur.tags), next = tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag];
  all[noteId] = { ...cur, tags: next }; // 다른 칸(status·unit·memo·ai…)은 그대로 둬요
  store.set('notes', all);
  return next;
}
// tags: 이미 읽어 둔 태그가 있으면 넘겨요. 카드마다 오답노트 전체를 다시 읽으면 기록이 많을 때 느려져요
export function renderTagPicker(container, noteId, tags) {
  const on = tags ?? getTags(noteId);
  container.innerHTML = `<div class="tagp" role="group" aria-label="틀린 이유">${TAGS.map(t => `<button type="button" class="tagb ${on.includes(t) ? 'on' : ''}" data-tag="${esc(t)}" aria-pressed="${on.includes(t)}">${esc(t)}</button>`).join('')}</div>`;
  container.querySelector('.tagp').onclick = e => {
    const b = e.target.closest('[data-tag]'); if (!b) return;
    e.stopPropagation();
    const next = toggleTag(noteId, b.dataset.tag), now = next.includes(b.dataset.tag);
    b.classList.toggle('on', now); b.setAttribute('aria-pressed', String(now));
  };
}
export function tagCounts(subject = '전체', records = readRecs()) {
  const st = store.get('notes', {}), counts = Object.fromEntries(TAGS.map(t => [t, 0])), seen = new Set();
  let notes = 0;
  const legacyIndex=legacyNoteIndex(st);
  if (isObj(st) && Object.keys(st).length) for(const r of records){
    if(!isObj(r)||subject!=='전체'&&r.subject!==subject)continue;
    eachWrongNumber(r,(_,q,aliases)=>{
      const id=String(r.id)+':'+q;
      if(seen.has(id))return;seen.add(id);
      const tags=cleanTags(noteState(st,id,aliases,legacyIndex).tags);
      if(!tags.length)return;
      notes++;tags.forEach(t=>counts[t]++);
    });
  }
  return { counts, notes };
}
export function renderTagStats(container, subject = '전체', records) {
  const { counts, notes } = tagCounts(subject, Array.isArray(records) ? records : readRecs());
  if (!notes) { container.innerHTML = `<div class="tagst"><p class="muted">오답노트에서 틀린 이유를 고르면 ${subject === '전체' ? '' : `${esc(subject)} `}실수 유형을 모아 보여 드립니다.</p></div>`; return; }
  const list = TAGS.map(t => [t, counts[t]]).sort((a, b) => b[1] - a[1]), top = list.filter(x => x[1] === list[0][1]).map(x => x[0]);
  container.innerHTML = `<div class="tagst"><p class="tagtake"><b>${esc(top.join('·'))}</b>${josa(top[top.length - 1])} 가장 많습니다.</p>
    <ol class="tagtips" aria-label="많이 나온 실수와 고치는 법">${list.filter(x => x[1] > 0).slice(0, 3).map(([t, n]) => `<li><b>${esc(t)}<small> ${n}문항</small></b><span>${esc(TIPS[t])}</span></li>`).join('')}</ol>
    ${list.map(([t, n]) => { const p = Math.round((n / notes) * 100); return `<div class="goalrow"><span>${esc(t)}</span><div class="meter warn"><i style="width:${p}%"></i></div><b>${n}<small> · ${p}%</small></b></div>`; }).join('')}
    <p class="muted">이유를 고른 ${notes}문항 기준 · 한 문항에 여러 이유를 고를 수 있습니다</p></div>`;
}

// ───────── 4. 문항 번호별 오답 지도 ─────────
// 기록의 qt는 { 문항번호: 초 }예요. 없거나 배열·이상한 값이면 그 기록은 건너뛰어요
function qtOf(r) {
  if (!isObj(r.qt)) return null;
  const m = {};
  for (const [k, v] of Object.entries(r.qt)) { const q = Number(k), t = Number(v); if (Number.isInteger(q) && q >= 1 && q <= 200 && v !== null && v !== '' && Number.isFinite(t) && t >= 0) m[q] = t; }
  return Object.keys(m).length ? m : null;
}
// 번호별 평균 시간과 '오래 걸리고 자주 틀린 번호'. 시간 기록 있는 시험이 2회 미만이면 문장 없음
function timeData(rs, cells) {
  const out = { count: 0, slowWrong: [] }, sums = new Float64Array(201), counts = new Uint32Array(201);
  for (const r of rs) {
    const m = qtOf(r); if (!m) continue;
    out.count++;
    for (const [q, t] of Object.entries(m)) { sums[q] += t; counts[q]++; }
  }
  const avg = {};
  for (const c of cells) if (counts[c.q]) { avg[c.q] = sums[c.q] / counts[c.q]; c.avg = Math.round(avg[c.q]); }
  const all = Object.values(avg);
  if (out.count < 2 || !all.length) return out;
  const mean = all.reduce((a, b) => a + b, 0) / all.length;
  out.slowWrong = cells.filter(c => avg[c.q] !== undefined && avg[c.q] >= mean * 1.5 && c.rate >= 0.4).sort((a, b) => avg[b.q] - avg[a.q] || a.q - b.q).slice(0, 3);
  out.slowWrong.sort((a, b) => a.q - b.q);
  return out;
}
const fmtSec = s => { const t = Math.round(s), m = Math.floor(t / 60), r = t % 60; return m ? (r ? `${m}분 ${r}초` : `${m}분`) : `${t}초`; };
export function heatData(records, subject) {
  const rs = (Array.isArray(records) ? records : []).filter(r => isObj(r) && r.subject === subject && +r.total > 0);
  // 각 시험의 마지막 번호까지만 분모에 포함해요. 번호별로 모든 시험을 다시 읽지 않습니다.
  let total = 0;
  const coverage = new Int32Array(202), wrong = new Uint32Array(201), cells = [];
  for (const r of rs) {
    total = Math.max(total, Math.min(200, Math.round(+r.total)));
    const end = Math.min(200, Math.floor(+r.total));
    coverage[1]++; coverage[end + 1]--;
    for (const q of new Set(wrongQs(r))) if (q <= end) wrong[q]++;
  }
  let n = 0;
  for (let q = 1; q <= total; q++) {
    n += coverage[q]; const w = wrong[q];
    cells.push({ q, n, w, rate: n ? w / n : 0 });
  }
  const timed = timeData(rs, cells);
  return { n: rs.length, cells, timed, slowWrong: timed.slowWrong, top: cells.filter(c => c.w).sort((a, b) => b.w - a.w || b.rate - a.rate || a.q - b.q).slice(0, 5) };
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
  const pc = x => Math.round(x.rate * 100), worst = secs.reduce((m, x) => (x.rate > m.rate ? x : m)), wi = secs.indexOf(worst), same = secs.filter(x => pc(x) === pc(worst)); // 오답률이 같은 구간이 여럿이면 하나만 짚지 않아요
  const tip = SEC_TIP[wi === 0 ? 0 : wi === secs.length - 1 ? 2 : 1];
  return `<div class="heatsec"><p class="heatsecmsg">${same.length > 1 ? `<b>${same.map(x => `${x.a}~${x.b}번`).join(', ')}</b> 구간 오답률이 ${pc(worst)}%로 같습니다.` : `<b>${worst.a}~${worst.b}번</b> 구간 오답률이 가장 높습니다 (${pc(worst)}%). ${esc(tip)}`}</p>
    <div class="secbars">${secs.map(x => { const p = Math.round(x.rate * 100); return `<div class="secbar ${same.includes(x) ? 'worst' : ''}" aria-label="${x.a}~${x.b}번 오답률 ${p}%"><i style="height:${Math.max(4, p)}%"></i><span>${x.a}~${x.b}</span><b>${p}%</b></div>`; }).join('')}</div></div>`;
}
function slowHtml(list) {
  if (!list?.length) return '';
  const t = Math.round(list.reduce((a, c) => a + c.avg, 0) / list.length), r = Math.round(list.reduce((a, c) => a + c.rate, 0) / list.length * 100);
  return `<p class="heatslow">오래 걸리고 자주 틀린 번호: <b>${list.map(c => c.q).join('·')}번</b> (평균 ${fmtSec(t)}, 오답률 ${r}%)</p>`;
}
export function renderHeatmap(container, records, subject, data = heatData(records, subject)) {
  const { n, cells, top, slowWrong } = data;
  if (!n) { container.innerHTML = `<div class="heatw"><p class="muted">${esc(subject)} 기록이 쌓이면 번호별로 얼마나 자주 틀리는지 보여 드립니다.</p></div>`; return; }
  container.innerHTML = `<div class="heatw">
    <p class="muted">${esc(subject)} ${n}회 기준 · 진할수록 자주 틀린 번호</p>
    <div class="heat" role="list">${cells.map(c => `<span role="listitem" class="hc l${level(c.rate)}" title="${c.q}번 · ${c.n}회 중 ${c.w}회 틀림 (${Math.round(c.rate * 100)}%)${c.avg !== undefined ? ` · 평균 ${fmtSec(c.avg)}` : ''}" aria-label="${c.q}번 ${c.n}회 중 ${c.w}회 틀림${c.avg !== undefined ? `, 평균 ${fmtSec(c.avg)}` : ''}">${c.q}</span>`).join('')}</div>
    ${slowHtml(slowWrong)}
    ${secHtml(cells)}
    <div class="heatleg" aria-hidden="true"><span>안 틀림</span>${[0, 1, 2, 3, 4, 5].map(l => `<i class="hc l${l}"></i>`).join('')}<span>매번 틀림</span></div>
    <h3 class="mt">가장 자주 틀리는 번호</h3>
    ${top.length ? `<ol class="heattop">${top.map(c => `<li><b>${c.q}번</b><span>${c.n}회 중 ${c.w}회 · ${Math.round(c.rate * 100)}%</span></li>`).join('')}</ol>` : '<p class="muted">아직 틀린 번호가 없습니다. 지금처럼만 진행하면 됩니다.</p>'}
  </div>`;
}
