import { store } from '../core/store.js';
import { icon, pageTitle, toast } from '../core/ui.js';
import { $, app, rich } from '../core/util.js';
import { statRecs, wrongItems } from '../domain/model.js';
import { aiBtn, aiLeft, askAI } from '../services/ai.js';
import { followBox } from '../services/followup.js';
import { mistakesPayload, weakplanPayload } from './records.js';
import { bindPhoto, photoCardHTML } from './photo.js';
import { askCardHTML, bindAsk, runPlan } from './study.js';

// 퀴즈, 영단어, 시간 배분, 서술형, 요약 노트에서 같은 과목과 도구 순서를 사용합니다.
export function aiToolFields({ store, app, $, esc, head, aiLeft, subjects }) {
  const limitNote = () => `<p class="ai2-limit" role="status">오늘 <b><span data-ai-left>${aiLeft()}</span>번</b> 남음</p>`;
  const when = t => { const d = new Date(t); return isNaN(d) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일`; };
  const arr = v => (Array.isArray(v) ? v : []);
  const keep = (k, list, max) => store.set(k, list.slice(0, max));
  const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };
  const NAV = [['ai-quiz', '개념 퀴즈'], ['ai-vocab', '영단어'], ['ai-pacecoach', '시간 배분'], ['ai-essay', '서술형 첨삭'], ['ai-summary', '요약 노트']];
  const nav = cur => `<nav class="ai2-nav" aria-label="실전쌤 학습 도구">${NAV.map(([v, t]) => `<button class="chipb ${v === cur ? 'on' : ''}" data-go="${v}" ${v === cur ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav>`;
  const frame = (title, cur, body) => { app.innerHTML = head(title, 'tools') + `<div class="ai2">${nav(cur)}${body}</div>`; return $('.ai2', app); };
  const countBox = (el, out, max) => { const f = () => (out.textContent = `${el.value.length}/${max}`); el.addEventListener('input', f); f(); };
  const SUBJ_BASE = ['국어', '수학', '영어', '한국사', '통합사회', '통합과학', '물리학', '화학', '생명과학', '지구과학', '사회·문화', '생활과 윤리', '한국지리', '세계사', '경제'];
  const subjList = () => { let s = []; try { s = Object.values(subjects() || {}).map(x => x && x.name).filter(Boolean); } catch {} return [...new Set([...SUBJ_BASE.slice(0, 3), ...s, ...SUBJ_BASE.slice(3)])].slice(0, 20); };
  const subjSelect = (id, cur, any) => `<select id="${id}">${any ? `<option value="">${any}</option>` : ''}${subjList().map(s => `<option ${s === cur ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>`;
  return { limitNote, when, arr, keep, cut, frame, countBox, subjSelect };
}

export function aiHub() {
  const R = statRecs(), open = wrongItems().filter(w => w.status === 'open').length;
  const link = (go, ic, b, sub) => `<button class="qa" data-go="${go}">${icon(ic)}<b>${b}</b><span>${sub}</span></button>`;
  const act = (title, btn, desc, out) => `<div class="aiact"><div class="ch"><h3>${title}</h3>${btn}</div><p class="muted">${desc}</p>${out}</div>`;
  app.innerHTML = pageTitle('실전쌤', `<span role="status">오늘 <span data-ai-left>${aiLeft()}</span>번 남음</span>`) + `
  <p class="muted small">실전쌤은 생성형 AI(OpenAI)로 답을 만듭니다. 틀릴 수 있으니 정답표와 함께 확인해 주세요.</p>
  <div class="aipair">${photoCardHTML()}${askCardHTML()}</div>
  <section class="card aiacts">
    ${act('오답 원인 분석', aiBtn('aimis', '분석하기'), R.length ? `시험 ${R.length}번과 남은 오답 ${open}개에서 되풀이되는 실수를 찾습니다.` : '시험을 한 번 보면 쓸 수 있습니다.', '<div class="aiout" id="misout" hidden></div>')}
    ${act('다음 시험 전략', aiBtn('aiwp', '전략 짜기'), '약한 곳의 순서와 시험까지 날짜별 계획을 만듭니다.', '<div class="aiout" id="wpout" hidden></div>')}
    ${act('오늘 공부 계획', aiBtn('aiplan', '계획 짜기'), 'D-day, 목표, 약점을 보고 짠 할 일을 공부 탭에 넣습니다.', '<p class="aiout" id="plannote" hidden></p>')}
  </section>
  <section class="quick aitiles">
    ${link('workbook','notes','내 문제집','사진이나 PDF에서 문제를 읽고, 틀린 문항은 변형 문제로 연습')}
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
