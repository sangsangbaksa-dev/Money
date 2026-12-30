// 학원용 시험: 시험·정답 만들기, 답 입력 채점, 반 성적표, 학생 한 장 성적표, 이름 찍힌 OMR 답안지 인쇄
import { ask, icon, toast, printElementOnly } from '../core/ui.js';
import { $, $$, app, esc, today } from '../core/util.js';
import * as A from '../lib/academy.js';
import { saveCsv as downloadCsv } from '../core/csv.js';
import { onesHtml, printHtml, scanHtml, wirePrint, wireScan } from './academy-sheet.js';
import { sameSpots } from '../lib/omrsheet.js';
import { keepTexts, tagField, typeHtml, wireTagField, wireType } from './academy-types.js';
import { ansStr, classNotice, liveResult, mendExam, mendResult, classStats as stats, missOf, nameLabels, noKeyOf, parseAns, parsePoints, parseTags, r1, rankOf, span, wrongOf } from '../domain/academy.js';
import { gradeHtml, pendingSaves, wireGrade } from './academy-grade.js';
import { crowdHtml, keyHtml, rushHtml, wireCrowd, wireKey } from './academy-crowd.js';
import { copyPage } from './academy-copy.js';
import { mountRetestDraft } from './academy-retest-draft.js';
import { reviewHtml, templateHtml, templateList, wireTemplate } from './academy-template.js';
import { impactHtml, sameExam, wireImpact } from './academy-impact.js';
import { keyTableHtml, wireKeyTable } from './academy-key-table.js';
import { keepDraft } from './academy-paste.js';
import { examSmsRows, examSmsText } from '../domain/academy-sms.js';
import { keyCheck, keyGroups, keyText, keyWarnings, looksShortAnswer } from '../domain/academy-key.js';

export { parseAns }; // 예전 테스트·화면이 여기서 가져가요

