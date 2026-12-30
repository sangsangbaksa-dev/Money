// 학원용 4단계: 학부모 상담 리포트. 한 학생의 여러 시험을 모아 흐름·잘하는 유형·보완할 유형·다음 4주 계획을 보여 주고,
// 문자·카톡에 붙여 넣을 글과 인쇄용 한 장을 만들어요. 계산은 domain/academy.js(parentReport)가 해요.
import { icon, toast, printElementOnly } from '../core/ui.js';
import { $, $$, app, esc, today } from '../core/util.js';
import * as A from '../lib/academy.js';
import { AVG_MIN, FLOOR, WEAK, nameLabels, classConsult, classReports, classConsultText, consultOrder, consultPoints, consultWhy, parentReport, parentSmsRows, parentText, r1, smsBytes, smsKind, tidyTel } from '../domain/academy.js';
import { saveCsv } from '../core/csv.js';

const MAX_EXAMS = 8, MAX_SCAN = 24; // 채점한 최근 시험 8개까지 모아요. 채점 전 시험은 24개째까지만 건너뛰며 찾아요
const TREND = { up: '오르는 중', down: '내려가는 중', flat: '비슷하게 유지', one: '시험 1번' };
// 이번에 문자 앱·공유 창을 연 학생. 실제로 보냈는지는 앱이 알 수 없어서 '열었음'까지만 적고, 저장하지 않아요
let classOpened = new Map();
// 로그인 상태가 바뀌면 이전 공유 창의 늦은 응답도 새 목록에 들어오지 않게 합니다.
globalThis.addEventListener?.('md-user', () => { classOpened = new Map(); });
// 연락처 칸에서 첫 전화번호 하나만. "010-1234-5678 (02-123-4567)"처럼 두 개를 적어도 이어 붙이지 않아요
const TEL = /(?<!\d)(?:\+\s?82[\s.-]*(?:\(0\))?0?|0|1(?=0))\d{1,2}\)?[\s.-]*\d{3,4}[\s.-]*\d{4}/;
const telOf = v => tidyTel((TEL.exec(String(v || '')) || [''])[0]).replace(/\D/g, '');

// 반의 채점한 최근 시험과 결과를 불러요: { exams, results: {examId: {rosterId: result}} }
// ex는 최신순. 미리 만들어 둔 채점 전 시험이 앞에 있으면 그만큼 더 뒤에서 채워요(전엔 그 칸만큼 시험이 빠졌어요)
export async function loadClassResults(ex, want = MAX_EXAMS) {
  const all = (ex || []).filter(Boolean).slice(0, MAX_SCAN), exams = [], results = {};
  for (let i = 0; i < all.length && exams.length < want; i += MAX_EXAMS) {
    const part = all.slice(i, i + MAX_EXAMS), lists = await Promise.all(part.map(x => A.results(x.id)));
    part.forEach((x, j) => {
      if (exams.length >= want || !lists[j]?.length) return;
      exams.push(x); results[x.id] = Object.fromEntries(lists[j].map(r => [r.roster_id, r]));
    });
  }
  return { exams, results };
}

const spark = tries => {
  if (tries.length < 2) return '';
  const W = 240, H = 56, step = W / (tries.length - 1), y = p => H - 6 - (H - 12) * p / 100;
  const pts = tries.map((t, i) => `${r1(i * step)},${r1(y(t.pct))}`).join(' '), avg = tries.map((t, i) => `${r1(i * step)},${r1(y(t.avg))}`).join(' ');
  return `<svg class="acspark" viewBox="-4 0 ${W + 8} ${H}" role="img" aria-label="점수 흐름"><line x1="0" x2="${W}" y1="${y(FLOOR)}" y2="${y(FLOOR)}" class="floor"/>${tries.every(t => t.showAvg) ? `<polyline points="${avg}" class="avg"/>` : ''}<polyline points="${pts}" class="me"/>${tries.map((t, i) => `<circle cx="${r1(i * step)}" cy="${r1(y(t.pct))}" r="3"/>`).join('')}</svg>`;
};

