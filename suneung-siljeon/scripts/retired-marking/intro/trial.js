import { playTrialAudio, stopTrialAudio } from '../../../public/intro/trial-audio.js';
import { saveTrialImage, drawTrial } from './trial-image.js?v=154';
import { shell, subjects, ready, exam, result, invite, soundLabel, previewLabel } from './trial-view.js?v=154';

const LIMIT = 30000, ALL_MARKED = '모두 마킹했습니다. 마킹 완료를 누르세요.';
export const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10).replaceAll('-', '');
const validSubject = key => subjects.includes(key) ? key : 'kor';

export function shareTrial(url) {
  return navigator.share({ title: '수능실전 · 30초 마킹 도전', text: '답은 같이, 결과는 각자. 같은 10문항에 도전해 보세요.', url });
}

// 같은 과목과 세트라면 날짜·기기가 달라도 같은 순서입니다. 각 번호를 두 번씩 섞습니다.
function setAnswers(seed, key) {
  let x = +seed + subjects.indexOf(key) * 100000000;
  const list = [1, 2, 3, 4, 5, 1, 2, 3, 4, 5];
  for (let i = list.length - 1; i > 0; i--) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(x / 4294967296 * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function initTrial({ stopSound } = {}) {
  if (document.getElementById('ss-trial')) return;
  const dlg = document.createElement('dialog');
  dlg.id = 'ss-trial';
  dlg.setAttribute('aria-labelledby', 'tr-title');
  dlg.innerHTML = shell();
  document.body.append(dlg);
  const $ = s => dlg.querySelector(s), body = $('.tr-body'), sound = $('[data-act="sound"]');
  let opener, subject, seed, stage, previewing = false, muted = false;
  let timer, began, wall, answers, picks, rows, current, cell, summary, previous, card, pressed, busy;
  const message = text => { $('.tr-msg').textContent = text; $('.tr-copy')?.scrollIntoView({ block: 'nearest' }); };
  const aim = el => el?.focus({ preventScroll: true });

  function updateSound() {
    sound.innerHTML = soundLabel(muted);
    sound.setAttribute('aria-label', muted ? '무음, 소리 켜기' : '소리 켜짐, 무음으로 전환');
    sound.dataset.muted = String(muted);
    sound.hidden = stage === 'result' || stage === 'invite';
    $('[data-act="change"]').hidden = stage !== 'result';
    const sample = $('[data-act="preview"]');
    if (sample) { // 누른 듣기 버튼이 막히면 포커스가 창 밖으로 빠지므로 소리 버튼으로 옮깁니다(Web Audio가 없는 기기).
      sample.innerHTML = previewLabel(previewing);
      if (muted && document.activeElement === sample) sound.focus(); sample.disabled = muted;
    }
  }

  function quiet() { stopTrialAudio(); previewing = false; }
  function stop() { clearInterval(timer); quiet(); }

  function show(next, html) {
    stop();
    if (next === 'run' || next === 'ready') summary = null;
    stage = dlg.dataset.step = next;
    if (typeof html === 'string') body.innerHTML = html;
    else body.replaceChildren(html);
    body.scrollTop = 0;
    updateSound();
    if (!dlg.open) dlg.showModal();
    aim($('#tr-title'));
  }
  function prepare() {
    answers = picks = rows = cell = null;
    show('ready', ready(subject, seed === today()));
  }
  function audioDone(text, unavailable = false) {
    previewing = false; muted ||= unavailable;
    updateSound(); message(text);
  }
  function preview() {
    message('');
    if (previewing) quiet();
    else { previewing = true; playTrialAudio(subject, true, audioDone); }
    updateSound();
  }

  function point(index, choice, focus) {
    rows[current]?.classList.remove('tr-current');
    cell?.setAttribute('tabindex', '-1');
    current = index;
    const row = rows[index];
    row.classList.add('tr-current');
    cell = row.querySelector(`[data-pick="${choice || picks[index] || 1}"]`);
    cell.tabIndex = 0;
    if (focus) cell.focus();
    const board = $('.tr-board');
    if (board.scrollHeight > board.clientHeight + 1) row.scrollIntoView({ block: 'nearest' });
  }

  // 백그라운드에서는 타이머와 음원을 모두 멈추되 화면으로 돌아올 때 실제 지난 시간을 반영합니다.
  const elapsed = () => Math.min(LIMIT, Math.max(performance.now() - began, Date.now() - wall));
  function finish() {
    if (stage !== 'run') return;
    const ms = elapsed();
    summary = { count: picks.filter((v, i) => v === answers[i]).length, elapsed: ms };
    show('result', result(subject, answers, picks, ms, previous));
    answers = picks = rows = cell = null;
  }
  function tick() {
    const left = LIMIT - elapsed();
    if (left <= 0) return finish();
    const sec = Math.ceil(left / 1000);
    const clock = $('.tr-clock'), stamp = '00:' + String(sec).padStart(2, '0');
    if (clock.textContent !== stamp) {
      clock.textContent = stamp;
      clock.setAttribute('aria-label', `남은 시간 ${sec}초`);
      if (sec === 10 || sec === 5) $('.tr-live').textContent = `${sec}초 남았습니다.`;
      clock.classList.toggle('tr-low', sec <= 5);
    }
    $('.tr-track i').style.transform = `scaleX(${left / LIMIT})`;
  }
  function start() {
    previous = summary;
    answers = setAnswers(seed, subject);
    picks = Array(10).fill(0);
    show('run', exam(subject, answers));
    rows = [...dlg.querySelectorAll('[data-row]')];
    point(0);
    began = performance.now(); wall = Date.now();
    timer = setInterval(tick, 100);
    if (!muted) playTrialAudio(subject, false, audioDone);
  }

  function mark(index, n, keyboard) {
    if (elapsed() >= LIMIT) return finish();
    picks[index] = picks[index] === n ? 0 : n;
    for (const b of rows[index].querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.dataset.pick === picks[index]));
    const count = picks.filter(Boolean).length;
    $('.tr-count b').textContent = count;
    const submit = $('[data-act="finish"]');
    submit.disabled = !count;
    const next = picks.indexOf(0, index + 1);
    point(!picks[index] || count === 10 ? index : next >= 0 ? next : picks.indexOf(0), null, keyboard);
    const live = $('.tr-live');
    if (count === 10) { live.textContent = ALL_MARKED; if (keyboard) submit.focus(); }
    else if (live.textContent === ALL_MARKED) live.textContent = ''; // 다시 10칸을 채우면 또 알립니다.
  }

  async function inviteFriend(button, share) {
    // 원래 주소의 매개변수·점수·답은 공유하지 않습니다.
    const url = new URL('intro.html?' + new URLSearchParams({ set: seed, subject }) + '#trial', location.href).href;
    const field = $('.tr-copy input');
    busy = button;
    try {
      if (share) await shareTrial(url);
      else await navigator.clipboard.writeText(url);
      if (!button.isConnected) return;
      field.hidden = true;
      message(share ? '' : '도전 링크를 복사했습니다.');
    } catch (err) {
      if (!button.isConnected || (share && err?.name === 'AbortError')) return;
      message('링크를 선택했습니다. 직접 복사해 주세요.');
      field.value = url; field.hidden = false;
      field.focus(); field.select(); field.scrollIntoView({ block: 'nearest' });
    } finally { if (busy === button) busy = null; }
  }
  // 글꼴을 기다려야 하면 저장이 끝난 뒤 결과를 안내합니다. 기다리는 동안 다시 눌러도 한 장만 저장합니다.
  function saveImage(button, own) {
    const status = $(own ? '.tr-receipt' : '.tr-msg');
    const done = ok => {
      if (busy === button) busy = null;
      status.textContent = ok === false ? '이미지 저장에 실패했습니다. 화면을 캡처해 주세요.' : (own ? '점수 카드' : '초대장') + ' 다운로드를 요청했습니다.';
      if (status.isConnected) status.scrollIntoView({ block: 'nearest' });
    };
    let job;
    try { job = saveTrialImage(subject, seed, own ? summary : null, $('.tr-logo img'), $('.tr-buddy')); } catch { return done(false); }
    if (typeof job?.then !== 'function') return done();
    busy = button; status.textContent = '이미지를 준비하고 있습니다.';
    job.then(done, () => done(false));
  }

  dlg.addEventListener('change', e => {
    if (!e.target.matches('select')) return;
    subject = validSubject(e.target.value);
    quiet(); updateSound(); message('');
  });
  dlg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || b === busy) return;
    // 두 번 누름의 두 번째가 화면이 바뀐 뒤 그 자리의 새 버튼에 닿으면 무시합니다(시작 직후 마킹, 완료 직후 재도전 등).
    // 공유·저장은 같은 버튼의 두 번째도 버립니다(공유 창이 열린 중이라는 오류, 이미지 두 장).
    if (e.detail > 1 && pressed && (pressed === b ? /^(share|save|invite-save)$/.test(b.dataset.act) : !pressed.isConnected || pressed.hidden)) return;
    pressed = b;
    const act = b.dataset.act;
    if (act === 'close') return close();
    if (act === 'sound') {
      muted = !muted; if (muted) quiet();
      updateSound(); message(!muted && stage === 'run' ? '다음 도전부터 소리가 납니다.' : '');
    }
    if (act === 'preview') preview();
    if (act === 'start' || act === 'retry') start();
    if (act === 'finish') finish();
    if (act === 'change') prepare();
    if (act === 'copy' || act === 'share') inviteFriend(b, act === 'share');
    if (act === 'qr') {
      card = body.firstElementChild;
      show('invite', invite(subject));
      try { drawTrial($('canvas').getContext('2d'), 0, 0, 8, seed, subject); } catch {
        $('canvas').hidden = $('[data-act="invite-save"]').hidden = true;
        $('.tr-instructions').textContent = 'QR을 표시할 수 없습니다. 초대 링크를 복사해 주세요.';
      }
    }
    if (act === 'back') backToCard();
    if (act === 'save' || act === 'invite-save') saveImage(b, act === 'save');
    if (b.dataset.pick) mark(+b.closest('[data-row]').dataset.row, +b.dataset.pick, e.detail === 0);
  });

  dlg.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    // Enter를 누르고 있으면 버튼이 계속 눌려 여러 문항이 한꺼번에 마킹됩니다.
    if (e.key === 'Enter' && e.repeat && e.target.closest('button')) return e.preventDefault();
    if (e.key === 'Tab') {
      const all = [...dlg.querySelectorAll('button, a, select, input')].filter(el => el.tabIndex >= 0 && !el.disabled && !el.hidden);
      if (e.shiftKey && e.target === all[0]) { e.preventDefault(); all.at(-1).focus(); }
      if (!e.shiftKey && e.target === all.at(-1)) { e.preventDefault(); all[0].focus(); }
      return;
    }
    if (stage !== 'run') return;
    const k = e.key;
    if (/^[1-5]$/.test(k)) {
      e.preventDefault();
      if (!e.repeat) mark(current, +k, true);
    } else if (k === 'Backspace' || k === 'Delete') {
      e.preventDefault();
      if (!e.repeat) mark(k === 'Backspace' && !picks[current] && current ? current - 1 : current, 0, true);
    } else if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      point(Math.min(9, Math.max(0, current + (k === 'ArrowDown' ? 1 : -1))), null, true);
    } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      e.preventDefault();
      point(current, Math.min(5, Math.max(1, +cell.dataset.pick + (k === 'ArrowRight' ? 1 : -1))), true);
    }
  });

  function backToCard() {
    show('result', card);
    card = null;
    $('[data-act="qr"]').focus();
  }
  function dismiss() {
    stop();
    answers = picks = rows = cell = stage = summary = previous = card = null;
    dlg.close();
    body.replaceChildren();
    aim(opener?.isConnected ? opener : document.querySelector('[data-trial]'));
    opener = null;
  }
  function close() {
    dismiss();
    if (history.state?.mdTrial) return history.back();
    // 공유 링크로 바로 들어온 경우 이전 사이트로 이탈하지 않습니다.
    const url = new URL(location.href);
    url.hash = '';
    url.searchParams.delete('set');
    url.searchParams.delete('subject');
    history.replaceState(history.state, '', url);
  }
  function route() {
    if (location.hash !== '#trial') {
      if (dlg.open) dismiss();
      return;
    }
    if (dlg.open) return;
    stopSound?.();
    const params = new URL(location.href).searchParams;
    const n = params.get('set');
    seed = /^[0-9]{1,8}$/.test(n) ? n : today();
    subject = validSubject(params.get('subject'));
    prepare();
  }
  // 취소를 막을 수 없는 Esc(사용자 동작 없이 거듭 누름)는 브라우저가 창을 바로 닫으므로 체험도 함께 정리합니다.
  dlg.addEventListener('cancel', e => { e.preventDefault(); stage === 'invite' && e.cancelable ? backToCard() : close(); });
  dlg.addEventListener('close', () => { if (stage && !dlg.open) close(); });
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-trial]');
    if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const url = new URL(a.getAttribute('href') || '#trial', location.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname || url.hash !== '#trial') return;
    e.preventDefault();
    opener = a;
    if (location.hash !== '#trial') history.pushState({ ...history.state, mdTrial: true }, '', url);
    route();
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  window.addEventListener('pagehide', () => { if (dlg.open) dismiss(); });
  window.addEventListener('pageshow', route);
  document.addEventListener('visibilitychange', () => {
    if (!dlg.open) return;
    stop(); updateSound();
    if (document.visibilityState === 'visible' && stage === 'run') {
      tick();
      if (stage === 'run') timer = setInterval(tick, 100);
    }
  });
  route();
}
