import { store } from '../core/store.js';
import { icon, pageTitle, toast } from '../core/ui.js';
import { $, app, esc, today } from '../core/util.js';
import { goalsData, num, recs, wrongItems } from '../domain/model.js';
import { canTrial, isPlus, paywall } from '../services/ai.js';
import { maxOf, sameMax, targetMax } from '../widgets/stats.js';

// ── 종합 성적 리포트 (A4 한 장) ──
export function report() {
  const R = recs().sort((a, b) => a.date.localeCompare(b.date)), on = isPlus();
  if (!R.length) { app.innerHTML = pageTitle('종합 성적 리포트') + `<div class="card empty"><p>시험을 한 번 치르고 채점하면 리포트를 만들어 드립니다.</p><button class="btn pri" data-go="setup">시험 보러 가기</button></div>`; return; }
  const subs = [...new Set(R.map(r => r.subject))], tg = goalsData().targets, W = wrongItems();
  const pct = r => Math.round((r.score / (r.max || 100)) * 100);
  const rows = subs.map(sb => {
    const all = R.filter(r => r.subject === sb), rs = sameMax(all), last = rs[rs.length - 1], first = rs[0];
    const full = maxOf(last), unit = rs.length < all.length ? `<br><small>${full}점 만점</small>` : '';
    const avg = Math.round(rs.reduce((a, r) => a + r.score, 0) / rs.length), best = Math.max(...rs.map(r => r.score));
    const d = rs.length > 1 ? Math.round((last.score - first.score) * 10) / 10 : 0; // 0.1점 배점끼리 빼면 2.2999…처럼 나와서 반올림
    return `<tr><th>${esc(sb)}${unit}</th><td>${all.length}</td><td>${avg}</td><td>${best}</td><td>${last.score}${targetMax(sb, all, tg[sb]) === full ? ` / 목표 ${esc(String(tg[sb]))}` : ''}</td><td class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${rs.length > 1 ? (d > 0 ? '+' : '') + d : '-'}</td></tr>`;
  }).join('');
  // 자주 틀리는 구간 (과목별 5문항 단위)
  const zone = {};
  // 해결(done)한 오답은 빼고 센다
  const solved = W.filter(w => w.status !== 'open').length;
  for (const w of W) { if (w.status !== 'open') continue; const k = `${w.rec.subject} ${Math.floor((w.q - 1) / 5) * 5 + 1}~${Math.floor((w.q - 1) / 5) * 5 + 5}번`; zone[k] = (zone[k] || 0) + 1; }
  const zones = Object.entries(zone).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const lost = Math.round(R.reduce((a, r) => a + (Array.isArray(r.mis) ? r.mis : []).reduce((b, m) => b + num(m?.lost), 0), 0) * 10) / 10;
  const over = R.filter(r => r.limit && r.used > r.limit * 0.97).length;
  const open = W.filter(w => w.status === 'open').length;
  const todo = [
    zones[0] && `${zones[0][0]} 구간에서 아직 못 푼 오답 다시 풀기 (${zones[0][1]}문항)`,
    open && `오답노트에 남은 ${open}문항 정리하기`,
    lost && `옮겨 적기에서 놓친 ${lost}점: 시험 끝 10분 전에 마킹 마치기`,
    over && `시간이 빠듯했던 시험 ${over}번: 검토 시간 코치 켜고 풀기`,
  ].filter(Boolean);
  app.innerHTML = pageTitle('종합 성적 리포트', `시험 ${R.length}번 · ${esc(R[0].date)} ~ ${esc(R[R.length - 1].date)}`, `<button class="btn${on ? ' pri' : ''}" id="rpprint">${icon('print')}${on ? 'PDF로 저장·인쇄' : '인쇄 (플러스)'}</button>`) + `
  <div class="rprint">
  <section class="card rp"><h3>과목별 점수</h3><table class="ptable rptable"><thead><tr><th>과목</th><th>횟수</th><th>평균</th><th>최고</th><th>최근</th><th>처음 대비</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted small">평균 ${Math.round(R.reduce((a, r) => a + pct(r), 0) / R.length)}% · 만점 대비 백분율 기준 · 만점이 섞인 과목의 평균·최고·처음 대비는 최근 시험과 만점이 같은 것만 계산합니다</p></section>
  <div class="${on ? '' : 'rplock'}">
  <section class="card rp"><h3>자주 틀리는 구간</h3>${zones.length ? `<ol class="rplist">${zones.map(([k, n]) => `<li><b>${esc(k)}</b><span>${n}문항</span></li>`).join('')}</ol>` : `<p class="muted">${W.length ? '남은 약점이 없습니다.' : '아직 틀린 문항이 없습니다.'}</p>`}${solved ? `<p class="muted small">해결한 ${solved}문항은 빼고 셌습니다</p>` : ''}</section>
  <section class="card rp"><h3>실수로 잃은 점수</h3><p>옮겨 적기 손실 <b>${lost}점</b> · 시간이 빠듯했던 시험 <b>${over}번</b> · 정리 안 한 오답 <b>${open}문항</b></p></section>
  <section class="card rp"><h3>다음 시험까지 할 일</h3>${todo.length ? `<ol class="rplist">${todo.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : '<p class="muted">지금 흐름을 그대로 이어 가면 됩니다.</p>'}</section>
  </div>
  ${on ? '' : `<div class="card rpgate"><p><b>나머지 리포트는 플러스에서 보입니다.</b> 시험 ${R.length}번 기록으로 만든 구간별 약점, 실수 손실, 할 일 목록을 A4 한 장으로 저장해 상담·학원에 가져갈 수 있습니다.</p><button class="btn pri" data-go="plus" id="rpgo">${canTrial() ? '7일 무료로 보기' : '플러스 알아보기'}</button></div>`}
  <p class="muted small rpfoot">수능실전 종합 성적 리포트 · ${today()} 기준 · 이 기기에 저장된 기록으로 만들었습니다</p>
  </div>`;
  $('#rpgo')?.addEventListener('click', () => store.set('plusAsk', { k: 'report', at: Date.now() }));
  $('#rpprint').onclick = () => {
    if (!on) return paywall('종합 성적 리포트 PDF 저장·인쇄는', 'report');
    document.body.classList.add('printing-rp'); try { window.print(); } catch { toast('이 화면에서는 인쇄가 막혀 있습니다. 웹사이트에서 열어 인쇄해 주세요'); } setTimeout(() => document.body.classList.remove('printing-rp'), 500);
  };
}