// 여러 학생이 같이 약한 유형: 다음 수업에서 반 전체로 다시 다룰 후보예요
const weakLine = w => (w.filter(x => x.k > 1).length ? `<p class="muted">여러 학생이 취약한 유형: ${w.filter(x => x.k > 1).map(x => `${esc(x.t)} ${x.k}명`).join(', ')}. 반 수업에서 먼저 다시 다뤄 보세요.</p>` : '');

export function parentListHtml(st, data, opened = classOpened, { demo = false } = {}) {
  if (!st.length) return `<div class="card"><p class="muted">학생 명단이 비어 있습니다.</p></div>`;
  if (!data.exams.length) return `<div class="card"><p class="muted">채점한 시험이 생기면 학부모 리포트를 만들 수 있습니다.</p></div>`;
  // 상담 먼저 할 학생이 위로 오게 정렬해요 (40% 아래 → 내려가는 중 → 평균 낮은 순)
  const rows = consultOrder(classReports(st, data.exams, data.results));
  const risk = rows.filter(r => r.rep.floor).length, down = rows.filter(r => !r.rep.floor && r.rep.trend === 'down').length;
  const graded = rows.filter(r => r.rep.tries.length).length, L = nameLabels(st); // 같은 이름 학생의 리포트를 바꿔 보내지 않게 목록에서 구분해요
  const exportGuide = demo ? '반 전체 인쇄와 문자 파일 저장은 실제 반에서만 사용할 수 있습니다.'
    : '반 전체 인쇄는 학생별로 한 장씩 출력됩니다. 문자 파일에는 이름·연락처·문자 내용이 들어 있어, 문자 발송 서비스에 올려 한 번에 보낼 수 있습니다.';
  return `<div class="card"><div class="acrow2"><h2>학부모 리포트</h2>${graded && !demo ? '<div><button class="btn" id="acsms">문자 파일 저장</button> <button class="btn" id="acprall">반 전체 인쇄</button></div>' : ''}</div>
    <p class="muted">최근 시험 ${data.exams.length}개를 바탕으로 학생별 성적 흐름과 다음 4주 계획을 만듭니다. 상담이 필요한 학생이 위에 표시됩니다.</p>
    ${risk ? `<p class="acwarn">최근 평균이 ${FLOOR}% 미만인 학생이 ${risk}명 있습니다. 상담 일정을 먼저 잡아 주세요.</p>` : ''}
    ${down ? `<p class="muted">점수가 내려가는 학생이 ${down}명 더 있습니다.</p>` : ''}
    ${weakLine(classConsult(rows).weak)}
    <table class="actable" aria-label="학부모 상담 순서"><thead><tr><th>이름</th><th>최근 평균</th><th>흐름</th><th>상담 이유</th></tr></thead><tbody>
    ${rows.map(({ s, rep }) => `<tr class="${rep.floor ? 'risk' : ''}"><td><button class="link" data-pr="${esc(s.id)}">${esc(L[s.id])}</button>${opened.has(s.id) ? `<small class="muted acsent">${opened.get(s.id)}</small>` : ''}</td><td>${rep.now == null ? '<span class="muted">채점 없음</span>' : rep.now + '%'}</td><td>${rep.tries.length ? TREND[rep.trend] : ''}</td><td>${esc(consultWhy(rep)) || '<span class="muted">-</span>'}</td></tr>`).join('')}
    </tbody></table>
    <p class="muted small">보완할 유형은 시험에 문항 유형을 지정해야 표시되며, 정답률 ${WEAK}% 미만인 유형을 낮은 순으로 보여 줍니다. ${exportGuide}</p></div>`;
}

export function wireParent(ctx, st, data, back) {
  $$('[data-pr]').forEach(b => b.onclick = () => parentOne(ctx, st.find(s => s.id === b.dataset.pr), data, back, st));
  $('#acprall')?.addEventListener('click', () => parentAll(ctx, st, data, back));
  $('#acsms')?.addEventListener('click', () => {
    const rows = parentSmsRows(st, data.exams, data.results, { org: ctx.org?.name, cls: ctx.cls?.name, teacher: ctx.teacher });
    const ok = saveCsv(rows, `${ctx.cls?.name || '반'}_학부모문자_${today()}.csv`);
    const miss = rows.slice(1).filter(r => !String(r[1] || '').trim()).length;
    toast(!ok ? '이 화면에서는 파일을 저장할 수 없습니다. 다른 브라우저에서 열어 주세요.'
      : miss ? `학생 ${rows.length - 1}명의 문자 파일을 저장했습니다. ${miss}명은 학부모 연락처가 비어 있으니 명단에서 입력해 주세요.`
      : `학생 ${rows.length - 1}명의 문자 파일을 저장했습니다. 발송 전에 내용을 한 번 확인해 주세요.`);
  });
}

