// 학원용 시험: 시험·정답 만들기, 답 입력 채점, 반 성적표, 학생 한 장 성적표, 이름 찍힌 OMR 답안지 인쇄
import { ask, icon, toast, printElementOnly } from '../core/ui.js';
import { $, $$, app, CIRCLED, esc, today } from '../core/util.js';
import * as A from '../lib/academy.js';
import { saveCsv as downloadCsv } from '../core/csv.js';
import { fitSheets, scanHtml, sheetHtml, wireScan } from './academy-sheet.js';
import { sameSpots } from '../lib/omrsheet.js';
import { keepTexts, tagField, typeHtml, wireTagField, wireType } from './academy-types.js';
import { ansStr, classNotice, mendExam, mendResult, typeAnalysis, classStats as stats, nameLabels, parseAns, parsePoints, parseTags, r1, rankOf, wrongOf } from '../domain/academy.js';
import { crowdHtml, keyHtml, rushHtml, wireCrowd, wireKey } from './academy-crowd.js';
import { copyPage } from './academy-copy.js';
import { pasteHtml, wirePaste } from './academy-paste.js';
import { examSmsRows } from '../domain/academy-sms.js';
import { keyCheck, keyGroups, keyWarnings, looksShortAnswer } from '../domain/academy-key.js';

export { parseAns }; // 예전 테스트·화면이 여기서 가져가요

