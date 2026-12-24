// 반 편성: 고른 학생을 같은 학원의 다른 반에 복사해요. 이 반의 명단과 채점 결과는 그대로 남아요
import { toast } from '../core/ui.js';
import { $, $$, esc } from '../core/util.js';
import * as A from '../lib/academy.js';
import { moveList } from '../domain/academy-move.js';

const { why } = A;
const MAX = 300; // 한 반에 넣을 수 있는 학생 수
const pick = (attr, body) => `<label class="acsel" style="min-height:44px;cursor:pointer"><input type="checkbox" ${attr} style="width:22px;height:22px;flex:none"><span>${body}</span></label>`;

export const moveHtml = st => !st.length ? '' : `<details class="card" id="acmv"><summary><b>다른 반에 명단 복사</b> <small class="muted">새 학기 반 편성 시</small></summary>
  <p class="muted small">선택한 학생을 다른 반에 새로 등록합니다. 이 반의 명단과 채점 결과는 그대로 유지됩니다.</p>
  ${pick('id="acmvall"', '<b>모두 선택</b>')}
  <div class="aclist" role="group" aria-label="복사할 학생">${st.map(s => pick(`data-mv="${esc(s.id)}"`, esc(s.name) + (s.grade ? ` <small class="muted">${esc(s.grade)}</small>` : ''))).join('')}</div>
  <div id="acmvto" aria-live="polite"><p class="muted small">반 목록을 불러오는 중…</p></div>
  <p class="muted small" id="acmvmsg" role="status" tabindex="-1"></p>
  <button class="btn pri" id="acmvgo" disabled>복사</button></details>`;

// ctx: { org, cls, st } (지금 학원·반·명단)
export function wireMove({ org, cls, st }) {
  const box = $('#acmv'); if (!box) return;
  const all = $('#acmvall'), go = $('#acmvgo'), msg = $('#acmvmsg'), boxes = $$('#acmv [data-mv]');
  let list = null, busy = false;
  const picked = () => boxes.filter(b => b.checked).map(b => st.find(s => s.id === b.dataset.mv)).filter(Boolean);
  const label = () => {
    const k = picked().length;
    go.textContent = k ? `${k}명 복사` : '복사';
    all.checked = k > 0 && k === boxes.length;
  };
  all.onchange = () => { boxes.forEach(b => { b.checked = all.checked; }); label(); };
  boxes.forEach(b => { b.onchange = label; });

  const load = async () => {
    const to = $('#acmvto'); to.innerHTML = `<p class="muted small">반 목록을 불러오는 중…</p>`;
    try { list = (await A.classes(org.id)).filter(c => c.id !== cls.id); }
    catch (e) {
      list = null;
      if (!to.isConnected) return;
      to.innerHTML = `<p class="muted small">반 목록을 불러오지 못했습니다. ${esc(why(e))}</p><button type="button" class="btn" id="acmvre">다시 시도</button>`;
      $('#acmvre').onclick = load; return;
    }
    if (!to.isConnected) return;
    if (!list.length) { to.innerHTML = `<p class="muted">복사할 다른 반이 없습니다. 학원 화면에서 반을 추가하면 이곳에 표시됩니다.</p>`; go.hidden = true; return; }
    to.innerHTML = `<label class="acsel"><span>등록할 반</span><select id="acmvsel"><option value="">반 선택</option>${list.map(c => `<option value="${esc(c.id)}">${esc(c.name)}${c.grade ? ` (${esc(c.grade)})` : ''}</option>`).join('')}</select></label>`;
    go.disabled = false;
  };
  // 반 목록은 처음 펼쳤을 때 한 번만 불러와요
  let asked = false;
  box.ontoggle = () => { if (box.open && !asked) { asked = true; load(); } };

  go.onclick = async () => {
    if (busy) return; // 두 번 눌러도 학생이 두 번 들어가지 않게
    const sel = picked(), c = list?.find(x => x.id === $('#acmvsel')?.value);
    if (!sel.length) return toast('복사할 학생을 선택해 주세요.');
    if (!c) return toast('등록할 반을 선택해 주세요.');
    busy = true; go.disabled = true; go.setAttribute('aria-busy', 'true'); msg.textContent = '';
    try {
      const now = (await A.roster(c.id)) || [];
      const { list: add, skipped } = moveList(sel, now);
      if (!add.length) { msg.textContent = `선택한 학생이 모두 ${c.name}에 이미 있습니다.`; return; }
      if (now.length + add.length > MAX) { msg.textContent = `${c.name}에는 ${Math.max(0, MAX - now.length)}명까지 더 등록할 수 있습니다. 학생 수를 줄여서 다시 시도해 주세요.`; return; }
      const r = await A.addStudents(org.id, c.id, add);
      const sent = new Set(sel.map(x => x.id)); // 기다리는 동안 새로 고른 칸은 그대로 둬요
      boxes.forEach(b => { if (sent.has(b.dataset.mv)) b.checked = false; }); label();
      // 이름만 같은 다른 학생이 빠졌을 수 있어서 누구인지 적어 줘요
      const put = add.map(a => a.name), out = sel.map(s => String(s.name).trim()).filter(m => { const i = put.indexOf(m); if (i >= 0) put.splice(i, 1); return i < 0; });
      const skipTxt = skipped ? ` 이름이 겹치는 ${skipped}명(${out.slice(0, 5).join(', ')}${out.length > 5 ? ' 등' : ''})은 제외했습니다. 다른 학생이면 그 반의 명단에서 직접 등록해 주세요.` : '';
      msg.textContent = `${c.name}에 ${r.added}명을 등록했습니다.${skipTxt} 이 반의 명단과 채점 결과는 그대로 유지됩니다. 학생 계정 연결은 새 반에서 다시 진행해야 합니다.`;
      toast(`${c.name}에 ${r.added}명이 등록되었습니다.`);
    } catch (e) {
      msg.textContent = `복사하지 못했습니다. ${why(e)}`;
    } finally {
      busy = false; go.removeAttribute('aria-busy');
      if (go.isConnected) { go.disabled = false; if (msg.textContent) msg.focus(); }
    }
  };
}