// 인쇄할 때 #app 안에서 el만 남기고 인쇄해요 (CSS: body.acprinting #app>*:not(.acpr))
function printOnly(el) {
  if (!el) return toast('아직 채점한 시험이 없어 인쇄할 리포트가 없습니다.');
  printElementOnly(el, 'acprinting', 'acpr', 50);
}

// 학생 한 명 리포트 카드(화면·인쇄 공용). 채점한 시험이 없으면 빈 글
function reportCard(ctx, s, rep, id = '') {
  if (!rep.tries.length) return '';
  const { org, cls } = ctx;
  return `<div class="card acone"${id ? ` id="${id}"` : ''}>
    <div class="aconeh"><div><small>${esc(org.name)} · ${esc(cls.name)}</small><h2>${esc(s.name)} 학습 리포트</h2><p>최근 시험 ${rep.tries.length}개 · ${esc(rep.tries[0].x.exam_date)} ~ ${esc(rep.tries.at(-1).x.exam_date)}</p></div>
      <div class="aconesc"><b>${rep.now}</b><small>% 최근 평균</small></div></div>
    ${rep.floor ? `<p class="acwarn">최근 평균이 ${rep.now}%로, 학교 공통과목 최소 성취수준(학업성취율 ${FLOOR}%)보다 낮아 기초부터 다시 다지는 계획으로 구성했습니다.</p>` : ''}
    <h3>점수 흐름 <small class="muted">${TREND[rep.trend]} · 진한 선이 ${esc(s.name)}${rep.tries.every(t => t.showAvg) ? ', 옅은 선이 반 평균' : ''}</small></h3>
    ${spark(rep.tries)}
    <table class="actable" aria-label="시험별 점수와 반 평균" tabindex="0"><thead><tr><th>날짜</th><th>시험</th><th>점수</th><th>반 평균</th></tr></thead><tbody>
    ${rep.tries.map(t => `<tr><td>${esc(t.x.exam_date)}</td><td>${esc(t.x.title)}</td><td>${r1(t.r.score)}/${r1(t.r.max)} <small>(${t.pct}%)</small></td><td>${t.showAvg ? t.avg + '%' : '-'}</td></tr>`).join('')}</tbody></table>
    ${rep.tries.every(t => t.showAvg) ? '' : `<p class="muted small">채점한 학생이 ${AVG_MIN}명보다 적은 시험은 반 평균을 표시하지 않습니다.</p>`}
    ${rep.types.length ? `<h3>유형별 정답률 <small class="muted">여러 시험 합산</small></h3>
    <div class="actypes">${rep.types.slice(0, 8).map(T => `<div class="actype ${T.rate < WEAK ? 'low' : ''}"><span>${esc(T.t)} <small>${T.n}문항${T.rate < WEAK ? ' · 취약' : ''}</small></span><i><b style="width:${Math.max(2, T.rate)}%"></b></i><em>${T.rate}%</em></div>`).join('')}</div>` : '<p class="muted small">시험에 문항 유형을 지정하면 유형별 취약점도 함께 표시됩니다.</p>'}
    <h3>다음 4주 계획</h3>
    <ol class="acplan">${rep.plan.map(p => `<li><b>${p.w}주 · ${esc(p.focus)}</b><span>${esc(p.todo)}</span></li>`).join('')}</ol>
    ${id ? '<p class="acnote" id="acnoteout"></p>' : ''}
  </div>`;
}

