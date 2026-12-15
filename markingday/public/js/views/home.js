import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { head, icon, toast } from '../core/ui.js';
import { $, $$, app, dayDiff, esc, hm, today } from '../core/util.js';
import { goalsData, recs, studyToday, todayTodos, week, wrongItems } from '../domain/model.js';
import * as acct from '../lib/account.js';
import { AI_LIMIT, PLUS_AI, canTrial, capHits, plusState, trialDays, trialUsed } from '../services/ai.js';
import { renderExamCalendar, renderNextExam } from '../widgets/stats.js';
import { toolCount } from './tools.js';

// ───────── 홈 ─────────
export function home() {
  const R = recs(), g = goalsData(), last = R[R.length - 1];
  const openL = wrongItems().filter(w => w.status === 'open'), open = openL.length, dueN = openL.filter(w => w.due <= today()).length;
  const dd = g.dday.date ? dayDiff(g.dday.date) : null;
  const wk = week(), wsum = wk.reduce((a, x) => a + x.sec, 0), wmax = Math.max(1, ...wk.map(x => x.sec));
  const latest = {}; R.forEach(r => (latest[r.subject] = r));
  const tg = Object.entries(g.targets).filter(([, v]) => v);
  const td = todayTodos(), tdDone = td.filter(x => x.done).length;
  app.innerHTML = `
  <section class="hello">
    <div class="dday">
      <p class="greet">${(h => h < 6 ? '늦은 밤에도 수고 많아요' : h < 12 ? '좋은 아침이에요' : h < 18 ? '오늘도 한 걸음씩' : '오늘 하루도 수고했어요')(new Date().getHours())}</p>
      ${dd === null ? `<p class="lab">목표일을 정하면 남은 날을 세어 드려요</p><button class="btn ghostw" data-go="goals">${icon('target')} 목표와 D-day 정하기</button>`
      : `<p class="lab">${esc(g.dday.label || '목표일')}까지</p><strong>${dd > 0 ? `D-${dd}` : dd === 0 ? 'D-DAY' : `D+${-dd}`}</strong><p class="lab">${esc(g.dday.date)} · <button class="link light" data-go="goals">바꾸기</button></p>`}
    </div>
    <button class="hero" data-mode="suneung">
      <span class="tag">실전 모드</span>
      <b>실전 모의고사 시작</b>
      <span>실제 시간표 · 수능형 OMR · 시험장 소리</span>
      ${icon('arrow', 'go')}
    </button>
  </section>
  <section class="grid4">
    <button class="tile" data-go="study"><span>오늘 순공</span><b>${hm(studyToday())}</b></button>
    <button class="tile" data-go="study"><span>오늘 할 일</span><b>${td.length ? `${tdDone}<small>/${td.length}</small>` : '-'}</b></button>
    <button class="tile" data-go="notes"><span>오늘 복습</span><b>${dueN}<small>${open ? ` / 남은 ${open}` : '문항'}</small></b></button>
    <button class="tile" data-go="records"><span>최근 점수</span><b>${last ? `${esc(last.score)}<small>/${esc(last.max)}</small>` : '-'}</b></button>
  </section>
  <button class="card nextcard" data-go="exams"><div id="nextex"></div><span class="link">시험 일정 ${icon('arrow')}</span></button>
  <section class="two">
    <div class="card">
      <div class="ch"><h3>이번 주 순공 ${hm(wsum)}</h3><button class="link" data-go="study">기록하기</button></div>
      <div class="bars">${wk.map(x => `<div class="barc"><i style="height:${Math.round((x.sec / wmax) * 100)}%"></i><span>${'일월화수목금토'[x.d.getDay()]}</span></div>`).join('')}</div>
    </div>
    <div class="card">
      <div class="ch"><h3>목표 점수</h3><button class="link" data-go="goals">${tg.length ? '바꾸기' : '정하기'}</button></div>
      ${tg.length ? tg.map(([s, v]) => { const l = latest[s]; const p = l ? Math.min(100, (l.score / v) * 100) : 0;
        return `<div class="goalrow"><span>${esc(s)}</span><div class="meter"><i style="width:${p}%"></i></div><b>${l ? esc(l.score) : '-'}<small>/${esc(v)}</small></b></div>`; }).join('')
      : `<p class="muted">과목별 목표를 정하면 최근 점수와 나란히 보여 드려요.</p>`}
    </div>
  </section>
  <section class="quick homequick">
    <button class="qa" data-mode="naesin">${icon('exam')}<b>내신 시험 연습</b><span>문항 수·시간을 학교에 맞게</span></button>
    <button class="qa" data-go="omrscan">${icon('spark')}<b>시험지로 OMR 만들기 (마킹쌤)</b><span>시험지·정답을 올리면 OMR과 자동 채점</span></button>
    <button class="qa" data-go="tools">${icon('grid')}<b>도구 모음</b><span>공부·실전·마음·마킹쌤 도구 ${toolCount() || 24}가지</span></button>
    <button class="qa" data-go="drill">${icon('pen')}<b>마킹 연습</b><span>시험지 답을 OMR로 빠르고 정확하게</span></button>
    <button class="qa" data-go="noise">${icon('sound')}<b>시험장 소리</b><span>공부할 때 배경으로</span></button>
    <button class="qa" data-go="print">${icon('print')}<b>인쇄용 OMR</b><span>종이로 풀고 앱으로 채점</span></button>
    <button class="qa" data-go="account">${icon('user')}<b>계정·설정</b><span>${acct.configured ? (acct.currentUser() ? esc(acct.currentUser().email || '로그인됨') : '로그인하면 기기끼리 기록 공유') : '이 기기에 저장 중'}</span></button>
  </section>
  ${plusBar()}
  <p class="foot"><a href="#welcome" data-go="welcome">마킹데이 소개</a> · 마킹데이는 연습용 앱이에요. 실제 시험 기관과 관련이 없어요. 기록은 이 기기에만 저장돼요.</p>`;
  $$('[data-mode]').forEach(b => b.onclick = () => { store.set('lastMode', b.dataset.mode); go('setup'); });
  const pb = $('#plusbar'); if (pb) pb.onclick = () => { if (pb.dataset.wait) { store.set('plusWait', today()); toast('출시하면 앱에서 먼저 알려 드릴게요'); home(); } else go('plus'); };
  const nx = $('#nextex'); renderNextExam(nx); if (!nx.innerHTML) nx.innerHTML = '<div class="nextex"><span class="muted">다가오는 시험</span><b>모의고사·내신 일정을 넣어 두세요</b></div>';
}
// 플러스 안내 한 줄: 상태(무료·체험 중·체험 끝)에 따라 문구가 바뀌어요. 플러스 이용 중이면 안 보여요
function plusBar() {
  const st = plusState(); if (st === 'pro') return '';
  const bar = (t, sub, em, cls = '', wait = false) => `<button class="plusbar${cls}" id="plusbar"${wait ? ' data-wait="1"' : ''}><span><b>${t}</b> ${sub}</span><em>${em}</em></button>`;
  const u = store.get('aiUse', { d: '', n: 0 }), usedToday = u.d === today() ? u.n : 0, waiting = !!store.get('plusWait', '');
  if (st === 'trial') {
    const d = trialDays();
    if (d <= 1) return bar('무료 체험이 곧 끝나요', '끝나도 기록과 오답노트는 그대로 남아요', waiting ? '1일 남음' : '출시 알림 받기', ' end', !waiting);
    return bar(`무료 체험 ${d}일 남음`, `오늘 마킹쌤 ${usedToday}/${PLUS_AI}번 · 성적 리포트 PDF 저장 가능`, '플러스 보기');
  }
  if (trialUsed() && !acct.configured) return waiting ? bar('체험이 끝났어요', '출시 알림을 신청해 두었어요', '플러스 보기', ' end')
    : bar('체험이 끝났어요', '기록은 그대로예요. 정식 출시 때 알려 드릴까요?', '출시 알림 받기', ' end', true);
  const hit = capHits().total;
  const sub = hit ? `마킹쌤 한도(하루 ${AI_LIMIT}번)에 ${hit}번 막혔어요 · 플러스는 하루 ${PLUS_AI}번` : `마킹쌤 하루 ${PLUS_AI}번 · 성적 리포트 PDF · 광고 없음`;
  return bar('마킹데이 플러스', sub, canTrial() ? '7일 무료' : '자세히');
}
export function exams() {
  app.innerHTML = head('시험 일정') + `<div class="card"><p class="muted">모의고사·학력평가·내신 날짜를 넣으면 D-day를 세어 드려요. 날짜는 학교·평가원 공지를 확인해 주세요.</p><div id="excal"></div></div>`;
  renderExamCalendar($('#excal'));
}
