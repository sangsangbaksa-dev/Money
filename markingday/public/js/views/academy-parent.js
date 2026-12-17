// 학원용 4단계: 학부모 상담 리포트. 한 학생의 여러 시험을 모아 흐름·잘하는 유형·보완할 유형·다음 4주 계획을 보여 주고,
// 문자·카톡에 붙여 넣을 글과 인쇄용 한 장을 만들어요. 계산은 domain/academy.js(parentReport)가 해요.
import { icon, toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import * as A from '../lib/academy.js';
import { FLOOR, parentReport, parentText, r1 } from '../domain/academy.js';

const MAX_EXAMS = 8; // 최근 시험 8개까지 모아 봐요
const TREND = { up: '오르는 중', down: '내려가는 중', flat: '비슷하게 유지', one: '시험 1번' };

// 반의 최근 시험과 결과를 한 번에 불러요: { exams, results: {examId: {rosterId: result}} }
export async function loadClassResults(ex) {
  const exams = (ex || []).slice(0, MAX_EXAMS);
  const lists = await Promise.all(exams.map(x => A.results(x.id)));
  return { exams, results: Object.fromEntries(exams.map((x, i) => [x.id, Object.fromEntries((lists[i] || []).map(r => [r.roster_id, r]))])) };
}

const spark = tries => {
  if (tries.length < 2) return '';
  const W = 240, H = 56, step = W / (tries.length - 1), y = p => H - 6 - (H - 12) * p / 100;
  const pts = tries.map((t, i) => `${r1(i * step)},${r1(y(t.pct))}`).join(' '), avg = tries.map((t, i) => `${r1(i * step)},${r1(y(t.avg))}`).join(' ');
  return `<svg class="acspark" viewBox="-4 0 ${W + 8} ${H}" role="img" aria-label="점수 흐름"><line x1="0" x2="${W}" y1="${y(FLOOR)}" y2="${y(FLOOR)}" class="floor"/><polyline points="${avg}" class="avg"/><polyline points="${pts}" class="me"/>${tries.map((t, i) => `<circle cx="${r1(i * step)}" cy="${r1(y(t.pct))}" r="3"/>`).join('')}</svg>`;
};

export function parentListHtml(st, data) {
  if (!st.length) return `<div class="card"><p class="muted">학생 명단이 비어 있어요.</p></div>`;
  if (!data.exams.length) return `<div class="card"><p class="muted">채점한 시험이 생기면 학부모 리포트를 만들 수 있어요.</p></div>`;
  const rows = st.map(s => ({ s, rep: parentReport(s, data.exams, data.results) }));
  const risk = rows.filter(r => r.rep.floor).length;
  return `<div class="card"><h2>학부모 리포트</h2>
    <p class="muted">최근 시험 ${data.exams.length}개를 모아 학생마다 흐름과 다음 4주 계획을 만들어요. 상담 전에 열어 보거나, 문자로 보낼 글을 복사해 쓰세요.</p>
    ${risk ? `<p class="acwarn">최근 평균이 ${FLOOR}% 아래인 학생이 ${risk}명이에요. 상담을 먼저 잡아 보세요.</p>` : ''}
    <table class="actable"><thead><tr><th>이름</th><th>최근 평균</th><th>흐름</th><th>보완할 유형</th></tr></thead><tbody>
    ${rows.map(({ s, rep }) => `<tr class="${rep.floor ? 'risk' : ''}"><td><button class="link" data-pr="${esc(s.id)}">${esc(s.name)}</button></td><td>${rep.now == null ? '<span class="muted">채점 없음</span>' : rep.now + '%'}</td><td>${rep.tries.length ? TREND[rep.trend] : ''}</td><td>${rep.weak.map(w => esc(w.t)).join(', ') || '<span class="muted">-</span>'}</td></tr>`).join('')}
    </tbody></table>
    <p class="muted small">보완할 유형은 시험에 문항 유형을 붙여야 나와요. 정답률 60% 아래인 유형 중 낮은 3개예요.</p></div>`;
}

export function wireParent(ctx, st, data, back) {
  $$('[data-pr]').forEach(b => b.onclick = () => parentOne(ctx, st.find(s => s.id === b.dataset.pr), data, back));
}

function parentOne(ctx, s, data, back) {
  const { org, cls } = ctx, rep = parentReport(s, data.exams, data.results);
  const teacher = ctx.teacher || '';
  const head = `<header class="head"><button class="iconbtn" id="acback" aria-label="뒤로">${icon('back')}</button><h1>${esc(s.name)} 리포트</h1><div><button class="btn" id="acprp">${icon('print')} 인쇄</button></div></header>`;
  const body = !rep.tries.length ? `<div class="card"><p class="muted">${esc(s.name)} 학생은 아직 채점한 시험이 없어요.</p></div>` : `
  <div class="card acone" id="acpr1">
    <div class="aconeh"><div><small>${esc(org.name)} · ${esc(cls.name)}</small><h2>${esc(s.name)} 학습 리포트</h2><p>최근 시험 ${rep.tries.length}개 · ${esc(rep.tries[0].x.exam_date)} ~ ${esc(rep.tries.at(-1).x.exam_date)}</p></div>
      <div class="aconesc"><b>${rep.now}</b><small>% 최근 평균</small></div></div>
    ${rep.floor ? `<p class="acwarn">최근 평균이 ${rep.now}%예요. 학교 공통과목 최소 성취수준(학업성취율 ${FLOOR}%)보다 낮아서 기초부터 다시 잡는 계획으로 짰어요.</p>` : ''}
    <h3>점수 흐름 <small class="muted">${TREND[rep.trend]} · 진한 선이 ${esc(s.name)}, 옅은 선이 반 평균</small></h3>
    ${spark(rep.tries)}
    <table class="actable"><thead><tr><th>날짜</th><th>시험</th><th>점수</th><th>반 평균</th></tr></thead><tbody>
    ${rep.tries.map(t => `<tr><td>${esc(t.x.exam_date)}</td><td>${esc(t.x.title)}</td><td>${r1(t.r.score)}/${r1(t.r.max)}</td><td>${t.avg}%</td></tr>`).join('')}</tbody></table>
    ${rep.types.length ? `<h3>유형별 정답률 <small class="muted">여러 시험을 합쳐서</small></h3>
    <div class="actypes">${rep.types.slice(0, 8).map(T => `<div class="actype ${T.rate < 60 ? 'low' : ''}"><span>${esc(T.t)} <small>${T.n}문항</small></span><i><b style="width:${Math.max(2, T.rate)}%"></b></i><em>${T.rate}%</em></div>`).join('')}</div>` : '<p class="muted small">시험에 문항 유형을 붙이면 유형별로 무엇이 약한지 같이 보여요.</p>'}
    <h3>다음 4주 계획</h3>
    <ol class="acplan">${rep.plan.map(p => `<li><b>${p.w}주 · ${esc(p.focus)}</b><span>${esc(p.todo)}</span></li>`).join('')}</ol>
    <p class="acnote" id="acnoteout"></p>
  </div>
  <div class="card"><h3>문자·카톡으로 보내기</h3>
    <label>선생님 한마디 <small class="muted">비워도 돼요</small><textarea id="acnote" rows="2" maxlength="300" placeholder="예: 요즘 숙제를 꼬박꼬박 해 와서 다음 시험이 기대돼요."></textarea></label>
    <textarea id="acmsg" rows="10" readonly></textarea>
    <div class="acrow2"><button class="btn pri" id="accopy">글 복사하기</button>${s.parent_contact ? `<span class="muted small">학부모 연락처: ${esc(s.parent_contact)}</span>` : ''}</div>
    <p class="muted small">마킹데이는 문자를 직접 보내지 않아요. 복사해서 학원에서 쓰는 문자·카톡으로 보내 주세요.</p></div>`;
  app.innerHTML = head + body;
  $('#acback').onclick = back;
  const fill = () => { const note = $('#acnote')?.value || ''; if ($('#acmsg')) $('#acmsg').value = parentText(rep, { org: org.name, cls: cls.name, teacher, note }); if ($('#acnoteout')) $('#acnoteout').textContent = note.trim(); };
  fill(); $('#acnote')?.addEventListener('input', fill);
  $('#accopy')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#acmsg').value); toast('복사했어요'); } catch { $('#acmsg').select(); toast('글을 길게 눌러 복사해 주세요'); } });
  $('#acprp').onclick = () => {
    if (!$('#acpr1')) return;
    document.body.classList.add('acprinting'); $('#acpr1').classList.add('acpr');
    const done = () => { document.body.classList.remove('acprinting'); $('#acpr1')?.classList.remove('acpr'); removeEventListener('afterprint', done); };
    addEventListener('afterprint', done); setTimeout(() => window.print(), 50);
  };
}
