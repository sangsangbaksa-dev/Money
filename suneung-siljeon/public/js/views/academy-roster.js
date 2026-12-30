// 학원용 학생 명단 탭 도우미: 표(검색·고치기·빼기)와 붙여넣기 이름 겹침 확인. 화면은 academy.js
import { ask, askDiscard, toast } from '../core/ui.js';
import { $, $$, esc } from '../core/util.js';
import * as A from '../lib/academy.js';
import { mapLimit } from '../core/pool.js';
import { nameLabels, tidyTel } from '../domain/academy.js';

const SEARCH_FROM = 10; // 학생이 이보다 많으면 이름 찾기 칸을 보여요
const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();

const row = (s, label) => `<tr data-sid="${esc(s.id)}" data-name="${esc(norm(s.name))}"><td>${esc(label)}</td><td>${esc(s.grade)}</td><td>${esc(s.parent_contact)}</td>
  <td class="nowrap"><button class="link" data-ed="${esc(s.id)}" aria-label="${esc(label)} 수정">수정</button> <button class="link danger" data-del="${esc(s.id)}" aria-label="${esc(label)} 삭제">삭제</button></td></tr>`;

// 같은 이름 학생은 채점 칸·답안지와 같은 구분 글을 붙여 누가 누구인지 여기서 확인해요
export const rosterTable = (st, L = nameLabels(st)) => !st.length ? `<p class="muted">아직 학생이 없습니다.</p>` : `
  ${st.length > SEARCH_FROM ? `<input id="acq" type="search" maxlength="30" placeholder="이름으로 찾기" aria-label="학생 이름으로 찾기"><p class="muted small" id="acqn" role="status" aria-live="polite"></p>` : ''}
  <table class="actable"><thead><tr><th>이름</th><th>학년</th><th>학부모 연락처</th><th></th></tr></thead><tbody>${st.map(s => row(s, L[s.id])).join('')}</tbody></table>`;

// 붙여 넣은 명단에서 이미 반에 있는 이름과, 붙여 넣은 것끼리 겹치는 이름
export function dupNames(st, list) {
  // 띄어쓰기만 다른 이름("김 민준"·"김민준")도 같은 이름으로 보고, 목록에는 한 번만 적어요
  const have = new Set(st.map(s => norm(s.name))), seen = new Set(), told = new Set(), inClass = [], inPaste = [];
  for (const { name } of list) {
    const k = norm(name);
    if (have.has(k)) { if (!told.has(k)) { told.add(k); inClass.push(name); } }
    else if (seen.has(k)) { if (!told.has(k)) { told.add(k); inPaste.push(name); } }
    seen.add(k);
  }
  return { inClass, inPaste, any: inClass.length + inPaste.length > 0 };
}

export function dupText(d) {
  const cut = a => a.slice(0, 8).join(', ') + (a.length > 8 ? ` 외 ${a.length - 8}명` : '');
  return [d.inClass.length ? `이미 반에 있는 이름: ${cut(d.inClass)}` : '', d.inPaste.length ? `붙여 넣은 명단 안에서 겹치는 이름: ${cut(d.inPaste)}` : ''].filter(Boolean).join(' / ');
}

// 새 학생이 들어와 명단 전체를 다시 붙여 넣었을 때: 반에 없는 학생(fresh)과, 이미 있는 학생 가운데 학부모 연락처가 비어 있어 채울 수 있는 학생(fill)
// 이름이 같은 학생이 반이나 붙여 넣은 명단에 둘이면 누구인지 알 수 없어 채우지 않아요. 적혀 있는 연락처는 바꾸지 않아요
export function rosterPlan(st, list) {
  const by = (a, k) => a.filter(s => norm(s.name) === k), fresh = list.filter(s => !by(st, norm(s.name)).length), fill = [];
  for (const s of list) {
    const k = norm(s.name), me = by(st, k);
    if (me.length !== 1 || by(list, k).length !== 1 || !s.contact || String(me[0].parent_contact || '').trim()) continue;
    if (norm(s.grade) && norm(me[0].grade) && norm(s.grade) !== norm(me[0].grade)) continue;
    fill.push({ id: me[0].id, name: me[0].name, parent_contact: s.contact });
  }
  return { fresh, fill, some: fresh.length < list.length };
}
// 빈 연락처 채우기. 한 명이 실패해도 나머지는 계속해요 → { done, left }
export async function fillTel(fill, current) {
  const r = await mapLimit(fill, 4, f => A.editStudent(f.id, { parent_contact: f.parent_contact }, { current, blankOnly: true }).then(() => true, () => false));
  return { done: r.filter(Boolean).length, left: r.filter(v => !v).length };
}

// 넣기 전에 겹치는 이름이 있으면 물어봐요. 그래도 넣을지 true/false
export const confirmDups = async (st, list) => {
  const d = dupNames(st, list);
  return !d.any || ask(`${dupText(d)}. 같은 이름이 중복되면 답안지와 성적표에서 구분하기 어려울 수 있습니다. 그래도 등록하시겠습니까?`, '그래도 등록');
};

