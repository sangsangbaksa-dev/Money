import { store } from '../core/store.js';
import { icon, pageTitle, toast } from '../core/ui.js';
import { $, app, rich } from '../core/util.js';
import { recs, wrongItems } from '../domain/model.js';
import { MK, aiBtn, aiLeft, askAI } from '../services/ai.js';
import { followBox } from '../services/followup.js';
import { mistakesPayload, weakplanPayload } from './records.js';
import { bindPhoto, photoCardHTML } from './photo.js';
import { askCardHTML, bindAsk, runPlan } from './study.js';

export function aiHub() {
  const R = recs(), open = wrongItems().filter(w => w.status === 'open').length;
  const tile = (go, ic, b, sub) => `<button class="qa" data-go="${go}">${icon(ic)}<b>${b}</b><span>${sub}</span></button>`;
  app.innerHTML = pageTitle('실전쌤', `시험지 채점, 문제 풀이, 오답 분석, 공부 계획 · 오늘 ${aiLeft()}번 남음`) + `
  <section class="card mkhero"><img src="${MK('cheer')}" alt="실전쌤" width="120" height="120"><p>문제 사진을 올리면 풀이를 알려 드립니다. 시험 기록이 있으면 틀린 이유를 찾고 오늘 할 공부를 짭니다.</p></section>
  <section class="quick aitiles">
    ${tile('omrscan', 'spark', '시험지로 OMR 만들기', '시험지·정답을 올리면 OMR과 자동 채점')}
    ${tile('omrscan', 'exam', 'PDF 시험지로 풀기 · 인쇄', 'PDF를 올리면 화면에서 필기하며 풀고, 시험지와 OMR을 인쇄합니다')}
    ${tile('notes', 'camera', '문제 사진 해설', '오답노트에서 사진을 올리면 단계별 풀이와 비슷한 문제')}
    ${tile('records', 'stats', '성적 진단 · 시험 복기', '분석에서 약점 진단, 시험마다 실전쌤 복기 질문')}
    ${tile('cards', 'cards', '암기 카드 만들기', '적어 둔 내용을 실전쌤이 카드로 바꿔 줍니다')}
  </section>
  ${photoCardHTML()}
  <section class="two">
    <div class="card"><div class="ch"><h3>오답 원인 분석</h3>${aiBtn('aimis', '분석하기')}</div><p class="muted">${R.length ? `시험 ${R.length}번과 남은 오답 ${open}개에서 되풀이되는 실수를 찾습니다.` : '아직 시험 기록이 없습니다. 시험을 한 번 보고 나면 쓸 수 있습니다.'}</p><div class="aiout" id="misout" hidden></div></div>
    <div class="card"><div class="ch"><h3>약점 보완 전략</h3>${aiBtn('aiwp', '전략 짜기')}</div><p class="muted">과목별 점수 흐름으로 약한 곳 순위와 시험까지 날짜별 계획을 짭니다.</p><div class="aiout" id="wpout" hidden></div></div>
  </section>
  <section class="card"><div class="ch"><h3>오늘 공부 계획</h3>${aiBtn('aiplan', '실전쌤 계획')}</div><p class="muted">D-day·목표·약점을 보고 오늘 할 일을 짜서 공부 탭 할 일에 넣습니다.</p><p class="aiout" id="plannote" hidden></p></section>
  ${askCardHTML()}`;
  const need = () => { if (R.length) return true; toast('시험 기록이 아직 없습니다. 시험을 한 번 보고 나면 쓸 수 있습니다'); return false; };
  $('#aimis').onclick = async e => { if (!need()) return; const j = await askAI('mistakes', mistakesPayload(R), e.currentTarget); if (j?.text) { const o = $('#misout'); if (!o) return; o.hidden = false; o.innerHTML = rich(j.text); followBox(o, { topic: '오답 원인 분석', prev: j.text }); } };
  $('#aiwp').onclick = async e => { if (!need()) return; const j = await askAI('weakplan', weakplanPayload(R), e.currentTarget); if (j?.text) { const o = $('#wpout'); if (!o) return; o.hidden = false; o.innerHTML = rich(j.text); followBox(o, { topic: '약점 보완 전략', prev: j.text }); } };
  $('#aiplan').onclick = async e => { const n = await runPlan(e.currentTarget); if (n) toast(`오늘 할 일에 ${n}개를 넣었습니다 · 공부 탭에서 볼 수 있습니다`); };
  bindPhoto();
  bindAsk();
}
