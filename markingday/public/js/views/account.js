import { runSync, store } from '../core/store.js';
import { ask, head, toast } from '../core/ui.js';
import { $, $$, app, esc } from '../core/util.js';
import * as acct from '../lib/account.js';
import { setTheme, themeOf, THEMES } from '../core/theme.js';

// ───────── 계정 · 동기화 ─────────
export function account() {
  const u = acct.currentUser(), pro = acct.isPro();
  let body;
  if (!acct.configured) {
    body = `<div class="card"><h3>이 기기에 저장 중</h3><p class="muted">계정 서버가 아직 연결되지 않아서 모든 기능이 그대로 열려 있고, 기록은 이 브라우저에만 저장돼요. 다른 기기로 옮길 때는 분석 화면의 백업을 써 주세요.</p><button class="btn" data-go="records">백업하러 가기</button></div>`;
  } else if (!u) {
    body = `<form class="card form" id="auth">
      <h3>로그인</h3>
      <label>이메일 <input name="email" type="email" autocomplete="email" required></label>
      <label>비밀번호 <input name="pw" type="password" autocomplete="current-password" minlength="8" required></label>
      <button class="btn pri big" type="submit" data-m="in">로그인</button>
      <div class="row"><button class="btn" type="submit" data-m="up">새로 가입</button><button class="btn" type="button" id="reset">비밀번호 찾기</button></div>
      <p class="muted">가입은 무료예요. 이 기기에 쌓인 기록은 그대로 남아요.</p></form>`;
  } else {
    const until = acct.proUntil(), last = +store.get('lastSync', 0) || 0;
    body = `<div class="card"><p class="muted">로그인 계정</p><h3>${esc(u.email || '')}</h3>
      <p>${pro ? `Pro 이용 중${until ? ` · 다음 갱신 ${esc(String(until).slice(0, 10))}` : ''}` : '무료 계정'}</p>
      ${pro ? `<button class="btn" id="syncnow">지금 동기화</button><p class="muted" id="synced">${last ? `마지막 동기화 ${esc(new Date(last).toLocaleString('ko-KR'))}` : ''}</p>` : `<p class="muted">클라우드 동기화는 Pro 계정에서 켜져요. 그 밖의 기능은 모두 그대로 쓸 수 있어요.</p>`}
      ${pro && acct.portalUrl() ? `<a class="btn" href="${esc(acct.portalUrl())}" target="_blank" rel="noopener">구독 관리</a>` : ''}
      <button class="btn" id="logout">로그아웃</button></div>`;
  }
  const cur = themeOf();
  const theme = `<div class="card"><h3>화면 테마</h3><p class="muted">시스템을 고르면 휴대폰·컴퓨터 설정을 따라가요. OMR 답안지는 어느 테마에서나 실제 종이처럼 밝게 보여요.</p>
    <div class="seg" style="margin-bottom:0" role="radiogroup" aria-label="화면 테마">${THEMES.map(([k, n]) => `<button type="button" class="${k === cur ? 'on' : ''}" role="radio" aria-checked="${k === cur}" data-theme="${k}">${n}</button>`).join('')}</div></div>`;
  app.innerHTML = head('계정·설정') + body + theme + `<p class="foot"><a href="privacy.html">개인정보 처리방침</a> · <a href="terms.html">이용약관</a></p>`;
  $$('.seg [data-theme]').forEach(b => b.onclick = () => { setTheme(b.dataset.theme); $$('.seg [data-theme]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }); });
  const f = $('#auth');
  if (f) {
    let m = 'in';
    $$('[data-m]', f).forEach(b => b.onclick = () => (m = b.dataset.m));
    f.onsubmit = async e => {
      e.preventDefault();
      const email = f.elements.email.value.trim(), pw = f.elements.pw.value, btn = $(`[data-m="${m}"]`, f); btn.disabled = true;
      try { if (m === 'up') { if (await acct.signUp(email, pw)) toast('인증 메일을 보냈어요. 메일의 링크를 누르면 가입이 끝나요'); } else await acct.signIn(email, pw); }
      catch (err) { toast(authMsg(err)); } finally { btn.disabled = false; }
    };
    $('#reset').onclick = async () => { const email = f.elements.email.value.trim(); if (!email) return f.elements.email.focus(); try { await acct.resetPassword(email); toast('비밀번호 재설정 메일을 보냈어요'); } catch (err) { toast(authMsg(err)); } };
  }
  const lo = $('#logout'); if (lo) lo.onclick = async () => { if (await ask('로그아웃할까요? 이 기기의 기록은 그대로 남아요.', '로그아웃')) await acct.signOut(); };
  const sn = $('#syncnow'); if (sn) sn.onclick = async () => { sn.disabled = true; await runSync(); account(); };
}
export function authMsg(err) {
  const m = String(err?.message || err);
  if (/Invalid login/i.test(m)) return '이메일이나 비밀번호가 맞지 않아요';
  if (/already registered/i.test(m)) return '이미 가입된 이메일이에요. 로그인해 주세요';
  if (/Email not confirmed/i.test(m)) return '아직 메일 인증을 하지 않았어요. 받은편지함을 확인해 주세요';
  if (/Password should/i.test(m)) return '비밀번호는 8자 이상으로 해 주세요';
  return '로그인 중에 문제가 생겼어요. 잠시 뒤 다시 해 주세요';
}