// 반 요약: 화면에서만 보여요(인쇄는 학생 리포트만)
function summaryCard(c) {
  if (!c.n) return '';
  return `<div class="card"><div class="acrow2"><h3>반 요약 <small class="muted">원장님 보고용, 인쇄 제외</small></h3><button class="btn" id="acsumcp">요약 복사</button></div>
    <p>최근 평균 <b>${c.avg}%</b> · ${FLOOR}% 아래 <b>${c.floor}명</b> · 내려가는 중 <b>${c.down}명</b> · 오르는 중 <b>${c.up}명</b></p>
    ${weakLine(c.weak)}</div>`;
}

// 반 전체 리포트: 상담 순서대로 학생마다 한 장씩 모아 인쇄해요
function parentAll(ctx, st, data, back) {
  const rows = consultOrder(classReports(st, data.exams, data.results)).filter(r => r.rep.tries.length);
  app.innerHTML = `<header class="head"><button class="iconbtn" id="acback" aria-label="뒤로">${icon('back')}</button><h1>${esc(ctx.cls.name)} 전체 리포트</h1><div><button class="btn" id="acprp">${icon('print')} 인쇄</button></div></header>
    <p class="muted">${rows.length}명 · 상담 순서대로 정렬되어 있습니다. 인쇄하면 학생별로 한 장씩 출력됩니다.</p>
    ${summaryCard(classConsult(rows))}
    <div class="acall" id="acall">${rows.map(r => reportCard(ctx, r.s, r.rep)).join('')}</div>`;
  $('#acback').onclick = back;
  $('#acprp').onclick = () => printOnly(rows.length ? $('#acall') : null); // 채점한 학생이 없으면 빈 종이 대신 안내
  // 먼저 상담할 학생 = 40% 아래이거나 내려가는 중
  const names = rows.filter(r => r.rep.floor || r.rep.trend === 'down').map(r => r.s.name);
  $('#acsumcp')?.addEventListener('click', async () => {
    const t = classConsultText(classConsult(rows), { cls: ctx.cls.name, date: today(), names });
    try { await navigator.clipboard.writeText(t); toast('반 요약이 복사되었습니다.'); } catch { toast('이 화면에서는 복사할 수 없습니다. 다른 브라우저에서 열어 주세요.'); }
  });
}

// 여러 줄로 쓴 과제가 용지 끝에서 갈라지지 않도록 인쇄할 때만 구분점을 쓴다.
// 화면에서 읽거나 문자를 복사할 때는 줄바꿈과 내용을 그대로 유지한다.
function showNote(out, note) {
  if (!out) return;
  const text = note.trim(), breaks = text.match(/\n/g)?.length || 0;
  if (breaks < 5 && (breaks < 2 || text.length <= 150)) {
    out.textContent = text;
    return;
  }
  const items = text.split(/(\n+)/).map((piece, i) => {
    if (i % 2 === 0) return piece;
    const span = document.createElement('span');
    span.className = breaks > 35 ? 'acnote-gap' : 'acnote-break';
    span.textContent = piece;
    return span;
  });
  out.replaceChildren(...items);
}

