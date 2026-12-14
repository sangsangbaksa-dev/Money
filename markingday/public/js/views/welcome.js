import { store } from '../core/store.js';
import { app } from '../core/util.js';
import { AI_LIMIT, PLUS_AI } from '../services/ai.js';

// ── 소개(랜딩) ──
export function welcome() {
  store.set('seenWelcome', true);
  const f = (t, d) => `<li><b>${t}</b><p>${d}</p></li>`;
  app.innerHTML = `
  <section class="lp-hero">
    <div class="lp-copy">
      <p class="lp-eyebrow">수능·내신 실전 연습</p>
      <h1>문제는 풀었는데,<br>마킹에서 점수를 잃지 않게.</h1>
      <p class="lp-lead">실제 답안지와 같은 배치의 OMR, 시험장 소리와 안내방송, 교시별 시간표로 시험 날을 그대로 연습해요. 채점과 오답 정리는 끝나자마자 바로.</p>
      <div class="lp-cta"><button class="btn pri big" data-go="setup">무료로 시험 시작</button><button class="btn big" data-go="home">둘러보기</button></div>
      <p class="muted small">가입 없이 바로 써요 · 기록은 이 기기에 저장</p>
    </div>
    <figure class="lp-art"><img src="img/mascot/cheer-512.webp" width="360" height="360" alt="마킹데이 캐릭터 마킹쌤"><figcaption>마킹쌤</figcaption></figure>
  </section>
  <section class="lp-sec"><h2>시험 날과 같은 조건</h2><ul class="lp-grid">
    ${f('실제와 같은 답안지', '과목별 색과 칸 위치까지 맞춘 OMR. 홀짝형, 선택과목, 단답형 백·십·일 마킹까지.')}
    ${f('시험장 소리 · 안내방송', '녹음한 고사실 소음 3단계와 교시별 안내방송, 종소리를 시간표대로 들려줘요.')}
    ${f('옮겨 적기 점검', '시험지에 고른 답과 OMR 답이 다른 문항, 그래서 잃은 점수를 따로 보여 줘요.')}
    ${f('시험지 PDF 그대로', '받은 시험지를 올리면 화면에서 필기하며 풀고, A4로 인쇄도 돼요.')}
  </ul></section>
  <section class="lp-sec"><h2>끝나면 바로 분석</h2><ul class="lp-grid">
    ${f('자동 채점 · 오답노트', '틀린 문항이 오답노트로 모이고, 날짜에 맞춰 다시 풀게 알려 줘요.')}
    ${f('시간 운영 기록', '문항별 걸린 시간, 오래 붙잡은 문항, 검토 시간이 남았는지까지.')}
    ${f('마킹쌤', '시험지 사진 해설, 약점 진단, 시험까지 날짜별 공부 계획을 짜 줘요.')}
    ${f('성적표 · 리포트', '모의고사 날짜별 성적표와 과목 흐름을 한눈에.')}
  </ul></section>
  <section class="lp-sec lp-price"><h2>요금</h2><div class="lp-plans">
    <div class="card"><h3>무료</h3><p class="lp-p">0원</p><p class="muted">실전 연습, 채점, 오답노트, 시험장 소리, 인쇄 OMR 전부. 마킹쌤 하루 ${AI_LIMIT}번.</p></div>
    <div class="card on"><h3>플러스</h3><p class="lp-p">출시 예정</p><p class="muted">마킹쌤 하루 ${PLUS_AI}번, 종합 성적 리포트 PDF, 광고 없음. 7일 무료 체험.</p><button class="btn pri" data-go="plus">플러스 자세히</button></div>
  </div></section>
  <p class="foot">마킹데이는 연습용 앱이에요. 실제 시험 기관과 관련이 없어요. <a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
}
