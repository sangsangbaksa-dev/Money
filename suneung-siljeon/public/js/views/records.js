import {rawStudyLedger,studyLedgerIdentity,studyLedgerShape,validStudyLedgerRow,studyLedgerEvidence} from '../lib/study-ledger.js';
import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { ask, icon, pageTitle, toast, printPageOnly } from '../core/ui.js';
import { $, $$, app, dayDiff, esc, fmt, hm, rich, today } from '../core/util.js';
import { goalsData, isDay, isObj, isSkipped, num, photoNotes, recs, revive, setSkip, todos, week, STUDY_MAX } from '../domain/model.js';
import { aiBtn, aiLeft, askAI, refreshLeft } from '../services/ai.js';
import { cleanTags, cutsFitRecord, exportStats, gradeText, heatData, importStats, maxOf, nextExam, renderCutEditor, renderHeatmap, renderReportCard, renderTagStats, tagCounts, targetMax } from '../widgets/stats.js';
import { endedEarly } from '../domain/data.js';
import { bindReflect } from '../exam/reflect.js';
import { recordName, sameExam, latestComparable, rawRecordLedger, hasVerifiedScore, SCORE_UNCONFIRMED, recordCountEvidence, COUNT_UNCONFIRMED } from '../lib/exam-record.js';
import { fileKeys } from './photo.js';
import { isKey as key } from '../lib/clean-record.js';
import {planAnalysisRecords,linkedAnalysisNote} from '../lib/analysis-record-import.js';
import { cleanPhotoNotes, PHOTO_MAX } from '../domain/photo.js';
import { safeBackupTree } from '../lib/backup-data.js';
import { accountGuard } from '../lib/account-task.js';
import { canonicalNoteEntries,recordWrongNumbers } from '../lib/note-record.js';
import { hash } from '../lib/merge-kv.js';

