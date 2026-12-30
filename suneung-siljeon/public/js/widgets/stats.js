import { validDay as isDay } from '../lib/calendar-day.js';
import {accountGuard} from '../lib/account-task.js';
import {RECORD_ID_MAX} from '../lib/clean-record.js';
// 성적 분석 모듈: 등급컷 · 하루 성적표 · 시험 일정 (오답 태그·오답 지도는 stats-parts.js, 여기서 다시 내보내요)
// 화면 모듈에서 아무것도 가져오지 않아요(순환 참조 방지). 저장소 키는 app.js와 같은 'md.' 접두사.
import { TAMGU } from '../domain/data.js';
import { sameExam, orderedRecords, latestComparable, hasVerifiedScore, SCORE_UNCONFIRMED } from '../lib/exam-record.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mem = {};
let store = {
  get: (k, d) => { if (k in mem) return mem[k] ?? d; try { const v = JSON.parse(localStorage.getItem('md.' + k)); return v ?? mem[k] ?? d; } catch { return mem[k] ?? d; } },
  set: (k, v, { durable = false } = {}) => { try { localStorage.setItem('md.' + k, JSON.stringify(v)); delete mem[k]; if (durable) return true; } catch { if (durable) return false; mem[k] = v; } },
};
const pad = n => String(n).padStart(2, '0');
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const fin = v => v !== '' && v != null && Number.isFinite(+v);
const r2 = n => Math.round(n * 100) / 100;
const dayDiff = s => { const [y, m, d] = s.split('-').map(Number); const t = new Date(); return Math.round((new Date(y, m - 1, d) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5); };
const ddLabel = n => (n > 0 ? `D-${n}` : n === 0 ? 'D-DAY' : `D+${-n}`);
const signed = n => (n > 0 ? `+${r2(n)}` : n < 0 ? `${r2(n)}` : '±0');
const TAM = new Set([...TAMGU['사회탐구'], ...TAMGU['과학탐구'], '통합사회', '통합과학']);
const ORDER = ['국어', '수학', '영어', '한국사', '통합사회', '통합과학', '제2외국어/한문'];
const isTam = s => TAM.has(s);
const subOrder = s => { const i = ORDER.indexOf(s); return i >= 0 ? i : isTam(s) ? 4 : ORDER.length; };
const readRecs = () => { const R = store.get('records', []); return Array.isArray(R) ? orderedRecords(R.filter(isObj)) : []; };
// 앱이 시작할 때 core 저장소를 넘겨 줘요(계정 동기화·저장 공간 부족 안내를 같이 타도록)
export const useStore = s => { if (s?.get && s?.set) store = s; };
export { TAGS, cleanTags, getTags, toggleTag, renderTagPicker, tagCounts, renderTagStats, heatData, renderHeatmap } from './stats-parts.js';

// ───────── 만점이 섞인 과목 ─────────
// 한국사 수능형(50점)과 내신(100점)처럼 만점이 다른 기록은 원점수로 섞어 계산하지 않아요
export const maxOf = r => (+r?.max > 0 ? +r.max : 100);
const byDate = l => l.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
// 가장 최근 기록과 만점이 같은 기록만 (날짜순)
export function sameMax(list) {
  const l=byDate(list.filter(hasVerifiedScore)),m= l.length ? maxOf(l[l.length - 1]) : 0;
  return l.filter(r => maxOf(r) === m);
}
// 목표 점수의 만점: 수능 만점(한국사·탐구·제2외국어/한문 50, 그 밖 100) 기록이 있으면 그것, 없으면 목표가 들어가는 가장 작은 만점
export function targetMax(subject, list, target) {
  const t=+target,ms=[...new Set(list.filter(r=>fin(r?.max)&&+r.max>0).map(maxOf))].sort((a, b) => a - b), std = subject === '한국사' || subject === '제2외국어/한문' || isTam(subject) ? 50 : 100;
  if (!(t > 0)) return null;
  return ms.includes(std) && t <= std ? std : ms.find(m => t <= m) ?? null;
}
// 목표와 견줄 수 있는 기록 (날짜순)
// If the goal is explicitly for 수능, 내신 or another CSAT year cannot silently
// fulfil that goal merely because both tests have the same maximum score.
export function goalScope(dday, cfg = {}) {
  const label = String(dday?.label || '수능');
  if (!label.includes('수능')) return null;
  const year = /202([78])/.exec(label);
  return { sys: year ? 'y2' + year[1] : cfg?.sys === 'y27' ? 'y27' : 'y28', explicit: !!year };
}
export function goalRecs(subject,list,target,scope=null){
  list=list.filter(hasVerifiedScore);
  if (scope) {
    const csat = list.filter(r => r.type === 'suneung');
    const current = csat.filter(r => r.sys === scope.sys);
    list = current.length || scope.explicit ? current : csat.filter(r => !r.sys);
  }
  const m = targetMax(subject, list, target);
  return latestComparable(list.filter(r => maxOf(r) === m));
}

// ───────── 1. 등급컷 ─────────
export const getCuts = recId => { const all = store.get('cuts', {}); const c = isObj(all) ? all[recId] : null; return Array.isArray(c) ? c : null; };
const normCuts = cuts => [...Array(8)].map((_, i) => (Array.isArray(cuts) && fin(cuts[i]) ? +cuts[i] : null));
// 컷은 위 등급일수록 높아야 해요(같은 값 허용 안 함). 빈 칸은 건너뛰어요.
export function cutsValid(cuts) {
  const c = normCuts(cuts).filter(v => v !== null);
  return c.every((v, i) => v >= 0 && (i === 0 || v < c[i - 1]));
}
// A cutoff is an actual raw point value for this exam, not a percentage.
// Reject impossible/out-of-range or malformed imported evidence, rather
// than silently turning it into a different grade or partial cutoff.
export function cutsFitRecord(cuts,rec){
  if(!Array.isArray(cuts)||cuts.length>8||!rec||!fin(rec.max)||+rec.max<=0)return false;
  const max=+rec.max;let n=0;
  for(const v of cuts){
    if(v===null||v===undefined||v==='')continue;
    if(!['string','number'].includes(typeof v)||String(v).trim()===''||!Number.isFinite(+v)||+v<0||+v>max)return false;
    n++;
  }
  return n>0&&cutsValid(cuts);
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
// 교육부 2025.6 「2028학년도 대학수학능력시험 기본계획」 p.5.
// https://www.goebc.kr/upload/bch-h/na/bbs_1308/2025/06/0614A6B0-DF42-0586-E98D-E827C2776EB9.pdf#page=6
const ABS28 = {
  영어: { max: 100, total: 45, cuts: [90,80,70,60,50,40,30,20] },
  한국사: { max: 50, total: 20, cuts: [40,35,30,25,20,15,10,5] },
  '제2외국어/한문': { max: 50, total: 20, cuts: [45,40,35,30,25,20,15,10] },
};
export function absoluteGrade28(rec) {
  if (rec?.type !== 'suneung' || rec.sys !== 'y28' || !Object.hasOwn(ABS28,rec.subject)) return null;
  const rule = ABS28[rec.subject];
  if (rec.max !== rule.max || rec.total !== rule.total || !Number.isInteger(rec.score) || rec.score < 0 || rec.score > rule.max) return null;
  return gradeFromCuts(rec.score,rule.cuts);
}
const validRecordScore=hasVerifiedScore;
export function gradeDetail(rec) {
  const cuts=rec&&getCuts(rec.id),fits=validRecordScore(rec)&&cutsFitRecord(cuts,rec);
  if(rec&&['number','string'].includes(typeof rec.grade)&&fin(rec.grade)&&Number.isInteger(+rec.grade)&&+rec.grade>=1&&+rec.grade<=9)return {grade:+rec.grade,kind:fits&&gradeFromCuts(rec.score,cuts)===+rec.grade?'cuts':'manual'};
  if(Array.isArray(cuts)&&cuts.some(v=>v!==null&&v!==undefined&&v!==''))return {grade:fits?gradeFromCuts(rec.score,cuts):null,kind:'cuts'};
  const grade=absoluteGrade28(rec);return {grade,kind:grade?'absolute':null};
}
export const gradeOf = rec => gradeDetail(rec).grade;
export const gradeText = rec => {
  const { grade, kind } = gradeDetail(rec);
  return grade ? (kind === 'absolute' ? '환산 ' : '') + grade + '등급' + (kind === 'manual' ? ' (직접 입력)' : '') : '';
};

// The grade editor is a rendered view of one saved score, not an authority
// to apply that score's computed grade to a subsequently replaced record.
const cutBasis=r=>isObj(r)&&r.id!=null&&hasVerifiedScore(r)?JSON.stringify([String(r.id),r.date??'',r.title??'',r.type??'',r.sys??'',r.subject??'',r.choice??'',r.mathLayout??'',r.examAt??null,+r.score,maxOf(r),Math.min(200,Math.max(0,Math.round(+r.total||0))),fin(r.grade)?+r.grade:null]):null;
const cutRevision=r=>{const body=cutBasis(r);return body===null?null:JSON.stringify([body,fin(r.editAt)?+r.editAt:0]);};
const storedCutRecord=id=>{const rows=store.get('records',[]),matches=Array.isArray(rows)?rows.filter(r=>isObj(r)&&String(r.id)===String(id)):[];return matches.length===1?matches[0]:null;};
export function renderCutEditor(container, rec, onSave) {
  const owner=accountGuard(),shown=cutBasis(rec),initial=storedCutRecord(rec.id),revision=cutRevision(initial),cutSnapshot=JSON.stringify(getCuts(rec.id));
  const sameRecord=()=>owner()&&container.isConnected!==false&&shown!==null&&cutBasis(initial)===shown&&revision!==null&&cutRevision(storedCutRecord(rec.id))===revision;
  const current=()=>sameRecord()&&JSON.stringify(getCuts(rec.id))===cutSnapshot;
  const max = fin(rec.max) && +rec.max > 0 ? +rec.max : 100, saved = normCuts(getCuts(rec.id)), absolute = absoluteGrade28(rec);
  container.innerHTML = `<form class="cutf" novalidate>
    <p class="muted">${absolute ? `2028 공개 절대평가 기준으로 현재 원점수는 환산 ${absolute}등급입니다. 시험별 별도 컷이 있으면 아래에 적으세요.` : '이 시험의 등급컷(원점수)을 아는 만큼 넣으면 등급을 계산해 드립니다.'}</p>
    <div class="cutgrid">${saved.map((v, i) => `<label><span>${i + 1}등급</span><input name="c${i + 1}" type="number" min="0" max="${esc(max)}" step="0.1" inputmode="decimal" value="${v ?? ''}" placeholder="-" aria-label="${i + 1}등급 컷"></label>`).join('')}</div>
    <p class="cutres" aria-live="polite"></p>
    <div class="cutact"><button type="submit" class="btn pri">등급 저장</button>${saved.some(v => v !== null) ? '<button type="button" class="btn" data-clear="1">컷 지우기</button>' : ''}</div>
  </form>`;
  const form = container.querySelector('form'), out = container.querySelector('.cutres');
  const stale=()=>{out.className='cutres bad';out.textContent='다른 화면에서 시험 점수나 등급컷 또는 계정이 바뀌었습니다. 입력한 컷을 보관하고 기록을 다시 열어 확인해 주세요.';form.querySelector('[type=submit]').disabled=true;return {c:[],g:null,bad:true};};
  const failed=(rollback=true)=>{out.className='cutres bad';out.textContent=rollback?'등급컷을 기기에 저장하지 못했습니다. 입력한 값은 유지합니다. 저장 공간을 확인해 주세요.':'등급컷 저장과 일부 복구에 실패했습니다. 이 화면을 닫지 말고 기록을 백업해 주세요.';return null;};
  // Cuts and the recorded grade are one change. If the record write fails,
  // roll the cuts back too: a reload must not show a mismatched grade.
  const persist=(grade,cuts)=>{
    if(!current()){stale();return false;}
    const rows=store.get('records',[]),oldCuts=store.get('cuts',{}),next=Object.assign(Object.create(null),isObj(oldCuts)?oldCuts:{});
    if(!Array.isArray(rows)||!current()){stale();return false;}
    if(cuts?.some(v=>v!==null))next[rec.id]=cuts;else delete next[rec.id];
    const updated=rows.map(r=>String(r?.id)===String(rec.id)?{...r,grade:grade??null,editAt:Math.max(Date.now(),(fin(r.editAt)?+r.editAt:0)+1)}:r);
    if(typeof store.restore==='function'){
      const result=store.restore([['md.cuts',JSON.stringify(next)],['md.records',JSON.stringify(updated)]],{flushMemory:false});
      if(!result.ok){failed(result.rollback);return false;}
    }else{
      // Standalone widget / injected minimal store: preserve its prior
      // cuts if the second durable write is unavailable.
      if(store.set('cuts',next,{durable:true})===false){failed();return false;}
      if(store.set('records',updated,{durable:true})===false){failed(store.set('cuts',oldCuts,{durable:true})!==false);return false;}
    }
    return true;
  };
  const read = () => [...Array(8)].map((_, i) => { const v = form.elements['c' + (i + 1)].value.trim(); return v === '' || !Number.isFinite(+v) ? null : +v; });
  const show = () => {
    if(!current())return stale();
    const c = read(), badInput = [...form.querySelectorAll('input')].some(e => e.validity.badInput), bad = badInput || !cutsValid(c) || c.some(v => v !== null && v > max), g = validRecordScore(rec) ? gradeFromCuts(rec.score,c) : null;
    out.className = 'cutres' + (bad ? ' bad' : '');
    out.textContent = badInput ? '등급컷은 숫자로 입력하거나 비워 두세요.' : bad ? `위 등급 컷이 더 높아야 합니다 (0~${max}점)` : !c.some(v => v !== null) ? '' : !validRecordScore(rec) ? '원점수와 만점을 확인한 후 등급을 계산해 주세요.' : g ? `원점수 ${rec.score}점 → ${g}등급` : '컷을 더 넣으면 등급이 정해집니다';
    form.querySelector('[type=submit]').disabled = bad;
    return { c, g, bad };
  };
  form.oninput = show;
  form.onsubmit = e => {
    e.preventDefault();
    const { c, g, bad } = show(); if (bad) return null;
    // 컷만으로 등급이 안 정해지면 직접 적어 둔 등급은 그대로 두고, 전 컷으로 계산해 둔 등급은 지워요.
    const typed = fin(rec.grade) && (!validRecordScore(rec)||+rec.grade !== gradeFromCuts(rec.score, saved)) ? rec.grade : null;
    const grade=g??typed;
    if(!persist(grade,c))return null;
    out.textContent = g ? `저장했습니다 · ${g}등급` : '저장했습니다';
    onSave?.(grade,c);
    return g;
  };
  form.onclick = e => {
    if (!e.target.closest('[data-clear]')) return;
    if(!persist(null,null))return;
    if(onSave)onSave(null,null);
    else renderCutEditor(container,{...rec,grade:null},onSave);
  };
  show();
}

// ───────── 2. 하루 모의고사 성적표 ─────────
function dayGroups(records, type) {
  const g = Object.create(null); let serial = 0;
  for (const r of records) if (isObj(r) && r.type === type && isDay(r.date)) {
    // 같은 날 연습한 2027 선택과목과 2028 통합사회·과학을 합하면 잘못된 만점이 됩니다.
    // 체제가 없던 이전 기록도 별도 묶음으로 보존하고 같은 체제·같은 과목의 마지막 점수만 표시합니다.
    const sys = type === 'suneung' && ['y27','y28'].includes(r.sys) ? r.sys : '';
    const group = g[r.date + '|' + sys] ||= { date: r.date, sys, rows: Object.create(null), serial: 0 };
    group.rows[r.subject] = r; group.serial = serial++;
  }
  return g;
}
const rcGroupLabel = g => g.date + (g.sys ? ' · ' + (g.sys === 'y28' ? '2028학년도' : '2027학년도') : ' · 체제 미기재');
// 최근 5회 점수(만점 대비 %)를 작은 꺾은선으로, 지금까지 최고 점수와 함께
function trendCell(hist) {
  const h = Array.isArray(hist) ? hist : [];
  if (!h.length) return '<td class="rctr">-</td>';
  const best = r2(Math.max(...h.map(r => +r.score))), last = h.slice(-5), pc = last.map(r => Math.max(0, Math.min(100, (+r.max > 0 ? (+r.score / +r.max) * 100 : 0))));
  const label = `최근 ${last.length}회 ${last.map(r => r2(+r.score)).join('→')}점, 최고 ${best}점`;
  if (pc.length < 2) return `<td class="rctr" aria-label="${esc(label)}"><small>최고 ${best}</small></td>`;
  const W = 56, H = 18, lo = Math.min(...pc), hi = Math.max(...pc), span = hi - lo || 1;
  const pts = pc.map((v, i) => [r2((i * (W - 4)) / (pc.length - 1) + 2), r2(hi === lo ? H / 2 : H - 3 - ((v - lo) / span) * (H - 6))]);
  const dir = pc[pc.length - 1] - pc[0], cls = dir > 0 ? 'up' : dir < 0 ? 'down' : '';
  const [lx, ly] = pts[pts.length - 1];
  return `<td class="rctr"><span class="spark ${cls}" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false"><polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${lx}" cy="${ly}" r="2.2"/></svg></span><small>최고 ${best}</small></td>`;
}
export function renderReportCard(container, records, { type = 'suneung', date } = {}) {
  const G = dayGroups(Array.isArray(records) ? records : [], type);
  const days = Object.keys(G).sort((a,b) => G[a].date.localeCompare(G[b].date) || G[a].serial - G[b].serial);
  if (!days.length) { container.innerHTML = `<div class="card rcard empty"><p>수능 모의고사를 치르고 채점하면 날짜별 성적표를 만들어 드립니다.</p></div>`; return; }
  const dateMatch = days.filter(k => G[k].date === date).at(-1);
  const pick = days.includes(date) ? date : dateMatch || (days.includes(container.dataset.rcDate) ? container.dataset.rcDate : days.at(-1));
  container.dataset.rcDate = pick; const group = G[pick];
  const subs = Object.keys(group.rows).sort((a, b) => subOrder(a) - subOrder(b) || a.localeCompare(b));
  const prevOf = (s, current) => { for (let i = days.indexOf(pick) - 1; i >= 0; i--) { const r = G[days[i]].rows[s]; if(r&&hasVerifiedScore(current)&&hasVerifiedScore(r)&&sameExam(r,current))return r; } return null; };
  const histOf = (s, current) => days.slice(0, days.indexOf(pick) + 1).map(d => G[d].rows[s]).filter(r=>r&&hasVerifiedScore(current)&&hasVerifiedScore(r)&&sameExam(r,current));
  const rows=subs.map(s=>{const r=group.rows[s],known=hasVerifiedScore(r),p=known?prevOf(s,r):null,g=known?gradeDetail(r):{grade:null,kind:null};return {s,r,p,known,g:g.grade,estimate:g.kind==='absolute',typed:g.kind==='manual',d:p?+r.score-+p.score:null,h:known?histOf(s,r):[]};});
  const sum = list => ({ cur: list.reduce((a, x) => a + (+x.r.score || 0), 0), max: list.reduce((a, x) => a + (+x.r.max || 0), 0), d: list.some(x => x.d !== null) ? list.reduce((a, x) => a + (x.d ?? 0), 0) : null, n: list.filter(x => x.d !== null).length });
  const knownRows=rows.filter(x=>x.known),unknownRows=rows.length-knownRows.length,kst=knownRows.filter(x=>x.s==='국어'||x.s==='수학'||isTam(x.s)),tot=sum(knownRows),k=sum(kst);
  const graded = rows.filter(x => x.g), avgG = graded.length ? r2(graded.reduce((a, x) => a + x.g, 0) / graded.length) : null;
  const dcell = d => (d === null ? '<td class="rcd">-</td>' : `<td class="rcd ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${signed(d)}</td>`);
  // 응시 중 성명은 해당 답안에만 사용합니다. 성적표에 예전 응시자의 이름을
  // 자동으로 붙이지 않고, 이 화면에서만 직접 입력한 값을 표시·인쇄합니다.
  const name = String(container.dataset.rcName || '').slice(0, 20);
  // 합계는 더할 과목이 있을 때만. 국수탐 합은 세 영역을 다 봤을 때만 보여 줘요
  const kstAll=!unknownRows&&['국어','수학'].every(s=>knownRows.some(x=>x.s===s))&&knownRows.some(x=>isTam(x.s)),many=knownRows.length>1&&!unknownRows;
  container.innerHTML = `<div class="card rcard">
    ${days.length > 1 ? `<div class="ch noprint"><label class="rcpick"><span class="muted">시험일</span><select aria-label="성적표 시험일 및 체제">${days.slice().reverse().map(d => `<option value="${esc(d)}" ${d === pick ? 'selected' : ''}>${esc(rcGroupLabel(G[d]))}</option>`).join('')}</select></label></div>` : ''}
    <label class="rcname noprint"><span>성명 입력 (선택)</span><input type="text" aria-label="성적표에 표시할 성명" autocomplete="off" maxlength="20" value="${esc(name)}" placeholder="입력한 이름은 이 성적표에만 표시"></label>
    <div class="rchead"><b>${esc(rcGroupLabel(group))} 모의고사 성적표</b><span class="rcname-out"${name ? '' : ' hidden'}>${name ? `성명 ${esc(name)}` : ''}</span></div>
    <div class="rcwrap"><table class="rctbl">
      <thead><tr><th scope="col">과목</th><th scope="col">원점수</th><th scope="col">등급</th><th scope="col">지난번</th><th scope="col">추이</th></tr></thead>
      <tbody>${rows.map(x => `<tr><th scope="row">${esc(x.s)}${x.r.choice && x.r.choice !== x.s ? `<small>${esc(x.r.choice)}</small>` : ''}</th><td>${x.known?`<b>${esc(r2(+x.r.score))}</b><small>/${esc(x.r.max)}</small>`:`<small>${SCORE_UNCONFIRMED}</small>`}</td><td>${x.g ? `${x.g}<small>${x.estimate ? '환산' : '등급'}${x.typed ? '<i class="rctyped">직접 입력</i>' : ''}</small>` : '-'}</td>${dcell(x.d)}${trendCell(x.h)}</tr>`).join('')}</tbody>
      ${many ? `<tfoot>${kstAll ? `<tr><th scope="row">국수탐 합</th><td><b>${r2(k.cur)}</b><small>/${r2(k.max)}</small></td><td></td>${dcell(k.d)}<td></td></tr>` : ''}
        <tr><th scope="row">전체 합</th><td><b>${r2(tot.cur)}</b><small>/${r2(tot.max)}</small></td><td>${avgG ? `<small>평균 ${avgG}</small>` : ''}</td>${dcell(tot.d)}<td></td></tr></tfoot>` : ''}
    </table></div>
    <p class="muted rcnote">${unknownRows?`${SCORE_UNCONFIRMED} ${unknownRows}과목은 합계와 추이에서 제외합니다. `:''}지난번 칸은 과목마다 동일한 시험 체제·유형·문항 수·만점의 이전 기록과 비교합니다 · 추이는 최근 5회 백분율${many && tot.n ? ` · 합계는 비교할 수 있는 ${tot.n}과목만 더했습니다` : ''}.${rows.some(x=>x.estimate) ? ' 환산 등급은 2028 공개 절대평가 기준의 연습 점수이며, 실제 배점 확인이 필요합니다.' : ''}</p>
  </div>`;
  const input = container.querySelector('.rcname input'), nameOut = container.querySelector('.rcname-out');
  if (input && nameOut) input.oninput = () => {
    container.dataset.rcName = input.value.trim();
    nameOut.textContent = container.dataset.rcName ? '성명 ' + container.dataset.rcName : '';
    nameOut.hidden = !container.dataset.rcName;
  };
  const sel = container.querySelector('select');
  if (sel) sel.onchange = () => renderReportCard(container, records, { type, date: sel.value });
}


// ───────── 5. 다가오는 시험 일정 ─────────
export const EXAM_PRESETS = ['모의고사', '학력평가', '중간고사', '기말고사', '수능'];
export const examList = () => { const l = store.get('exams', []); return (Array.isArray(l) ? l : []).filter(x => isObj(x) && isDay(x.date) && x.name).sort((a, b) => a.date.localeCompare(b.date) || String(a.name).localeCompare(String(b.name))); };
// Missing schedule and unreadable schedule are different. Preserve raw
// entries that are not currently renderable instead of filtering them out on write.
const examLedger=()=>{
  try{
    const disk=globalThis.localStorage?.getItem('md.exams');if(disk!=null&&!Array.isArray(JSON.parse(disk)))return null;
    const snap=store.snapshot?.(k=>k==='md.exams');
    if(snap&&Object.hasOwn(snap,'md.exams')&&!Array.isArray(JSON.parse(snap['md.exams'])))return null;
    const rows=store.get('exams',[]);return Array.isArray(rows)?rows:null;
  }catch{return null;}
};
const eventBasis=e=>JSON.stringify([String(e?.id??''),e?.date??'',String(e?.name??''),String(e?.memo??'')]);
export function nextExam() {
  const t = ymd(), x = examList().find(e => e.date >= t);
  return x ? { ...x, dday: dayDiff(x.date) } : null;
}
// 전국연합학력평가 고3 예정일. 교육청이 바꿀 수 있어 화면에는 '예정'으로 적고, 학생이 시험 일정에 넣은 날짜를 먼저 씁니다.
const MOCK_PLAN = [['3월 학력평가', '2027-03-24'], ['5월 학력평가', '2027-05-11'], ['7월 학력평가', '2027-07-08'], ['10월 학력평가', '2027-10-19']];
export function nextMock() {
  const t = ymd(), own = examList().filter(e => /학력\s*평가|학평/.test(e.name)), mine = own.find(e => e.date >= t);
  // 학생이 그 회차('3월 학평', 달 이름이 없으면 시험 날짜의 달)를 넣었으면 예정일은 건너뛰고, 넣지 않은 회차가 더 가까우면 그쪽을 보여 줘요
  const round = e => e.date.slice(0, 4) + '-' + pad(/(\d{1,2})\s*월/.exec(e.name)?.[1] ?? e.date.slice(5, 7)), known = new Set(own.map(round));
  const plan = MOCK_PLAN.find(([, date]) => date >= t && !known.has(date.slice(0, 7)));
  if (mine && !(plan && plan[1] < mine.date)) return { name: mine.name, date: mine.date, dday: dayDiff(mine.date) };
  return plan ? { name: plan[0], date: plan[1], dday: dayDiff(plan[1]), plan: true } : null;
}
// 과목마다 최근 3회 평균(만점 대비 %)이 가장 낮은 과목. 과목이 2개 이상일 때만.
// 학생이 '통계에서 빼기'로 뺀 기록은 세지 않아요 (분석·목표 화면과 같은 기준)
function weakest(records = readRecs()) {
  const by = Object.create(null), skip = store.get('statSkip', {});
  for (const r of records) if(r.subject&&hasVerifiedScore(r)&&isDay(r.date)&&skip?.[r.id]!==true) (by[r.subject] ||= []).push(r);
  const avg = Object.entries(by).map(([s, l]) => { const last = l.sort((a, b) => a.date.localeCompare(b.date)).slice(-3); return { s, p: Math.round(last.reduce((a, r) => a + Math.min(100, (+r.score / +r.max) * 100), 0) / last.length) }; });
  if (avg.length < 2) return null;
  const m = avg.reduce((a, b) => (b.p < a.p ? b : a));
  return Number.isFinite(m.p) ? m : null;
}
export function renderNextExam(container) {
  const x = nextExam();
  if (!x) { container.innerHTML = ''; return; }
  const w = weakest(), soon = x.dday <= 7;
  const tip = w ? `약한 과목 <b>${esc(w.s)}</b> (최근 평균 ${w.p}%)` : '';
  container.innerHTML = `<div class="nextex"><span class="muted">다음 시험</span><b>${esc(x.name)}</b><span class="pill ${soon ? 'soon' : ''}">${ddLabel(x.dday)}</span></div>${tip ? `<small class="nextrev">${tip}</small>` : ''}`;
}
// 시험 일정 하나 넣기(일정 화면과 채점 결과가 같이 써요). 넣었으면 '', 못 넣었으면 까닭
export function addExam(name, date, memo = '') {
  if (!isDay(date)) return '날짜를 골라 주세요';
  if (date < ymd()) return '오늘이나 그 뒤 날짜를 골라 주세요'; // 화면을 켜 둔 채 자정을 넘겨도 어제 날짜는 막아요
  const raw=examLedger();if(raw===null)return '시험 일정 원본을 읽을 수 없습니다. 백업을 확인해 주세요.';
  const list=raw.slice();
  if (list.length >= 100) return '시험 일정은 100개까지 보관합니다. 이전 일정을 확인하여 지운 뒤 추가해 주세요.';
  list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, date, memo });
  return store.set('exams', list, { durable: true }) === false ? '시험 일정을 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 추가해 주세요.' : '';
}
export function renderExamCalendar(container) {
  const t = ymd(), all = examList(), up = all.filter(e => e.date >= t), past = all.filter(e => e.date < t).reverse();
  const item = e => { const d = dayDiff(e.date); return `<li class="exi ${d < 0 ? 'past' : ''}" data-id="${esc(e.id ?? '')}" data-k="${esc(e.date + '|' + e.name)}">
      <span class="exdd ${d >= 0 && d <= 7 ? 'soon' : ''}">${ddLabel(d)}</span>
      <div class="exbody"><b>${esc(e.name)}</b><small>${esc(e.date)}${e.memo ? ` · ${esc(e.memo)}` : ''}</small></div>
      <span class="exdel"><button type="button" class="link danger" data-ask="1">지우기</button><span class="exconf" hidden><span>지우시겠습니까?</span><button type="button" class="link danger" data-del="1">지우기</button><button type="button" class="link" data-no="1">취소</button></span></span></li>`; };
  container.innerHTML = `<div class="excal">
    <form class="exadd" novalidate>
      <div class="chips exchips">${EXAM_PRESETS.map(p => `<button type="button" class="chipb" data-preset="${esc(p)}">${esc(p)}</button>`).join('')}</div>
      <div class="row"><label>시험 이름 <input name="name" maxlength="20" placeholder="예: 6월 모의평가" required></label><label>날짜 <input name="date" type="date" min="${t}" required></label></div>
      <label>메모 (선택) <input name="memo" maxlength="40" placeholder="예: 시험 범위 수열까지"></label>
      <p class="exmsg" aria-live="polite"></p>
      <button type="submit" class="btn pri">시험 추가</button>
    </form>
    ${up.length ? `<ul class="exlist">${up.map(item).join('')}</ul>` : '<p class="muted">다가오는 시험을 추가하면 D-day를 세어 드립니다.</p>'}
    ${past.length ? `<details class="expast"><summary class="muted">지난 시험 ${past.length}개</summary><ul class="exlist">${past.map(item).join('')}</ul></details>` : ''}
  </div>`;
  const form = container.querySelector('form'), msg = container.querySelector('.exmsg'), owner=accountGuard();
  const current=()=>owner()&&container.isConnected!==false;
  const ledger=examLedger();
  if(ledger===null)msg.textContent='시험 일정 원본을 읽을 수 없습니다. 손상된 내용은 그대로 두었습니다. 백업을 확인해 주세요.';
  else if(ledger.length>all.length)msg.textContent=`형식을 확인하지 못한 시험 일정 ${ledger.length-all.length}개는 목록에 표시하지 않았습니다. 원본은 남아 있습니다.`;
  form.onclick = e => { const b = e.target.closest('[data-preset]'); if (!b) return; form.elements.name.value = b.dataset.preset; form.elements.name.focus?.(); };
  form.onsubmit = e => {
    e.preventDefault();
    if(!current()){msg.textContent='계정이나 화면이 바뀌었습니다. 시험 일정을 다시 열어 주세요.';return;}
    const name = form.elements.name.value.trim().slice(0, 20), date = form.elements.date.value, memo = form.elements.memo.value.trim().slice(0, 40);
    if (!name) { msg.textContent = '시험 이름을 적어 주세요'; return; }
    const why = addExam(name, date, memo);
    if (why) { msg.textContent = why; return; }
    renderExamCalendar(container);
  };
  const displayed=[...up,...past];
  container.querySelectorAll('.exi').forEach((li,index) => li.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const conf = li.querySelector('.exconf'), ask = li.querySelector('[data-ask]');
    if (b.dataset.ask) { conf.hidden = false; ask.hidden = true; }
    if (b.dataset.no) { conf.hidden = true; ask.hidden = false; }
    if (b.dataset.del) {
      const raw=examLedger(),shown=displayed[index],id=String(shown?.id??''),status=conf.querySelector('span');
      if(!current()||raw===null||!shown){status.textContent='시험 일정이나 계정 상태를 확인할 수 없습니다. 기록은 지우지 않았습니다.';return;}
      const match=raw.map((x,i)=>isObj(x)&&(id?String(x.id??'')===id:String(x.id??'')===''&&x.date===shown.date&&x.name===shown.name)?i:-1).filter(i=>i>=0);
      if(match.length!==1||eventBasis(raw[match[0]])!==eventBasis(shown)){status.textContent='다른 화면에서 일정이 바뀌었거나 같은 기록이 있습니다. 다시 열어 확인해 주세요.';return;}
      const next=raw.filter((_,i)=>i!==match[0]);
      if (store.set('exams', next, { durable: true }) === false) { status.textContent = '저장하지 못했습니다. 다시 시도해 주세요.'; return; }
      renderExamCalendar(container);
    }
  });
}

