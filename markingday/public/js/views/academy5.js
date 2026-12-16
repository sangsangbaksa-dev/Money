// 학원용 3단계: 자체 시험지를 문항 단위 데이터로. 문항 유형 붙이기(직접 또는 시험지 PDF + AI),
// 반별 약한 유형, 학생별 약한 유형과 맞춤 재시험(비슷한 새 문항 5개)
import { store } from '../core/store.js';
import { icon, toast } from '../core/ui.js';
import { $, $$, esc } from '../core/util.js';
import { pdfLib } from '../lib/paper.js';
import { askAI } from '../services/ai.js';

// 문항 글은 시험마다 260자까지만 계정에 보관해요(비슷한 문항을 만들 때 참고)
const qtexts = id => (store.get('acq', {})[id] || []);
const setQtexts = (id, list) => { const all = store.get('acq', {}); all[id] = list.map(t => String(t || '').slice(0, 260)); const ks = Object.keys(all); while (ks.length > 60) delete all[ks.shift()]; store.set('acq', all); };

// "이차함수: 1-4, 9" 줄들 → 문항마다 유형 이름(빈칸이면 '')
export function parseTags(txt, n) {
  const out = Array(n).fill('');
  for (const line of String(txt || '').split(/\r?\n/)) {
    const m = /^\s*([^:：]{1,16})\s*[:：]\s*(.+)$/.exec(line); if (!m) continue;
    const name = m[1].trim();
    for (const part of m[2].split(/[,\s]+/)) {
      const r = /^(\d{1,3})(?:\s*[-~]\s*(\d{1,3}))?$/.exec(part.trim()); if (!r) continue;
      const a = +r[1], b = r[2] ? +r[2] : a;
      for (let q = Math.min(a, b); q <= Math.max(a, b); q++) if (q >= 1 && q <= n) out[q - 1] = name;
    }
  }
  return out;
}
const span = qs => { const o = []; for (let i = 0; i < qs.length; i++) { let j = i; while (j + 1 < qs.length && qs[j + 1] === qs[j] + 1) j++; o.push(j > i + 1 ? `${qs[i]}-${qs[j]}` : j === i + 1 ? `${qs[i]}, ${qs[j]}` : `${qs[i]}`); i = j; } return o.join(', '); };
export function tagsText(tags) {
  const by = new Map(); (tags || []).forEach((t, i) => { if (t) { if (!by.has(t)) by.set(t, []); by.get(t).push(i + 1); } });
  return [...by].map(([t, qs]) => `${t}: ${span(qs)}`).join('\n');
}

export const tagField = x => `<div class="actag"><label>문항 유형 <small class="muted">유형마다 한 줄. 예: 이차함수: 1-4, 9</small>
  <textarea name="tg" rows="4" placeholder="이차함수: 1-4, 9&#10;도형의 넓이: 5-8&#10;확률: 10">${esc(tagsText(x.tags))}</textarea></label>
  <label class="btn">${icon('spark')} 시험지 PDF로 유형 자동 붙이기<input type="file" id="actagpdf" accept="application/pdf" hidden></label>
  <p class="muted small" id="actagmsg">유형을 붙이면 "유형 분석"에서 반이 어느 유형에서 무너졌는지, 학생마다 무엇을 다시 풀어야 하는지 보여 줘요.</p></div>`;

// PDF 글자를 문항 번호(1. 2. … 또는 1) 2) …)로 차례대로 잘라요. 스캔본처럼 글자가 없으면 빈 배열
async function pdfQuestions(file, n) {
  const lib = await pdfLib(), doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let text = '';
  for (let p = 1; p <= Math.min(doc.numPages, 20); p++) { const c = await (await doc.getPage(p)).getTextContent(); text += '\n' + c.items.map(i => i.str + (i.hasEOL ? '\n' : ' ')).join(''); }
  text = text.replace(/[ \t]+/g, ' ');
  const at = []; let from = 0;
  for (let k = 1; k <= n; k++) {
    const re = new RegExp(`(?:^|[\\n ])${k}\\s?[.)]\\s`, 'g'); re.lastIndex = from; const m = re.exec(text);
    if (!m) break; at.push(m.index); from = m.index + 2;
  }
  return at.map((s, i) => text.slice(s, at[i + 1] ?? s + 600).replace(/\s+/g, ' ').trim());
}

