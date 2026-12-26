// 채점 칸 도우미: 엑셀에서 답 붙여 넣기(저장은 선생님이 "모두 저장"으로), 저장하기 전 답 지키기
import { store } from '../core/store.js';
import { $, $$, esc } from '../core/util.js';
import { toast } from '../core/ui.js';
import { parsePasted, planFill, pasteSummary } from '../domain/academy-paste.js';

// ───── 저장하기 전 답 지키기 ─────
// 휴대폰 뒤로 가기나 카메라 앱에 밀려 화면이 닫혀도 적던 답이 남게 이 기기에 적어 둬요.
// 키 이름이 Draft로 끝나면 계정에 올리지 않고 로그아웃하면 지워져요. 학생 이름 대신 학생 번호와 답만 넣어요.
// { 시험id: { t: 적은 때, rows: { 학생id: [적은 글, 그때 저장돼 있던 글] }, scan: [사진으로 읽은 답안지] } }
const KEY = 'acGradeDraft', KEEP = 5; // 최근 시험 5개까지
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const drafts = () => { const d = store.get(KEY, null); return isObj(d) ? d : {}; };
export function draftOf(id) {
  const d = drafts()[id];
  return { rows: isObj(d?.rows) ? d.rows : {}, scan: Array.isArray(d?.scan) ? d.scan.filter(isObj) : [] };
}
export function keepDraft(id, patch) {
  const was = drafts(), d = { ...draftOf(id), ...patch }, some = Object.keys(d.rows).length + d.scan.length;
  if (!id || (!some && !was[id])) return;
  const rest = Object.entries(was).filter(([k, v]) => k !== id && isObj(v)).sort((a, b) => (+b[1].t || 0) - (+a[1].t || 0)).slice(0, KEEP - 1);
  store.set(KEY, Object.fromEntries(some ? [[id, { ...d, t: Date.now() }], ...rest] : rest));
}
// 저장하지 않은 답이 있는 학생 수(시험 목록에 보여 줘요)
export const draftCount = id => { const d = draftOf(id); return new Set([...Object.keys(d.rows), ...d.scan.map((t, i) => t.sid || `?${i}`)]).size; };
// 다시 연 채점 화면에 되살릴 답(back). 그사이 저장된 답이 바뀐 학생(late)은 다른 기기에서 먼저 저장한 것이라 저장된 쪽을 따라요
// now: { 학생id: 지금 저장돼 있는 글 }
export function pickDraft(rows, now) {
  const back = {}, late = [];
  for (const [sid, v] of Object.entries(rows || {})) {
    if (!Object.hasOwn(now, sid) || !Array.isArray(v) || typeof v[0] !== 'string' || v[0].trim() === now[sid].trim()) continue;
    if (String(v[1] ?? '').trim() === now[sid].trim()) back[sid] = v[0]; else late.push(sid);
  }
  return { back, late };
}
// 채점 화면을 열 때 되살린 답을 칸에 넣고 알려요. rows: 채점 줄, live: 점수 다시 계산, keep: 지금 칸대로 다시 적어 두기
export function restoreRows(id, rows, live, keep) {
  const inp = r => $('input', r), box = $('#acdraft');
  const was = draftOf(id).rows, { back, late } = pickDraft(was, Object.fromEntries(rows.map(r => [r.dataset.sid, inp(r).defaultValue]))), mine = rows.filter(r => Object.hasOwn(back, r.dataset.sid));
  // 되살릴 것이 없으면 적어 둔 것도 지워요. 명단에서 지운 학생이나 이미 저장된 답이 남으면 시험 목록에 '저장하지 않은 답'이 계속 떠요
  if (!mine.length && !late.length) { if (Object.keys(was).length) keep(); return; }
  for (const r of mine) { inp(r).value = back[r.dataset.sid]; live(r); }
  keep(); if (!box) return;
  box.innerHTML = [mine.length ? `저장하지 않은 답 ${mine.length}개를 다시 불러왔습니다. 확인한 뒤 저장해 주세요. <button type="button" class="link" id="acdraftx">불러온 답 지우기</button>` : '',
    late.length ? `그사이 저장된 답이 바뀐 학생 ${late.length}명은 저장된 답으로 표시합니다.` : ''].filter(Boolean).join(' ');
  box.hidden = false;
  $('#acdraftx')?.addEventListener('click', () => { for (const r of mine) { inp(r).value = inp(r).defaultValue; live(r); } keep(); box.hidden = true; });
}

export const pasteHtml = x => `<details class="acpaste"><summary>엑셀에서 답 붙여 넣기</summary>
  <p class="muted small" id="acpastehelp">엑셀에서 이름과 답 칸을 함께 선택해 복사한 뒤 붙여 넣으세요. 한 줄에 한 학생이며, 이름 다음에 답을 한 칸에 이어서(13245) 입력하거나 문항마다 한 칸씩 입력할 수 있습니다. 마킹하지 않은 문항은 빈칸, 0 또는 -로 입력하세요.</p>
  <textarea id="acpastetx" rows="5" placeholder="김민준&#9;13245…&#10;이서연&#9;1&#9;3&#9;2…" aria-label="붙여 넣을 답 (${esc(String(x.n))}문항)" aria-describedby="acpastehelp"></textarea>
  <p class="muted small" id="acpastepv" role="status" aria-live="polite" tabindex="-1"></p>
  <button type="button" class="btn" id="acpastego" disabled>칸에 채우기</button></details>`;

// rows: 채점 줄(.acgr, data-sid). 채운 줄은 기존 oninput이 점수를 바로 다시 계산해요
export function wirePaste(x, st) {
  const tx = $('#acpastetx'), pv = $('#acpastepv'), go = $('#acpastego');
  if (!tx) return;
  const cur = () => Object.fromEntries($$('.acgr').map(r => [r.dataset.sid, $('input', r).value]));
  const read = () => { const p = parsePasted(tx.value, st, x.n, x.choices); return { p, plan: planFill(p, cur(), x.n, x.choices) }; };
  const show = () => {
    if (!tx.value.trim()) { pv.textContent = ''; go.disabled = true; return; }
    const { p, plan } = read(); pv.textContent = pasteSummary(p, plan); go.disabled = !plan.fill.length;
  };
  tx.oninput = show;
  go.onclick = () => {
    const { plan } = read(); // 미리보기 뒤에 칸을 고쳤을 수 있어서 누를 때 다시 견줘요
    const rows = new Map($$('.acgr').map(r => [r.dataset.sid, r])); // 학생이 많아도 줄마다 화면 전체를 다시 찾지 않게
    for (const f of plan.fill) {
      const row = rows.get(f.sid), inp = row && $('input', row);
      if (!inp) continue;
      inp.value = f.value; inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
    show(); if (pv.textContent) pv.focus();
    toast(plan.fill.length ? `${plan.fill.length}명 칸에 입력했습니다. 내용을 확인한 뒤 "입력한 것 모두 저장"을 눌러 주세요.` : '입력할 학생이 없습니다.');
  };
}
