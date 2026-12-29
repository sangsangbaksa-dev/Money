import { bindConsult, consultPanel, consultPreview } from './consult-sheet.js';
import { accountGuard } from '../lib/account-task.js';
import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { icon, pageTitle, printPageOnly, toast } from '../core/ui.js';
import { $, app, dayDiff, dayText, esc, today } from '../core/util.js';
import { goalsData, num, isSkipped, recs, wrongItems, wrongSummary } from '../domain/model.js';
import { isPlus, paywall } from '../services/ai.js';
import { maxOf, targetMax } from '../widgets/stats.js';
import { latestComparable, recordName, hasVerifiedScore, SCORE_UNCONFIRMED } from '../lib/exam-record.js';

// 먼저 요약을 세면서 가장 이른 복습일을 찾고 선택한 시험만 문항별로 읽습니다.
function reviewSummary(records, all = records) {
  const counts = new Map(), td = today();
  for (const r of all) {
    const id = String(r.id);
    if (typeof r.id === 'string' ? id.trim() : Number.isFinite(r.id)) counts.set(id, (counts.get(id) || 0) + 1);
  }
  let first;
  const summary = wrongSummary(records, false, td, (rec, due) => {
    if (counts.get(String(rec.id)) !== 1) return;
    if (!first || due < first.due || (due === first.due && rec !== first.rec && rec.date >= first.rec.date)) first = { rec, due };
  });
  if (!first) return summary;
  const { rec, due } = first, st = due <= td ? 'due' : 'open';
  const qs = wrongItems([rec]).filter(w => w.status === 'open' && (st === 'open' || w.due <= td))
    .sort((a, b) => a.due.localeCompare(b.due)).map(w => w.q);
  const name = recordName(rec);
  const subject = !name || name === rec.subject ? rec.subject + ' 시험' : name.includes(rec.subject) ? name : rec.subject + ' · ' + name;
  return { ...summary, plan: { id: rec.id, subject, date: rec.date, due, st, qs } };
}

function nextStep({ open, done, plan }) {
  let label, title, detail, button;
  if (plan) {
    const { subject, date, due, st, qs } = plan;
    label = st === 'due' ? '오늘 복습' : `다음 복습 · ${dayText(due)}${dayDiff(due) === 1 ? ' (내일)' : ''}`;
    title = `${dayText(date)} ${subject}`;
    const sample = qs.slice(0, 3).join('번, ') + '번';
    detail = `${st === 'due' ? '복습할' : '미해결'} ${qs.length}문항 · ${sample}${qs.length > 3 ? ' 외 ' + (qs.length - 3) + '문항' : ''}`;
    button = `<button class="btn pri" id="rp-review" data-go="notes" aria-describedby="rp-label rp-title rp-detail">${st === 'due' ? '다시 풀기' : '미리 풀기'}</button>`;
  } else if (!open) {
    label = '다음 연습';
    title = done ? `오답 ${done}문항 해결` : '리포트에 남은 오답 없음';
    detail = '과목과 시간을 정해 다음 시험을 준비하세요.';
    button = '<button class="btn pri" data-go="setup">시험 설정</button>';
  } else {
    return '';
  }
  return `<section class="next-row" id="rp-next" aria-labelledby="rp-label rp-title">
    <div><p class="learn-label" id="rp-label">${icon(plan ? 'notes' : 'exam')}<span>${esc(label)}</span></p>
    <h2 id="rp-title">${esc(title)}</h2><p class="learn-detail" id="rp-detail">${esc(detail)}</p></div>
    ${button}</section>`;
}

// 다른 탭에서 통계에 넣을 시험이나 목표를 바꾼 경우, 이전 자료를 그대로 인쇄하지 않습니다.
function printSource() {
  return JSON.stringify(['records', 'statSkip', 'notes', 'goals'].map(key => store.get(key, null)));
}

function openReview(plan) {
  // 다른 탭에서 해결하거나 통계에서 뺀 뒤에는 바뀐 시험을 바로 열지 않습니다.
  const matching = recs().filter(r => String(r.id) === String(plan.id));
  if (matching.length !== 1 || isSkipped(matching[0]) || JSON.stringify(plan) !== JSON.stringify(reviewSummary(matching).plan)) {
    report();
    ($('#rp-next button') || $('#rpprint') || $('#app button'))?.focus();
    return toast('복습할 문항이 바뀌었습니다. 리포트를 다시 확인해 주세요.');
  }
  go('notes', { filter: { r: plan.id, st: plan.st } });
}

