import { store } from '../core/store.js';
import { icon, pageTitle, printPageOnly } from '../core/ui.js';
import { $, app, dayText, esc, today } from '../core/util.js';
import { goalsData, num, isSkipped, recs, wrongSummary } from '../domain/model.js';
import { isPlus, paywall } from '../services/ai.js';
import { maxOf, targetMax } from '../widgets/stats.js';
import { latestComparable,hasVerifiedScore,SCORE_UNCONFIRMED } from '../lib/exam-record.js';

// ── 종합 성적 리포트 (A4 한 장) ──
export function report() {
  const all=recs(),included=all.filter(r=>!isSkipped(r)),unknown=included.filter(r=>!hasVerifiedScore(r)).length,skipped=all.length-included.length;
  const R=included.filter(hasVerifiedScore).sort((a,b)=>a.date.localeCompare(b.date)),W=wrongSummary(included),on=isPlus();
  const scope=[unknown?`${SCORE_UNCONFIRMED} ${unknown}회는 점수·추이 및 실수 점수 통계에서 제외했으며 확인 가능한 오답은 포함합니다.`:'',skipped?`직접 통계에서 제외한 ${skipped}회는 리포트의 모든 집계에서 제외했습니다.`:''].filter(Boolean).join(' ');
  if(!R.length){
    const message=!all.length?'채점한 시험이 있어야 리포트를 만들 수 있습니다.':!included.length?'모든 시험 기록을 통계에서 제외했습니다. 시험 기록에서 다시 넣을 수 있습니다.':`${SCORE_UNCONFIRMED} 기록은 있지만 현재 점수 통계에 쓸 수 있는 시험은 없습니다. 시험 기록에서 원본을 확인해 주세요.`;
    app.innerHTML=pageTitle('종합 성적 리포트')+`<div class="card empty"><p>${message}</p>${scope?`<p class="muted">${scope}</p>`:''}${W.total?`<p>정리 안 한 오답 <b>${W.open}문항</b> · 해결한 오답 ${W.done}문항</p><button class="btn pri" data-go="notes">오답노트 보기</button>`:''}<button class="btn${W.total?'':' pri'}" data-go="${all.length?'records':'setup'}">${all.length?'시험 기록 보기':'시험 보러 가기'}</button></div>`;
    return;
  }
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
    return `<tr><th>${esc(sb)}${unit}</th><td>${all.length}</td><td>${avg}</td><td>${best}</td><td>${last.score}${targetMax(sb, all, tg[sb]) === full ? ` / 목표 ${esc(String(tg[sb]))}` : ''}</td><td class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${rs.length > 1 ? (d > 0 ? '+' : '') + d : '-'}</td></tr>`;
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
  <div class="rprint">${scope?`<p class="muted">${scope}</p>`:''}
  <section class="card rp"><h3>과목별 점수</h3><table class="ptable rptable"><thead><tr><th>과목</th><th>횟수</th><th>평균</th><th>최고</th><th>최근</th><th>처음 대비</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted small">전체 평균 ${Math.round(R.reduce((a, r) => a + pct(r), 0) / R.length)}% · 점수가 확인된 모든 포함 시험의 만점 대비 백분율입니다. 과목별 점수·추이는 최근 시험과 문항 구성이 같은 기록끼리 계산합니다.</p></section>
  <div class="${on ? 'rpmore' : 'rplock'}">
  <section class="card rp"><h3>자주 틀리는 구간</h3>${unknown?'<p class="muted small">점수가 확인된 비교 대상 시험만 구간별 통계에 사용합니다.</p>':''}${mixed ? '<p class="muted small">과목별 최근 시험과 같은 배열만 비교합니다.</p>' : ''}${zones.length ? `<ol class="rplist">${zones.map(([k, n]) => `<li><b>${esc(k)}</b><span>${n}문항</span></li>`).join('')}</ol>` : `<p class="muted">${recent.total ? '남은 약점이 없습니다.' : '이 비교 범위에는 아직 틀린 문항이 없습니다.'}</p>`}${solved ? `<p class="muted small">해결한 ${solved}문항은 빼고 셌습니다</p>` : ''}</section>
  <section class="card rp"><h3>실수로 잃은 점수</h3><p>옮겨 적기 손실 <b>${lost}점</b> · 시간이 빠듯했던 시험 <b>${over}번</b> · 정리 안 한 오답 <b>${open}문항</b></p></section>
  <section class="card rp"><h3>다음 시험까지 할 일</h3>${todo.length ? `<ol class="rplist">${todo.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : '<p class="muted">지금 흐름을 그대로 이어 가면 됩니다.</p>'}</section>
  </div>
  ${on ? '' : `<div class="card rpgate"><p><b>나머지 리포트는 플러스에서 보입니다.</b> 시험 ${R.length}번 기록으로 만든 구간별 약점, 실수 손실, 할 일 목록을 A4 한 장으로 저장해 상담·학원에 가져갈 수 있습니다.</p><button class="btn pri" data-go="plus" id="rpgo">플러스 보기</button></div>`}
  <p class="muted small rpfoot">수능실전 종합 성적 리포트, ${dayText(today())} 기준</p>
  </div>`;
  $('#rpgo')?.addEventListener('click', () => store.set('plusAsk', { k: 'report', at: Date.now() }));
  $('#rpprint').onclick = () => {
    if (!on) return paywall('종합 성적 리포트 PDF 저장·인쇄는', 'report');
    printPageOnly('printing-rp');
  };
}
