import { store } from '../core/store.js';
import { icon, pageTitle, toast } from '../core/ui.js';
import { $, app, rich } from '../core/util.js';
import { statRecs, wrongItems } from '../domain/model.js';
import { aiBtn, aiLeft, askAI } from '../services/ai.js';
import { followBox } from '../services/followup.js';
import { mistakesPayload, weakplanPayload } from './records.js';
import { bindPhoto, photoCardHTML } from './photo.js';
import { askCardHTML, bindAsk, runPlan } from './study.js';

export function aiHub() {
  const R = statRecs(), open = wrongItems().filter(w => w.status === 'open').length;
  const link = (go, ic, b, sub) => `<button class="qa" data-go="${go}">${icon(ic)}<b>${b}</b><span>${sub}</span></button>`;
  const act = (title, btn, desc, out) => `<div class="aiact"><div class="ch"><h3>${title}</h3>${btn}</div><p class="muted">${desc}</p>${out}</div>`;
  app.innerHTML = pageTitle('실전쌤', `<span role="status">오늘 <span data-ai-left>${aiLeft()}</span>번 남음</span>`) + `
  <div class="aipair">${photoCardHTML()}${askCardHTML()}</div>
  <section class="card aiacts">
    ${act('오답 원인 분석', aiBtn('aimis', '분석하기'), R.length ? `시험 ${R.length}번과 남은 오답 ${open}개에서 되풀이되는 실수를 찾습니다.` : '시험을 한 번 보면 쓸 수 있습니다.', '<div class="aiout" id="misout" hidden></div>')}
    ${act('다음 시험 전략', aiBtn('aiwp', '전략 짜기'), '약한 곳의 순서와 시험까지 날짜별 계획을 만듭니다.', '<div class="aiout" id="wpout" hidden></div>')}
    ${act('오늘 공부 계획', aiBtn('aiplan', '계획 짜기'), 'D-day, 목표, 약점을 보고 짠 할 일을 공부 탭에 넣습니다.', '<p class="aiout" id="plannote" hidden></p>')}
  </section>
  <section class="quick aitiles">
    ${link('omrscan', 'exam', '시험지로 OMR 만들기', '시험지와 정답을 올려 풀고 자동 채점')}
    ${link('cards', 'cards', '암기 카드 만들기', '적어 둔 내용을 카드로 바꾸기')}
  </section>`;
  const need = () => { if (R.length) return true; toast('시험 기록이 아직 없습니다. 시험을 한 번 보고 나면 쓸 수 있습니다'); return false; };
  $('#aimis').onclick = async e => { if (!need()) return; const j = await askAI('mistakes', mistakesPayload(R), e.currentTarget); if (j?.text) { const o = $('#misout'); if (!o) return; o.hidden = false; o.innerHTML = rich(j.text); followBox(o, { topic: '오답 원인 분석', prev: j.text }); } };
  $('#aiwp').onclick = async e => { if (!need()) return; const j = await askAI('weakplan', weakplanPayload(R), e.currentTarget); if (j?.text) { const o = $('#wpout'); if (!o) return; o.hidden = false; o.innerHTML = rich(j.text); followBox(o, { topic: '약점 보완 전략', prev: j.text }); } };
  $('#aiplan').onclick = async e => { const n = await runPlan(e.currentTarget); if (n) toast(`오늘 할 일에 ${n}개를 넣었습니다 · 공부 탭에서 볼 수 있습니다`); };
  bindPhoto();
  bindAsk();
}
