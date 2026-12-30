import {gradeRecoveries} from '../exam/draft.js';
import {memoDrafts} from '../lib/note-memo-recovery.js';
import { runSync, store, syncProblem } from '../core/store.js';
import { S } from '../core/state.js';
import { onNavigate } from '../core/router.js';
import { ask, head, toast } from '../core/ui.js';
import { $, $$, esc } from '../core/util.js';
import * as acct from '../lib/account.js';
import { accountGuard } from '../lib/account-task.js';
import { plusState } from '../services/ai.js';
import { paperCount } from '../lib/paper.js';
import { setTheme, themeOf, THEMES } from '../core/theme.js';
import { hasNext, ungraded } from '../exam/resume.js';

const accessLink = '<a class="link" id="account-access" href="#plus" data-go="plus">이용 범위</a>';
let expiryTimer;
onNavigate(() => clearTimeout(expiryTimer));
document.addEventListener('visibilitychange', updateAccess);
window.addEventListener('storage', e => { if (e.key === 'md.proCache') updateAccess(); });

// 이전 캐시는 구독 기한을 알 수 없습니다. 관리 링크는 남기고 이용 중이라고 단정하지 않습니다.
// 이용 기간이 끝나도 열린 대화상자와 키보드 초점을 유지합니다.
function updateAccess() {
  clearTimeout(expiryTimer);
  const link = $('#account-access');
  if (!link) return;
  const state = plusState(), end = Date.parse(acct.proUntil());
  const active = state === 'pro' && Number.isFinite(end) && end > Date.now();
  const badge = $('#account-pro');
  if (badge) badge.textContent = active ? ' · 플러스 이용 중' : '';
  if (state === 'open') link.textContent = '무료 이용 범위';
  else if (state === 'free') link.textContent = '무료·플러스 비교';
  else if (state === 'pro' && acct.portalUrl()) link.textContent = active ? '이용 범위·구독 관리' : '플러스·구독 관리';
  else link.textContent = '플러스 이용 범위';
  if (active) expiryTimer = setTimeout(updateAccess, Math.min(2 ** 31 - 1, Math.max(1, end - Date.now())));
}

function signedIn(u) {
  const last = +store.get('lastSync', 0) || 0, name = acct.userName();
  const academy = acct.kind() === 'academy';
  const kind = academy ? '학원 계정' : acct.kind() === 'student' ? '학생 계정' : '계정 종류 미설정';
  return `<section class="card auth-profile">
    <div class="auth-person"><img src="img/mascot/base-128.webp?v=154" alt="" width="64" height="64">
      <div><p>${kind}${academy ? '' : '<span id="account-pro"></span>'}</p>
        <h2>${esc(name || u.email || '로그인 계정')}</h2>${name ? `<p class="muted">${esc(u.email || '')}</p>` : ''}</div>
      <button class="link" id="logout">로그아웃</button></div>
    ${academy ? '<p>반과 명단, 채점 기록은 학원별로 따로 저장됩니다.</p><div class="row"><button class="btn pri" data-go="academy">학원 관리로 가기</button></div>'
      : '<p>시험 기록과 오답은 계정에 저장됩니다.</p>' + accessLink}
    <div class="row"><button class="btn" id="syncnow">지금 맞추기</button><button class="btn" id="chpw">비밀번호 바꾸기</button><button class="link" id="kindsw">${academy ? '학생 계정으로 바꾸기' : '학원 계정으로 바꾸기'}</button></div>
    <p class="muted small" id="synced">${last ? `마지막 동기화 · ${esc(new Date(last).toLocaleString('ko-KR'))}` : '아직 계정과 맞추지 않았습니다.'}</p></section>`;
}

const local = () => `<div class="card auth-profile"><h3>이 기기에 저장 중</h3><p class="muted">계정 서버가 아직 연결되지 않아서 기록은 이 브라우저에만 저장됩니다. 다른 기기로 옮길 때는 분석 화면의 백업을 써 주세요.</p><div class="row"><button class="btn" data-go="records">백업하러 가기</button>${accessLink}</div></div>`;

export function settings(panel) {
  const u = acct.currentUser();
  panel ||= !acct.configured ? local() : u ? signedIn(u) : '<div class="card"><p class="muted">계정을 확인하고 있습니다. 인터넷이 끊겨 있으면 이 기기에 있는 기록으로 계속 쓸 수 있습니다.</p></div>';
  const cur = themeOf();
  return head('계정·설정') + panel + `<div class="card"><h3>화면 테마</h3><p class="muted">시스템을 고르면 휴대폰·컴퓨터 설정을 따릅니다. OMR 답안지는 어느 테마에서나 실제 종이처럼 밝게 보입니다.</p>
    <div class="seg" style="margin-bottom:0" role="radiogroup" aria-label="화면 테마">${THEMES.map(([k, n]) => `<button type="button" class="${k === cur ? 'on' : ''}" role="radio" aria-checked="${k === cur}" tabindex="${k === cur ? 0 : -1}" data-theme="${k}">${n}</button>`).join('')}</div></div>`;
}