export function wireTagField(form, x, n, onTexts) {
  $('#actagpdf', form)?.addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const msg = $('#actagmsg', form), num = n();
    msg.textContent = '시험지에서 문항을 나누고 있어요…';
    let qs = [];
    try { qs = await pdfQuestions(f, num); } catch { msg.textContent = 'PDF를 열지 못했어요. 다른 파일로 해 주세요.'; return; }
    if (qs.length < Math.min(3, num)) { msg.textContent = '이 PDF에서 문항 글자를 찾지 못했어요. 스캔한 그림 PDF라면 유형을 직접 적어 주세요.'; return; }
    onTexts(qs);
    msg.textContent = `${qs.length}문항으로 나눴어요. AI가 유형을 붙이고 있어요…`;
    const known = [...new Set(parseTags(form.elements.tg.value, num).filter(Boolean))];
    const j = await askAI('qtag', { subject: form.elements.s.value, known, qs: qs.map((t, i) => ({ n: i + 1, t: t.slice(0, 260) })) });
    if (!j?.text) { msg.textContent = `${qs.length}문항으로 나눴어요. AI 유형 붙이기는 실패했어요. 유형을 직접 적어 주세요.`; return; }
    const tags = parseTags(form.elements.tg.value, num);
    for (const line of j.text.split('\n')) { const m = /^\s*\[?(\d{1,3})\]?\s*[|:]\s*(.{1,16})/.exec(line); if (m && +m[1] >= 1 && +m[1] <= num && !tags[+m[1] - 1]) tags[+m[1] - 1] = m[2].trim().replace(/[|"]/g, ''); }
    form.elements.tg.value = tagsText(tags);
    msg.textContent = `${tags.filter(Boolean).length}/${num}문항에 유형을 붙였어요. 맞는지 보고 고쳐서 저장해 주세요.`;
  });
}
export const keepTexts = (examId, list) => { if (examId && list?.length) setQtexts(examId, list); };

// ───── 분석 ─────
const ok = (x, r, i) => +x.answers[i] && +r.answers[i] === +x.answers[i];
function analyse(x, st, byR) {
  const tags = (x.tags || []).slice(0, x.n), names = [...new Set(tags.filter(Boolean))];
  const got = st.filter(s => byR[s.id]);
  const types = names.map(t => {
    const qs = tags.map((v, i) => (v === t ? i : -1)).filter(i => i >= 0);
    const right = got.reduce((a, s) => a + qs.filter(i => ok(x, byR[s.id], i)).length, 0);
    return { t, qs, rate: got.length ? Math.round(100 * right / (got.length * qs.length)) : 0 };
  }).sort((a, b) => a.rate - b.rate);
  const people = got.map(s => {
    const r = byR[s.id];
    const mine = types.map(T => ({ ...T, mine: Math.round(100 * T.qs.filter(i => ok(x, r, i)).length / T.qs.length) }));
    const weak = mine.filter(m => m.mine < 60).sort((a, b) => a.mine - b.mine || a.rate - b.rate).slice(0, 2);
    return { s, r, weak };
  });
  return { names, types, got, people, untagged: tags.filter(v => !v).length + Math.max(0, x.n - tags.length) };
}

export function typeHtml(x, st, byR) {
  const A = analyse(x, st, byR);
  if (!A.names.length) return `<div class="card"><h2>유형 분석</h2><p class="muted">아직 문항 유형이 없어요. "시험 고치기"에서 유형을 직접 적거나, 시험지 PDF를 올려 자동으로 붙여 주세요.</p><button class="btn pri" id="actagedit">유형 붙이러 가기</button></div>`;
  if (!A.got.length) return `<div class="card"><p class="muted">채점한 학생이 없어요. 채점을 하면 유형별 결과가 나와요.</p></div>`;
  const worst = A.types[0];
  return `<div class="card"><h2>반에서 약한 유형</h2>
    <p class="acsub">${worst.rate < 60 ? `<b>${esc(worst.t)}</b>에서 가장 많이 무너졌어요(정답률 ${worst.rate}%). 다음 수업에서 먼저 다룰 유형이에요.` : '모든 유형 정답률이 60%를 넘었어요.'}</p>
    <div class="actypes">${A.types.map(T => `<div class="actype ${T.rate < 60 ? 'low' : ''}"><span>${esc(T.t)} <small>${span(T.qs.map(i => i + 1))}번</small></span><i><b style="width:${Math.max(2, T.rate)}%"></b></i><em>${T.rate}%</em></div>`).join('')}</div>
    ${A.untagged ? `<p class="muted small">유형이 없는 문항 ${A.untagged}개는 빼고 셌어요.</p>` : ''}
    ${worst.rate < 60 ? `<button class="btn" data-rt="all">${icon('spark')} 반 전체 보충 문항 만들기 (${esc(worst.t)})</button>` : ''}</div>
  <div class="card"><h3>학생별 다시 풀 유형</h3>
    <table class="actable"><thead><tr><th>이름</th><th>점수</th><th>약한 유형</th><th></th></tr></thead><tbody>
    ${A.people.map(p => `<tr><td>${esc(p.s.name)}</td><td>${Math.round(p.r.score * 10) / 10}</td><td>${p.weak.length ? p.weak.map(w => `${esc(w.t)} <small class="muted">${w.mine}%</small>`).join(', ') : '<span class="muted">없음</span>'}</td>
      <td>${p.weak.length ? `<button class="link" data-rt="${esc(p.s.id)}">맞춤 재시험</button>` : ''}</td></tr>`).join('')}
    </tbody></table><p class="muted small">약한 유형은 그 유형 정답률이 60% 아래인 것 중 낮은 2개예요.</p></div>
  <div id="acrt"></div>`;
}

export function wireType(ctx, x, st, byR, goEdit) {
  $('#actagedit')?.addEventListener('click', goEdit);
  const A = analyse(x, st, byR), texts = qtexts(x.id);
  $$('[data-rt]').forEach(b => b.onclick = async () => {
    const all = b.dataset.rt === 'all', p = A.people.find(q => q.s.id === b.dataset.rt);
    const types = all ? [A.types[0].t] : p.weak.map(w => w.t);
    const wrongIdx = all ? A.types[0].qs : p.weak.flatMap(w => w.qs.filter(i => !ok(x, p.r, i)));
    const samples = wrongIdx.map(i => texts[i]).filter(Boolean).slice(0, 4);
    const j = await askAI('retest', { subject: x.subject, grade: ctx.cls.grade || '', types, samples }, b);
    if (!j?.text) return;
    const [qs, ans = ''] = j.text.split(/\n-{3,}\n/);
    $('#acrt').innerHTML = `<div class="card acone acrt" id="acrtp"><div class="aconeh"><div><small>${esc(ctx.org.name)} · ${esc(ctx.cls.name)}</small><h2>${all ? '반 보충 문항' : `${esc(p.s.name)} 맞춤 재시험`}</h2><p>${esc(x.title)} · 유형: ${types.map(esc).join(', ')}</p></div>
      <button class="btn" id="acrtprint">${icon('print')} 인쇄</button></div>
      <div class="acrtq">${esc(qs.trim())}</div>
      <details><summary>정답과 풀이 (인쇄할 때는 빠져요)</summary><div class="acrtq">${esc(ans.trim())}</div></details>
      <p class="muted small">AI가 만든 문항이에요. 나눠 주기 전에 선생님이 꼭 한 번 풀어 봐 주세요.</p></div>`;
    $('#acrtp').scrollIntoView({ behavior: 'smooth' });
    $('#acrtprint').onclick = () => { document.body.classList.add('acprinting'); $('#acrtp').classList.add('acpr'); const done = () => { document.body.classList.remove('acprinting'); $('#acrtp')?.classList.remove('acpr'); removeEventListener('afterprint', done); }; addEventListener('afterprint', done); setTimeout(() => print(), 50); };
    toast('새 문항을 만들었어요');
  });
}