export function parentOne(ctx, s, data, back, st) {
  if (!s) return toast('이 학생을 명단에서 찾을 수 없습니다. 화면을 다시 열어 주세요.');
  const { org, cls } = ctx, rep = parentReport(s, data.exams, data.results, st); // st 있으면 반 평균은 지금 명단만
  const teacher = ctx.teacher || '';
  const tel = telOf(s.parent_contact), opened = ctx.demo?.opened || classOpened;
  const head = `<header class="head acpr-head"><button class="iconbtn" id="acback" aria-label="뒤로">${icon('back')}</button><h1 tabindex="-1">${esc(s.name)} 리포트</h1><button class="btn" id="acprp">${icon('print')} 인쇄</button></header>`;
  const body = !rep.tries.length ? `<div class="card"><p class="muted">${esc(s.name)} 학생은 아직 채점한 시험이 없습니다.</p></div>` : `
  ${reportCard(ctx, s, rep, 'acpr1')}
  ${consultPoints(rep).length ? `<div class="card"><h3>상담 때 이야기할 것 <small class="muted">선생님 전용, 인쇄·문자 제외</small></h3><ul class="acplan">${consultPoints(rep).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
  <div class="card"><h3>문자·카톡으로 보내기</h3>
    <label>선생님 한마디 <small class="muted">생략 가능</small><textarea id="acnote" rows="2" maxlength="300" placeholder="예: 요즘 숙제를 꼬박꼬박 해 와서 다음 시험이 기대됩니다."></textarea></label>
    <textarea id="acmsg" rows="10" readonly aria-label="학부모에게 보낼 글" aria-describedby="acmsgb"></textarea>
    <p class="muted small" id="acmsgb"></p>
    <div class="acsendrow"><button class="btn pri" id="accopy">글 복사</button>${globalThis.navigator?.share ? '<button class="btn" id="acshare">공유</button>' : ''}${tel ? '<a class="btn" id="acsmsgo">문자 앱 열기</a>' : ''}</div>
    <p class="acsent" id="acsentnow" role="status">${opened.get(s.id) || ''}</p>
    ${s.parent_contact ? `<p class="muted small">학부모 연락처: ${esc(s.parent_contact)}</p>` : ''}
    <p class="muted small">수능실전은 문자를 보내지 않습니다. 내용을 확인한 뒤 선생님 휴대폰에서 직접 보내 주세요.</p></div>`;
  // 상담 순서(목록 순서)에서 다음 학생
  const order = rep.tries.length && st ? consultOrder(classReports(st, data.exams, data.results)).filter(r => r.rep.tries.length).map(r => r.s) : [];
  const at = order.findIndex(p => p.id === s.id), next = at >= 0 ? order[at + 1] : null;
  const nextButton = next ? '<button class="btn" id="acnext">다음 학생</button>' : '';
  app.innerHTML = head + body + (ctx.demo ? `<div class="acsendrow acdemo-nav" role="group" aria-label="예시 반">
    <button class="btn" id="acdemoreturn">예시 반으로</button>${nextButton}
    ${ctx.demo.start ? '<button class="btn pri" id="acdemoback">내 반 만들기</button>' : ''}
  </div>` : nextButton);
  $('#acdemoreturn')?.addEventListener('click', back);
  $('#acdemoback')?.addEventListener('click', ctx.demo?.start);
  $('#app h1')?.focus?.();
  globalThis.scrollTo?.(0, 0);
  $('#acnext')?.addEventListener('click', () => parentOne(ctx, next, data, back, st));
  // 공유나 복사 응답이 늦어도 다음 학생의 글과 안내 칸은 건드리지 않습니다.
  const message = $('#acmsg'), status = $('#acsentnow');
  const used = how => {
    if (!ctx.demo && (opened !== classOpened || !status?.isConnected)) return;
    opened.set(s.id, how);
    if (status) status.textContent = how;
  };
  $('#acshare')?.addEventListener('click', async () => { try { await navigator.share({ text: message.value }); used('공유 창을 열었음'); } catch { /* 공유 창을 닫은 거예요 */ } });
  $('#acsmsgo')?.addEventListener('click', () => used('문자 앱을 열었음'));
  $('#acback').onclick = back;
  const fill = () => { const note = $('#acnote')?.value || ''; if (message) message.value = parentText(rep, { org: org.name, cls: cls.name, teacher, note }); const by = smsBytes(message?.value), $b = $('#acmsgb'); if ($b) $b.textContent = by > 2000 ? `${by.toLocaleString()}byte · 장문 문자 한도(2,000byte)를 초과했습니다. 한마디를 줄여 주세요.` : `${smsKind(by)} 문자 ${by.toLocaleString()}byte`; showNote($('#acnoteout'), note);
    // 아이폰과 안드로이드 모두 받는 모양이 '?&body='예요
    const a = $('#acsmsgo'); if (a) a.href = `sms:${tel}?&body=${encodeURIComponent(message.value)}`; };
  fill(); $('#acnote')?.addEventListener('input', fill);
  $('#accopy')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(message.value); if (message.isConnected) toast('복사되었습니다.'); }
    catch { if (!message.isConnected) return; message.select(); toast('글을 길게 눌러 복사해 주세요.'); }
  });
  $('#acprp').onclick = () => printOnly($('#acpr1'));
}