// 카드 만들기·논술·요약·단어장·백지 복습·하루 돌아보기·한 줄 회고 칸에 쓰다 만 글이 있는지. 과목·날짜 같은 값은 세지 않아요
const DRAFT_TEXT = ['text', 'answer', 'question', 'miss', 'learn', 'stuck', 'next', 'p', 'r'];
const written = v => typeof v === 'string' ? !!v.trim() : !!v && typeof v === 'object' && Object.entries(v).some(([k, x]) => x && typeof x === 'object' ? written(x) : DRAFT_TEXT.includes(k) && written(x));
const hasDraft = () => Object.keys(localStorage).some(k => /^md\..+Draft$/.test(k) && written(store.get(k.slice(3), '')));
export function bindSettings({ onLogout, refresh, authMsg }) {
  updateAccess();
  const radios = $$('.seg [data-theme]');
  radios.forEach((b, i) => {
    b.onclick = () => {
      setTheme(b.dataset.theme);
      radios.forEach(x => { const on = x === b; x.classList.toggle('on', on); x.tabIndex = on ? 0 : -1; x.setAttribute('aria-checked', on); });
    };
    b.onkeydown = e => {
      const delta = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!delta) return;
      e.preventDefault();
      const to = radios[(i + delta + radios.length) % radios.length];
      to.click(); to.focus();
    };
  });

  const lo = $('#logout');
  if (lo) lo.onclick = async () => {
    if (lo.disabled) return;
    const sameAccount = accountGuard(), current = () => lo.isConnected && sameAccount();
    lo.disabled = true; // 두 번 눌러 확인 창이 겹치지 않게
    try {
      const ok = await runSync();
      const msg = ok ? '로그아웃하시겠습니까? 기록은 계정에 저장돼 있고, 이 기기에서는 지워집니다.' : `${syncProblem || '아직 계정에 올리지 못한 기록이 있을 수 있습니다(인터넷 연결 확인).'} 그래도 로그아웃하면 이 기기의 기록이 지워집니다.`;
      // 계정에 없고 이 기기에만 있는 것은 로그아웃하면 되살릴 수 없으니 먼저 알려요
      const only = [hasNext(S.run) ? '보던 시험' : ungraded(S.run).length ? '채점하지 않은 답안' : '', store.get('studyRun', null) || store.get('st.pomoRun', null) ? '저장하지 않은 공부 타이머' : '',
        hasDraft()||memoDrafts().length ? '쓰던 글' : '', gradeRecoveries().length ? '임시 채점 복구 글' : '', await paperCount() ? '넣어 둔 시험지 파일' : '', store.get('ai2.mental', [])?.length ? '시험 불안 상담 기록' : ''].filter(Boolean).join(', ');
      if (!current()) return;
      const hasAnswer = () => {
        const text = store.get('lastAsk', '');
        return typeof text === 'string' && !!text.trim();
      };
      const reminder = hasAnswer() ? ' 실전쌤 마지막 답변은 계정에 저장되지 않아 로그아웃하면 지워집니다. 필요하면 먼저 복사해 두세요.' : '';
      if (!await ask(msg + (only ? ` 이 기기에만 있는 ${only}도 지워지며 되돌릴 수 없습니다.` : '') + reminder, '로그아웃') || !current()) return;
      if (!reminder && hasAnswer() && !await ask('방금 도착한 실전쌤 답변은 로그아웃하면 지워집니다. 필요하면 먼저 복사해 두세요.', '로그아웃')) return;
      if (current()) await onLogout();
    } finally {
      lo.disabled = false;
      if (current() && document.activeElement === document.body) lo.focus({ preventScroll: true });
    }
  };
  const sn = $('#syncnow');
  if (sn) sn.onclick = async () => { sn.disabled = true; const ok = await runSync(); toast(ok ? '계정과 맞췄습니다' : syncProblem || '지금은 맞추지 못했습니다. 인터넷 연결을 확인해 주세요'); if (document.body.dataset.view === 'account') refresh('#syncnow'); };
  const ks = $('#kindsw');
  if (ks) ks.onclick = async () => {
    const to = acct.kind() === 'academy' ? 'student' : 'academy';
    const msg = to === 'academy' ? '학원 계정으로 바꾸시겠습니까? 학원 관리 화면만 보입니다. 학생 기록은 그대로 남고, 다시 바꾸면 볼 수 있습니다.' : '학생 계정으로 바꾸시겠습니까? 학원 관리 화면은 닫힙니다. 학원 데이터는 그대로 남고, 다시 바꾸면 볼 수 있습니다.';
    if (!await ask(msg, '바꾸기')) return;
    ks.disabled = true;
    try { if (!await acct.setKind(to)) return; toast(to === 'academy' ? '학원 계정으로 바꿨습니다' : '학생 계정으로 바꿨습니다'); if (document.body.dataset.view === 'account') refresh(); } catch (x) { toast(authMsg(x)); ks.disabled = false; }
  };
  const cp = $('#chpw');
  if (cp) cp.onclick = async () => {
    const email = acct.currentUser()?.email;
    if (email && await ask(`${email}로 비밀번호 바꾸는 메일을 보내시겠습니까?`, '메일 보내기')) { try { await acct.resetPassword(email); toast('메일을 보냈습니다'); } catch (x) { toast(authMsg(x)); } }
  };
}
