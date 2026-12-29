// 첫 방문에는 표지만 받습니다. 영상과 재생 위치는 계정이나 시험 기록에 저장하지 않습니다.
export function initFilm(dialog, beforePlay, afterClose) {
  const open = document.getElementById('film-open');
  if (!dialog?.showModal || !open) return;
  const video = dialog.querySelector('video'), text = dialog.querySelector('details');
  const retry = dialog.querySelector('#film-retry'), message = dialog.querySelector('[role="status"]');
  const steps = [...dialog.querySelectorAll('[data-film-at]')].reverse();
  const clip = 'media/practice-24.mp4';
  let revision = 0, start = 0, slow, back = false, returnTo;
  const status = (note = '', failed = false) => {
    clearTimeout(slow);
    message.textContent = note;
    retry.hidden = !failed;
    if (failed) text.open = true;
  };
  function highlight() {
    const current = steps.find(button => video.currentTime >= +button.dataset.filmAt);
    for (const button of steps) {
      if (button === current) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    }
  }
  function failed() {
    if (!dialog.open || !video.hasAttribute('src')) return;
    status(navigator.onLine ? '영상을 재생하지 못했습니다. 아래 설명으로도 연습할 수 있습니다.' :
      '인터넷 연결이 필요합니다. 아래에 영상 내용을 적었습니다.', true);
  }
  function loading() {
    clearTimeout(slow);
    slow = setTimeout(() => {
      if (dialog.open && !video.error && !video.paused) status('영상을 불러오고 있습니다. 연결이 느리면 글로 읽을 수 있습니다.', true);
    }, 9000);
  }
  function play(position = 0, reload = false) {
    const attempt = ++revision;
    start = position;
    status();
    if (reload || video.error || !video.hasAttribute('src')) {
      video.src = clip;
      video.load();
    }
    if (video.readyState >= 1) video.currentTime = position;
    loading();
    video.play().catch(err => {
      if (revision !== attempt || !dialog.open || err.name === 'AbortError') return;
      if (err.name === 'NotAllowedError') status('영상의 재생 버튼을 눌러 주세요.');
      else failed();
    });
  }
  video.addEventListener('loadedmetadata', () => {
    if (dialog.open && start) video.currentTime = start;
  });
  video.addEventListener('timeupdate', highlight);
  video.addEventListener('playing', () => status());
  video.addEventListener('waiting', loading);
  video.addEventListener('error', failed);
  for (const step of steps) step.onclick = () => play(+step.dataset.filmAt);
  retry.onclick = () => play(start, true);
  open.hidden = false;
  open.onclick = () => {
    if (dialog.open) return;
    returnTo = { url: location.href, width: innerWidth, top: open.getBoundingClientRect().top };
    beforePlay();
    text.open = false;
    dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('.film-guide').scrollTop = 0;
    try {
      if (!history.state?.practiceFilm) history.pushState({ ...history.state, practiceFilm: true }, '', location.href);
      back = true;
    } catch { back = false; }
    highlight();
    play();
  };
  const close = () => {
    if (!dialog.open) return;
    ++revision;
    video.pause();
    dialog.close();
    video.removeAttribute('src');
    video.load();
    status();
    if (back && history.state?.practiceFilm) history.back();
    back = false;
    if (document.visibilityState === 'visible') open.focus({ preventScroll: true });
    afterClose();
  };
  dialog.querySelector('#film-close').onclick = close;
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && dialog.open) video.pause();
  });
  window.addEventListener('popstate', () => {
    back = false;
    close();
    // #consult 등으로 진입한 브라우저가 원래 앵커로 이동한 뒤, 재생 버튼으로 돌아갑니다.
    const origin = returnTo;
    returnTo = null;
    if (!origin) return;
    requestAnimationFrame(() => {
      if (dialog.open || document.hidden || location.href !== origin.url) return;
      open.focus({ preventScroll: true });
      if (innerWidth !== origin.width) open.scrollIntoView({ block: 'center', behavior: 'instant' });
      else window.scrollBy({ top: open.getBoundingClientRect().top - origin.top, behavior: 'instant' });
    });
  });
  window.addEventListener('pagehide', () => { returnTo = null; back = false; close(); });
}
