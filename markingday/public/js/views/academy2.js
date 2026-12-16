// 학원용 시험: 시험·정답 만들기, 답 입력 채점, 반 성적표, 학생 한 장 성적표, 이름 찍힌 OMR 답안지 인쇄
import { ask, icon, toast } from '../core/ui.js';
import { $, $$, app, CIRCLED, esc, today } from '../core/util.js';
import * as A from '../lib/academy.js';
import { scanHtml, sheetHtml, wireScan } from './academy3.js';
import { keepTexts, parseTags, tagField, typeHtml, wireTagField, wireType } from './academy5.js';

const fail = e => toast('저장하지 못했어요: ' + (e?.message || '인터넷 연결을 확인해 주세요'));
const hdr = (title, right = '') => `<header class="head"><button class="iconbtn" id="acback" aria-label="뒤로">${icon('back')}</button><h1>${esc(title)}</h1><div>${right}</div></header>`;
// "13524 21..." 같은 글자 → [1,3,5,2,4,...] (숫자 말고는 건너뛰고, 0·-·.은 빈칸)
export const parseAns = (s, n, k = 5) => {
  const out = []; for (const ch of String(s || '')) { if (out.length >= n) break; if (/[1-9]/.test(ch)) out.push(+ch <= k ? +ch : 0); else if (/[0.\-_xX?]/.test(ch)) out.push(0); }
  return out;
};
const ansStr = a => (a || []).map(v => (+v ? v : '-')).join('');
const r1 = v => Math.round(v * 10) / 10;