// ───────── 분석 ─────────
const PAGE = 20; let shown = PAGE, shownFor = ''; // 시험 기록 목록은 나눠서 그려요
export function records() {
  const R = recs().sort((a, b) => a.date.localeCompare(b.date)), subs = [...new Set(R.map(r => r.subject))];
  const recentSubject = R[R.length - 1]?.subject || '';
  let pick = store.get('recPick', recentSubject);
  if (!subs.includes(pick)) pick = recentSubject;
  if (!R.length) {
    app.innerHTML = pageTitle('분석') + `<div class="card empty"><p>시험을 한 번 치르면 점수와 틀린 번호가 여기에 남습니다.</p><button class="btn pri" data-go="setup">시험 보러 가기</button></div>` + toolRows() + backupCard();
    bindComparison();
    refreshLeft();
    return bindBackup();
  }
  if (pick !== shownFor) { shownFor = pick; shown = PAGE; }
  // all = 이 과목의 모든 기록(목록에 보임), rs = 그중 통계에 넣는 기록. 다 뺐으면 전체로 보여 주고 안내해요
  const all=R.filter(r=>r.subject===pick),verified=all.filter(hasVerifiedScore),unknown=all.length-verified.length,kept=verified.filter(r=>!isSkipped(r)),rs=kept.length?kept:verified,tgt=goalsData().targets[pick];
  const SR=R.filter(r=>!isSkipped(r)&&hasVerifiedScore(r)),early = kept.length && endedEarly(kept[kept.length - 1]) ? kept[kept.length - 1] : null;
  const latest = rs[rs.length - 1], similar = latestComparable(rs);
  const cmp = similar, full = maxOf(latest), mixed = cmp.length < rs.length, unit = mixed ? ` (${full}점 만점)` : '';
  const tgtMax = targetMax(pick, rs, tgt), goal = tgtMax === full ? tgt : null;
  const avg=cmp.length?Math.round(cmp.reduce((a,r)=>a+r.score,0)/cmp.length*100)/100:null,best=cmp.length?Math.max(...cmp.map(r=>r.score)):null;
  const heat = heatData(cmp, pick), bins = bucketRates(heat);
  // 오답률이 같은 구간이 여럿이면 하나만 골라 말하지 않아요
  const pct = b => Math.round(b.rate * 100), top = Math.max(0, ...bins.map(pct)), worst = bins.filter(b => pct(b) === top), nm = worst.map(b => `${b.s}~${b.e}번`).join(', ');
  const unitCount = Object.create(null), notes = store.get('notes', {});
  for (const r of cmp) {
    const seen = new Set();
    for (const w of r.wrong) {
      const q = Number(w.q); if (!Number.isInteger(q) || q < 1 || q > r.total || seen.has(q)) continue;
      seen.add(q);
      const unit = (notes?.[`${r.id}:${q}`] || notes?.[`${r.id}:${w.q}`])?.unit;
      if (typeof unit === 'string' && unit) unitCount[unit] = (unitCount[unit] || 0) + 1;
    }
  }
  const units = Object.entries(unitCount).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const timed = cmp.filter(r => r.used > 0), avgUsed = timed.length ? Math.round(timed.reduce((a, r) => a + r.used, 0) / timed.length) : 0;
  // 3회가 안 되면 구간·유형 통계는 뜻이 없어서 점수, 틀린 번호, 다음 할 일만 보여 줘요
  const thin = rs.length < 3 || cmp.length < 2;
  const tip = [!top ? '' : worst.length > 2 ? `한 구간에 몰리지 않고 여러 구간에서 비슷하게 틀립니다 (${nm} 오답률 ${top}%).` : `${nm} 구간에서 가장 많이 틀립니다 (오답률 ${top}%).`, units[0] ? `오답노트에서 가장 많이 나온 단원은 "${esc(units[0][0])}"입니다.` : '틀린 문항에 단원을 적으면 약한 단원도 보입니다.'].filter(Boolean).join(' ');
  const detail = thin ? '' : `<details class="statfold"${globalThis.innerWidth < 700 ? '' : ' open'}><summary><b>상세 통계</b><span>구간별 오답률 · 오답 유형 · 번호별 지도</span></summary>
  <section class="two">
    <div class="card"><h3>문항 구간별 오답률</h3>${bins.map(b => `<div class="goalrow"><span>${b.s}~${b.e}번</span><div class="meter${pct(b) >= 30 ? ' warn' : ''}"><i style="width:${pct(b)}%"></i></div><b>${pct(b)}%</b></div>`).join('')}
      <h3 class="mt">약한 단원</h3>${units.length ? units.map(([u, n]) => `<div class="goalrow unitrow"><span>${esc(u)}</span><div class="meter warn"><i style="width:${(n / units[0][1]) * 100}%"></i></div><b>${n}</b></div>`).join('') : '<p class="muted">오답노트에서 단원을 적으면 여기에 모입니다.</p>'}</div>
    <div class="card"><div class="ch"><h3>오답 유형</h3>${aiBtn('aimis', '오답 원인 분석')}</div><div id="tagst"></div><div class="aiout" id="misout" hidden></div></div>
  </section>
  <section class="card heatcard"><h3>번호별 오답 지도</h3><div id="heat"></div></section></details>`;
  app.innerHTML = pageTitle('분석') + `
  <div class="chips" role="group" aria-label="과목">${subs.map(s => `<button class="chipb ${s === pick ? 'on' : ''}" data-s="${esc(s)}" aria-pressed="${s === pick}">${esc(s)}</button>`).join('')}</div>
  ${early ? `<div class="card early"><p><b>${esc(early.date)} 시험은 ${early.used >= 60 ? `${Math.floor(early.used / 60)}분 ` : ''}${Math.round(early.used % 60)}초 만에 끝났습니다.</b> 눌러 보기만 했다면 통계에서 빼 주세요. 기록은 남습니다.</p><button class="btn" data-skip="${esc(early.id)}">통계에서 빼기</button></div>` : ''}
  ${unknown?`<p class="muted rec-scope" role="status">${SCORE_UNCONFIRMED} ${unknown}회 · 점수 통계에서 제외했지만 기록과 오답노트는 남겨 두었습니다.</p>`:''}
  ${!verified.length||kept.length?'':'<p class="muted rec-scope">이 과목의 기록을 모두 통계에서 뺐습니다. 아래 숫자는 뺀 기록으로 계산한 값입니다.</p>'}
  <section class="card flow${thin ? ' thin' : ''}">
    <div class="ch"><h3>${esc(pick)} 점수 흐름</h3>${goal ? `<button class="link" data-go="goals">목표 ${goal}점</button>` : `<button class="link" data-go="goals">목표 정하기</button>`}</div>
    <div class="flowbody">
      <div class="flownow"><span>최근 점수</span>${latest?`<p><b data-roll>${esc(latest.score)}</b><small>/${esc(full)}</small>${deltaPill(rs,latest)}</p>${goal?`<p class="flowgap">${+goal>latest.score?`목표까지 ${r2(goal-latest.score)}점`:'목표 달성'}</p>`:''}`:`<p class="muted">${SCORE_UNCONFIRMED}</p>`}</div>
      ${thin ? '' : `<div class="flowchart">${similar.length !== rs.length ? '<p class="muted">최근 시험과 유형·체제·선택과목·문항 수·만점이 같은 기록만 비교합니다.</p>' : ''}${trendLine(similar, goal)}${chart(similar, goal)}</div>`}
    </div>
    ${thin ? '' : `<div class="grid4">
      <div class="tile"><span>응시</span><b>${rs.length}<small>회</small></b></div>
      <div class="tile"><span>평균${unit}</span><b>${dec(avg)}</b></div>
      <div class="tile"><span>최고${unit}</span><b>${dec(best)}</b></div>
      <div class="tile"><span>평균 소요</span><b>${avgUsed ? fmt(avgUsed) : '-'}</b></div>
    </div>`}
  </section>
  ${thin ? latest?nextSteps(latest):'' : `${mixed ? `<p class="muted rec-scope">점수·소요 시간·문항별 분석은 최근 시험과 같은 체제·유형·배열 ${cmp.length}회 기준입니다. 전체 ${rs.length}회 기록은 아래에서 볼 수 있습니다.</p>` : ''}
  <section class="card aibox">
    <div class="insight"><div class="ch"><b>많이 틀린 곳</b>${aiBtn('aidx', '실전쌤 진단')}</div><p>${tip}</p><div class="aiout" id="dxout" hidden></div></div>
    <div class="insight aiwp"><div class="ch"><b>다음 시험 전략</b>${aiBtn('aiwp', '전략 짜기')}</div><p class="muted" role="status">오늘 실전쌤 <span data-ai-left>${aiLeft()}</span>번 남음</p><div class="aiout" id="wpout" hidden></div></div>
  </section>
`}
  <h3 class="mt">시험 기록</h3>
  <div class="nlist reclist">${all.slice().reverse().slice(0, shown).map(r=>{const wrong=recordWrongNumbers(r),count=recordCountEvidence(r),unknownWrong=!wrong.length&&(r.wrong.length>0||count.right===null||count.right<count.total);return `
    <details class="card rec"><summary><span>${esc(r.date)}</span><b>${isSkipped(r) ? '<em class="skipped">통계 제외</em> ' : ''}${esc(recordName(r))}${typeof r.memo === 'string' && r.memo ? ' <i class="memodot" role="img" title="메모 있음" aria-label="메모 있음"></i>' : ''}</b><strong>${hasVerifiedScore(r)?`${esc(r.score)}<small>/${esc(r.max)}</small>${isSkipped(r)?'':deltaPill(rs,r)}`:`<small>${SCORE_UNCONFIRMED}</small>`}</strong></summary>
    <p class="muted">${[recordCountEvidence(r).status==='verified'?`${esc(recordCountEvidence(r).right)}/${esc(recordCountEvidence(r).total)} 맞음`:COUNT_UNCONFIRMED, r.used > 0 && fmt(r.used), hasVerifiedScore(r)&&gradeText(r)&&esc(gradeText(r)), r.choice && esc(r.choice)].filter(Boolean).join(' · ')}</p>
    ${typeof r.memo === 'string' && r.memo ? `<p class="rmemo-v">메모 · ${esc(r.memo)}</p>` : ''}
    ${wrong.length?`<p class="wl">틀린 번호 ${esc(wrong.join(', '))} <button class="link" data-renote="${esc(r.id)}">오답 다시 풀기</button></p>${wrong.length!==r.wrong.length?'<p class="muted small">중복되거나 범위를 벗어난 번호는 표시하지 않습니다.</p>':''}<button class="btn ai sm" data-reflect="${esc(r.id)}">실전쌤 복기 질문</button><div class="aiout reflect" data-rflout="${esc(r.id)}" hidden></div>`:unknownWrong?'<p class="muted">오답 번호 확인 필요</p>':''}
    ${typeof r.coach === 'string' && r.coach ? `<div class="card coachcard"><p class="xh">AI 시험 코치</p><div class="aiout">${rich(r.coach)}</div></div>` : ''}
    <div data-cut="${esc(r.id)}"></div>
    <div class="recfoot"><button class="link" data-skip="${esc(r.id)}">${isSkipped(r) ? '통계에 다시 넣기' : '통계에서 빼기'}</button><button class="link danger" data-del="${esc(r.id)}">기록 지우기</button></div></details>`;}).join('')}${all.length > shown ? `<button class="btn" id="rmore">${Math.min(PAGE, all.length - shown)}개 더 보기 · 남은 ${all.length - shown}개</button>` : ''}</div>
  ${detail}
  <div class="rcprint"><div class="ch"><h3 class="mt">모의고사 성적표</h3><button class="btn" id="rcpr">${icon('print')}인쇄</button></div><div id="rcard"></div></div>
  <h3 class="mt">성적 도구</h3>
  ${toolRows()}` + backupCard();
  if (!thin) { renderHeatmap($('#heat'), cmp, pick, heat); renderTagStats($('#tagst'), pick, SR); }
  bindComparison(pick);
  // 통계에서 뺀 기록이 그날의 마지막 점수로 성적표·합계에 들어가지 않게 해요. 모의고사를 다 뺐을 때만 뺀 기록으로 보여 줘요(내신은 이 성적표에 나오지 않아요)
  const cardR = R.filter(r => !isSkipped(r));
  renderReportCard($('#rcard'), cardR.some(r => r.type === 'suneung') ? cardR : R);
  $('#rcpr').onclick = () => printPageOnly('printing-report');
  const more = $('#rmore'); if (more) more.onclick = () => { const at = shown, y = scrollY; shown += PAGE; records(); scrollTo(0, y); $$('details.rec')[at]?.querySelector('summary').focus({ preventScroll: true }); };
  // 통계 제외는 집계에만 적용해요. 목록에서 보이는 모든 시험은 복습·등급 편집이 가능해야 해요.
  const displayedById = new Map(all.map(r => [String(r.id), r]));
  // 등급컷 칸은 기록을 펼칠 때 만들어요(기록이 수백 개면 화면이 늦게 열려요)
  $$('details.rec').forEach(dt => dt.addEventListener('toggle', () => { const el = $('[data-cut]', dt), r = displayedById.get(el.dataset.cut); if(dt.open&&r&&!el.firstChild&&!hasVerifiedScore(r)){el.textContent=SCORE_UNCONFIRMED+' · 등급컷 계산을 보류했습니다.';return;}if (dt.open && r && !el.firstChild) renderCutEditor(el, r, g => {
    // 다시 그리면 접히니까, 저장 결과가 보이게 같은 기록을 다시 펼쳐요
    const y = scrollY; records();
    const open = $$('details.rec').find(d => $('[data-cut]', d).dataset.cut === String(r.id));
    if (open) { open.open = true; scrollTo(0, y); open.querySelector('summary').focus({ preventScroll: true }); }
  }); }));
  $$('[data-skip]').forEach(b => b.onclick = () => {
    const id = b.dataset.skip, off = isSkipped({ id }), y = scrollY;
    setSkip(id, !off); records(); scrollTo(0, y);
    toast(off ? '통계에 다시 넣었습니다' : '통계에서 뺐습니다 · 시험 기록에서 다시 넣을 수 있습니다');
  });
  // 과목을 바꾸면 화면을 다시 그리니, 누른 과목 단추로 초점을 돌려놔요
  $$('[data-s]').forEach(b => b.onclick = () => { const s = b.dataset.s; store.set('recPick', s); records(); $$('[data-s]').find(x => x.dataset.s === s)?.focus({ preventScroll: true }); });
  $$('[data-renote]').forEach(b => b.onclick = () => { const r = displayedById.get(b.dataset.renote); if (r) { store.set('noteF', { st: 'open', s: '전체', u: '전체', r: r.id }); go('notes'); } });
  $$('[data-reflect]').forEach(b => { const r = displayedById.get(b.dataset.reflect); if (r) bindReflect(b, [...document.querySelectorAll('[data-rflout]')].find(o => o.dataset.rflout === String(r.id)), r); });
  const deletionOwner=accountGuard(),displayedLedger=rawRecordLedger(store),displayedRevisions=new Map();
  if(displayedLedger.ok)for(const r of displayedLedger.rows)if(isObj(r)&&key(r.id)){
    const id=String(r.id);displayedRevisions.set(id,displayedRevisions.has(id)?null:JSON.stringify(r));
  }
  $$('[data-del]').forEach(b => b.onclick = async () => {
    const id = b.dataset.del;
    if(!deletionOwner())return toast('계정 또는 화면이 바뀌어 삭제를 중단했습니다.');
    let owner; try { owner = localStorage.getItem('md.owner'); } catch { return toast('기기 저장소를 확인할 수 없어 기록을 지우지 않았습니다.'); }
    const unavailable=()=>toast('시험 기록 원본을 확인할 수 없어 삭제를 중단했습니다. 데이터 관리에서 백업해 주세요.');
    const matches=rows=>rows.filter(r=>isObj(r)&&key(r.id)&&String(r.id)===id);
    const before=rawRecordLedger(store);
    if(!before.ok)return unavailable();
    const original=matches(before.rows);
    if(original.length!==1)return unavailable();
    const revision=displayedRevisions.get(id);
    if(!revision||JSON.stringify(original[0])!==revision)return toast('시험 기록이 바뀌었습니다. 다시 열어 확인해 주세요.');
    if (!await ask('이 시험 기록을 지우시겠습니까? 이 시험의 오답노트도 함께 사라집니다.', '지우기')) return;
    try {
      if (!b.isConnected || !deletionOwner() || owner !== localStorage.getItem('md.owner')) return toast('계정 또는 화면이 바뀌어 삭제를 중단했습니다.');
      const ledger=rawRecordLedger(store);
      if(!ledger.ok)return unavailable();
      const current=matches(ledger.rows);
      if(current.length!==1||JSON.stringify(current[0])!==revision)return toast('시험 기록이 바뀌었습니다. 다시 열어 확인해 주세요.');
      const dl = store.get('deleted', []), rv = store.get('revived', []), n = store.get('notes', {}), cuts = store.get('cuts', {}), skip = store.get('statSkip', {});
      const staged = [], stage = (k, v) => staged.push(['md.' + k, JSON.stringify(v)]);
      stage('records', ledger.rows.filter(r=>r!==current[0]));
      // 백업으로 가져온 기록 ID에 ':'가 들어 있어도 다른 기록의 오답을 지우지 않습니다.
      if (isObj(n)) stage('notes', Object.fromEntries(Object.entries(n).filter(([k]) => !(k.startsWith(id + ':') && /^\d+$/.test(k.slice(id.length + 1))))));
      if (isObj(cuts) && Object.hasOwn(cuts, id)) stage('cuts', Object.fromEntries(Object.entries(cuts).filter(([k]) => k !== id)));
      if (isObj(skip) && Object.hasOwn(skip, id)) stage('statSkip', Object.fromEntries(Object.entries(skip).filter(([k]) => k !== id)));
      if (Array.isArray(rv) && rv.some(x => String(x) === id)) stage('revived', rv.filter(x => String(x) !== id));
      // 아직 서버에 반영되지 않은 삭제 ID를 자르지 않습니다. 모두 기기에 쓴 뒤 동기화해요.
      stage('deleted', [...new Set((Array.isArray(dl) ? dl : []).map(String).concat(id))]);
      const result = store.restore(staged);
      if (!result.ok) return toast(result.rollback ? '삭제하지 못했습니다. 기존 기록과 오답노트는 유지했습니다.' : '삭제와 일부 복구에 실패했습니다. 앱을 닫지 말고 백업을 확인하세요.');
      records();
    } catch { toast('기기 저장소를 확인할 수 없어 삭제를 완료하지 못했습니다.'); }
  });
  if (!thin) $('#aidx').onclick = async e => {
    const j = await askAI('diagnose', { subject: pick, scores: cmp.slice(-10).map(r => `${r.date} ${r.score}/${r.max}${r.used > 0 ? ` (${fmt(r.used)})` : ''}`), target: goal || null, bins: bins.map(b => `${b.s}~${b.e}번 ${Math.round(b.rate * 100)}%`), units, study: hm(week().reduce((a, x) => a + x.sec, 0)) }, e.currentTarget);
    const o = $('#dxout'); if (j?.text && o) { o.hidden = false; o.innerHTML = rich(j.text); }
  };
  if (!thin) $('#aimis').onclick = async e => {
    const j = await askAI('mistakes', mistakesPayload(SR), e.currentTarget);
    const o = $('#misout'); if (j?.text && o) { o.hidden = false; o.innerHTML = rich(j.text); }
  };
  if (!thin) $('#aiwp').onclick = async e => {
    const j = await askAI('weakplan', weakplanPayload(SR), e.currentTarget);
    const o = $('#wpout'); if (j?.text && o) { o.hidden = false; o.innerHTML = rich(j.text); }
  };
  refreshLeft();
  bindBackup();
}
// AI 오답 원인 분석 · 취약 단원 전략에 보낼 기록 (이름·학교 같은 개인 정보는 넣지 않아요)
export const pct = r => Math.round(Math.min(100, (r.score / (r.max || 100)) * 100));
export const bySubject = R => { const m = Object.create(null); R.forEach(r => (m[r.subject] ||= []).push(r)); return m; };
export function mistakesPayload(R) {
  R=R.filter(hasVerifiedScore);
  const { counts } = tagCounts('전체', R), m = bySubject(R);
  return {
    tags: Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0)),
    wrong: Object.fromEntries(Object.entries(m).slice(0, 8).map(([s, l]) => [s, latestComparable(l).slice(-3).map(r => `${r.date}: ${r.wrong.map(w => w.q).slice(0, 30).join(',') || '없음'}`)])),
    scores: R.slice(-10).map(r => `${r.date} ${r.subject} ${r.score}/${r.max}`),
  };
}
// 번호별 오답 지도와 전략에 같은 분모·중복 문항 처리 규칙을 씁니다.
function bucketRates(heat) {
  const bins = [];
  for (let i = 0; i < heat.cells.length; i += 10) {
    const group = heat.cells.slice(i, i + 10), n = group.reduce((sum, c) => sum + c.n, 0), w = group.reduce((sum, c) => sum + c.w, 0);
    bins.push({ s: group[0].q, e: group.at(-1).q, rate: n ? w / n : 0 });
  }
  return bins;
}
export function weakplanPayload(R) {
  R=R.filter(hasVerifiedScore);
  const m = bySubject(R), g = goalsData(), nx = nextExam();
  const groups = Object.entries(m).slice(0, 8).map(([s, l]) => ({ s, all: l, rs: latestComparable(l) }));
  const subjects = groups.map(({s,all,rs}) => { const last = rs.slice(-5).map(pct), goalMax = targetMax(s, all, g.targets[s]); return { 과목: s, 최근: last.map(p => p + '%'), 흐름: last.length > 1 ? `${last[last.length - 1] - last[0] >= 0 ? '+' : ''}${last[last.length - 1] - last[0]}%p` : '-', ...(goalMax && goalMax === maxOf(rs.at(-1)) ? { 목표: `${g.targets[s]}/${goalMax}점` } : {}) }; });
  const bins = Object.fromEntries(groups.map(({s,rs}) => [s,bucketRates(heatData(rs.slice(-10),s)).map(b => `${b.s}~${b.e}번 ${Math.round(b.rate*100)}%`)]));
  const days = nx ? nx.dday : g.dday.date && dayDiff(g.dday.date) >= 0 ? dayDiff(g.dday.date) : null;
  return { subjects, bins, days, exam: nx ? String(nx.name).slice(0, 30) : g.dday.date ? g.dday.label : '' };
}
// 3회 전: 가장 최근 시험의 틀린 번호와 다음에 할 일
function nextSteps(r) {
  const numbers=recordWrongNumbers(r),qs=numbers.join(', '),count=recordCountEvidence(r);
  const unknownWrong=!qs&&(r.wrong.length>0||count.right===null||count.right<count.total);
  return `<section class="card nextsteps"><h3>틀린 번호</h3><p class="wrongnums">${qs?esc(qs):unknownWrong?'오답 번호 확인 필요':'없음'}</p><p class="muted">같은 구성의 시험 3회부터 자주 틀리는 구간과 유형을 보여 줍니다.</p>
    <div class="row">${qs ? `<button class="btn pri" data-renote="${esc(r.id)}">오답 다시 풀기</button>` : ''}<button class="btn${qs ? '' : ' pri'}" data-go="setup">다음 시험</button></div></section>`;
}
// 선택한 과목과 돌아올 화면은 이번 이동에만 전달하고 주소나 저장 기록에 남기지 않습니다.
function bindComparison(subject) {
  const button = $('.rtools [data-go="ex-compare"]');
  if (button) button.onclick = e => {
    e.stopPropagation();
    go('ex-compare', { from: 'records', subject });
  };
}
const toolRows = () => `<nav class="card rtools" aria-label="성적 도구">${[['report', '종합 성적 리포트'], ['ex-compare', '시험 비교'], ['ex-mistake', '실수 유형 체크'], ['ex-target', '목표까지 몇 문항']].map(([v, n]) => `<button data-go="${v}">${n}</button>`).join('')}</nav>`;
// 예전 분석 백업 파일은 데이터 관리에서 읽지 못해서, 접어 둔 칸에 그대로 남겨요
export const backupCard = () => `<div class="rbackup"><button class="link" data-go="lf-backup">백업과 복원은 데이터 관리에서</button><details><summary>시험·공부 기록 따로 백업</summary><p class="muted">시험 점수가 미확인된 기록과 공부 기록의 확인되지 않은 원본도 함께 저장합니다. 손상된 시험 원본 전체는 데이터 관리에서 백업해 주세요.</p><div class="row"><button class="btn" id="exp">백업 파일 저장</button><button class="btn" id="cp">백업 복사</button><label class="btn file" tabindex="0" role="button">불러오기<input type="file" id="imp" accept=".json,application/json" hidden></label></div></details></div>`;
export function bindBackup() {
  const data=()=>{
    const ledger=rawRecordLedger(store);
    if(!ledger.ok)return null;
    const snapshot=store.snapshot(k=>k==='md.study'),raw=snapshot['md.study']??'[]',disk=localStorage.getItem('md.study');
    // Keep the old projection for older readers, but label the exact source
    // as recovery evidence. New readers never infer zero from a bad parse.
    const studyEvidence={version:1,raw,...(disk!==null&&disk!==raw?{diskRaw:disk}:{})};
    // Keep the same object-record scope as the previous format, but no
    // display defaults or invented score/date fields in an exported record.
    const rows=ledger.rows.filter(isObj),omitted=ledger.rows.length-rows.length;
    return {text:JSON.stringify({v:2,records:rows,notes:store.get('notes',{}),study:studyLedgerEvidence(rawStudyLedger(store,'study'),isDay).rows,studyEvidence,goals:goalsData(),todos:todos(),photoNotes:photoNotes(),...exportStats()}),omitted};
  };
  const sourceUnavailable=()=>toast('시험 기록 원본을 읽을 수 없어 분석 백업을 중단했습니다. 데이터 관리에서 원본 백업을 보관해 주세요.');
  const omittedMessage=n=>`형식을 확인할 수 없는 시험 기록 ${n}개는 분석 백업에서 제외했습니다. 데이터 관리에서 원본 백업도 보관해 주세요.`;
  $('#exp').onclick = () => {
    let url;
    try { const backup=data();if(!backup)return sourceUnavailable();const a = document.createElement('a'); url = URL.createObjectURL(new Blob([backup.text], { type: 'application/json' })); a.href = url; a.download = `suneungsiljeon-${today()}.json`; a.click();if(backup.omitted)toast(omittedMessage(backup.omitted)); }
    catch { toast('이 화면에서는 파일 저장이 막혀 있습니다. 백업 복사를 써 주세요'); }
    finally { if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); }
  };
  $('#cp').onclick = async () => { try { const backup=data();if(!backup)return sourceUnavailable();await navigator.clipboard.writeText(backup.text); toast(backup.omitted?omittedMessage(backup.omitted):'백업을 복사했습니다. 메모 앱에 붙여 넣어 두세요'); } catch { toast('이 화면에서는 복사가 막혀 있습니다'); } };
  fileKeys($('#imp'));
  $('#imp').onchange = async e => {
    try {
      const input = e.target, f = input.files[0], accountCurrent = accountGuard();
      input.value = '';
      if (!f) return;
      if (f.size > 10e6) return toast('백업 파일이 너무 큽니다. 수능실전에서 내보낸 파일인지 확인해 주세요', 'record-backup');
      let skip=0,malformed=0,scoreInvalid=0,scoreUnknown=0,countUnknown=0,duplicates=0,identityConflicts=0,linkedSkipped=0,cut=0,lost=0,studySkipped=false,studyConflicts=0,studyMalformed=0,studyRecovered=0;
      const d = JSON.parse(await f.text());
      if (!input.isConnected || !accountCurrent()) return toast('계정 또는 화면이 바뀌어 불러오기를 중단했습니다.', 'record-backup');
      if (!safeBackupTree(d)) return toast('파일 내용이 너무 복잡하거나 깨져 있습니다.', 'record-backup');
      const inR = Array.isArray(d) ? d : d?.records;
      if (!Array.isArray(inR)) throw 0;
      // 백업 파일은 그대로 믿지 않아요: 형식이 맞는 줄만 받고, 숫자·글자로 바꾸고, 길이를 잘라요
      const S = (v, n = 60) => ['string', 'number', 'boolean'].includes(typeof v) ? String(v).slice(0, n) : '';
      // A damaged current source is recovery evidence, not an empty value.
      // Do not attach incoming record links until the current source is readable.
      const readable=(key,shape)=>{try{
        const k='md.'+key,disk=localStorage.getItem(k);
        if(disk!==null&&!shape(JSON.parse(disk)))return false;
        const snapshot=store.snapshot(x=>x===k);return !Object.hasOwn(snapshot,k)||shape(JSON.parse(snapshot[k]));
      }catch{return false;}};
      const ledger=rawRecordLedger(store),recordsSourceBlocked=!ledger.ok,
        notesSourceBlocked=isObj(d.notes)&&!readable('notes',isObj),
        cutsSourceBlocked=isObj(d.cuts)&&!readable('cuts',isObj);
      const existingRecords=recs(),raw=ledger.rows;
      const plan=recordsSourceBlocked?{add:[],eligible:new Map(),badDates:0,malformed:0,duplicates:0,conflicts:0}:planAnalysisRecords(raw,inR),inRecs=plan.add;
      skip=plan.badDates;malformed=plan.malformed;scoreInvalid=plan.scoreInvalid||0;scoreUnknown=plan.scoreUnknown||0;countUnknown=plan.countUnknown||0;duplicates=plan.duplicates;identityConflicts=plan.conflicts;
      const staged=[];
      const stage=(k,v)=>staged.push(['md.'+k,JSON.stringify(v)]);
      if(inRecs.length)stage('records',raw.concat(inRecs));
      if (isObj(d.notes)&&!recordsSourceBlocked&&!notesSourceBlocked) {
        const add = Object.create(null), cur = store.get('notes', {});
        for(const [k,v] of Object.entries(d.notes)){if(!isObj(v)||!linkedAnalysisNote(plan.eligible,k)){linkedSkipped++;continue;}add[k]= { status: v.status === 'done' ? 'done' : 'open', unit: S(v.unit, 30), memo: S(v.memo, 400), tries: Math.max(0, Math.round(num(v.tries))), ai: S(v.ai, 6000), sim: S(v.sim, 6000), tags: cleanTags(v.tags), ...(isDay(v.due) ? { due: v.due } : {}), ...(isDay(v.solved) ? { solved: v.solved } : {}), ...(v.own ? { own: 1 } : {}) };}
        // Normalize each side before merging: a current legacy alias must
        // not be hidden by an incoming canonical note for the same question.
        const validIncoming=[...plan.eligible.values()].map(v=>v.raw);
        stage('notes', { ...canonicalNoteEntries(add,validIncoming), ...canonicalNoteEntries(isObj(cur)?cur:{},existingRecords) });
      }
      // The recovery extension is authoritative, not the normalized v2
      // compatibility projection. Preserve malformed top-level bytes as a
      // non-counting recovery row; store.restore only accepts valid JSON.
      const hasStudyEvidence=Object.hasOwn(d,'studyEvidence');
      let evidenceRows=null;
      if(hasStudyEvidence){
        const e=d.studyEvidence;
        if(isObj(e)&&e.version===1&&typeof e.raw==='string'&&(e.diskRaw===undefined||typeof e.diskRaw==='string')){
          const decode=raw=>{try{const v=JSON.parse(raw);if(Array.isArray(v)&&safeBackupTree(v))return v;}catch{}
            return [{rawStudyRecovery:raw,recoveryVersion:1}];};
          evidenceRows=decode(e.raw);
          if(e.diskRaw!==undefined&&e.diskRaw!==e.raw){
            // A failed write may leave two separate exact source versions.
            // Do not merge them as if they were independent study sessions.
            evidenceRows.push({rawStudyRecovery:e.diskRaw,recoveryVersion:1});
          }
        }else studySkipped=true;
      }
      if(!hasStudyEvidence&&Object.hasOwn(d,'study')&&!Array.isArray(d.study))studySkipped=true;
      if(evidenceRows!==null||!hasStudyEvidence&&Array.isArray(d.study)){
        const raw=rawStudyLedger(store,'study'),valid=x=>validStudyLedgerRow(x,isDay),recovery=evidenceRows!==null;
        if(raw===null)studySkipped=true;
        else if(recovery&&(!raw.length||JSON.stringify(raw)===JSON.stringify(evidenceRows))){
          // A fresh-device restore must reproduce even duplicate, invalid and
          // ID-less rows rather than projecting them into fabricated history.
          if(evidenceRows.length>STUDY_MAX)studySkipped=true;
          else if(JSON.stringify(raw)!==JSON.stringify(evidenceRows)){
            stage('study',evidenceRows);studyRecovered=evidenceRows.filter(x=>!valid(x)).length;
          }
        }else{
          const fields=x=>({date:x.date,subject:S(x.subject||x.subj||'기타',20),sec:Math.min(86400,Math.round(num(x.sec))),...(x.manual?{manual:1}:{})});
          const identify=rows=>{
            const used=new Set(rows.map(studyLedgerIdentity).filter(Boolean)),counts=new Map();
            return rows.map(x=>{
              if(!valid(x)||studyLedgerIdentity(x))return x;
              const prefix='legacy-study-'+hash(fields(x))+'-';let i=counts.get(prefix)||0,id;
              do{id=prefix+(++i);}while(used.has(id));
              counts.set(prefix,i);used.add(id);return {...x,id};
            });
          };
          const cur=identify(raw),byId=new Map(),invalidCounts=new Map(),incomingInvalidCounts=new Map();
          for(const x of cur){const id=studyLedgerIdentity(x);if(id){const l=byId.get(id)||[];l.push(x);byId.set(id,l);}if(!valid(x)){const k=JSON.stringify(x);invalidCounts.set(k,(invalidCounts.get(k)||0)+1);}}
          const incoming=identify(recovery?evidenceRows:d.study.filter(x=>{if(valid(x))return true;studyMalformed++;return false;}).map(x=>({date:x.date,sec:+x.sec,...(typeof x.subject==='string'?{subject:x.subject}:{}),...(typeof x.subj==='string'?{subj:x.subj}:{}),...(studyLedgerIdentity(x)?{id:studyLedgerIdentity(x)}:{}),...(x.manual?{manual:1}:{}),...(typeof x.full==='boolean'?{full:x.full}:{})})));
          const add=[];
          for(const x of incoming){
            if(!valid(x)){
              const k=JSON.stringify(x),n=(incomingInvalidCounts.get(k)||0)+1;incomingInvalidCounts.set(k,n);
              if(n>(invalidCounts.get(k)||0)){add.push(x);studyRecovered++;}
              continue;
            }
            const id=studyLedgerIdentity(x),known=byId.get(id)||[];
            if(known.some(r=>valid(r)&&studyLedgerShape(r)===studyLedgerShape(x)))continue;
            if(known.length)studyConflicts++;
            add.push(x);byId.set(id,[...known,x]);
          }
          const all=cur.concat(add),evidence=studyLedgerEvidence(all,isDay),uncertain=evidence.allUnknown||evidence.unknownDays.size>0;
          // Recovery sources must never be trimmed at the existing limit.
          if(all.length>STUDY_MAX&&(uncertain||recovery)){studySkipped=true;studyConflicts=0;studyRecovered=0;}
          else{
            if(!uncertain&&!recovery)all.sort((a,b)=>a.date.localeCompare(b.date));
            cut=Math.max(0,all.length-STUDY_MAX);
            stage('study',all.slice(-STUDY_MAX));
          }
        }
      }
      if (isObj(d.goals)) {
        const current = goalsData(), dd = isObj(d.goals.dday) ? d.goals.dday : {}, tg = isObj(d.goals.targets) ? d.goals.targets : {};
        const incoming = Object.fromEntries(Object.entries(tg).filter(([k, v]) => k.length <= 30 && key(v) && Number.isFinite(+v)).map(([k, v]) => [k, Math.min(1000, Math.max(0, +v))]));
        // 이미 정한 목표 점수와 D-day는 보존하고 비어 있는 항목만 채웁니다.
        const dday = current.dday.date || !isDay(dd.date) ? current.dday : { label: S(dd.label ?? '수능', 16), date: dd.date };
        stage('goals', { dday, targets: { ...incoming, ...current.targets } });
      }
      if (isObj(d.todos)) {
        const t = { ...todos() };
        for (const [k, l] of Object.entries(d.todos)) {
          if (!isDay(k) || !Array.isArray(l) || (Array.isArray(t[k]) && t[k].length)) continue;
          const v = l.filter(x => isObj(x) && String(x.t ?? '').trim()).slice(0, 50).map(x => ({ t: S(x.t).trim(), done: !!x.done, ...(num(x.min) > 0 ? { min: Math.min(600, Math.round(num(x.min))) } : {}) }));
          if (v.length) t[k] = v;
        }
        const keys = Object.keys(t).sort(); while (keys.length > 60) delete t[keys.shift()]; stage('todos', t);
      }
      if (Array.isArray(d.photoNotes)) {
        const cur = photoNotes(), have = new Set(cur.map(x => x.id));
        const add = cleanPhotoNotes(d.photoNotes.slice(0, 500), today()).map(x => ({ ...x, id: S(x.id, 40), subject: S(x.subject, 20), title: S(x.title), k: S(x.k, 12), ai: S(x.ai, 9000), sim: S(x.sim, 6000), memo: S(x.memo, 400) })).filter(x => !have.has(x.id) && have.add(x.id));
        const room = Math.max(0, PHOTO_MAX - cur.length); lost = Math.max(0, add.length - room);
        if (room && add.length) stage('photoNotes', [...add.slice(-room), ...cur]);
      }
      const safeStats=isObj(d.cuts)?{...d,cuts:recordsSourceBlocked||cutsSourceBlocked?undefined:Object.fromEntries(Object.entries(d.cuts).filter(([id,v])=>{if(plan.eligible.has(id)&&cutsFitRecord(v,plan.eligible.get(id).raw))return true;linkedSkipped++;return false;}))}:d;
      const {examSkipped=0,examSourceBlocked=false,examConflicts=0,examExistingChanged=0,examExistingAmbiguous=0,examDuplicates=0,examMalformed=0,examAdded=0}=importStats(safeStats,stage)||{};
      revive(inRecs.map(r => r.id), stage);
      const restored=store.restore(staged,{flushMemory:!(examSourceBlocked||recordsSourceBlocked||notesSourceBlocked||cutsSourceBlocked)});
      if (!restored.ok) return toast(restored.rollback ? '저장 공간이 부족하거나 쓰기가 막혀 백업을 다 불러오지 못했습니다. 기존 기록은 유지했습니다.' : '불러오기와 일부 원상 복구에 실패했습니다. 앱을 닫지 말고 백업 파일을 확인하세요.', 'record-backup');
      const note = [recordsSourceBlocked&&'시험 기록 원본을 읽을 수 없어 기존 기록과 연결된 오답노트·등급컷 가져오기를 보류했습니다',notesSourceBlocked&&'오답노트 원본을 읽을 수 없어 기존 내용을 유지했습니다',cutsSourceBlocked&&'등급컷 원본을 읽을 수 없어 기존 내용을 유지했습니다',studyRecovered&&`확인되지 않은 공부 원본 ${studyRecovered}개를 복구용으로 보존하고 합계에서 제외했습니다`,studySkipped && '공부 기록 원본을 유지했습니다. 형식 또는 한도 확인이 필요해 공부 기록 불러오기를 보류했습니다',studyConflicts && `서로 다른 순공 기록 ${studyConflicts}개는 두 원본을 보존하고 합계에서 제외했습니다`,studyMalformed && `형식이 맞지 않는 가져오기 순공 기록 ${studyMalformed}개는 원본 파일에 남겨 두었습니다`,skip && `날짜가 깨진 기록 ${skip}개는 건너뛰었습니다`, malformed && `형식이 맞지 않는 시험 기록 ${malformed}개는 건너뛰었습니다`,scoreInvalid&&`점수·만점이 유효하지 않은 시험 기록 ${scoreInvalid}개는 불러오지 않았습니다. 원본 파일을 확인해 주세요`,scoreUnknown&&`점수/만점 확인 필요 ${scoreUnknown}개는 기록과 오답노트를 보관하고 점수 통계에서 제외했습니다`, countUnknown&&`맞은 문항 수 확인 필요 ${countUnknown}개는 점수와 오답을 보관했습니다`,duplicates&&`이미 있는 시험 기록 ${duplicates}개는 유지했습니다`,identityConflicts&&`시험 ID가 같지만 내용이 다른 ${identityConflicts}개 묶음은 기존 기록을 유지하고 원본 파일에서 다시 확인하도록 보류했습니다`,linkedSkipped&&`형식 또는 시험·오답 번호가 확인되지 않은 오답노트·등급컷 ${linkedSkipped}개는 연결하지 않았습니다`, cut && `오래된 순공 기록 ${cut}개는 ${STUDY_MAX}개 한도라 빠졌습니다`, lost && `사진 풀이 ${lost}개는 ${PHOTO_MAX}개 한도라 빠졌습니다`, examSourceBlocked&&'시험 일정 원본을 읽을 수 없어 기존 원본은 유지하고 가져오기를 보류했습니다',examAdded&&`시험 일정 ${examAdded}개를 불러왔습니다`,examConflicts&&`같은 일정 ID에 내용이 다른 ${examConflicts}개 묶음은 가져오기를 보류했습니다. 원본 파일을 확인해 주세요`,examExistingChanged&&`기존 일정과 내용이 다른 ${examExistingChanged}개는 현재 일정을 유지했습니다. 원본 파일을 확인해 주세요`,examExistingAmbiguous&&`기존에 같은 일정 ID가 여러 개인 ${examExistingAmbiguous}개 묶음은 원본을 유지했습니다`,examDuplicates&&`내용이 같은 시험 일정 ${examDuplicates}개는 중복 추가하지 않았습니다`,examMalformed&&`형식을 확인할 수 없는 시험 일정 ${examMalformed}개는 가져오지 않았습니다`, examSkipped && `기존 시험 일정은 유지했고 추가 ${examSkipped}개는 100개 한도로 건너뛰었습니다`].filter(Boolean).join('. ');
      const result = inRecs.length ? `새 시험 기록 ${inRecs.length}개를 불러왔습니다.` : '불러왔습니다. 새 시험 기록은 없습니다.';
      toast(note ? `${result} ${note}` : result, 'record-backup'); records();
    } catch { toast('백업 파일을 읽지 못했습니다', 'record-backup'); }
  };
}
const dec = v => String(v).replace(/\.\d+$/, '<i class="dec">$&</i>');
const r2 = v => Math.round(v * 100) / 100, r1 = v => Math.round(v * 10) / 10, sg = d => (d > 0 ? '+' : d < 0 ? '-' : '±') + Math.abs(d);
// 최근 3회 평균과 그 앞 3회 평균 비교 (기록이 4개 미만이면 숨겨요)
function trendLine(rs, tgt) {
  const ok = rs.filter(r => Number.isFinite(+r.score));
  if (ok.length < 4) return '';
  const avgOf = a => a.reduce((t, r) => t + +r.score, 0) / a.length;
  const cur = r1(avgOf(ok.slice(-3))), prev = r1(avgOf(ok.slice(-6, -3))), d = r1(cur - prev);
  const gap = +tgt > 0 ? r1(+tgt - cur) : null;
  const goal = gap === null ? '' : gap <= 0 ? ' · 목표 달성' : ` · 목표까지 ${gap}점`;
  return `<p class="trendln">최근 3회 평균 ${cur} · 이전 ${ok.length >= 6 ? 3 : ok.length - 3}회보다 <b class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${sg(d)}</b>${goal}</p>`;
}
// 같은 시험 체제와 유형, 문항 수, 만점의 이전 기록과 비교해요.
function deltaPill(rs, r) {
  let p;
  for (let i = rs.indexOf(r) - 1; i >= 0; i--) if (sameExam(rs[i], r)) { p = rs[i]; break; }
  if (!p || !Number.isFinite(+r.score) || !Number.isFinite(+p.score) || !(+r.max > 0) || +r.max !== +p.max) return '';
  const d = r2(r.score - p.score);
  return ` <em class="rdlt ${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${sg(d)}</em>`;
}
export function chart(rs,tgt) {
  rs=rs.filter(hasVerifiedScore);
  if (rs.length < 2) return `<p class="muted">기록이 두 번 이상 쌓이면 그래프가 그려집니다.</p>`;
  // 만점이 다른 시험이 섞이거나 목표가 첫 시험 만점보다 높아도 점과 목표선이 그래프 밖으로 나가지 않게 가장 큰 값에 맞춰요
  const wide = typeof matchMedia === 'function' && matchMedia('screen and (min-width:700px)').matches;
  const tg = +tgt > 0 ? +tgt : 0, W = wide ? 520 : 340, H = wide ? 220 : 180, L = 30, T = 18, B = 24, n = rs.length;
  const max = rs.reduce((m, r) => Math.max(m, +r.max || 100, +r.score || 0), Math.max(1, tg));
  const x = i => L + (i * (W - L - 14)) / (n - 1), y = v => T + (1 - v / max) * (H - T - B);
  // 한 화면에 수천 개 점을 그리지 않고 구간별 최저·최고를 실제 순서로 남겨요.
  const indices = [0], step = Math.ceil((n - 2) / 59);
  if (n <= 120) for (let i = 1; i < n - 1; i++) indices.push(i);
  else for (let a = 1; a < n - 1; a += step) {
    let lo = a, hi = a;
    for (let i = a + 1; i < Math.min(n - 1, a + step); i++) {
      if (+rs[i].score < +rs[lo].score) lo = i;
      if (+rs[i].score > +rs[hi].score) hi = i;
    }
    indices.push(...new Set([lo, hi].sort((a, b) => a - b)));
  }
  indices.push(n - 1);
  const pts = indices.map(i => `${x(i)},${y(rs[i].score)}`).join(' ');
  return `${n > 120 ? `<p class="muted">전체 ${n}회 · 구간별 최고·최저 점수로 표시</p>` : ''}<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="점수 흐름">
    ${[0, .5, 1].map(f => `<line x1="${L}" x2="${W - 6}" y1="${y(max * f)}" y2="${y(max * f)}" class="grid"/><text x="${L - 6}" y="${y(max * f) + 4}" text-anchor="end">${Math.round(max * f * 10) / 10}</text>`).join('')}
    ${tg ? `<line x1="${L}" x2="${W - 6}" y1="${y(tg)}" y2="${y(tg)}" class="tgt"/><text x="${L + 4}" y="${y(tg) - 5}" class="tgtl">목표 ${esc(tg)}</text>` : ''}
    <polygon points="${L},${y(0)} ${pts} ${x(n - 1)},${y(0)}" class="area"/>
    <polyline points="${pts}" class="line draw" pathLength="1"/>
    ${indices.map(i => { const r = rs[i]; return `<circle cx="${x(i)}" cy="${y(r.score)}" r="${i === n - 1 ? 5.5 : 3.5}" class="dot${i === n - 1 ? ' last' : ''}"/>${n <= 8 || i === n - 1 ? `<text x="${x(i)}" y="${y(r.score) - 9}" text-anchor="middle" class="val">${esc(r.score)}</text>` : ''}`; }).join('')}
  </svg>`;
}