// 표에 검색·고치기·빼기를 연결해요. reload: 명단을 다시 그리는 함수, fail: 저장 실패 안내
export function wireRoster(st, { reload, fail, current }) {
  const q = $('#acq');
  if (q) q.oninput = () => {
    const k = norm(q.value); let n = 0;
    $$('.actable tbody tr[data-sid]').forEach(tr => { const on = !k || tr.dataset.name.includes(k); tr.hidden = !on; if (on) n++; });
    $('#acqn').textContent = k ? (n ? `${st.length}명 중 ${n}명` : '일치하는 이름이 없습니다') : '';
  };
  $$('[data-del]').forEach(b => b.onclick = async () => {
    const s = st.find(x => x.id === b.dataset.del);
    if (await ask(`${s ? nameLabels(st)[s.id] + ' 학생을' : '이 학생을'} 명단에서 삭제하시겠습니까? 이 학생의 채점 결과도 함께 삭제되며 되돌릴 수 없습니다.`, '삭제')) {
      b.disabled = true; // 지우는 중에 또 누르면 두 번째는 "이미 바뀌었어요" 오류가 나요
      try { await A.delStudent(b.dataset.del); toast('명단에서 삭제되었습니다.'); reload(); } catch (e) { b.disabled = false; fail(e); }
    }
  });
  $$('[data-ed]').forEach(b => b.onclick = () => editRow(st.find(x => x.id === b.dataset.ed), b.closest('tr'), { reload, fail, st, current }));
}

function editRow(s, tr, { reload, fail, st, current = () => true }) {
  if (!s || !tr) return;
  tr.innerHTML = `<td colspan="4"><p class="small muted">이 학생의 성적은 그대로 유지됩니다. 새 학생은 아래 ‘명단 등록’에서 추가하세요.</p><form class="acform row" data-edf="${esc(s.id)}">
    <input name="n" maxlength="30" required value="${esc(s.name)}" aria-label="이름" placeholder="이름">
    <input name="g" maxlength="20" class="short" value="${esc(s.grade)}" aria-label="학년" placeholder="학년">
    <input name="p" maxlength="60" value="${esc(s.parent_contact)}" aria-label="학부모 연락처" placeholder="학부모 연락처">
    <button class="btn pri">저장</button><button type="button" class="btn" data-cx>취소</button></form></td>`;
  const f = $('form', tr);
  f.elements.n.focus();
  // 다시 그린 표에서 이 학생의 수정 버튼으로 포커스를 돌려줘요(키보드로 쓰다 화면 맨 위로 튀지 않게)
  const back = () => Promise.resolve(reload()).then(() => {
    const a = globalThis.document?.activeElement;
    if (a && a !== document.body) return; // 그사이 다른 곳을 눌렀으면 그대로 둬요
    $$('[data-ed]').find(x => x.dataset.ed === s.id)?.focus();
  }, () => {});
  const active = () => f.isConnected && current();
  $('[data-cx]', f).onclick = () => { if (!busy) back(); };
  let busy = false; // 묻는 창이 떠 있는 동안 Enter를 또 누르면 두 번 저장돼요
  f.onkeydown = e => { if (e.key === 'Escape' && !busy) { e.preventDefault(); back(); } }; // Esc는 취소와 같아요
  f.onsubmit = async e => {
    e.preventDefault(); if (busy) return;
    const patch = { name: f.elements.n.value.trim().replace(/\s+/g, ' ').slice(0, 30), grade: f.elements.g.value.trim().slice(0, 20), parent_contact: tidyTel(f.elements.p.value).slice(0, 60) };
    if (!patch.name) return toast('이름을 입력해 주세요.');
    if (patch.name === s.name && patch.grade === (s.grade || '') && patch.parent_contact === (s.parent_contact || '')) return back();
    busy = true;
    for (const el of f.elements) el.disabled = true;
    try {
      const rename = norm(patch.name) !== norm(s.name);
      if (rename || (patch.grade !== s.grade && patch.parent_contact !== s.parent_contact)) {
        const duplicate = rename && st.some(x => x.id !== s.id && norm(x.name) === norm(patch.name));
        const who = rename ? `‘${s.name}’에서 ‘${patch.name}’으로 이름을 고치면` : '학년과 연락처를 함께 바꿔도';
        const message = `${duplicate ? '같은 이름의 학생이 이미 있습니다. ' : ''}${who} 이전 시험 답안과 성적이 그대로 연결됩니다. 새 학생은 취소 후 ‘명단 등록’에서 추가하세요.`;
        if (!await askDiscard(message, '같은 학생입니다')) return;
      }
      if (!active()) return;
      const changes = Object.fromEntries(Object.entries(patch).filter(([k, v]) => v !== s[k]));
      await A.editStudent(s.id, changes, { before: s, current: active });
      if (active()) { toast('학생 정보가 수정되었습니다.'); await back(); }
    } catch (er) { if (active()) fail(er); } finally {
      busy = false;
      if (f.isConnected) for (const el of f.elements) el.disabled = false;
    }
  };
}
