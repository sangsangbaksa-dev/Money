import { store } from '../core/store.js';
import { pageTitle, toast } from '../core/ui.js';
import { $, app, today } from '../core/util.js';
import { AI_LIMIT, PLUS_AI, plusState, trialDays } from '../services/ai.js';

// ───────── AI 모아 보기 ─────────
// ── 마킹데이 플러스 ──
export function plus() {
  const st = plusState(), used = !!store.get('plusTrialUsed', false), wait = store.get('plusWait', '');
  const row = (t, f, p) => `<tr><th>${t}</th><td>${f}</td><td>${p}</td></tr>`;
  app.innerHTML = pageTitle('마킹데이 플러스', '실전 연습은 무료 그대로, 분석과 마킹쌤을 더 많이') + `
  <section class="card plan">
    <p class="planst">${st === 'pro' ? '플러스 이용 중' : st === 'trial' ? `무료 체험 중 · ${trialDays()}일 남음` : '지금은 무료로 쓰고 있어요'}</p>
    <table class="ptable"><thead><tr><th></th><th>무료</th><th>플러스</th></tr></thead><tbody>
      ${row('OMR 실전 연습 · 채점 · 오답노트', '모두', '모두')}
      ${row('시험장 소리 · 안내방송 · 인쇄 OMR', '모두', '모두')}
      ${row('마킹쌤 (해설·진단·계획)', `하루 ${AI_LIMIT}번`, `하루 ${PLUS_AI}번`)}
      ${row('AI 시험 코치 (시험마다)', '주 1회 맛보기', '시험마다')}
      ${row('종합 성적 리포트 PDF', '미리보기', '인쇄 · 저장')}
      ${row('기기 간 기록 동기화', '-', '계정 출시 후')}
      ${row('광고', '홈·결과 화면 아래 1개', '없음')}
    </tbody></table>
    <div class="planact">
      ${st === 'free' && !used ? '<button class="btn pri" id="trial">7일 무료 체험 시작</button>' : ''}
      ${st === 'free' && used ? '<p class="muted">무료 체험을 이미 썼어요. 결제는 준비 중이라 출시하면 이 화면에서 바로 시작할 수 있어요.</p>' : ''}
      ${st !== 'pro' ? `<button class="btn" id="pwait">${wait ? '출시 알림 신청됨' : '유료 출시 알림 받기'}</button>` : ''}
    </div>
    <p class="muted small">가격은 출시 때 이 화면에 먼저 알려 드려요. 체험이 끝나도 기록과 오답노트는 그대로 남아요.</p>
  </section>
  <section class="card plan">
    <h3>학원·학교용</h3>
    <p class="muted">선생님이 시험 정답·배점을 코드로 나눠 주면 학생은 코드만 넣고 바로 채점해요. 반별 점수 분포를 볼 수 있어요. 도입 문의는 준비 중이에요.</p>
  </section>`;
  $('#trial')?.addEventListener('click', () => { store.set('plusTrial', Date.now() + 7 * 864e5); store.set('plusTrialUsed', true); toast('7일 무료 체험을 시작했어요'); plus(); });
  $('#pwait')?.addEventListener('click', () => { store.set('plusWait', today()); toast('출시하면 앱에서 먼저 알려 드릴게요'); plus(); });
}
