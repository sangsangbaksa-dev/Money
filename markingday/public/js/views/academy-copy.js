// 같은 시험을 다른 반에도: 정답·배점·문항 유형까지 그대로 옮겨 새 시험을 만들어요. 채점 결과는 옮기지 않아요
import { ask, icon, toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import * as A from '../lib/academy.js';
import { keepTexts, qtexts } from './academy-types.js';

const why = e => (/[가-힣]/.test(e?.message || '') ? e.message : '인터넷 연결을 확인해 주세요.');
const arr = v => (Array.isArray(v) ? [...v] : []);
// 새로 만들 시험: id·만든 사람·만든 때는 빼고(새로 생겨요) 반만 바꿔요
export const copyOf = (x, orgId, classId) => ({
  org_id: x.org_id || orgId, class_id: classId, title: x.title, subject: x.subject || '', exam_date: x.exam_date,
  n: x.n, choices: x.choices, answers: arr(x.answers), points: arr(x.points), tags: arr(x.tags),
});

let seq = 0; // 늦게 온 반 목록이 다른 화면을 덮지 않게
// reopen: 시험 화면으로 돌아가기(academy-exam.js가 넘겨줘요. 서로 import하지 않으려고)
export async function copyPage(ctx, reopen) {
  const { org, cls, exam: x } = ctx, my = ++seq;
  const top = `<header class="head"><button class="iconbtn" id="acback" aria-label="뒤로">${icon('back')}</button><h1 tabindex="-1">다른 반에 복사</h1><div></div></header>
  <p class="acsub">${esc(x.title)} · ${x.n}문항</p>`;
  app.innerHTML = top + `<div class="card acload" role="status">불러오는 중…</div>`;
  $('#acback').onclick = () => { ++seq; reopen(); };
  $('#app h1')?.focus();
  let list = [];
  try { list = (await A.classes(org.id)).filter(c => c.id !== cls.id); }
  catch (e) {
    if (my !== seq) return;
    const box = $('.acload'); if (!box) return;
    box.classList.remove('acload'); box.innerHTML = `<p>반 목록을 불러오지 못했습니다. ${esc(why(e))}</p><button class="btn" id="acre">다시 시도</button>`;
    $('#acre').onclick = () => copyPage(ctx, reopen); return;
  }
  if (my !== seq || !location.hash.startsWith('#academy')) return;
  app.innerHTML = top + (list.length ? `<div class="card"><h3 id="accph">복사할 반 선택</h3>
    <p class="muted small">정답·배점·문항 유형이 같은 새 시험이 선택한 반마다 하나씩 생성됩니다. 채점 결과는 복사되지 않습니다.</p>
    <div class="aclist" role="group" aria-labelledby="accph">${list.map(c => `<label class="acsel" style="min-height:44px;cursor:pointer"><input type="checkbox" value="${esc(c.id)}" style="width:22px;height:22px;flex:none"><span>${esc(c.name)}${c.grade ? ` <small class="muted">${esc(c.grade)}</small>` : ''}</span></label>`).join('')}</div>
    <p class="muted small" id="accpmsg" role="status" tabindex="-1"></p>
    <button class="btn pri" id="accpgo">복사</button></div>`
    : `<div class="card"><p class="muted">복사할 다른 반이 없습니다. 학원 화면에서 반을 추가하면 이곳에 표시됩니다.</p></div>`);
  $('#acback').onclick = () => { ++seq; reopen(); };
  $('#app h1')?.focus();
  const go = $('#accpgo'); if (!go) return;
  const boxes = $$('#app .acsel input');
  const picked = () => boxes.filter(b => b.checked && !b.disabled);
  const label = () => { const k = picked().length; go.textContent = k ? `${k}개 반에 복사` : '복사'; };
  boxes.forEach(b => b.onchange = label);
  let busy = false; // 여러 번 눌러도 시험이 두 번 생기지 않게
  go.onclick = async () => {
    if (busy) return;
    const sel = picked(); if (!sel.length) return toast('복사할 반을 선택해 주세요.');
    busy = true; go.disabled = true; go.setAttribute('aria-busy', 'true');
    try {
      const targets = sel.map(b => list.find(c => c.id === b.value)).filter(Boolean);
      // 같은 이름·날짜 시험이 이미 있는 반은 한 번 물어봐요(두 번 복사하는 실수 막기). 못 불러오면 그냥 넘어가요
      const has = await Promise.all(targets.map(c => A.exams(c.id).then(es => es.some(e => e.title === x.title && e.exam_date === x.exam_date)).catch(() => false)));
      const dup = targets.filter((_, i) => has[i]);
      if (dup.length && !(await ask(`${dup.map(c => c.name).join(', ')}에는 같은 시험이 이미 있습니다. 하나 더 만드시겠습니까?`, '복사'))) return;
      const texts = qtexts(x.id), ok = [], bad = [];
      for (const c of targets) {
        try { const saved = await A.saveExam(copyOf(x, org.id, c.id)); keepTexts(saved?.id, texts); ok.push(c); }
        catch (e) { bad.push([c, e]); }
      }
      if (!go.isConnected) { if (ok.length) toast(`${ok.length}개 반에 복사되었습니다.`); return; }
      // 된 반은 체크를 풀고 막아요. 안 된 반만 체크된 채로 남아서 다시 누르면 그 반만 해요
      ok.forEach(c => { const b = boxes.find(t => t.value === c.id); if (b) { b.checked = false; b.disabled = true; b.nextElementSibling?.insertAdjacentHTML('beforeend', ' <small class="muted">복사 완료</small>'); } });
      const msg = $('#accpmsg');
      if (bad.length) {
        if (msg) msg.textContent = `${bad.map(([c]) => c.name).join(', ')}에는 복사하지 못했습니다. ${why(bad[0][1])}. 다시 누르면 해당 반만 복사합니다.`;
        toast(ok.length ? `${ok.length}개 반에 복사되었습니다. ${bad.length}개 반은 복사하지 못했습니다.` : '복사하지 못했습니다. ' + why(bad[0][1]));
      } else { if (msg) msg.textContent = `${ok.length}개 반에 복사되었습니다.`; toast(`${ok.length}개 반에 복사되었습니다.`); }
      msg?.focus();
    } finally { busy = false; go.removeAttribute('aria-busy'); if (go.isConnected) { go.disabled = false; label(); } }
  };
}
