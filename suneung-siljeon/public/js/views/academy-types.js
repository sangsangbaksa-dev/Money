// 학원용 3단계: 자체 시험지를 문항 단위 데이터로. 문항 유형 붙이기(직접 또는 시험지 PDF + AI),
// 반별 약한 유형, 학생별 약한 유형과 맞춤 재시험(비슷한 새 문항 5개)
import { store } from '../core/store.js';
import { icon, toast, printElementsOnly } from '../core/ui.js';
import { $, $$, esc } from '../core/util.js';
import { pdfLib } from '../lib/paper.js';
import { askAI } from '../services/ai.js';
import { isRight as ok, nameLabels, num as toNum, parseTags, r1, span, tagsText, typeAnalysis as analyse, WEAK } from '../domain/academy.js';

// 문항 글은 시험마다 260자까지만 계정에 보관해요(비슷한 문항을 만들 때 참고)
export const qtexts = id => (store.get('acq', {})[id] || []);
const setQtexts = (id, list) => { const all = store.get('acq', {}); delete all[id]; all[id] = list.map(t => String(t || '').slice(0, 260)); const ks = Object.keys(all); while (ks.length > 60) delete all[ks.shift()]; store.set('acq', all); };

export const tagField = x => `<div class="actag"><label>문항 유형 <small class="muted">유형별 한 줄. 예: 이차함수: 1-4, 9</small>
  <textarea name="tg" rows="4" placeholder="이차함수: 1-4, 9&#10;도형의 넓이: 5-8&#10;확률: 10">${esc(tagsText(x.tags))}</textarea></label>
  <label class="btn" tabindex="0" role="button">시험지 PDF·사진으로 유형 자동 지정<input type="file" id="actagpdf" accept="application/pdf,image/jpeg,image/png" multiple hidden></label>
  <p class="muted small">전송에 동의하면 시험지 내용을 OpenAI로 보내 문항 유형을 읽습니다. 학생 이름이 있는 쪽은 빼고 올려 주세요.</p>
  <p class="muted small" id="actagmsg" role="status" aria-live="polite">시험지 PDF가 스캔본이거나 사진이어도 됩니다. 유형을 지정하면 "유형 분석"에서 반의 취약 유형과 학생별로 다시 풀어야 할 유형을 확인할 수 있습니다.</p></div>`;

async function withPdf(file, read) {
  const lib = await pdfLib(), task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try { return await read(await task.promise); }
  finally { try { await task.destroy?.(); } catch {} }
}

// PDF 글자를 문항 번호(1. 2. … 또는 1) 2) …)로 차례대로 잘라요. 스캔본처럼 글자가 없으면 빈 배열
async function pdfQuestions(file, n) {
  let text = '';
  await withPdf(file, async doc => {
    for (let p = 1; p <= Math.min(doc.numPages, 20); p++) { const c = await (await doc.getPage(p)).getTextContent(); text += '\n' + c.items.map(i => i.str + (i.hasEOL ? '\n' : ' ')).join(''); }
  });
  text = text.replace(/[ \t]+/g, ' ');
  const at = []; let from = 0;
  for (let k = 1; k <= n; k++) {
    const re = new RegExp(`(?:^|[\\n ])${k}\\s?[.)]\\s`, 'g'); re.lastIndex = from; const m = re.exec(text);
    if (!m) break; at.push(m.index); from = m.index + 2;
  }
  return at.map((s, i) => text.slice(s, at[i + 1] ?? s + 600).replace(/\s+/g, ' ').trim());
}