// ── 종합 성적 리포트 ──
export function report() {
  const sameAccount = accountGuard();
  const all=recs(),included=all.filter(r=>!isSkipped(r)),unknown=included.filter(r=>!hasVerifiedScore(r)).length,skipped=all.length-included.length;
  const R=included.filter(hasVerifiedScore).sort((a,b)=>a.date.localeCompare(b.date)),W=reviewSummary(included,all),on=isPlus();
  // 이 버튼은 오답노트의 이전 필터 대신 리포트에 표시한 시험과 복습일을 사용합니다.
  const bindReview = () => $('#rp-review')?.addEventListener('click', e => { e.stopPropagation(); openReview(W.plan); });
  if(!R.length){
    const message=!all.length?'채점한 시험이 있어야 리포트를 만들 수 있습니다.':!included.length?'모든 시험 기록을 통계에서 제외했습니다. 시험 기록에서 다시 넣을 수 있습니다.':'현재 점수 통계에 쓸 수 있는 시험은 없습니다.';
    const scope = [unknown && `${SCORE_UNCONFIRMED} ${unknown}회`, skipped && `직접 통계에서 제외한 ${skipped}회`].filter(Boolean).join(' · ');
    const action = W.total && !W.plan ? '<button class="btn pri" data-go="notes">오답노트 보기</button>' : '';
    app.innerHTML = pageTitle('종합 성적 리포트') + (W.plan ? nextStep(W) : '') + `
      <div class="card empty">
        <p>${message}</p>${scope ? `<p class="muted">${scope}</p>` : ''}
        ${W.total ? `<p>정리 안 한 오답 <b>${W.open}문항</b> · 해결한 오답 ${W.done}문항</p>${action}` : ''}
        <button class="btn${W.total ? '' : ' pri'}" data-go="${all.length ? 'records' : 'setup'}">${all.length ? '시험 기록 보기' : '시험 보러 가기'}</button>
      </div>${consultPreview()}`;
    bindReview();
    return;
  }
  const scope=[unknown?`${SCORE_UNCONFIRMED} ${unknown}회는 점수·추이 및 실수 점수 통계에서 제외했으며 확인 가능한 오답은 포함합니다.`:'',skipped?`직접 통계에서 제외한 ${skipped}회는 리포트의 모든 집계에서 제외했습니다.`:''].filter(Boolean).join(' ');
  const subs = [...new Set(R.map(r => r.subject))], tg = goalsData().targets;
  const groups = subs.map(sb => ({ sb, all: R.filter(r => r.subject === sb) })).map(g => ({ ...g, rs: latestComparable(g.all) }));
  const comparable = groups.flatMap(g => g.rs), mixed = comparable.length < R.length;
  const recent=wrongSummary(comparable,true);
  const pct = r => Math.round((r.score / (r.max || 100)) * 100);
  const rows = groups.map(({sb, all, rs}) => {
    const last = rs.at(-1), first = rs[0];
    const full = maxOf(last), unit = rs.length < all.length ? `<br><small>${full}점 만점 · 같은 유형 ${rs.length}회</small>` : '';
    const avg = Math.round(rs.reduce((a, r) => a + r.score, 0) / rs.length * 100) / 100, best = Math.max(...rs.map(r => r.score));
    const d = rs.length > 1 ? Math.round((last.score - first.score) * 100) / 100 : 0; // 0.1점 배점끼리 빼면 2.2999…처럼 나와서 반올림
    return `<tr><th scope="row">${esc(sb)}${unit}</th><td>${all.length}</td><td>${avg}</td><td>${best}</td><td>${last.score}${targetMax(sb, all, tg[sb]) === full ? `<small class="rp-target"> 목표 ${esc(String(tg[sb]))}</small>` : ''}</td><td class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${rs.length > 1 ? (d > 0 ? '+' : '') + d : '-'}</td></tr>`;
  }).join('');
  // 자주 틀리는 구간 (과목별 5문항 단위)
  const solved = recent.done, zones = Object.entries(recent.zones).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const lost = Math.round(R.reduce((a, r) => a + (Array.isArray(r.mis) ? r.mis : []).reduce((b, m) => b + num(m?.lost), 0), 0) * 100) / 100;
  const over = R.filter(r => r.limit && r.used > r.limit * 0.97).length;
  const open = W.open;
  const todo = [
    zones[0] && `${zones[0][0]} 구간에서 아직 못 푼 오답 다시 풀기 (${zones[0][1]}문항)`,
    open && `오답노트에 남은 ${open}문항 정리하기`,
    lost && `옮겨 적기에서 놓친 ${lost}점: 마지막에 몰리지 않도록 마킹 시간 확보하기`,
    over && `시간이 빠듯했던 시험 ${over}번: 검토 시간 코치 켜고 풀기`,
  ].filter(Boolean);
  app.innerHTML = pageTitle('종합 성적 리포트', `시험 ${R.length}번 · ${dayText(R[0].date)}부터 ${dayText(R[R.length - 1].date)}까지`, `<button class="btn${on ? ' pri' : ''}" id="rpprint">${icon('print')}${on ? 'PDF로 저장·인쇄' : '인쇄 (플러스)'}</button>`) + `
  ${nextStep(W)}
  ${on ? consultPanel(subs) : ''}
  <div class="rprint"><h2 class="vh">점수와 오답 분석</h2>${scope?`<p class="muted">${scope}</p>`:''}
  <section class="card rp"><h3 id="rp-scores">과목별 점수</h3>
    <div role="region" aria-labelledby="rp-scores" tabindex="0" class="rp-table"><table class="ptable rptable" aria-labelledby="rp-scores"><thead><tr><th scope="col">과목</th><th>횟수</th><th>평균</th><th>최고</th><th>최근</th><th>처음 대비</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted small">전체 평균 ${Math.round(R.reduce((a, r) => a + pct(r), 0) / R.length)}% · 점수가 확인된 모든 포함 시험의 만점 대비 백분율입니다. 과목별 점수·추이는 최근 시험과 문항 구성이 같은 기록끼리 계산합니다.</p></section>
  ${on ? `<div class="rpmore">
  <section class="card rp"><h3>자주 틀리는 구간</h3>${unknown?'<p class="muted small">점수가 확인된 비교 대상 시험만 구간별 통계에 사용합니다.</p>':''}${mixed ? '<p class="muted small">과목별 최근 시험과 같은 배열만 비교합니다.</p>' : ''}${zones.length ? `<ol class="rplist">${zones.map(([k, n]) => `<li><b>${esc(k)}</b><span>${n}문항</span></li>`).join('')}</ol>` : `<p class="muted">${recent.total ? '남은 약점이 없습니다.' : '이 비교 범위에는 아직 틀린 문항이 없습니다.'}</p>`}${solved ? `<p class="muted small">해결한 ${solved}문항은 빼고 셌습니다</p>` : ''}</section>
  <section class="card rp"><h3>실수로 잃은 점수</h3><p>옮겨 적기 손실 <b>${lost}점</b> · 시간이 빠듯했던 시험 <b>${over}번</b> · 정리 안 한 오답 <b>${open}문항</b></p></section>
  <section class="card rp"><h3>다음 시험까지 할 일</h3>${todo.length ? `<ol class="rplist">${todo.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : '<p class="muted">지금 흐름을 그대로 이어 가면 됩니다.</p>'}</section>
  </div>` : `<div class="card rpgate"><p><b>과목별로 다시 풀 번호를 정리할 수 있습니다.</b> 플러스에서는 오답이 남은 구간과 실수로 잃은 점수를 확인하고, 상담표와 종합 리포트를 PDF로 저장할 수 있습니다.</p>${consultPreview()}<button class="btn pri" data-go="plus" id="rpgo">플러스 보기</button></div>`}
  <p class="muted small rpfoot">수능실전 종합 성적 리포트, ${dayText(today())} 기준</p>
  </div>`;
  bindReview();
  if (on) bindConsult(report);
  const original = on ? printSource() : null;
  $('#rpgo')?.addEventListener('click', () => store.set('plusAsk', { k: 'report', at: Date.now() }));
  $('#rpprint').onclick = () => {
    if (!sameAccount() || on !== isPlus()) {
      report();
      return toast('이용 상태가 바뀌었습니다. 리포트를 다시 확인해 주세요.');
    }
    if (!on) return paywall('종합 성적 리포트 PDF 저장·인쇄는', 'report');
    if (original !== printSource()) {
      report();
      return toast('기록이 바뀌었습니다. 새 리포트를 확인한 뒤 다시 눌러 주세요.');
    }
    printPageOnly('printing-rp');
  };
}