const { why } = A;
// 아직 저장하지 않은 것: 채점 칸에 적은 답, 사진으로 읽은 답안지, 시험 만들기 내용. 저장한 값은 defaultValue에 적어 둬요
const edited = sel => $$(sel).filter(i => i.value.trim() !== i.defaultValue.trim()).length;
const unsaved = () => { const n = edited('.acgr input') + $$('.acscan[data-k]').length; return n ? `답안 ${n}개를` : edited('#acx input:not([type=file]), #acx textarea') ? '입력한 시험 내용을' : ''; };
const leave = f => async () => { const what = unsaved(); if (!what || await ask(`${what} 아직 저장하지 않았습니다. 저장하지 않고 이동하면 사라집니다.`, '저장하지 않고 이동')) f(); };
addEventListener('beforeunload', e => { if (!$('#acdemo') && unsaved()) e.preventDefault(); }); // 예시 반은 빼요. 새로고침·창 닫기 전에도 한 번 물어봐요
const fail = e => toast('저장하지 못했습니다. ' + why(e));
const SHORT = '단답형 답이 섞인 것 같습니다. 객관식만 채점하므로 단답형 문항은 문항 수에서 빼고, 객관식 답은 붙여 쓰거나 5개씩 띄어 써 주세요.';
const meta = x => [x.subject, x.exam_date].filter(Boolean).map(esc).join(' · ');
// 저장된 점수가 지금 정답·배점과 안 맞는 학생인지 봐요. 채점은 문항 수까지만 해요
const stale = (x, r) => { const g = A.grade(x, r.answers); return r1(+r.score) !== g.score || r1(+r.max) !== g.max || String(wrongOf(r)) !== String(g.wrong); };
// 안 맞는 학생만 다시 채점해서 저장해요. 한 명이 실패해도 나머지는 계속해요
async function regrade(x, rs) {
  let done = 0, left = 0;
  for (const r of rs.filter(r => stale(x, r))) {
    const ans = [...(r.answers || [])]; while (ans.length < x.n) ans.push(0);
    try { await A.saveResult({ org_id: x.org_id, exam_id: x.id, roster_id: r.roster_id, answers: ans, ...A.grade(x, ans) }); done++; } catch { left++; }
  }
  return { done, left };
}
const hdr = (title, right = '') => `<header class="head"><button class="iconbtn" id="acback" aria-label="뒤로">${icon('back')}</button><h1>${esc(title)}</h1><div>${right}</div></header>`;
export function examEdit({ org, cls, exam: x0, back }) {
  x0 &&= mendExam(x0);
  const x = x0 || { title: '', subject: '', n: 20, choices: 5, answers: [], points: [], exam_date: today() };
  const even = x.points?.length && x.points.every(p => +p === +x.points[0]);
  // 새 시험이거나 100점을 똑같이 나눈 시험이면, 문항 수가 바뀔 때 배점을 다시 나눠요
  const auto = !x0 || (even && r1(+x.points[0] * x.points.length) === 100) || String(x0.points) === String(parsePoints('', x0.n).points);
  app.innerHTML = hdr(x0 ? '시험 수정' : '새 시험') + `
  <form class="card acform" id="acx">
    <label>시험 이름<input name="t" maxlength="60" required value="${esc(x.title)}" placeholder="예: 12월 2주 단원평가"></label>
    <div class="acgrid3"><label>과목<input name="s" maxlength="20" value="${esc(x.subject)}" placeholder="수학"></label>
      <label>날짜<input name="d" type="date" value="${esc(x.exam_date)}"></label>
      <label>문항 수<input name="n" type="number" min="1" max="100" value="${x.n}" required></label></div>
    <label>보기 수<select name="k">${[5, 4].map(k => `<option ${+x.choices === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    <label>정답 <small class="muted">객관식(보기 4개, 5개)만 채점, 수학 단답형 제외</small><input name="a" inputmode="numeric" autocomplete="off" value="${esc(ansStr(x.answers).replace(/-/g, '0'))}" placeholder="13524 21354 …"></label>
    <p class="muted small" id="acxa"></p>
    <p class="small danger" id="acxw" role="status" hidden></p>
    <label>배점 <small class="muted">숫자 하나는 전 문항 동일 배점, 다르면 쉼표로 구분</small><input name="p" value="${esc(x0 ? (even ? x.points[0] : x.points.join(',')) : '')}" placeholder="비우면 100점 만점으로 균등 배분"></label>
    <p class="muted small" id="acxp" role="status" hidden></p>
    ${tagField(x)}
    <button class="btn pri">${x0 ? '저장' : '시험 만들기'}</button>
    ${x0 ? `<button type="button" class="link danger" id="acdelx">시험 삭제</button>` : ''}
  </form>`;
  const f = $('#acx');
  // 정답 미리보기: 5문항씩 끊어 보여 주고, 넘친 개수·보기보다 큰 숫자·빈칸을 저장 전에 알려요
  const show = () => {
    const n = +f.elements.n.value || 0, k = +f.elements.k.value, c = keyCheck(f.elements.a.value, n, k), w = keyWarnings(c, k);
    $('#acxa').textContent = `${c.typed}/${n}문항 입력${c.typed ? ' · ' + keyGroups(c.a) : ''}`;
    if (looksShortAnswer(f.elements.a.value, n)) w.unshift(SHORT);
    const el = $('#acxw'); el.textContent = w.join(' · '); el.hidden = !w.length;
    // 배점 합계가 100점이 아니면 보여 줘요
    const P = parsePoints(f.elements.p.value, n), sum = r1(P.points.reduce((s, v) => s + v, 0)), h = $('#acxp');
    h.hidden = !(n > 0 && P.ok && sum !== 100); h.textContent = h.hidden ? '' : `배점 합계 ${sum}점`;
  };
  // 배점 칸을 손대지 않았으면 문항 수가 바뀔 때 칸을 비워 100점으로 다시 나눠요
  let p0 = f.elements.p.value, typed = false;
  f.oninput = e => {
    const t = e.target.name;
    if (t === 'p') typed = true;
    if (t === 'n' && x0 && auto && !typed) f.elements.p.value = +f.elements.n.value === +x0.n ? p0 : '';
    show();
  };
  show();
  let qt = null; wireTagField(f, x, () => Math.max(1, Math.min(100, +f.elements.n.value || 0)), t => { qt = t; });
  $('#acback').onclick = leave(() => (x0 ? examPage({ org, cls, exam: x0, back }) : back()));
  $('#acdelx')?.addEventListener('click', async e => { const d = e.currentTarget; if (await ask('이 시험과 채점 결과를 모두 삭제하시겠습니까? 삭제한 내용은 되돌릴 수 없습니다.', '삭제')) { d.disabled = true; try { await A.delExam(x0.id); if (d.isConnected && location.hash.startsWith('#academy')) back(); } catch (er) { d.disabled = false; fail(er); } } });
  let saving = false; // 확인 창이 떠 있는 동안 또 눌러도 시험이 두 개 생기지 않게
  f.onsubmit = async e => {
    e.preventDefault();
    if (saving) return; saving = true;
    try { await submit(); } finally { saving = false; }
  };
  const submit = async () => {
    const n = Math.max(1, Math.min(100, +f.elements.n.value || 0)), k = +f.elements.k.value, a = parseAns(f.elements.a.value, n, k), { extra } = keyCheck(f.elements.a.value, n, k);
    if (looksShortAnswer(f.elements.a.value, n)) return toast(SHORT);
    // 정답을 문항 수보다 많이 적었으면 한 칸씩 밀렸을 수 있어요(문항 수를 줄이는 중이면 남는 게 당연해서 안 물어요)
    if (extra && (!x0 || n >= +x0.n) && !(await ask(`정답이 문항 수(${n})보다 ${extra}개 많습니다. 앞에서부터 ${n}개만 저장되므로 번호가 밀리지 않았는지 확인해 주세요. 이대로 저장하시겠습니까?`, '저장'))) return;
    if (a.length < n || a.some(v => !v)) { if (!(await ask(`정답이 ${a.filter(Boolean).length}/${n}문항만 입력되었습니다. 빈 문항은 모든 학생이 오답 처리됩니다. 이대로 저장하시겠습니까?`, '저장'))) return; }
    while (a.length < n) a.push(0);
    const P = parsePoints(f.elements.p.value, n);
    if (!P.ok && !(await ask(`${P.why}. 100점 만점으로 균등 배분하여 저장하시겠습니까?`, '균등 배분 저장'))) return;
    const points = P.points;
    // 채점한 학생이 있는 시험의 문항 수를 줄일 때는 한 번 더 물어봐요
    if (x0 && n < +x0.n) {
      let had; try { had = (await A.results(x0.id)).length; } catch (er) { return fail(er); }
      if (had && !(await ask(`문항 수를 ${x0.n}문항에서 ${n}문항으로 줄입니다. 채점한 학생 ${had}명의 점수는 ${n}문항 기준으로 다시 계산되며, 학생이 입력한 답은 지우지 않고 보관합니다. 저장하시겠습니까?`, '저장'))) return;
    }
    const b = $('button.pri', f); b.disabled = true;
    const reprint = x0 && !sameSpots(+x0.n, n) ? ' 문항 수가 바뀌어 답안지의 칸 위치도 달라졌습니다. 사진으로 채점하려면 답안지를 새로 인쇄해 주세요.' : '';
    try {
      const saved = await A.saveExam({ ...(x0 ? { id: x0.id } : { org_id: org.id, class_id: cls.id }), title: f.elements.t.value.trim(), subject: f.elements.s.value.trim(), exam_date: f.elements.d.value || today(), n, choices: k, answers: a, points, tags: parseTags(f.elements.tg.value, n) });
      keepTexts(saved.id, qt);
      // 시험은 저장됐어요. 여기서 나가도 '저장하지 않았습니다'라고 묻지 않게 적어 둬요
      $$('input:not([type=file]), textarea', f).forEach(i => { i.defaultValue = i.value; });
      // 저장할 때마다 저장된 점수를 지금 정답과 견줘 다른 학생만 다시 저장해요. 지난번에 못 한 학생도 여기서 이어져요
      let done = 0, left = 0;
      if (x0) {
        x0 = saved; p0 = f.elements.p.value; typed = false;
        try { ({ done, left } = await regrade(saved, await A.results(saved.id))); }
        catch { b.disabled = false; return toast('시험은 저장되었으나 채점 결과를 불러오지 못했습니다. 저장을 한 번 더 눌러 주세요.'); }
      }
      if (left) { b.disabled = false; return toast(`시험은 저장되었으나 ${left}명을 다시 채점하지 못했습니다. 저장을 한 번 더 눌러 주세요.`); }
      toast((done ? `저장되었습니다. ${done}명을 새 정답으로 다시 채점했습니다.` : '저장되었습니다.') + reprint);
      // 저장하는 동안 뒤로 갔으면 지금 보는 화면을 덮지 않아요
      if (f.isConnected) examPage({ org, cls, exam: saved, back });
    } catch (er) { fail(er); b.disabled = false; }
  };
}

let seq = 0; // 늦게 온 응답이 다른 화면을 덮지 않게
export async function examPage(ctx) {
  if (!location.hash.startsWith('#academy')) return;
  const { org, cls, back } = ctx, x = mendExam(ctx.exam); ctx.tab ||= 'grade'; const my = ++seq;
  const top = hdr(x.title, `<button class="link" id="acedit">시험 수정</button>`) + `<p class="acsub">${[esc(cls.name), esc(x.subject), `${x.n}문항`, esc(x.exam_date)].filter(Boolean).join(' · ')} · <button class="link" id="accopy">다른 반에 복사</button></p>
  <div class="actabs">${[['grade', '채점'], ['scan', '사진 채점'], ['report', '성적표'], ['type', '유형 분석'], ['print', '답안지 인쇄']].map(([k, l]) => `<button data-xt="${k}" class="${ctx.tab === k ? 'on' : ''}" aria-pressed="${ctx.tab === k}">${l}</button>`).join('')}</div>`;
  app.innerHTML = top + `<div class="card acload">불러오는 중…</div>`;
  // 불러오는 동안 뒤로 가면 늦게 온 응답이 반 화면을 덮지 않게 seq를 올려요
  $('#acback').onclick = () => { ++seq; back(); };
  $$('[data-xt]').forEach(b => b.onclick = () => { ctx.tab = b.dataset.xt; examPage(ctx); });
  let st = ctx.roster || [], rs = [];
  try { [st, rs] = await Promise.all([A.roster(cls.id), A.results(x.id)]); ctx.roster = st; rs = rs.map(r => mendResult(ctx.exam, r)); }
  catch (e) { if (my === seq) { const box = $('.acload'); if (box) { box.classList.remove('acload'); box.innerHTML = `<p>불러오지 못했습니다. ${esc(why(e))}</p><button class="btn" id="acre">다시 시도</button>`; $('#acre').onclick = () => examPage(ctx); } else fail(e); } return; }
  if (my !== seq || !location.hash.startsWith('#academy')) return;
  const byR = Object.fromEntries(rs.map(r => [r.roster_id, r]));
  const off = ctx.tab === 'grade' || ctx.tab === 'report' ? rs.filter(r => stale(x, r)).length : 0;
  const offHtml = off ? `<div class="card"><p class="danger">점수가 지금 정답·배점과 맞지 않는 학생이 ${off}명 있습니다.</p><button class="btn" id="acregrade">다시 채점</button></div>` : '';
  app.innerHTML = top + offHtml + (ctx.tab === 'grade' ? gradeHtml(x, st, byR) : ctx.tab === 'scan' ? scanHtml(st) : ctx.tab === 'report' ? reportHtml(x, st, byR) : ctx.tab === 'type' ? typeHtml(x, st, byR) : printHtml(org, cls, x, st));
  $('#acback').onclick = leave(back);
  $('#acedit').onclick = leave(() => examEdit({ org, cls, exam: x, back }));
  $('#accopy').onclick = leave(() => copyPage(ctx, () => examPage(ctx)));
  $$('[data-xt]').forEach(b => b.onclick = leave(() => { ctx.tab = b.dataset.xt; examPage(ctx); }));
  $('#acregrade')?.addEventListener('click', leave(async () => {
    const btn = $('#acregrade'); btn.disabled = true; const { done, left } = await regrade(x, rs);
    toast(left ? `${done}명을 다시 채점했습니다. ${left}명은 저장하지 못했으니 한 번 더 눌러 주세요.` : `${done}명을 다시 채점했습니다.`);
    if (btn.isConnected) examPage(ctx);
  }));
  if (ctx.tab === 'grade') wireGrade(ctx, x, st, byR);
  if (ctx.tab === 'scan') wireScan(ctx, x, st, byR, () => { ctx.tab = 'report'; examPage(ctx); });
  if (ctx.tab === 'report') { $('#acsms')?.addEventListener('click', () => {
      const S = stats(x, st, byR), rows = examSmsRows(x, st, byR, S, { org: ctx.org?.name });
      toast(downloadCsv(rows, `${x.title}_${cls.name}`.replace(/[\\/:*?"<>|]/g, '_') + '_학부모문자.csv') ? `학부모 문자 ${rows.length - 1}명분을 저장했습니다. 사용 중인 문자 서비스에 업로드하세요.` : '이 화면에서는 파일을 받을 수 없습니다. 인터넷 브라우저에서 열어 주세요.');
    });
    $('#acnotice')?.addEventListener('click', async e => { try { await navigator.clipboard.writeText(e.currentTarget.dataset.text); toast('반 공지 글이 복사되었습니다. 이름과 개인 점수는 포함되지 않습니다.'); } catch { toast('복사하지 못했습니다.'); } });
    $('#acxls')?.addEventListener('click', () => saveCsv(cls, x, st, byR)); wireCrowd(ctx, x, stats(x, st, byR)); wireKey(() => examEdit({ org, cls, exam: x, back })); }
  if (ctx.tab === 'type') wireType(ctx, x, st, byR, () => examEdit({ org, cls, exam: x, back }));
  if (ctx.tab === 'print') { fitSheets(); $('#acdoprint')?.addEventListener('click', () => doPrint('#acsheets')); }
  $$('[data-one]').forEach(b => b.onclick = () => oneReport(ctx, st.find(s => s.id === b.dataset.one), byR, rs));
}

function gradeHtml(x, st, byR) {
  if (!st.length) return `<div class="card"><p class="muted">학생 명단이 비어 있습니다. 반의 학생 명단을 먼저 등록해 주세요.</p></div>`;
  if (!(x.answers || []).some(v => +v)) return `<div class="card"><p class="muted">정답이 아직 없습니다. "시험 수정"에서 정답을 입력해 주세요.</p></div>`;
  const done = st.filter(s => byR[s.id]).length, L = nameLabels(st);
  return `<div class="card"><div class="dash-title"><h2>답 입력 <small id="acdone">${done}/${st.length}명 채점</small></h2></div>
    <p class="muted">학생이 마킹한 답을 숫자로 이어서 입력합니다. 마킹하지 않은 문항은 0 또는 -로 입력하세요. Enter를 누르면 저장 후 다음 학생으로 이동하며, 위아래 방향키로 줄을 옮길 수 있습니다.</p>
    <div class="acgrade">${st.map((s, i) => { const r = byR[s.id]; return `<div class="acgr" data-sid="${esc(s.id)}"><b>${esc(L[s.id])}</b>
      <input data-i="${i}" inputmode="numeric" autocomplete="off" value="${r ? esc(ansStr((r.answers || []).slice(0, x.n))) : ''}" placeholder="${x.n}문항" aria-label="${esc(L[s.id])} 답">
      <span class="acsc">${r ? `${r1(r.score)}<small>/${r1(r.max)}</small>` : ''}</span></div>`; }).join('')}</div>
    ${pasteHtml(x)}
    <button class="btn pri" id="acsaveall">입력한 것 모두 저장</button></div>`;
}
function wireGrade(ctx, x, st, byR) {
  const rows = $$('.acgr'), nameOf = r => $('b', r).textContent, skip = m => Object.assign(new Error(m), { skip: true });
  const live = row => {
    const all = parseAns($('input', row).value, 999, x.choices), a = all.slice(0, x.n), g = A.grade(x, a), over = all.length - x.n;
    const note = over > 0 ? `${over}개 더 입력` : a.length < x.n ? `${a.length}/${x.n}` : '';
    $('.acsc', row).innerHTML = a.length ? `${g.score}<small>/${g.max}</small>${note ? ` <em>${note}</em>` : ''}` : '';
  };
  // 같은 줄 저장은 차례로: Enter 저장이 끝나기 전에 "모두 저장"을 눌러도 그 저장을 기다렸다가 확인해요
  const busy = new Map();
  const save = row => {
    const p = (busy.get(row) || Promise.resolve()).catch(() => {}).then(() => saveRow(row));
    busy.set(row, p); p.catch(() => {}).finally(() => { if (busy.get(row) === p) busy.delete(row); });
    return p;
  };
  const count = () => { const c = $('#acdone'); if (c) c.textContent = `${st.filter(s => byR[s.id]).length}/${st.length}명 채점`; };
  const saveRow = async row => {
    const inp = $('input', row), v = inp.value.trim(), s = st.find(t => t.id === row.dataset.sid), old = byR[s.id];
    if (!v) { if (old) { await A.delResult(old.id); delete byR[s.id]; count(); } inp.defaultValue = ''; return; }
    const all = parseAns(v, 999, x.choices), a = all.slice(0, x.n);
    // 한글 자판 등으로 숫자가 하나도 안 들어갔으면 0점으로 저장하지 않아요
    if (!a.length) throw skip(`${nameOf(row)} 답에 숫자가 없습니다. 숫자로 입력해 주세요.`);
    // 한 문항을 더 쳤으면 그 뒤가 모두 밀려 틀린 점수가 돼요. 잘라서 저장하지 않아요
    if (all.length > x.n) throw skip(`${nameOf(row)} 답이 문항 수보다 ${all.length - x.n}개 많습니다. 더 입력한 답을 지워 주세요.`);
    while (a.length < x.n) a.push(0);
    const kept = old?.answers || [];
    if (old && ansStr(kept.slice(0, x.n)) === ansStr(a)) { inp.defaultValue = v; return; }
    // 문항 수를 줄이기 전에 적어 둔 뒤쪽 답은 그대로 보관해요
    byR[s.id] = await A.saveResult({ org_id: x.org_id, exam_id: x.id, roster_id: s.id, answers: [...a, ...kept.slice(x.n)], ...A.grade(x, a) });
    count(); inp.defaultValue = v;
    if (inp.value.trim() === v) row.classList.add('saved'); // 저장하는 사이에 고쳤으면 저장됨 표시는 안 해요
  };
  const go = j => rows[j] && $('input', rows[j]).focus();
  rows.forEach((row, i) => {
    const inp = $('input', row); inp.oninput = () => { row.classList.remove('saved'); live(row); };
    inp.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); return go(i + (e.key === 'ArrowDown' ? 1 : -1)); }
      if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault();
      // 커서부터 옮기고 저장은 뒤에서 해요. 늦게 끝난 저장이 커서를 다시 옮기지 않게
      const done = save(row); go(i + 1); done.catch(fail);
    };
  });
  wirePaste(x, st);
  $('#acsaveall')?.addEventListener('click', async e => {
    const btn = e.target; btn.disabled = true; const bad = []; // 숫자가 없거나 답이 넘치는 줄은 건너뛰고 나머지 학생은 계속 저장해요
    // 문항 수보다 적게 적은 답은 빈칸으로 채점돼요. 한 문항을 빠뜨린 실수일 수 있어 저장한 뒤 누구인지 알려요
    const few = rows.map(r => [nameOf(r), parseAns($('input', r).value, 999, x.choices).length]).filter(([, k]) => k && k < x.n).map(([m, k]) => `${m}(${k}/${x.n})`);
    try {
      for (const r of rows) { try { await save(r); } catch (er) { if (er?.skip) bad.push(nameOf(r)); else throw er; } }
      // 저장하는 동안 고친 칸이 남았으면 화면을 넘기지 않아요
      const left = rows.filter(r => { const i = $('input', r); return i.value.trim() !== i.defaultValue.trim() && !bad.includes(nameOf(r)); }).length;
      if (left) { toast(`저장하는 동안 고친 답이 ${left}개 있습니다. "입력한 것 모두 저장"을 다시 눌러 주세요.`); btn.disabled = false; return; }
      if (bad.length) { toast(`나머지는 저장했습니다. ${bad.join(', ')} 답은 숫자가 없거나 문항 수보다 많아 제외했습니다.`); btn.disabled = false; return; }
      toast('모두 저장되었습니다.' + (few.length ? ` 답이 문항 수보다 적은 학생: ${few.slice(0, 3).join(', ')}${few.length > 3 ? ` 외 ${few.length - 3}명` : ''}. 남은 문항은 빈칸으로 채점했습니다.` : '')); if (btn.isConnected) { ctx.tab = 'report'; examPage(ctx); }
    } catch (er) { fail(er); btn.disabled = false; }
  });
}

function reportHtml(x, st, byR) {
  const S = stats(x, st, byR), L = nameLabels(st);
  if (!S.got.length) return `<div class="card"><p class="muted">채점한 학생이 없습니다. 채점 탭에서 답을 입력하면 성적표가 바로 생성됩니다.</p></div>`;
  // 정답을 안 넣은 문항(서술형 등)은 아무도 못 맞혀 0%라 "어려운 문항"에서 빼요
  const keyed = i => +x.answers?.[i] > 0, hard = S.rate.map((r, i) => [r, i + 1]).filter(([, q]) => keyed(q - 1)).sort((a, b) => a[0] - b[0]).slice(0, 5);
  return `<div class="card"><div class="acstats">${[['응시', `${S.got.length}명`], ['평균', `${S.avg}점`], ['최고', `${S.hi}점`], ['최저', `${S.lo}점`]].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    <p class="muted small">만점 ${S.max}점${hard.length ? ` · 정답률이 낮은 문항: ${hard.map(([r, q]) => `${q}번(${r}%)`).join(', ')}` : ''}</p></div>
  <div class="card"><h3>문항별 정답률</h3><div class="acbars">${S.rate.map((r, i) => `<div class="acbar ${!keyed(i) ? 'nokey' : r < 50 ? 'low' : ''}" title="${i + 1}번 ${keyed(i) ? r + '%' : '정답 없음'}"><i style="height:${Math.max(3, r)}%"></i><span>${i + 1}</span></div>`).join('')}</div></div>
  ${keyHtml(x, S)}
  ${crowdHtml(x, S)}
  ${rushHtml(x, S)}
  <div class="card"><h3>학생별 <small class="muted">이름을 누르면 개인 성적표</small></h3>
    <button class="btn" id="acxls">엑셀 저장(CSV)</button> <button class="btn" id="acsms">학부모 문자 파일</button> <button class="btn" id="acnotice" data-text="${esc(classNotice(x, S))}">반 공지 글 복사</button>
    <table class="actable"><thead><tr><th>등수</th><th>이름</th><th>점수</th><th>틀린 문항</th></tr></thead><tbody>
    ${S.got.map(g => `<tr><td>${rankOf(S.got, g.r.score)}</td><td><button class="link" data-one="${esc(g.s.id)}">${esc(L[g.s.id])}</button></td><td>${r1(g.r.score)}</td><td class="acwrong">${wrongOf(g.r).join(', ') || '없음'}</td></tr>`).join('')}
    </tbody></table>
    ${st.length > S.got.length ? `<p class="muted small">아직 채점하지 않은 학생: ${st.filter(s => !byR[s.id]).map(s => esc(L[s.id])).join(', ')}</p>` : ''}</div>`;
}
// 반 성적을 엑셀에서 바로 열리는 CSV로(BOM을 붙여야 한글이 안 깨져요). 채점 안 한 학생은 학생 줄 끝에 점수 빈칸
function saveCsv(cls, x, st, byR) {
  const S = stats(x, st, byR), L = nameLabels(st), qs = Array.from({ length: x.n }, (_, i) => i);
  const head = ['등수', '이름', '점수', '만점', '틀린 문항', ...qs.map(i => `${i + 1}번`)];
  const row = (rank, s, r) => [rank, L[s.id], r ? r1(r.score) : '', r ? r1(r.max) : S.max, r ? wrongOf(r).join(' ') : '', ...qs.map(i => (r && +r.answers[i]) || '')];
  const rows = [head, ...S.got.map(g => row(rankOf(S.got, g.r.score), g.s, g.r)), ...st.filter(s => !byR[s.id]).map(s => row('', s, null)),
    // 맨 아래 두 줄: 정답과 문항별 정답률(원장님이 엑셀에서 문항 분석할 때 씀)
    ['', '정답', '', '', '', ...qs.map(i => +x.answers?.[i] || '')], ['', '정답률(%)', '', '', '', ...qs.map(i => S.rate[i])]];
  toast(downloadCsv(rows, `${x.title}_${cls.name}`.replace(/[\\/:*?"<>|]/g, '_') + '_성적.csv') ? '성적표 파일을 저장했습니다.' : '이 화면에서는 파일을 저장할 수 없습니다. 다른 브라우저에서 열어 주세요.');
}

// 한 장 성적표의 '다시 볼 유형': 유형을 붙인 시험에서 이 학생이 60% 아래인 유형(반 정답률과 같이)
function weakTypes(x, st, byR, s) {
  const me = (x.tags || []).some(Boolean) ? typeAnalysis(x, st, byR).people.find(p => p.s.id === s.id) : null;
  return me?.weak.length ? `<h3>다시 볼 유형</h3><p>${me.weak.map(T => `<b>${esc(T.t)}</b> ${T.mine}% <small class="muted">(반 ${T.rate}%)</small>`).join(' · ')}</p>` : '';
}

function oneReport(ctx, s, byR) {
  const { org, cls, exam: x } = ctx, r = byR[s.id], S = stats(x, ctx.roster, byR), rank = rankOf(S.got, r.score), W = wrongOf(r);
  app.innerHTML = hdr(`${s.name} 성적표`, `<button class="btn" id="acp1">${icon('print')} 인쇄</button>`) + `
  <div class="card acone" id="acone">
    <div class="aconeh"><div><small>${esc(org.name)} · ${esc(cls.name)}</small><h2>${esc(s.name)}</h2><p>${[esc(x.title), meta(x)].filter(Boolean).join(' · ')}</p></div>
      <div class="aconesc"><b>${r1(r.score)}</b><small>/${r1(r.max)}점</small></div></div>
    <div class="acstats">${[['반 평균', `${S.avg}점`], ['반 최고', `${S.hi}점`], ['등수', `${rank || '-'}/${S.got.length}`], ['맞힌 문항', `${x.n - W.length}/${x.n}`]].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    <h3>틀린 문항</h3>
    ${W.length ? `<table class="actable"><thead><tr><th>문항</th><th>고른 답</th><th>정답</th><th>반 정답률</th></tr></thead><tbody>${W.map(q => `<tr><td>${q}번</td><td>${+r.answers[q - 1] ? CIRCLED[r.answers[q - 1]] : '미마킹'}</td><td>${CIRCLED[x.answers[q - 1]] || '-'}</td><td>${+x.answers?.[q - 1] ? S.rate[q - 1] + '%' : '-'}</td></tr>`).join('')}</tbody></table>` : '<p>모두 맞혔습니다.</p>'}
    ${weakTypes(x, ctx.roster, byR, s)}
    <p class="muted small">수능실전으로 채점한 성적표입니다. 오답 복습은 수능실전 앱에서 할 수 있습니다.</p>
  </div>`;
  $('#acback').onclick = () => { ctx.tab = 'report'; examPage(ctx); };
  $('#acp1').onclick = () => doPrint('#acone');
}

// 답안지: 학생마다 한 장. 네 모서리 표시(나중에 사진 채점에서 반듯하게 펴는 기준)와 시험·학생 이름이 찍혀 있어요
function printHtml(org, cls, x, st) {
  const L = nameLabels(st, true), own = nameLabels(st), list = st.length ? st.map(s => ({ ...s, name: L[s.id] })) : [{ id: '', name: '' }];
  // 명단에서는 연락처 뒤 4자리로 구분하는 학생이 답안지에는 A·B로 찍혀요. 바꿔 나눠 주지 않게 누가 A인지 화면에서만 알려 줘요
  const twins = st.filter(s => /\([A-Z]\)$/.test(L[s.id]) && own[s.id] !== L[s.id]);
  return `<div class="card"><p class="muted">학생 ${st.length}명의 이름이 한 장씩 인쇄됩니다.${st.length ? '' : ' 명단이 비어 있어 이름 칸이 빈 답안지 한 장만 인쇄됩니다.'} 인쇄 배율은 100%(실제 크기)로 설정해 주세요. 사진 채점은 이 답안지를 인식합니다.</p>
    ${twins.length ? `<p class="acwarn acscr">이름이 같은 학생은 답안지에 A·B로 인쇄됩니다. 배부할 때 확인해 주세요. ${twins.map(s => `${esc(L[s.id])}: 명단의 ${esc(own[s.id])}`).join(' · ')}</p>` : ''}
    <button class="btn pri" id="acdoprint">${icon('print')} 답안지 인쇄</button></div>
  <div id="acsheets" class="acsheets">${list.map(s => sheetHtml(org, cls, x, s)).join('')}</div>`;
}
function doPrint(sel) {
  printElementOnly($(sel), 'acprinting', 'acpr', 50);
}