// ───────── 백업 ─────────
// 백업 파일에 { cuts, exams }를 더하고, 불러올 때 형식이 맞는 것만 받아요.
export const exportStats = () => ({ cuts: store.get('cuts', {}), exams: examList() });
export function importStats(d, write = store.set) {
  if (!isObj(d)) return;
  let examSkipped=0,examSourceBlocked=false,examConflicts=0,examExistingChanged=0,examExistingAmbiguous=0,examDuplicates=0,examMalformed=0,examAdded=0;
  if (isObj(d.cuts)) {
    const cur = store.get('cuts', {}), add = Object.create(null);
    for (const [k, v] of Object.entries(d.cuts)) if (k.length <= RECORD_ID_MAX && Array.isArray(v) && cutsValid(v)) add[k] = normCuts(v);
    write('cuts', { ...add, ...(isObj(cur) ? cur : {}) });
  }
  if (Array.isArray(d.exams)) {
    const cur=examLedger();
    if(cur===null)examSourceBlocked=true;
    else{
      // A calendar ID alone is not proof of the exam date. Compare every
      // incoming occurrence before choosing anything; file order must never
      // select between contradictory schedules. An older backup of an
      // existing event is a separate case: keep the current original.
      const eventId=x=>isObj(x)&&(typeof x.id==='string'||typeof x.id==='number'&&Number.isFinite(x.id))&&String(x.id).length>0&&String(x.id).length<=64?String(x.id):null;
      const valid=x=>eventId(x)!==null&&isDay(x.date)&&typeof x.name==='string'&&x.name.trim()&&(x.memo==null||typeof x.memo==='string'||typeof x.memo==='boolean'||typeof x.memo==='number'&&Number.isFinite(x.memo));
      const groups=new Map(),existing=new Map(),add=[];
      for(const x of cur){const id=eventId(x);if(id!==null){const rows=existing.get(id)||[];rows.push(x);existing.set(id,rows);}}
      for(const x of d.exams){const id=eventId(x);if(!valid(x))examMalformed++;if(id!==null){const rows=groups.get(id)||[];rows.push(x);groups.set(id,rows);}}
      for(const [id,rows] of groups){
        const first=rows[0],same=rows.every(x=>valid(x)&&eventBasis(x)===eventBasis(first));
        if(!same){if(rows.length>1&&rows.some(valid))examConflicts++;continue;}
        const current=existing.get(id)||[];
        if(current.length){
          if(current.length>1)examExistingAmbiguous++;
          else if(valid(current[0])&&eventBasis(current[0])===eventBasis(first))examDuplicates+=rows.length;
          else examExistingChanged++;
          continue;
        }
        examDuplicates+=rows.length-1;
        add.push({id,name:first.name.slice(0,20),date:first.date,memo:String(first.memo??'').slice(0,40)});
      }
      // Keep every existing row, including unrecognized recovery evidence.
      // Fill available slots with upcoming valid events first.
      const day = ymd(), room = Math.max(0, 100 - cur.length);
      const upcoming = add.filter(x => x.date >= day).sort((a,b) => a.date.localeCompare(b.date));
      const past = add.filter(x => x.date < day).sort((a,b) => b.date.localeCompare(a.date));
      const chosen = upcoming.concat(past).slice(0, room);
      examSkipped=add.length-chosen.length;examAdded=chosen.length;
      if(chosen.length)write('exams', cur.concat(chosen));
    }
  }
  return {examSkipped,examSourceBlocked,examConflicts,examExistingChanged,examExistingAmbiguous,examDuplicates,examMalformed,examAdded};
}