// 스캔본·사진: 페이지를 JPEG(긴 변 1400px)로 바꿔 AI가 직접 읽게 해요. 최대 6쪽
const MAXPG = 6;
const jpeg = cv => { for (const q of [.72, .55, .4]) { const b = cv.toDataURL('image/jpeg', q).split(',')[1]; if (b.length < 1_900_000) return b; } return ''; };
const fit = (cv, w, h) => { const k = Math.min(1, 1400 / Math.max(w, h)); cv.width = Math.round(w * k); cv.height = Math.round(h * k); const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); return { c, k }; };
async function pageImages(files) {
  const out = [], cv = document.createElement('canvas');
  for (const f of files) {
    if (out.length >= MAXPG) break;
    if (f.type === 'application/pdf') {
      await withPdf(f, async doc => {
        for (let p = 1; p <= doc.numPages && out.length < MAXPG; p++) {
          const pg = await doc.getPage(p), v1 = pg.getViewport({ scale: 1 }), { c, k } = fit(cv, v1.width * 2, v1.height * 2);
          await pg.render({ canvas: cv, canvasContext: c, viewport: pg.getViewport({ scale: 2 * k }) }).promise;
          out.push(jpeg(cv));
        }
      });
    } else if (/^image\//.test(f.type)) {
      const img = await createImageBitmap(f);
      try {
        const { c } = fit(cv, img.width, img.height);
        c.drawImage(img, 0, 0, cv.width, cv.height); out.push(jpeg(cv));
      } finally { img.close?.(); }
    }
  }
  return out.filter(Boolean);
}
// AI 답 "번호|유형|문항 핵심" 줄 → tags·texts에 채워요(이미 적힌 유형은 그대로 둬요)
export function readTagLines(txt, tags, texts) {
  let got = 0;
  for (const line of String(txt || '').replace(/[*`#]/g, '').split('\n')) {
    const m = /^\s*[-•]?\s*\[?(\d{1,3})\]?\s*(?:번)?\s*[|:]\s*([^|]{1,16}?)\s*(?:\|\s*(.+))?$/.exec(line); if (!m) continue;
    const i = +m[1] - 1; if (i < 0 || i >= tags.length) continue;
    // 유형 이름에 ":"가 있으면 "유형: 1-4" 칸을 다시 읽을 때 이름이 잘려요
    const t = m[2].replace(/["*]/g, '').replace(/[:：]/g, ' ').replace(/\s+/g, ' ').trim(); if (!t) continue;
    if (!tags[i]) tags[i] = t;
    if (texts && m[3] && !texts[i]) texts[i] = m[3].trim().slice(0, 260);
    got++;
  }
  return got;
}

export function wireTagField(form, x, n, onTexts) {
  let busy = false; // 읽는 중에 파일을 또 고르면 AI 요청이 겹쳐요
  const inp = $('#actagpdf', form);
  // 숨긴 파일 칸은 Tab으로 갈 수 없어요. 버튼 모양 label에서 Enter·Space로 파일 창을 열어요
  inp?.closest?.('label')?.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } });
  inp?.addEventListener('change', async e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    if (busy) return toast('시험지를 인식하는 중입니다. 끝나면 다시 선택해 주세요.');
    busy = true;
    try { await tagFiles(form, files, n, onTexts); } catch { toast('시험지를 인식하지 못했습니다. 유형을 직접 입력해 주세요.'); } finally { busy = false; }
  });
  return () => busy;
}
async function tagFiles(form, files, n, onTexts) {
  const msg = $('#actagmsg', form), num = n(), subject = form.elements.s.value;
  const known = [...new Set(parseTags(form.elements.tg.value, num).filter(Boolean))];
  const tags = parseTags(form.elements.tg.value, num), start = tags.slice();
  const pdf = files.length === 1 && files[0].type === 'application/pdf';
  let qs = [], part = '';
  if (pdf) {
    msg.textContent = '시험지에서 문항을 나누는 중…';
    try { qs = await pdfQuestions(files[0], num); } catch { msg.textContent = 'PDF를 열 수 없습니다. 다른 파일로 시도해 주세요.'; return; }
  }
  if (qs.length >= Math.min(3, num)) {
    onTexts(qs);
    msg.textContent = `${qs.length}문항으로 나누었습니다. AI가 유형을 지정하는 중…`;
    const j = await askAI('qtag', { subject, known, qs: qs.map((t, i) => ({ n: i + 1, t: t.slice(0, 260) })) });
    if (!j?.text) { msg.textContent = `${qs.length}문항으로 나누었으나 AI 유형 지정에 실패했습니다. 유형을 직접 입력해 주세요.`; return; }
    readTagLines(j.text, tags);
  } else {
    // 글자가 없는 스캔본이나 사진: 페이지마다 AI가 사진을 읽어요
    let imgs = [];
    try { msg.textContent = '글자가 없는 시험지라 페이지를 이미지로 변환하는 중…'; imgs = await pageImages(files); } catch { imgs = []; }
    if (!imgs.length) { msg.textContent = '시험지를 인식하지 못했습니다. 유형을 직접 입력해 주세요.'; return; }
    const texts = Array(num).fill('');
    let ok = 0, fail = false;
    for (let i = 0; i < imgs.length; i++) {
      msg.textContent = `AI가 시험지 ${i + 1}/${imgs.length}쪽을 인식하는 중…`;
      const j = await askAI('qtag', { subject, known: [...new Set([...known, ...tags.filter(Boolean)])].slice(0, 20), qs: [], image: imgs[i], mime: 'image/jpeg' });
      if (!j) { fail = true; break; } // AI 한도가 끝났거나 연결이 끊기면 남은 쪽은 멈춰요
      if (j.text) ok += readTagLines(j.text, tags, texts);
    }
    // AI 요청이 실패한 것을 "문항을 못 찾았다"로 안내하지 않아요
    if (!ok) { msg.textContent = fail ? 'AI 유형 지정에 실패했습니다. 잠시 뒤 다시 시도하거나 유형을 직접 입력해 주세요.' : 'AI가 시험지 사진에서 문항을 찾지 못했습니다. 유형을 직접 입력해 주세요.'; return; }
    onTexts(texts); if (fail) part = ' 일부 쪽은 AI가 인식하지 못했습니다.';
  }
  // AI를 기다리는 동안 선생님이 유형 칸이나 문항 수를 고쳤을 수 있어요. 지금 칸을 다시 읽고 AI가 새로 찾은 유형만 빈 문항에 넣어요
  if (!form.isConnected) return;
  const m = n(), now = parseTags(form.elements.tg.value, m);
  tags.forEach((t, i) => { if (t && !start[i] && i < m && !now[i]) now[i] = t; });
  form.elements.tg.value = tagsText(now);
  msg.textContent = `${now.filter(Boolean).length}/${m}문항에 유형을 지정했습니다.${part} 내용을 확인하고 수정한 뒤 저장해 주세요.`;
}
export const keepTexts = (examId, list) => { if (examId && list?.length) setQtexts(examId, list); };

// ───── 분석 ─────
export function typeHtml(x, st, byR) {
  const A = analyse(x, st, byR);
  if (!A.names.length) return `<div class="card"><h2>유형 분석</h2><p class="muted">아직 문항 유형이 없습니다. "시험 수정"에서 유형을 직접 입력하거나, 시험지 PDF·사진을 올려 자동 지정하세요.</p><button class="btn pri" id="actagedit">유형 지정</button></div>`;
  if (!A.types.length) return `<div class="card"><h2>유형 분석</h2><p class="muted">유형을 지정한 문항에 정답이 아직 없습니다. "시험 수정"에서 정답을 입력하면 유형별 결과가 표시됩니다.</p><button class="btn pri" id="actagedit">정답 입력</button></div>`;
  if (!A.got.length) return `<div class="card"><p class="muted">채점한 학생이 없습니다. 채점하면 유형별 결과가 표시됩니다.</p></div>`;
  const worst = A.types[0], weak = worst.rate < WEAK, L = nameLabels(st);
  return `<div class="card"><h2>반 취약 유형</h2>
    <p class="acsub">${weak ? `<b>${esc(worst.t)}</b>의 정답률이 가장 낮습니다(${worst.rate}%). 다음 수업에서 먼저 다룰 유형입니다.` : `모든 유형의 정답률이 ${WEAK}% 이상입니다.`}</p>
    <div class="actypes">${A.types.map(T => `<div class="actype ${T.rate < WEAK ? 'low' : ''}"><span>${esc(T.t)} <small>${span(T.qs.map(i => i + 1))}번${T.rate < WEAK ? ' · 취약' : ''}${T.low ? ` · 취약 학생 ${T.low}명` : ''}</small></span><i><b style="width:${Math.max(2, T.rate)}%"></b></i><em>${T.rate}%</em></div>`).join('')}</div>
    ${A.untagged ? `<p class="muted small">유형이 없는 문항 ${A.untagged}개는 집계에서 제외했습니다.</p>` : ''}
    ${A.nokey ? `<p class="muted small">정답이 없는 문항 ${A.nokey}개는 집계에서 제외했습니다.</p>` : ''}
    ${weak ? `<button class="btn" data-rt="all">반 전체 보충 문항 만들기 (${esc(worst.t)})</button>` : ''}</div>
  <div class="card"><h3>학생별 보완 유형</h3>
    <table class="actable"><thead><tr><th>이름</th><th>점수</th><th>취약 유형</th><th></th></tr></thead><tbody>
    ${A.people.map(p => `<tr><td>${esc(L[p.s.id])}</td><td>${Number.isFinite(toNum(p.r.score)) ? r1(toNum(p.r.score)) : '-'}</td><td>${p.weak.length ? p.weak.map(w => `${esc(w.t)} <small class="muted">${w.mine}%</small>`).join(', ') : '<span class="muted">없음</span>'}</td>
      <td>${p.weak.length ? `<button class="link" data-rt="${esc(p.s.id)}">맞춤 재시험</button>` : ''}</td></tr>`).join('')}
    </tbody></table>${st.length > A.got.length ? `<p class="muted small">채점 기록이 없는 학생 ${st.length - A.got.length}명은 제외했습니다.</p>` : ''}<p class="muted small">취약 유형은 정답률이 ${WEAK}% 미만인 유형 중 낮은 2개입니다.</p></div>
  <div id="acrt"></div>`;
}

// 같은 시험·학생 재시험을 다시 만들 때 몇 번째 세트인지 (저장된 AI 답이 아니라 새 문항을 받으려고 요청에 넣어요)
const sets = new Map();
// 앞 세트 문항 첫 줄(최근 10개). 다음 세트를 만들 때 AI에 보여 줘서 같은 문항이 다시 나오지 않게 해요
const seen = new Map();
// 마지막으로 누른 재시험만 그려요(먼저 누른 요청이 늦게 오면 뒤에 누른 학생 문항을 덮어써요)
let req = 0;

// "1. 문항" 줄에서 번호를 뗀 문항 첫 줄들
export const stems = qs => String(qs).split('\n').map(l => l.match(/^\s*\d+\.\s+(.+)/)?.[1]?.trim()).filter(Boolean);

export function wireType(ctx, x, st, byR, goEdit) {
  $('#actagedit')?.addEventListener('click', goEdit);
  const A = analyse(x, st, byR), texts = qtexts(x.id), L = nameLabels(st, true); // 나눠 주는 종이라 같은 이름은 연락처 없이 A·B로
  $$('[data-rt]').forEach(b => b.onclick = async () => {
    const key = x.id + ':' + b.dataset.rt, v = sets.get(key) || 0;
    const all = b.dataset.rt === 'all', p = A.people.find(q => q.s.id === b.dataset.rt);
    if (all ? !A.types.length : !p?.weak.length) return;
    const my = ++req; // 실제로 요청할 때만 번호를 올려요(아무 일 없이 끝난 클릭이 앞 요청 결과를 버리지 않게)
    const types = all ? [A.types[0].t] : p.weak.map(w => w.t);
    const wrongIdx = all ? A.types[0].qs : p.weak.flatMap(w => w.qs.filter(i => !ok(x, p.r, i)));
    const samples = wrongIdx.map(i => texts[i]).filter(Boolean).slice(0, 4);
    const host = $('#acrt');
    const j = await askAI('retest', { subject: x.subject, grade: ctx.cls.grade || '', types, samples, ...(v ? { v, avoid: seen.get(key) || [] } : {}) }, b);
    if (!j?.text || !host?.isConnected || my !== req) return; // 기다리는 동안 다른 화면으로 갔거나 다른 재시험을 눌렀으면 그리지 않아요
    // AI 답을 문제 / 정답·풀이로 나눠요. --- 줄이 없으면 "정답" 제목 줄에서 나눠요
    const body = j.text.replace(/\*\*|^#+\s*/gm, '');
    let [qs, ans = ''] = body.split(/\n\s*-{3,}\s*\n/);
    if (!ans) { const k = qs.search(/\n\s*\[?(정답|답과 풀이|정답과 풀이|해설)/); if (k > 0) { ans = qs.slice(k); qs = qs.slice(0, k); } }
    seen.set(key, [...(seen.get(key) || []), ...stems(qs)].slice(-10));
    host.innerHTML = `<div class="card acone acrt" id="acrtp"><div class="aconeh"><div><small>${esc(ctx.org.name)} · ${esc(ctx.cls.name)}</small><h2>${all ? '반 보충 문항' : `${esc(L[p.s.id])} 맞춤 재시험`}</h2><p>${esc(x.title)} · 유형: ${types.map(esc).join(', ')}</p></div>
      <div class="acrow2"><button class="btn" id="acrtnew">다른 문항으로</button><button class="btn" id="acrtprint">${icon('print')} 인쇄</button></div></div>
      ${j.check === 'unchecked' ? '<div class="acwarn acrtcheck" role="note"><b>확인 필요</b> 정답 검산을 마치지 못한 문항입니다. 나눠 주기 전에 직접 풀어 정답을 확인해 주세요.</div>' : ''}
      <div class="acrtq">${esc(qs.trim())}</div>
      <details><summary>정답과 풀이 (인쇄 시 제외)</summary><div class="acrtq">${esc(ans.trim())}</div></details>
      <p class="muted small">AI가 만든 문항입니다. 학생에게 나눠 주기 전에 선생님께서 한 번 풀어 확인해 주세요. 한국사·사회처럼 사실을 묻는 문항은 이름과 순서를 교과서와 비교해 주세요.</p></div>`;
    $('#acrtp').scrollIntoView({ behavior: 'smooth' });
    $('#acrtnew').onclick = () => { if (v >= 9) return toast('다른 문항은 10세트까지 만들 수 있습니다.'); sets.set(key, v + 1); if (b.isConnected) b.click(); };
    // 인쇄 CSS는 #app 바로 아래 .acpr만 남겨요. 문항 카드는 #acrt 안에 있어서 둘 다 표시해야 빈 종이가 안 나와요
    $('#acrtprint').onclick = () => printElementsOnly([host, $('#acrtp')], 'acprinting', 'acpr', 50);
    toast('새 문항이 생성되었습니다.');
  });
}
