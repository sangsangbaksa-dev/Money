// 채점 탭: 학생마다 답을 한 줄로 적어 저장하기. 답을 모두 적은 줄은 칸을 떠날 때 저장하고, 줄마다 저장 상태를 보여 줘요
import { ask, toast } from '../core/ui.js';
import { $, $$, esc } from '../core/util.js';
import * as A from '../lib/academy.js';
import { ansStr, nameLabels, parseAns, r1 } from '../domain/academy.js';
import { draftOf, keepDraft, pasteHtml, restoreRows, wirePaste } from './academy-paste.js';

const fail = e => toast('저장하지 못했습니다. ' + A.why(e), 'acfail'); // 여러 줄이 한꺼번에 실패해도 알림은 하나만
const SAVED = '<em class="ok">저장됨</em>';
const scoreOf = r => `${r1(r.score)}<small>/${r1(r.max)}</small>`;
// 지금 저장 중인 줄이 끝나길 기다려요(최대 1.5초). 답을 적자마자 다른 화면을 누른 경우에 써요
let pending = () => [];
export const pendingSaves = () => { const p = pending(); return p.length ? Promise.race([Promise.allSettled(p), new Promise(ok => setTimeout(ok, 1500))]) : null; };

export function gradeHtml(x, st, byR) {
  if (!st.length) return `<div class="card"><p class="muted">학생 명단이 비어 있습니다. 반의 학생 명단을 먼저 등록해 주세요.</p></div>`;
  if (!(x.answers || []).some(v => +v)) return `<div class="card"><p class="muted">정답이 아직 없습니다. "시험 수정"에서 정답을 입력해 주세요.</p></div>`;
  const done = st.filter(s => byR[s.id]).length, L = nameLabels(st);
  return `<div class="card"><div class="dash-title"><h2>답 입력 <small id="acdone">${done}/${st.length}명 채점</small></h2></div>
    <p class="muted">학생이 마킹한 답을 숫자로 이어서 입력합니다. 마킹하지 않은 문항은 0 또는 -로 입력하세요. ${x.n}문항을 모두 입력한 줄은 다른 칸으로 옮기면 저장되고, 덜 입력한 줄은 저장하지 않고 남겨 둡니다. 키보드에서는 Enter로 저장하고 위아래 방향키로 줄을 옮깁니다.</p>
    <p class="acnote2" id="acdraft" role="status" hidden></p>
    <div class="acgrade">${st.map((s, i) => { const r = byR[s.id]; return `<div class="acgr" data-sid="${esc(s.id)}"><b>${esc(L[s.id])}</b>
      <input data-i="${i}" inputmode="numeric" enterkeyhint="next" autocomplete="off" value="${r ? esc(ansStr((r.answers || []).slice(0, x.n))) : ''}" placeholder="${x.n}문항" aria-label="${esc(L[s.id])} 답">
      <span class="acsc">${r ? `${scoreOf(r)} ${SAVED}` : ''}</span></div>`; }).join('')}</div>
    ${pasteHtml(x)}
    <button class="btn pri" id="acsaveall">입력한 것 모두 저장</button></div>`;
}
// next: 모두 저장한 뒤 할 일(성적표 열기). io: 저장·삭제(테스트에서 바꿔 넣어요)
export function wireGrade(x, st, byR, next, io = A) {
  const rows = $$('.acgr'), nameOf = r => $('b', r).textContent, skip = m => Object.assign(new Error(m), { skip: true });
  const busy = new Map(), sent = new Map(), lost = new Set(); // 저장 중인 줄 · 그때 보낸 글 · 저장에 실패한 줄
  pending = () => [...busy.values()];
  const dirty = row => { const i = $('input', row); return i.value.trim() !== i.defaultValue.trim(); };
  // 답 없이 점수만 남은 옛 기록은 칸이 처음부터 비어 있어요. 선생님이 답을 지운 것이 아니니 지우지 않고 그대로 둬요
  const wiped = row => !$('input', row).value.trim() && dirty(row);
  // 줄 끝 칸: 점수, 모자라거나 넘친 답 수, 저장 상태
  const live = row => {
    const all = parseAns($('input', row).value, 999, x.choices), a = all.slice(0, x.n), g = A.grade(x, a), over = all.length - x.n;
    const note = over > 0 ? `${over}개 더 입력` : a.length < x.n ? `${a.length}/${x.n}` : '';
    const state = busy.has(row) ? '<em class="wait">저장 중</em>' : lost.has(row) ? '<em>저장 실패</em><button type="button" class="link" data-re>다시 저장</button>'
      : dirty(row) ? '<em class="wait">저장 전</em>' : byR[row.dataset.sid] ? SAVED : '';
    const was = !a.length && !dirty(row) && byR[row.dataset.sid]; // 칸은 비었지만 점수가 남아 있는 학생
    $('.acsc', row).innerHTML = `${a.length ? `${g.score}<small>/${g.max}</small>${note ? ` <em>${note}</em>` : ''}` : was ? scoreOf(was) : ''} ${state}`.trim();
    const re = $('[data-re]', row); if (re) re.onclick = () => save(row).catch(fail); // 실패한 줄만 다시
  };
  // 같은 줄 저장은 차례로: Enter 저장이 끝나기 전에 "모두 저장"을 눌러도 그 저장을 기다렸다가 확인해요
  // whole: 다 적은 줄만(자동 저장). 앞 저장을 기다리는 사이에 고치다 만 답이 되었으면 빈칸으로 저장하지 않아요
  const full = row => parseAns($('input', row).value, 999, x.choices).length === x.n;
  const save = (row, whole = false) => {
    lost.delete(row); sent.set(row, $('input', row).value.trim());
    const p = (busy.get(row) || Promise.resolve()).catch(() => {}).then(() => (whole && !full(row) ? null : saveRow(row))).then(() => settle(row));
    busy.set(row, p); live(row);
    p.catch(e => { if (!e?.skip) lost.add(row); }).finally(() => { if (busy.get(row) === p) busy.delete(row); live(row); });
    return p;
  };
  // 칸을 떠날 때: 문항 수만큼 딱 맞게 적은 줄만 저장해요. 덜 적었거나 넘친 줄, 지운 줄, 이미 그 답을 보내는 중인 줄은 그대로 둬요
  const auto = row => {
    if (!row.isConnected || !dirty(row) || !full(row) || (busy.has(row) && sent.get(row) === $('input', row).value.trim())) return;
    save(row, true).catch(fail);
  };
  // 저장하지 않은 답은 이 기기에 적어 둬요. 저장했거나 원래대로 돌린 줄은 빼요
  const keep = () => keepDraft(x.id, { rows: Object.fromEntries(rows.filter(dirty).map(r => [r.dataset.sid, $('input', r)]).map(([sid, i]) => [sid, [i.value, i.defaultValue]])) });
  const count = () => { const c = $('#acdone'); if (c) c.textContent = `${st.filter(s => byR[s.id]).length}/${st.length}명 채점`; };
  // 저장된 줄은 적어 둔 답에서 빼요. 그사이 화면을 떠났으면 이 학생 것만 빼요(버리기로 한 다른 답이 되살아나지 않게)
  const settle = row => { if (row.isConnected) return keep(); const d = { ...draftOf(x.id).rows }; delete d[row.dataset.sid]; keepDraft(x.id, { rows: d }); };
  let bulk = false; // "모두 저장"으로 저장하는 중
  const undo = async (row, s, old) => {
    try { byR[s.id] = await io.saveResult({ org_id: x.org_id, exam_id: x.id, roster_id: s.id, answers: old.answers || [], ...A.grade(x, old.answers) }); } catch (e) { return fail(e); }
    const i = $('input', row); i.defaultValue = ansStr((old.answers || []).slice(0, x.n)); if (!i.value.trim()) i.value = i.defaultValue; live(row); keep(); count();
  };
  const saveRow = async row => {
    const inp = $('input', row), v = inp.value.trim(), s = st.find(t => t.id === row.dataset.sid), old = byR[s.id];
    if (!v) {
      if (old && !wiped(row)) return;
      if (old) { await io.delResult(old.id); delete byR[s.id]; count(); if (!bulk) toast(`${nameOf(row)} 채점 결과를 지웠습니다.`, 'acdel', () => undo(row, s, old)); }
      inp.defaultValue = ''; return;
    }
    const all = parseAns(v, 999, x.choices), a = all.slice(0, x.n);
    // 한글 자판 등으로 숫자가 하나도 안 들어갔으면 0점으로 저장하지 않아요
    if (!a.length) throw skip(`${nameOf(row)} 답에 숫자가 없습니다. 숫자로 입력해 주세요.`);
    // 한 문항을 더 쳤으면 그 뒤가 모두 밀려 틀린 점수가 돼요. 잘라서 저장하지 않아요
    if (all.length > x.n) throw skip(`${nameOf(row)} 답이 문항 수보다 ${all.length - x.n}개 많습니다. 더 입력한 답을 지워 주세요.`);
    while (a.length < x.n) a.push(0);
    const kept = old?.answers || [];
    if (old && ansStr(kept.slice(0, x.n)) === ansStr(a)) { inp.defaultValue = v; return; }
    // 문항 수를 줄이기 전에 적어 둔 뒤쪽 답은 그대로 보관해요
    byR[s.id] = await io.saveResult({ org_id: x.org_id, exam_id: x.id, roster_id: s.id, answers: [...a, ...kept.slice(x.n)], ...A.grade(x, a) });
    count(); inp.defaultValue = v;
    if (inp.value.trim() === v) row.classList.add('saved'); // 저장하는 사이에 고쳤으면 저장됨 표시는 안 해요
  };
  const go = j => rows[j] && $('input', rows[j]).focus();
  rows.forEach((row, i) => {
    const inp = $('input', row); inp.oninput = () => { row.classList.remove('saved'); lost.delete(row); live(row); keep(); };
    inp.onblur = () => auto(row); // 휴대폰 숫자판에는 Enter가 없어요
    inp.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); return go(i + (e.key === 'ArrowDown' ? 1 : -1)); }
      if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault();
      // 커서부터 옮기고 저장은 뒤에서 해요. 늦게 끝난 저장이 커서를 다시 옮기지 않게
      const done = save(row); go(i + 1); done.catch(fail);
    };
  });
  restoreRows(x.id, rows, live, keep);
  wirePaste(x, st);
  $('#acsaveall')?.addEventListener('click', async e => {
    const gone = rows.filter(r => wiped(r) && byR[r.dataset.sid]).map(nameOf);
    if (gone.length && !await ask(`답을 지운 학생 ${gone.length}명(${gone.slice(0, 5).join(', ')}${gone.length > 5 ? ' 등' : ''})의 채점 결과가 삭제됩니다. 저장하시겠습니까?`, '저장')) return;
    const btn = e.target; btn.disabled = true; const bad = [], lose = []; let why = ''; // 숫자가 없거나 답이 넘치는 줄은 건너뛰고 나머지 학생은 계속 저장해요
    // 문항 수보다 적게 적은 답은 빈칸으로 채점돼요. 한 문항을 빠뜨린 실수일 수 있어 저장한 뒤 누구인지 알려요
    const few = rows.map(r => [nameOf(r), parseAns($('input', r).value, 999, x.choices).length]).filter(([, k]) => k && k < x.n).map(([m, k]) => `${m}(${k}/${x.n})`);
    try {
      bulk = true; for (const r of rows) { try { await save(r); } catch (er) { if (er?.skip) bad.push(nameOf(r)); else if (A.offline(er)) throw er; else { lose.push(nameOf(r)); why = A.why(er); } } }
      // 그사이 명단에서 지운 학생처럼 한 명만 안 되는 경우: 나머지는 모두 저장하고 누구인지 알려요
      if (lose.length) { toast(`나머지는 저장했습니다. 저장하지 못한 학생: ${lose.slice(0, 3).join(', ')}${lose.length > 3 ? ` 외 ${lose.length - 3}명` : ''}. ${why}`); btn.disabled = false; return; }
      // 저장하는 동안 고친 칸이 남았으면 화면을 넘기지 않아요
      const left = rows.filter(r => dirty(r) && !bad.includes(nameOf(r))).length;
      if (left) { toast(`저장하는 동안 고친 답이 ${left}개 있습니다. "입력한 것 모두 저장"을 다시 눌러 주세요.`); btn.disabled = false; return; }
      if (bad.length) { toast(`나머지는 저장했습니다. ${bad.join(', ')} 답은 숫자가 없거나 문항 수보다 많아 제외했습니다.`); btn.disabled = false; return; }
      toast('모두 저장되었습니다.' + (few.length ? ` 답이 문항 수보다 적은 학생: ${few.slice(0, 3).join(', ')}${few.length > 3 ? ` 외 ${few.length - 3}명` : ''}. 남은 문항은 빈칸으로 채점했습니다.` : '')); if (btn.isConnected) next();
    } catch (er) { fail(er); btn.disabled = false; } finally { bulk = false; }
  });
}
