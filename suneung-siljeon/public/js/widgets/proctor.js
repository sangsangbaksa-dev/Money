// 감독관이 다가와 확인하고 돌아가는 6초. 소개 화면과 시험 중 안내에서 같이 씁니다.
export const visitSeconds = 6;
export const signStart = 1.8, signDuration = 1.8;
const ink = 'M5 27C12 14 31 -3 29 9S6 43 13 29Q26 10 43 12C47 16 27 35 37 28L51 18Q43 36 60 21T69 23Q63 29 72 26L88 18Q86 25 74 30C56 35 25 34 19 36L98 28';

export function signature() {
  return `<path d="${ink}" pathLength="1" fill="none" stroke="#184692" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 2" stroke-dashoffset="1"/>`;
}

export function signingHand() {
  return '<image href="img/exam-proctor.webp" x="-18" y="-596" width="1774" height="887" style="filter:drop-shadow(-8px 16px 13px #14101945)"/>';
}

const clamp = t => Math.min(1, Math.max(0, t));
const smooth = t => t * t * (3 - 2 * t);
// 같은 경로 위에서 펜촉과 서명을 맞추고, 펜을 들면 종이 밖으로 이동합니다.
export function signAt(path, hand, t) {
  const progress = clamp((t - signStart) / signDuration);
  path.setAttribute('stroke-dashoffset', 1 - progress);
  path.style.visibility = progress ? 'visible' : 'hidden';
  const away = smooth(clamp((signStart - t) / .65)) + smooth(clamp((t - signStart - signDuration) / .7));
  hand.style.display = away >= 1 ? 'none' : '';
  if (away >= 1) return;
  const point = path.getPointAtLength(path.getTotalLength() * progress);
  const angle = -93 + progress * 10 - away * 12;
  hand.setAttribute('transform', `translate(${point.x + away * 45} ${point.y - away * 230}) rotate(${angle}) scale(.31)`);
}

export function showVisit(banner) {
  const card = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  card.setAttribute('viewBox', '-15 -8 130 56');
  card.setAttribute('aria-hidden', 'true');
  card.setAttribute('class', 'proctor-sign');
  card.innerHTML = signature() + signingHand();
  banner.prepend(card);
  const field = document.querySelector('#omr .sign > span');
  const imprint = field && card.cloneNode(true);
  if (imprint) {
    imprint.lastElementChild.remove();
    field.replaceChildren(imprint);
  }
  const start = performance.now(), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frame = now => {
    if (!card.isConnected || banner.hidden) {
      imprint?.firstElementChild.setAttribute('stroke-dashoffset', 0);
      return;
    }
    const t = still ? visitSeconds : (now - start) / 1000;
    signAt(card.firstElementChild, card.lastElementChild, t);
    if (imprint) imprint.firstElementChild.setAttribute('stroke-dashoffset', card.firstElementChild.getAttribute('stroke-dashoffset'));
    if (t < visitSeconds) requestAnimationFrame(frame);
  };
  frame(start);
}