const { why } = A;
// 아직 저장하지 않은 것: 채점 칸에 적은 답, 사진으로 읽은 답안지, 시험 만들기 내용. 저장한 값은 defaultValue에 적어 둬요
const edited = sel => $$(sel).filter(i => i.value.trim() !== i.defaultValue.trim()).length;
const unsaved = () => { const n = edited('.acgr input') + $$('.acscan[data-k]').length; return n ? `답안 ${n}개를` : edited('#acx input:not([type=file]), #acx textarea') ? '입력한 시험 내용을' : ''; };
let openId = '', leaving = false; // 지금 연 시험 · 나가는 중(기다리는 동안 또 눌러도 한 번만)
const leave = f => async () => {
  if (leaving) return; leaving = true;
  try { await pendingSaves(); } finally { leaving = false; } // 마지막 줄 자동 저장이 끝나기 전에 '저장하지 않았습니다'라고 묻지 않게
  const what = unsaved();
  if (what && !await ask(`${what} 아직 저장하지 않았습니다. 저장하지 않고 이동하면 사라집니다.`, '저장하지 않고 이동')) return;
  if (what && $('.acgr, .acscan')) keepDraft(openId, $('.acgr') ? { rows: {} } : { scan: [] }); // 버리겠다고 했으면 되살릴 답도 지워요
  f();
};
addEventListener('beforeunload', e => { if (!$('#acdemo') && unsaved()) e.preventDefault(); }); // 예시 반은 빼요. 새로고침·창 닫기 전에도 한 번 물어봐요
const fail = e => toast('저장하지 못했습니다. ' + why(e));
const SHORT = '단답형 답이 섞인 것 같습니다. 객관식만 채점하므로 단답형 문항은 문항 수에서 빼고, 객관식 답은 붙여 쓰거나 5개씩 띄어 써 주세요.';
// 저장된 점수가 지금 정답·배점과 안 맞는 학생인지 봐요. 채점은 문항 수까지만 해요
const stale = (x, r) => { const g = A.grade(x, r.answers); return r1(+r.score) !== g.score || r1(+r.max) !== g.max || String(wrongOf(r)) !== String(g.wrong); };
// 안 맞는 학생만 다시 채점해서 저장해요. 한 명이 실패해도 나머지는 계속해요. short: 답이 문항 수보다 적어 뒤를 빈칸으로 채점한 학생 수
// 저장된 답은 그때그때 서버에서 새로 받아요. 화면을 열 때 받은 답으로 저장하면 그 뒤에 고친 답이 옛 답으로 돌아가요
export async function regrade(x, io = A) {
  let done = 0, left = 0, short = 0;
  for (const r of (await io.results(x.id)).filter(r => stale(x, r))) {
    const ans = [...(r.answers || [])], few = ans.length < x.n; while (ans.length < x.n) ans.push(0);
    try { await io.saveResult({ org_id: x.org_id, exam_id: x.id, roster_id: r.roster_id, answers: ans, ...A.grade(x, ans) }); done++; short += few; } catch { left++; }
  }
  return { done, left, short };
}
const hdr = (title, right = '') => `<header class="head"><button class="iconbtn" id="acback" aria-label="뒤로">${icon('back')}</button><h1>${esc(title)}</h1><div>${right}</div></header>`;
const focusStart = () => {
  const title = $('#app h1');
  if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
  globalThis.scrollTo?.(0, 0);
};
// io: 저장·불러오기(테스트에서 바꿔 넣어요)
// from: 다음 시험을 만들 때 과목·문항 수·보기 수·배점을 가져올 지난 시험. 이름·날짜·정답은 비워 둬요
export function examEdit({ org, cls, exam: x0, from, previous, back }, io = A) {
  x0 &&= mendExam(x0);
  const templates = x0 ? [] : templateList(previous, org, cls);
  if (x0 || (from?.org_id && from.org_id !== org.id) || (from?.class_id && from.class_id !== cls.id)) from = null;
  from &&= mendExam({ id: from.id, subject: from.subject, n: from.n, choices: from.choices, points: from.points });
  const x = x0 || (from ? { title: '', subject: from.subject || '', n: from.n, choices: from.choices, answers: [], points: from.points || [], exam_date: '' } : { title: '', subject: '', n: 20, choices: 5, answers: [], points: [], exam_date: today() });
  const even = x.points?.length && x.points.every(p => +p === +x.points[0]);
  // 새 시험이거나 100점을 똑같이 나눈 시험이면, 문항 수가 바뀔 때 배점을 다시 나눠요
  const auto = !x.points?.length || (even && r1(+x.points[0] * x.points.length) === 100) || String(x.points) === String(parsePoints('', x.n).points);
  app.innerHTML = hdr(x0 ? '시험 수정' : '새 시험') + `
  <form class="card acform" id="acx">
    ${templateHtml(templates, from?.id)}
    <label>시험 이름<input name="t" maxlength="60" required value="${esc(x.title)}" placeholder="예: 12월 2주 단원평가"></label>
    <div class="acgrid3"><label>과목<input name="s" maxlength="20" value="${esc(x.subject)}" placeholder="영어"></label>
      <label>날짜<input name="d" type="date" value="${esc(x.exam_date)}"${from ? ' required' : ''}></label>
      <label>문항 수<input name="n" type="number" min="1" max="100" value="${x.n}" required></label></div>
    <label>보기 수<select name="k">${[5, 4].map(k => `<option ${+x.choices === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    ${x0 ? '' : keyTableHtml}
    <label>정답 <small class="muted">객관식(보기 4개, 5개)만 채점, 수학 단답형 제외. 숫자만 이어서 입력하거나 번호가 있는 정답표(1. ③ 2. ⑤)를 붙여 넣기</small><input name="a" inputmode="numeric" autocomplete="off" value="${esc(ansStr(x.answers).replace(/-/g, '0'))}" placeholder="13524 21354 …"></label>
    <p class="muted small" id="acxa"></p>
    <p class="small danger" id="acxw" role="status" hidden></p>
    <label>배점 <small class="muted">숫자 하나는 전 문항 동일 배점, 다르면 쉼표로 구분</small><input name="p" value="${esc(x0 || !auto ? (even ? x.points[0] : x.points.join(',')) : '')}" placeholder="비우면 100점 만점으로 균등 배분"></label>
    <p class="muted small" id="acxp" role="status" hidden></p>
    ${x0 ? impactHtml : ''}
    ${tagField(x)}
    ${x0 ? '' : reviewHtml}
    <button class="btn pri">${x0 ? '저장' : '시험 만들기'}</button>
    ${x0 ? `<button type="button" class="link danger" id="acdelx">시험 삭제</button>` : ''}
  </form>`;
  focusStart();
  const f = $('#acx');
  // 정답 미리보기: 5문항씩 끊어 보여 주고, 넘친 개수·보기보다 큰 숫자·빈칸을 저장 전에 알려요
  const show = () => {
    const n = +f.elements.n.value || 0, k = +f.elements.k.value, c = keyCheck(f.elements.a.value, n, k), w = keyWarnings(c, k);
    $('#acxa').textContent = `${c.typed}/${n}문항 입력${c.typed ? ' · ' + keyGroups(c.a) : ''}`;
    if (looksShortAnswer(keyText(f.elements.a.value), n)) w.unshift(SHORT); // 저장할 때와 같은 기준(번호가 있는 정답표는 번호를 떼고 봐요)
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
  let saving = false; // 저장 확인창이 열린 동안에는 시험 구성을 바꾸거나 중복 제출하지 않아요.
  const actor = x0 && (io === A ? A.rosterCopyActorGuard() : io.current || (() => true));
  const impact = x0 && wireImpact(f, () => x0, io, () => !saving && actor());
  let table = null, qt = null;
  const template = templates.length || f.elements.keyRows ? wireTemplate(f, templates, !!from, () => {
    show();
    table?.refresh();
  }, () => saving) : null;
  const tagging = wireTagField(f, x, () => Math.max(1, Math.min(100, +f.elements.n.value || 0)), t => {
    qt = t;
    if (template) queueMicrotask(template.update);
  });
  if (f.elements.keyRows) table = wireKeyTable(f, {
    preset: !!from, saving: () => saving, tagging, hasTexts: () => !!qt?.length,
    applied() { qt = null; template.useTable(); show(); },
  });
  const ready = () => (!table || table.ready()) && (!template || template.ready());
  $('#acback').onclick = leave(() => (x0 ? examPage({ org, cls, exam: x0, back }) : back()));
  $('#acdelx')?.addEventListener('click', async e => { const d = e.currentTarget; if (await ask('이 시험과 채점 결과를 모두 삭제하시겠습니까? 삭제한 내용은 되돌릴 수 없습니다.', '삭제')) { d.disabled = true; try { await A.delExam(x0.id); if (d.isConnected && location.hash.startsWith('#academy')) back(); } catch (er) { d.disabled = false; fail(er); } } });
  let again = false; // 새 시험 저장이 실패로 끝난 적이 있음(응답만 끊기고 서버에는 만들어졌을 수 있어요)
  f.onsubmit = async e => {
    e.preventDefault();
    if (saving || !ready()) return; saving = true;
    try { await submit(); } finally { saving = false; if (f.isConnected) impact?.(); }
  };
  const fields = () => JSON.stringify([...new FormData(f)].filter(([,v]) => typeof v === 'string'));
  const submit = async () => {
    const snapshot = x0 && fields();
    const n = Math.max(1, Math.min(100, +f.elements.n.value || 0)), k = +f.elements.k.value, a = parseAns(keyText(f.elements.a.value), n, k), { extra } = keyCheck(f.elements.a.value, n, k);
    if (looksShortAnswer(keyText(f.elements.a.value), n)) return toast(SHORT);
    // 정답을 문항 수보다 많이 적었으면 한 칸씩 밀렸을 수 있어요(문항 수를 줄이는 중이면 남는 게 당연해서 안 물어요)
    if (extra && (!x0 || n >= +x0.n) && !(await ask(`정답이 문항 수(${n})보다 ${extra}개 많습니다. 앞에서부터 ${n}개만 저장되므로 번호가 밀리지 않았는지 확인해 주세요. 이대로 저장하시겠습니까?`, '저장'))) return;
    if (a.length < n || a.some(v => !v)) { if (!(await ask(`정답이 ${a.filter(Boolean).length}/${n}문항만 입력되었습니다. 빈 문항은 모든 학생이 오답 처리됩니다. 이대로 저장하시겠습니까?`, '저장'))) return; }
    while (a.length < n) a.push(0);
    const P = parsePoints(f.elements.p.value, n);
    if (!P.ok && !(await ask(`${P.why}. 100점 만점으로 균등 배분하여 저장하시겠습니까?`, '균등 배분 저장'))) return;
    const points = P.points;
    // 채점한 학생이 있는 시험의 문항 수를 줄일 때는 한 번 더 물어봐요
    if (x0 && n < +x0.n) {
      let had; try { had = (await io.results(x0.id)).length; } catch (er) { return fail(er); }
      if (had && !(await ask(`문항 수를 ${x0.n}문항에서 ${n}문항으로 줄입니다. 채점한 학생 ${had}명의 점수는 ${n}문항 기준으로 다시 계산되며, 학생이 입력한 답은 지우지 않고 보관합니다. 저장하시겠습니까?`, '저장'))) return;
    }
    // 확인창을 읽는 동안이나 다른 기기에서 입력한 내용을 예전 값으로 저장하지 않습니다.
    if (x0 && typeof io.exam === 'function') {
      if (!f.isConnected || !actor()) return;
      let fresh;
      try { fresh = await io.exam(x0.id); }
      catch { return toast('최근 시험 내용을 확인하지 못했습니다. 연결을 확인한 뒤 다시 저장하세요.'); }
      if (!f.isConnected || !actor()) return;
      if (snapshot !== fields()) return toast('입력한 내용이 바뀌었습니다. 다시 확인한 뒤 저장하세요.');
      if (!sameExam(x0, fresh)) return toast('다른 곳에서 시험을 수정했습니다. 입력한 내용을 따로 복사해 두고 시험을 다시 열어 주세요.');
    }
    if (template && (!f.isConnected || !ready())) return;
    const b = $('button.pri', f); b.disabled = true;
    const reprint = x0 && !sameSpots(+x0.n, n) ? ' 문항 수가 바뀌어 답안지의 칸 위치도 달라졌습니다. 사진으로 채점하려면 답안지를 새로 인쇄해 주세요.' : '';
    try {
      const it = { title: f.elements.t.value.trim(), subject: f.elements.s.value.trim(), exam_date: f.elements.d.value || today(), n, choices: k, answers: a, points, tags: parseTags(f.elements.tg.value, n) };
      // 다시 누른 새 시험이 서버에 이미 있으면 하나 더 만들지 않고 그 시험에 이어서 저장해요
      const made = !x0 && again ? (await io.exams(cls.id)).find(e => e.title === it.title && e.exam_date === it.exam_date && +e.n === n && String(e.answers) === String(a)) : null;
      const saved = await io.saveExam({ ...(x0 || made ? { id: (x0 || made).id } : { org_id: org.id, class_id: cls.id }), ...it });
      keepTexts(saved.id, qt);
      // 시험은 저장됐어요. 여기서 나가도 '저장하지 않았습니다'라고 묻지 않게 적어 둬요
      $$('input:not([type=file]), textarea', f).forEach(i => { i.defaultValue = i.value; });
      // 저장할 때마다 저장된 점수를 지금 정답과 견줘 다른 학생만 다시 저장해요. 지난번에 못 한 학생도 여기서 이어져요
      let done = 0, left = 0, short = 0;
      const n0 = +x0?.n;
      if (x0) {
        x0 = saved; p0 = f.elements.p.value; typed = false;
        try { ({ done, left, short } = await regrade(saved, io)); }
        catch { b.disabled = false; return toast('시험은 저장되었으나 채점 결과를 불러오지 못했습니다. 저장을 한 번 더 눌러 주세요.'); }
      }
      if (left) { b.disabled = false; return toast(`시험은 저장되었으나 ${left}명을 다시 채점하지 못했습니다. 저장을 한 번 더 눌러 주세요.`); }
      // 문항을 늘리면 이미 채점한 학생의 새 문항은 답이 없어 모두 틀린 것으로 계산돼요. 점수가 내려간 까닭을 알려요
      const more = short && n > n0 ? ` ${n0 + 1}번부터는 ${short}명의 답이 없어 오답으로 계산했습니다. 채점 탭에서 입력해 주세요.` : '';
      toast((done ? `저장되었습니다. ${done}명을 새 정답으로 다시 채점했습니다.` : '저장되었습니다.') + more + reprint);
      // 저장하는 동안 뒤로 갔으면 지금 보는 화면을 덮지 않아요
      if (f.isConnected) examPage({ org, cls, exam: saved, back });
    } catch (er) { again = true; fail(er); b.disabled = false; }
  };
}

let seq = 0; // 늦게 온 응답이 다른 화면을 덮지 않게
export async function examPage(ctx, returnTo) {
  if (!location.hash.startsWith('#academy')) return;
  const actor = A.rosterCopyActorGuard();
  const { org, cls, back } = ctx, x = mendExam(ctx.exam); ctx.tab ||= 'grade'; openId = x.id; const my = ++seq;
  const top = hdr(x.title, `<button class="link" id="acedit">시험 수정</button>`) + `<p class="acsub">${[esc(cls.name), esc(x.subject), `${x.n}문항`, esc(x.exam_date)].filter(Boolean).join(' · ')} · <button class="link" id="accopy">다른 반에 복사</button></p>
  <div class="actabs">${[['grade', '채점'], ['scan', '사진 채점'], ['report', '성적표'], ['type', '유형 분석'], ['print', '답안지 인쇄']].map(([k, l]) => `<button data-xt="${k}" class="${ctx.tab === k ? 'on' : ''}" aria-pressed="${ctx.tab === k}">${l}</button>`).join('')}</div>`;
  app.innerHTML = top + `<div class="card acload">불러오는 중…</div>`;
  const loading = $('.acload');
  const current = () => my === seq && loading.isConnected && location.hash.startsWith('#academy');
  // 불러오는 동안 뒤로 가면 늦게 온 응답이 반 화면을 덮지 않게 seq를 올려요
  $('#acback').onclick = () => { ++seq; back(); };
  $$('[data-xt]').forEach(b => b.onclick = () => { ctx.tab = b.dataset.xt; examPage(ctx); });
  let st = ctx.roster || [], rs = [];
  try { [st, rs] = await Promise.all([A.roster(cls.id), A.results(x.id)]); ctx.roster = st; rs = rs.map(r => mendResult(ctx.exam, r)); }
  catch (e) {
    if (!current()) return;
    loading.classList.remove('acload');
    loading.innerHTML = `<p>불러오지 못했습니다. ${esc(why(e))}</p><button class="btn" id="acre">다시 시도</button>`;
    $('#acre').onclick = () => examPage(ctx, returnTo);
    return;
  }
  if (!current()) return;
  // 성적표·문자·유형 분석은 다시 채점이 덜 끝났어도 지금 정답으로 센 점수를 써요. 채점 탭은 저장된 그대로 보여 줘요
  const byR = Object.fromEntries(rs.map(r => [r.roster_id, ctx.tab === 'grade' ? r : liveResult(x, r)]));
  const off = ctx.tab === 'grade' || ctx.tab === 'report' ? rs.filter(r => stale(x, r)).length : 0;
  const offHtml = off ? `<div class="card"><p class="danger">점수가 지금 정답·배점과 맞지 않는 학생이 ${off}명 있습니다.</p><button class="btn" id="acregrade">다시 채점</button></div>` : '';
  app.innerHTML = top + offHtml + (ctx.tab === 'grade' ? gradeHtml(x, st, byR) : ctx.tab === 'scan' ? scanHtml(st) : ctx.tab === 'report' ? reportHtml(x, st, byR) : ctx.tab === 'type' ? typeHtml(x, st, byR) : printHtml(org, cls, x, st, byR));
  $('#acback').onclick = leave(back);
  $('#acedit').onclick = leave(() => examEdit({ org, cls, exam: x, back }));
  $('#accopy').onclick = leave(() => copyPage(ctx, () => examPage(ctx)));
  $$('[data-xt]').forEach(b => b.onclick = leave(() => { ctx.tab = b.dataset.xt; examPage(ctx); }));
  $('#acregrade')?.addEventListener('click', leave(async () => {
    const btn = $('#acregrade'); btn.disabled = true; let r; try { r = await regrade(x); } catch (e) { btn.disabled = false; return fail(e); }
    const { done, left } = r;
    toast(left ? `${done}명을 다시 채점했습니다. ${left}명은 저장하지 못했으니 한 번 더 눌러 주세요.` : `${done}명을 다시 채점했습니다.`);
    if (btn.isConnected) examPage(ctx);
  }));
  if (ctx.tab === 'grade') wireGrade(x, st, byR, () => { ctx.tab = 'report'; examPage(ctx); });
  if (ctx.tab === 'scan') wireScan(ctx, x, st, byR, () => { ctx.tab = 'report'; examPage(ctx); });
  $('#acnokey')?.addEventListener('click', () => examEdit({ org, cls, exam: x, back }));
  if (ctx.tab === 'report') {
    mountRetestDraft({ anchor: $('.acbars')?.closest('.card'), org, cls, st, exams: [x], loaded: { [x.id]: rs },
      current: () => actor() && my === seq && ctx.tab === 'report' && location.hash.startsWith('#academy'),
      open: exam => examPage({ org, cls, exam, tab: 'print', back }) }, A);
    $('#acsms')?.addEventListener('click', () => {
      const S = stats(x, st, byR), rows = examSmsRows(x, st, byR, S, { org: ctx.org?.name });
      toast(downloadCsv(rows, `${x.title}_${cls.name}`.replace(/[\\/:*?"<>|]/g, '_') + '_학부모문자.csv') ? `학부모 문자 ${rows.length - 1}명분을 저장했습니다. 사용 중인 문자 서비스에 업로드하세요.` : '이 화면에서는 파일을 받을 수 없습니다. 인터넷 브라우저에서 열어 주세요.');
    });
    $('#acnotice')?.addEventListener('click', async e => { try { await navigator.clipboard.writeText(e.currentTarget.dataset.text); toast('반 공지 글이 복사되었습니다. 이름과 개인 점수는 포함되지 않습니다.'); } catch { toast('복사하지 못했습니다.'); } });
    $('#acxls')?.addEventListener('click', () => saveCsv(cls, x, st, byR)); wireCrowd(ctx, x, stats(x, st, byR)); wireKey(() => examEdit({ org, cls, exam: x, back })); }
  if (ctx.tab === 'type') wireType(ctx, x, st, byR, () => examEdit({ org, cls, exam: x, back }));
  if (ctx.tab === 'print') wirePrint(org, cls, x, st, byR);
  $('#acjump')?.addEventListener('click', () => {
    const target = $('#acstudents');
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  });
  const students = $$('[data-one]');
  students.forEach(b => b.onclick = () => oneReport(ctx, [st.find(s => s.id === b.dataset.one)], byR, true));
  $('#acallone')?.addEventListener('click', () => oneReport(ctx, stats(x, st, byR).got.map(g => g.s), byR));
  const previous = returnTo && students.find(b => b.dataset.one === returnTo);
  if (previous) previous.focus();
  else if (ctx.tab === 'grade' || ctx.tab === 'report') focusStart();
}

function reportHtml(x, st, byR) {
  const S = stats(x, st, byR), L = nameLabels(st);
  if (!S.got.length) return `<div class="card"><p class="muted">채점한 학생이 없습니다. 채점 탭에서 답을 입력하면 성적표가 바로 생성됩니다.</p></div>`;
  // 정답을 안 넣은 문항(서술형 등)은 아무도 못 맞혀 0%라 "어려운 문항"에서 빼요
  const keyed = i => +x.answers?.[i] > 0, none = noKeyOf(x), hard = S.rate.map((r, i) => [r, i + 1]).filter(([, q]) => keyed(q - 1)).sort((a, b) => a[0] - b[0]).slice(0, 5);
  return `<div class="card"><div class="acstats">${[['채점', `${S.got.length}명`], ['평균', `${S.avg}점`], ['최고', `${S.hi}점`], ['최저', `${S.lo}점`]].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    <p class="muted small">만점 ${S.max}점${hard.length ? ` · 정답률이 낮은 문항: ${hard.map(([r, q]) => `${q}번(${r}%)`).join(', ')}` : ''}</p>
    ${none.length ? `<p class="muted small">정답이 없는 문항: ${span(none)}번. 모든 학생이 0점으로 채점되며 틀린 문항과 정답률에서는 제외됩니다. <button class="link" id="acnokey">정답 입력</button></p>` : ''}
    <button class="btn acscr" id="acjump" aria-controls="acstudents">학생별 성적표와 안내문 보기</button></div>
  <div class="card"><h3>문항별 정답률</h3><div class="acbars">${S.rate.map((r, i) => `<div class="acbar ${!keyed(i) ? 'nokey' : r < 50 ? 'low' : ''}" title="${i + 1}번 ${keyed(i) ? r + '%' : '정답 없음'}"><i style="height:${Math.max(3, r)}%"></i><span>${i + 1}</span></div>`).join('')}</div></div>
  ${keyHtml(x, S)}
  ${crowdHtml(x, S, L)}
  ${rushHtml(x, S, L)}
  <div class="card"><h3 id="acstudents" tabindex="-1">학생별 <small class="muted">이름을 누르면 성적표와 안내문</small></h3>
    <div class="acsendrow"><button class="btn" id="acallone">개인 성적표 모두 인쇄</button> <button class="btn" id="acxls">엑셀 저장(CSV)</button> <button class="btn" id="acsms">학부모 문자 파일</button> <button class="btn" id="acnotice" data-text="${esc(classNotice(x, S))}">반 공지 글 복사</button></div>
    <table class="actable"><thead><tr><th>등수</th><th>이름</th><th>점수</th><th>틀린 문항</th></tr></thead><tbody>
    ${S.got.map(g => `<tr><td>${rankOf(S.got, g.r.score)}</td><td><button class="link" data-one="${esc(g.s.id)}">${esc(L[g.s.id])}</button></td><td>${r1(g.r.score)}</td><td class="acwrong">${missOf(x, g.r).join(', ') || '없음'}</td></tr>`).join('')}
    </tbody></table>
    ${st.length > S.got.length ? `<p class="muted small">채점 기록이 없는 학생 ${st.length - S.got.length}명: ${st.filter(s => !byR[s.id]).map(s => esc(L[s.id])).join(', ')}. 성적표·문자·공지의 반 평균과 등수는 채점한 ${S.got.length}명으로 계산합니다.</p>` : ''}</div>`;
}
// 반 성적을 엑셀에서 바로 열리는 CSV로(BOM을 붙여야 한글이 안 깨져요). 채점 안 한 학생은 학생 줄 끝에 점수 빈칸
function saveCsv(cls, x, st, byR) {
  const S = stats(x, st, byR), L = nameLabels(st), qs = Array.from({ length: x.n }, (_, i) => i);
  const head = ['등수', '이름', '점수', '만점', '틀린 문항', ...qs.map(i => `${i + 1}번`)];
  const row = (rank, s, r) => [rank, L[s.id], r ? r1(r.score) : '', r ? r1(r.max) : S.max, r ? missOf(x, r).join(' ') : '', ...qs.map(i => (r && +r.answers[i]) || '')];
  const rows = [head, ...S.got.map(g => row(rankOf(S.got, g.r.score), g.s, g.r)), ...st.filter(s => !byR[s.id]).map(s => row('', s, null)),
    // 맨 아래 두 줄: 정답과 문항별 정답률(원장님이 엑셀에서 문항 분석할 때 씀)
    ['', '정답', '', '', '', ...qs.map(i => +x.answers?.[i] || '')], ['', '정답률(%)', '', '', '', ...qs.map(i => (+x.answers?.[i] > 0 ? S.rate[i] : ''))]];
  toast(downloadCsv(rows, `${x.title}_${cls.name}`.replace(/[\\/:*?"<>|]/g, '_') + '_성적.csv') ? '성적표 파일을 저장했습니다.' : '이 화면에서는 파일을 저장할 수 없습니다. 다른 브라우저에서 열어 주세요.');
}

// 개인 성적표: 한 명, 또는 채점한 학생 모두를 한 장씩
function oneReport(ctx, list, byR, individual = false) {
  const S = stats(ctx.exam, ctx.roster, byR), many = list.length > 1;
  app.innerHTML = hdr(many ? '개인 성적표' : `${list[0].name} 성적표`, `<button class="btn" id="acp1">${icon('print')} 인쇄</button>`)
    + (many ? `<p class="muted">채점한 학생 ${list.length}명의 성적표입니다. 인쇄하면 학생마다 한 장씩 출력됩니다.</p>` : '')
    + (individual ? `<div class="card acscr acform"><div class="acrow2"><h2>이번 시험 안내문</h2><button class="btn" id="acresultcopy">글 복사</button></div>
      <textarea id="acresulttext" aria-label="학부모에게 전달할 이번 시험 결과" aria-describedby="acresultnote" readonly rows="5"></textarea>
      <small id="acresultnote" class="muted">이름과 연락처는 빠져 있습니다. 받는 분을 확인한 뒤 직접 보내세요.</small></div>` : '')
    + `<div${many ? ' class="acall"' : ''} id="acones">${onesHtml(ctx, list, byR, S)}</div>`;
  focusStart();
  if (individual) {
    const message = $('#acresulttext'), sameAccount = A.rosterCopyActorGuard();
    const current = () => message.isConnected && sameAccount() && location.hash.startsWith('#academy');
    // 파일용 문자의 점수·오답 문구만 쓰고 이름이나 직접 입력한 제목은 넣지 않습니다.
    const lines = examSmsText({ ...mendExam(ctx.exam), title: '' }, { name: '' }, byR[list[0].id], S).split('\n');
    lines[0] = '이번 시험 결과입니다.';
    message.value = lines.join('\n');
    // 브라우저 뒤로 가기나 계정 이동으로 화면을 닫아도 복사 대기 중인 글을 비웁니다.
    const watch = new MutationObserver(() => {
      if (message.isConnected) return;
      watch.disconnect();
      message.value = '';
    });
    watch.observe(app, { childList: true });
    $('#acresultcopy').onclick = async () => {
      if (!current()) return;
      try { await navigator.clipboard.writeText(message.value); if (current()) toast('이번 시험 안내문을 복사했습니다.'); }
      catch {
        if (!current()) return;
        message.focus(); message.select();
        toast('선택한 안내문을 직접 복사해 주세요.');
      }
    };
  }
  $('#acback').onclick = () => { ctx.tab = 'report'; examPage(ctx, individual ? list[0].id : null); };
  $('#acp1').onclick = () => printElementOnly($('#acones'), 'acprinting', 'acpr', 50);
}
