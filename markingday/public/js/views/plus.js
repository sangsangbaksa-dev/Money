import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { pageTitle, toast } from '../core/ui.js';
import { $, app, esc, today } from '../core/util.js';
import * as acct from '../lib/account.js';
import { recs, wrongItems } from '../domain/model.js';
import { AI_LIMIT, PLUS_AI, capHits, plusState, trialDays } from '../services/ai.js';

// ── 마킹데이 플러스 ──
export function plus() {
  const st = plusState(), used = !!store.get('plusTrialUsed', false), wait = store.get('plusWait', '');
  // 결제가 켜진 배포(config.js에 Supabase·결제 링크)면 진짜 결제, 아니면 체험·출시 알림만
  const pay = acct.configured && acct.hasCheckout(), me = acct.currentUser(), buy = acct.checkoutUrl(), portal = acct.portalUrl();
  const row = (t, f, p) => `<tr><th>${t}</th><td>${f}</td><td>${p}</td></tr>`;
  const hit = capHits(), nRec = recs().length, nOpen = wrongItems().filter(w => w.status === 'open').length;
  const ask = store.get('plusAsk', { k: '', at: 0 }), recent = ask.k && Date.now() - ask.at < 30 * 60e3 ? ask.k : '';
  // 내 기록으로 보는 "플러스로 더 얻는 것". 방금 막혔던 기능이 있으면 맨 위로 올려요
  const gains = [
    ['ai', `마킹쌤 하루 ${PLUS_AI}번`, st === 'free' && hit.total ? `무료 한도(하루 ${AI_LIMIT}번)에 지금까지 ${hit.total}번 막혔어요. 플러스면 그날 막히지 않고 이어서 물어볼 수 있어요.` : `해설·진단·공부 계획을 하루 ${PLUS_AI}번까지 물어볼 수 있어요. 무료는 ${AI_LIMIT}번이에요.`],
    ['report', '종합 성적 리포트 PDF', nRec ? `지금까지 기록한 시험 ${nRec}번으로 약점 구간·실수 손실·할 일을 A4 한 장에 담아 저장해요.` : '시험 기록이 쌓이면 약점 구간·실수 손실·할 일을 A4 한 장에 담아 저장해요.'],
    ['weekly', '지난주와 비교 · 다음 주 할 일', '지난주와 비교한 변화와 다음 주 할 일 3가지를 매주 골라 드려요.'],
    ['coach', 'AI 시험 코치', `시험마다 틀린 문항과 시간 쓴 흐름을 보고 다음 시험 전략을 짚어 줘요.${nOpen ? ` 지금 정리 안 한 오답은 ${nOpen}문항이에요.` : ''} 무료는 7일에 한 번이에요.`],
    ['ad', '광고 없는 화면', st === 'free' ? '홈과 결과 화면 아래 광고가 없어져요.' : '홈과 결과 화면에 광고가 나오지 않아요.'],
  ].sort((a, b) => (b[0] === recent) - (a[0] === recent));
  const faq = [
    ['해지는 어떻게 해요?', pay ? '구독 관리에서 언제든 해지할 수 있어요.' : '지금은 결제가 없어서 해지할 것도 없어요. 결제를 시작하면 구독 관리에서 언제든 해지할 수 있게 할게요.'],
    ['무료로 돌아가면 기록은요?', '시험 기록, 오답노트, 공부 시간은 그대로 남아요. 플러스에서 늘어난 횟수와 리포트 저장만 무료 기준으로 돌아가요.'],
    !acct.hasCheckout() && ['체험이 끝나면 돈이 나가요?', '아니요. 결제 정보를 받지 않아서 7일이 지나면 저절로 무료로 돌아가요.'],
    !pay && ['가격은 얼마예요?', '아직 정하지 않았어요. 출시 때 이 화면에서 먼저 알려 드려요.'],
  ].filter(Boolean);
  app.innerHTML = pageTitle('마킹데이 플러스', '실전 연습은 무료 그대로, 분석과 마킹쌤을 더 많이') + `
  <section class="card plan">
    <p class="planst">${st === 'pro' ? '플러스 이용 중' : st === 'trial' ? `무료 체험 중 · ${trialDays()}일 남음` : '지금은 무료로 쓰고 있어요'}</p>
    <h3 class="pgh">${st === 'free' ? '플러스로 더 얻는 것' : '플러스로 쓰고 있는 것'}</h3>
    <ul class="pgain">${gains.map(([k, t, d]) => `<li${k === recent ? ' class="now"' : ''}><b>${t}${k === recent ? ' <small>방금 찾던 기능</small>' : ''}</b><span>${d}</span></li>`).join('')}</ul>
  </section>
  <section class="card plan">
    <h3 class="pgh">무료와 플러스 비교</h3>
    <table class="ptable"><thead><tr><th></th><th>무료</th><th>플러스</th></tr></thead><tbody>
      ${row('OMR 실전 연습 · 채점 · 오답노트', '모두', '모두')}
      ${row('시험장 소리 · 안내방송 · 인쇄 OMR', '모두', '모두')}
      ${row('마킹쌤 (해설·진단·계획)', `하루 ${AI_LIMIT}번`, `하루 ${PLUS_AI}번`)}
      ${row('AI 시험 코치 (시험마다)', '7일에 1번 맛보기', '시험마다')}
      ${row('종합 성적 리포트 PDF', '미리보기', '인쇄 · 저장')}
      ${row('기기 간 기록 동기화', '로그인하면 자동', '로그인하면 자동')}
      ${row('광고', '홈·결과 화면 아래 1개', '없음')}
    </tbody></table>
    <div class="planact">
      ${st !== 'pro' && pay && buy ? `<a class="btn pri" id="buy" href="${esc(buy)}" target="_blank" rel="noopener">플러스 시작 · ${esc(acct.priceLabel())}</a><button class="btn" id="paid">결제했어요</button>` : ''}
      ${st !== 'pro' && pay && !buy && !me ? '<button class="btn pri" id="login">로그인하고 플러스 시작</button>' : ''}
      ${st === 'pro' && portal ? `<a class="btn" href="${esc(portal)}" target="_blank" rel="noopener">구독 관리</a>` : ''}
      ${st === 'free' && !used && !acct.hasCheckout() ? '<button class="btn pri" id="trial">7일 무료 체험 시작</button>' : ''}
      ${st === 'free' && used && !(pay && buy) ? '<p class="muted">무료 체험을 이미 썼어요. 결제는 준비 중이라 출시하면 이 화면에서 바로 시작할 수 있어요.</p>' : ''}
      ${st !== 'pro' && !pay ? `<button class="btn" id="pwait">${wait ? '출시 알림 신청됨' : '유료 출시 알림 받기'}</button>` : ''}
    </div>
    ${pay ? '<p class="muted small">언제든 구독 관리에서 해지할 수 있어요. 해지해도 기록과 오답노트는 그대로 남아요.</p>' : ''}
  </section>
  <section class="card plan">
    <h3 class="pgh">자주 묻는 것</h3>
    <div class="pfaq">${faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>
  </section>
  <section class="card plan">
    <h3>학원·학교용</h3>
    <p class="muted">선생님이 시험 정답·배점을 코드로 나눠 주면 학생은 코드만 넣고 바로 채점해요. 반 평균·최고 점수, 등수, 문항별 정답률을 볼 수 있어요. 도입 문의는 준비 중이에요.</p>
  </section>`;
  $('#trial')?.addEventListener('click', () => { store.set('plusTrial', Date.now() + 7 * 864e5); store.set('plusTrialUsed', true); toast('7일 무료 체험을 시작했어요'); plus(); });
  $('#login')?.addEventListener('click', () => go('account'));
  $('#paid')?.addEventListener('click', async () => {
    let on;
    try { on = await acct.refreshProfile(); } catch { return toast('결제 상태를 확인하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요'); }
    toast(on ? '플러스가 켜졌어요' : '아직 결제 확인 전이에요. 잠시 뒤 다시 눌러 주세요'); plus();
  });
  $('#pwait')?.addEventListener('click', () => { store.set('plusWait', today()); toast('출시하면 앱에서 먼저 알려 드릴게요'); plus(); });
}
