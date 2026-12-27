// 화면 모션. 글자와 값은 처음부터 완성된 채로 두고 움직임만 얹어요(화면낭독기·검사가 중간값을 읽지 않게).
// 시험 화면에서는 부르지 않고(router.js), '동작 줄이기'를 켠 기기에서도 하지 않아요.
const ROLL = '.tile:not(.txt) b,.dash-stats b,.dash-goal b,.scorebig strong,[data-roll]';
export const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion:reduce)').matches;

// 숫자를 한 자리씩 아래에서 밀어 올려요. 끝나면 원래 글자로 되돌려요
export function roll(el, delay = 0) {
  if (!el || calm() || el.dataset.rolling) return;
  const node = [...el.childNodes].find(n => n.nodeType === 3 && /\d/.test(n.data)); if (!node) return;
  const box = document.createElement('span'); box.className = 'roll';
  [...node.data].forEach((c, i) => {
    const s = document.createElement('span'); s.textContent = c;
    if (/\d/.test(c)) s.style.animationDelay = delay + i * 45 + 'ms'; else s.className = 'still';
    box.append(s);
  });
  el.dataset.rolling = '1'; node.replaceWith(box);
  setTimeout(() => { if (box.isConnected) box.replaceWith(node); delete el.dataset.rolling; }, delay + box.childNodes.length * 45 + 650);
}

// 선 그래프는 그려지는 순서대로, 막대는 자라나게(css/motion.css). 화면에 처음 들어왔을 때 한 번만 불러요
export function playScreen(root) {
  if (!root?.querySelectorAll || calm()) return;
  // 진입 직후 필터로 교체된 카드가 다시 떠오르지 않게 처음 보인 카드만 표시해요.
  for (const el of root.children ?? []) el.dataset.rise = '';
  const h = typeof innerHeight === 'number' ? innerHeight : 0;
  let n = 0;
  for (const el of root.querySelectorAll(ROLL)) if (el.getBoundingClientRect().top < h) roll(el, 80 + n++ * 60);
  for (const p of root.querySelectorAll('svg .draw')) p.setAttribute('pathLength', '1');
}