export function examEdit({ org, cls, exam: x0, back }) {
  const x = x0 || { title: '', subject: '', n: 20, choices: 5, answers: [], points: [], exam_date: today() };
  const even = x.points?.length && x.points.every(p => +p === +x.points[0]);
  app.innerHTML = hdr(x0 ? '시험 고치기' : '새 시험') + `
  <form class="card acform" id="acx">
    <label>시험 이름<input name="t" maxlength="60" required value="${esc(x.title)}" placeholder="예: 12월 2주 단원평가"></label>
    <div class="acgrid3"><label>과목<input name="s" maxlength="20" value="${esc(x.subject)}" placeholder="수학"></label>
      <label>날짜<input name="d" type="date" value="${esc(x.exam_date)}"></label>
      <label>문항 수<input name="n" type="number" min="1" max="100" value="${x.n}" required></label></div>
    <label>보기 수<select name="k">${[5, 4].map(k => `<option ${+x.choices === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    <label>정답 <small class="muted">숫자만 이어서 쳐요. 띄어쓰기는 상관없어요</small><input name="a" inputmode="numeric" autocomplete="off" value="${esc(ansStr(x.answers).replace(/-/g, '0'))}" placeholder="13524 21354 …"></label>
    <p class="muted small" id="acxa"></p>
    <label>배점 <small class="muted">한 숫자면 모든 문항 같은 점수, 다르면 쉼표로 하나씩</small><input name="p" value="${esc(x0 ? (even ? x.points[0] : x.points.join(',')) : '')}" placeholder="비우면 100점 만점으로 나눠요"></label>
    ${tagField(x)}
    <button class="btn pri">${x0 ? '저장' : '시험 만들기'}</button>
    ${x0 ? `<button type="button" class="link danger" id="acdelx">시험 지우기</button>` : ''}
  </form>`;
  const f = $('#acx');
  const show = () => { const n = +f.elements.n.value || 0, a = parseAns(f.elements.a.value, n, +f.elements.k.value); $('#acxa').textContent = `${a.length}/${n}문항 입력${a.length ? ' · ' + a.slice(0, 10).map(v => (v ? CIRCLED[v] : '·')).join('') + (a.length > 10 ? '…' : '') : ''}`; };
  f.oninput = show; show();
  let qt = null; wireTagField(f, x, () => Math.max(1, Math.min(100, +f.elements.n.value || 0)), t => { qt = t; });
  $('#acback').onclick = () => (x0 ? examPage({ org, cls, exam: x0, back }) : back());
  $('#acdelx')?.addEventListener('click', async () => { if (await ask('이 시험과 채점 결과를 모두 지울까요? 되돌릴 수 없어요.', '지우기')) { try { await A.delExam(x0.id); back(); } catch (e) { fail(e); } } });
  f.onsubmit = async e => {
    e.preventDefault();
    const n = Math.max(1, Math.min(100, +f.elements.n.value || 0)), k = +f.elements.k.value, a = parseAns(f.elements.a.value, n, k);
    if (a.length < n || a.some(v => !v)) { if (!(await ask(`정답이 ${a.filter(Boolean).length}/${n}문항만 들어갔어요. 빈 문항은 아무도 맞지 않아요. 이대로 저장할까요?`, '저장'))) return; }
    while (a.length < n) a.push(0);
    const ps = f.elements.p.value.split(',').map(s => +s.trim()).filter(v => v >= 0 && Number.isFinite(v));
    const points = ps.length === n ? ps : Array(n).fill(ps.length === 1 && f.elements.p.value.trim() ? ps[0] : r1(100 / n));
    const b = $('button.pri', f); b.disabled = true;
    try {
      const saved = await A.saveExam({ ...(x0 ? { id: x0.id } : { org_id: org.id, class_id: cls.id }), title: f.elements.t.value.trim(), subject: f.elements.s.value.trim(), exam_date: f.elements.d.value || today(), n, choices: k, answers: a, points, tags: parseTags(f.elements.tg.value, n) });
      keepTexts(saved.id, qt);
      toast('저장했어요'); examPage({ org, cls, exam: saved, back });
    } catch (er) { fail(er); b.disabled = false; }
  };
}

export async function examPage(ctx) {
  const { org, cls, exam: x, back } = ctx; ctx.tab ||= 'grade';
  const top = hdr(x.title, `<button class="link" id="acedit">시험 고치기</button>`) + `<p class="acsub">${esc(cls.name)} · ${esc(x.subject)} · ${x.n}문항 · ${esc(x.exam_date)}</p>
  <div class="actabs">${[['grade', '채점'], ['scan', '사진 채점'], ['report', '성적표'], ['type', '유형 분석'], ['print', '답안지 인쇄']].map(([k, l]) => `<button data-xt="${k}" class="${ctx.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  app.innerHTML = top + `<div class="card acload">불러오는 중…</div>`;
  let st = ctx.roster || [], rs = [];
  try { [st, rs] = await Promise.all([A.roster(cls.id), A.results(x.id)]); ctx.roster = st; } catch (e) { return fail(e); }
  const byR = Object.fromEntries(rs.map(r => [r.roster_id, r]));
  app.innerHTML = top + (ctx.tab === 'grade' ? gradeHtml(x, st, byR) : ctx.tab === 'scan' ? scanHtml(st) : ctx.tab === 'report' ? reportHtml(x, st, byR) : ctx.tab === 'type' ? typeHtml(x, st, byR) : printHtml(org, cls, x, st));
  $('#acback').onclick = back;
  $('#acedit').onclick = () => examEdit({ org, cls, exam: x, back });
  $$('[data-xt]').forEach(b => b.onclick = () => { ctx.tab = b.dataset.xt; examPage(ctx); });
  if (ctx.tab === 'grade') wireGrade(ctx, x, st, byR);
  if (ctx.tab === 'scan') wireScan(ctx, x, st, byR, () => { ctx.tab = 'report'; examPage(ctx); });
  if (ctx.tab === 'report') $('#acxls')?.addEventListener('click', () => saveCsv(cls, x, st, byR));
  if (ctx.tab === 'type') wireType(ctx, x, st, byR, () => examEdit({ org, cls, exam: x, back }));
  if (ctx.tab === 'print') $('#acdoprint')?.addEventListener('click', () => doPrint('#acsheets'));
  $$('[data-one]').forEach(b => b.onclick = () => oneReport(ctx, st.find(s => s.id === b.dataset.one), byR, rs));
}

function gradeHtml(x, st, byR) {
  if (!st.length) return `<div class="card"><p class="muted">학생 명단이 비어 있어요. 반의 학생 명단에 먼저 넣어 주세요.</p></div>`;
  if (!x.answers.some(Boolean)) return `<div class="card"><p class="muted">정답이 아직 없어요. "시험 고치기"에서 정답을 넣어 주세요.</p></div>`;
  const done = st.filter(s => byR[s.id]).length;
  return `<div class="card"><div class="dash-title"><h2>답 입력 <small>${done}/${st.length}명 채점</small></h2></div>
    <p class="muted">학생이 마킹한 답을 숫자로 이어서 쳐요. 안 칠한 문항은 0이나 -로. Enter를 누르면 저장하고 다음 학생으로 가요.</p>
    <div class="acgrade">${st.map((s, i) => { const r = byR[s.id]; return `<div class="acgr" data-sid="${esc(s.id)}"><b>${esc(s.name)}</b>
      <input data-i="${i}" inputmode="numeric" autocomplete="off" value="${r ? esc(ansStr(r.answers)) : ''}" placeholder="${x.n}문항" aria-label="${esc(s.name)} 답">
      <span class="acsc">${r ? `${r1(r.score)}<small>/${r1(r.max)}</small>` : ''}</span></div>`; }).join('')}</div>
    <button class="btn pri" id="acsaveall">입력한 것 모두 저장</button></div>`;
}
function wireGrade(ctx, x, st, byR) {
  const rows = $$('.acgr');
  const live = row => { const a = parseAns($('input', row).value, x.n, x.choices); const g = A.grade(x, a); $('.acsc', row).innerHTML = a.length ? `${g.score}<small>/${g.max}</small>${a.length < x.n ? ` <em>${a.length}/${x.n}</em>` : ''}` : ''; };
  const save = async row => {
    const v = $('input', row).value.trim(), s = st.find(t => t.id === row.dataset.sid), old = byR[s.id];
    if (!v) { if (old) { await A.delResult(old.id); delete byR[s.id]; } return; }
    const a = parseAns(v, x.n, x.choices); while (a.length < x.n) a.push(0);
    if (old && ansStr(old.answers) === ansStr(a)) return;
    byR[s.id] = await A.saveResult({ org_id: x.org_id, exam_id: x.id, roster_id: s.id, answers: a, ...A.grade(x, a) });
    row.classList.add('saved');
  };
  rows.forEach((row, i) => {
    const inp = $('input', row); inp.oninput = () => { row.classList.remove('saved'); live(row); };
    inp.onkeydown = async e => { if (e.key !== 'Enter') return; e.preventDefault(); try { await save(row); (rows[i + 1] && $('input', rows[i + 1]))?.focus(); } catch (er) { fail(er); } };
  });
  $('#acsaveall')?.addEventListener('click', async e => { e.target.disabled = true; try { for (const r of rows) await save(r); toast('모두 저장했어요'); ctx.tab = 'report'; examPage(ctx); } catch (er) { fail(er); e.target.disabled = false; } });
}

function stats(x, st, byR) {
  const got = st.filter(s => byR[s.id]).map(s => ({ s, r: byR[s.id] })).sort((a, b) => b.r.score - a.r.score);
  const sc = got.map(g => +g.r.score), avg = sc.length ? r1(sc.reduce((a, b) => a + b, 0) / sc.length) : 0;
  const rate = Array.from({ length: x.n }, (_, i) => (got.length ? Math.round(100 * got.filter(g => +g.r.answers[i] === +x.answers[i] && +x.answers[i]).length / got.length) : 0));
  return { got, avg, hi: sc.length ? Math.max(...sc) : 0, lo: sc.length ? Math.min(...sc) : 0, rate, max: got[0]?.r.max ?? A.grade(x, []).max };
}
function reportHtml(x, st, byR) {
  const S = stats(x, st, byR);
  if (!S.got.length) return `<div class="card"><p class="muted">채점한 학생이 없어요. 채점 칸에서 답을 넣으면 성적표가 바로 만들어져요.</p></div>`;
  const hard = S.rate.map((r, i) => [r, i + 1]).sort((a, b) => a[0] - b[0]).slice(0, 5);
  return `<div class="card"><div class="acstats">${[['응시', `${S.got.length}명`], ['평균', `${S.avg}점`], ['최고', `${S.hi}점`], ['최저', `${S.lo}점`]].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    <p class="muted small">만점 ${S.max}점 · 정답률이 낮은 문항: ${hard.map(([r, q]) => `${q}번(${r}%)`).join(', ')}</p></div>
  <div class="card"><h3>문항별 정답률</h3><div class="acbars">${S.rate.map((r, i) => `<div class="acbar ${r < 50 ? 'low' : ''}" title="${i + 1}번 ${r}%"><i style="height:${Math.max(3, r)}%"></i><span>${i + 1}</span></div>`).join('')}</div></div>
  <div class="card"><h3>학생별 <small class="muted">이름을 누르면 한 장 성적표</small></h3>
    <button class="btn" id="acxls">엑셀로 받기(CSV)</button>
    <table class="actable"><thead><tr><th>등수</th><th>이름</th><th>점수</th><th>틀린 문항</th></tr></thead><tbody>
    ${S.got.map((g, i) => `<tr><td>${S.got.findIndex(h => h.r.score === g.r.score) + 1}</td><td><button class="link" data-one="${esc(g.s.id)}">${esc(g.s.name)}</button></td><td>${r1(g.r.score)}</td><td class="acwrong">${(g.r.wrong || []).join(', ') || '없음'}</td></tr>`).join('')}
    </tbody></table>
    ${st.length > S.got.length ? `<p class="muted small">아직 채점 안 한 학생: ${st.filter(s => !byR[s.id]).map(s => esc(s.name)).join(', ')}</p>` : ''}</div>`;
}
// 반 성적을 엑셀에서 바로 열리는 CSV로(BOM을 붙여야 한글이 안 깨져요). 채점 안 한 학생은 맨 아래 점수 빈칸
const cell = v => { let t = String(v ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
function saveCsv(cls, x, st, byR) {
  const S = stats(x, st, byR), qs = Array.from({ length: x.n }, (_, i) => i);
  const head = ['등수', '이름', '점수', '만점', '틀린 문항', ...qs.map(i => `${i + 1}번`)];
  const row = (rank, s, r) => [rank, s.name, r ? r1(r.score) : '', r ? r1(r.max) : S.max, r ? (r.wrong || []).join(' ') : '', ...qs.map(i => (r && +r.answers[i]) || '')];
  const rows = [head, ...S.got.map(g => row(S.got.findIndex(h => h.r.score === g.r.score) + 1, g.s, g.r)), ...st.filter(s => !byR[s.id]).map(s => row('', s, null))];
  const blob = new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `${x.title}_${cls.name}_성적.csv`.replace(/[\\/:*?"<>|\s]+/g, '_');
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('성적표 파일을 받았어요');
}

function oneReport(ctx, s, byR) {
  const { org, cls, exam: x } = ctx, r = byR[s.id], S = stats(x, ctx.roster, byR), rank = S.got.findIndex(g => g.r.score === r.score) + 1;
  app.innerHTML = hdr(`${s.name} 성적표`, `<button class="btn" id="acp1">${icon('print')} 인쇄</button>`) + `
  <div class="card acone" id="acone">
    <div class="aconeh"><div><small>${esc(org.name)} · ${esc(cls.name)}</small><h2>${esc(s.name)}</h2><p>${esc(x.title)} · ${esc(x.subject)} · ${esc(x.exam_date)}</p></div>
      <div class="aconesc"><b>${r1(r.score)}</b><small>/${r1(r.max)}점</small></div></div>
    <div class="acstats">${[['반 평균', `${S.avg}점`], ['반 최고', `${S.hi}점`], ['등수', `${rank}/${S.got.length}`], ['맞힌 문항', `${x.n - (r.wrong || []).length}/${x.n}`]].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    <h3>틀린 문항</h3>
    ${(r.wrong || []).length ? `<table class="actable"><thead><tr><th>문항</th><th>고른 답</th><th>정답</th><th>반 정답률</th></tr></thead><tbody>${r.wrong.map(q => `<tr><td>${q}번</td><td>${+r.answers[q - 1] ? CIRCLED[r.answers[q - 1]] : '안 칠함'}</td><td>${CIRCLED[x.answers[q - 1]] || '-'}</td><td>${S.rate[q - 1]}%</td></tr>`).join('')}</tbody></table>` : '<p>모두 맞혔어요.</p>'}
    <p class="muted small">마킹데이로 채점한 성적표예요. 오답 복습은 마킹데이 앱에서 할 수 있어요.</p>
  </div>`;
  $('#acback').onclick = () => { ctx.tab = 'report'; examPage(ctx); };
  $('#acp1').onclick = () => doPrint('#acone');
}

// 답안지: 학생마다 한 장. 네 모서리 표시(나중에 사진 채점에서 반듯하게 펴는 기준)와 시험·학생 이름이 찍혀 있어요
function printHtml(org, cls, x, st) {
  const list = st.length ? st : [{ id: '', name: '' }];
  return `<div class="card"><p class="muted">학생 ${st.length}명 이름이 한 장씩 찍혀 나와요.${st.length ? '' : ' 명단이 비어 있어 이름 칸이 빈 한 장만 나와요.'} 인쇄할 때 배율은 100%(실제 크기)로 해 주세요. 사진 채점이 이 답안지를 읽어요.</p>
    <button class="btn pri" id="acdoprint">${icon('print')} 답안지 인쇄</button></div>
  <div id="acsheets" class="acsheets">${list.map(s => sheetHtml(org, cls, x, s)).join('')}</div>`;
}
function doPrint(sel) {
  document.body.classList.add('acprinting'); $(sel)?.classList.add('acpr');
  const done = () => { document.body.classList.remove('acprinting'); $$('.acpr').forEach(e => e.classList.remove('acpr')); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done); setTimeout(() => window.print(), 50);
}
