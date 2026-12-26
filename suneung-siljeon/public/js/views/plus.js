import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { pageTitle, toast } from '../core/ui.js';
import { $, app, esc } from '../core/util.js';
import * as acct from '../lib/account.js';
import { AI_LIMIT, PLUS_AI, plusState } from '../services/ai.js';

// ── 이용 요금 ──
// 결제 링크(config.js)가 없으면 파는 상품이 없으니 지금 조건만 적어요. 정하지 않은 가격이나 출시 알림을 약속하지 않아요
const ACADEMY = '<p class="planaca"><a class="link" href="academy.html">학원에서 반 단위로 채점하는 방법</a></p>';
export function plus() {
  if (plusState() === 'open') {
    app.innerHTML = pageTitle('이용 요금') + `
    <section class="card plan">
      <h3 class="pgh">지금은 무료입니다</h3>
      <p>시험, 채점, 오답노트, 성적 리포트 저장까지 모두 쓸 수 있습니다. 실전쌤은 하루 ${AI_LIMIT}번까지입니다.</p>
      <p class="muted">카드 번호를 받지 않으며 자동으로 결제되는 일도 없습니다.</p>
    </section>${ACADEMY}`;
    return;
  }
  const pro = plusState() === 'pro', me = acct.currentUser(), portal = acct.portalUrl();
  // 결제 주소(config.js)가 잘못 적혀 있어도 new URL 예외로 화면 전체가 안 그려지지 않게 해요. 그때는 결제 버튼만 빠져요
  let buy = null; try { buy = acct.checkoutUrl(); } catch (e) { console.warn('checkout url', e); }
  const ask = store.get('plusAsk', { k: '', at: 0 }), now = ask.k && Date.now() - ask.at < 30 * 60e3 ? ask.k : '';
  const row = (k, t, f, p) => `<tr${k && k === now ? ' class="now"' : ''}><th scope="row">${t}</th><td>${f}</td><td>${p}</td></tr>`;
  app.innerHTML = pageTitle('수능실전 플러스', pro ? '플러스 이용 중입니다.' : '') + `
  <section class="card plan">
    <table class="ptable"><thead><tr><th></th><th scope="col">무료</th><th scope="col">플러스</th></tr></thead><tbody>
      ${row('', '시험, 채점, 오답노트, 인쇄용 OMR', '모두', '모두')}
      ${row('ai', '실전쌤', `하루 ${AI_LIMIT}번`, `하루 ${PLUS_AI}번`)}
      ${row('coach', '시험 코치', '7일에 1번', '시험마다')}
      ${row('report', '종합 성적 리포트', '미리보기', '인쇄와 저장')}
      ${row('weekly', '지난주와 비교', '이번 주만', '두 주 모두')}
    </tbody></table>
    <div class="planact">
      ${!pro && buy ? `<a class="btn pri" id="buy" href="${esc(buy)}" target="_blank" rel="noopener">플러스 시작${acct.priceLabel() ? ` (${esc(acct.priceLabel())})` : ''}</a><button class="btn" id="paid">결제했습니다</button>` : ''}
      ${!pro && !buy && !me ? '<button class="btn pri" id="login">로그인하고 플러스 시작</button>' : ''}
      ${pro && portal ? `<a class="btn" href="${esc(portal)}" target="_blank" rel="noopener">구독 관리</a>` : ''}
    </div>
    <p class="muted small">구독 관리에서 해지할 수 있습니다. 해지해도 시험 기록과 오답노트는 그대로 남습니다.</p>
  </section>${ACADEMY}`;
  $('#login')?.addEventListener('click', () => go('account'));
  $('#paid')?.addEventListener('click', async () => {
    let on;
    try { on = await acct.refreshProfile(); } catch { return toast('결제 상태를 확인하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요'); }
    toast(on ? '플러스가 켜졌습니다' : '아직 결제 확인 전입니다. 잠시 뒤 다시 눌러 주세요'); if (document.body.dataset.view === 'plus') plus();
  });
}
