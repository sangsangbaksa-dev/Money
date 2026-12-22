// 녹음 로딩 중 취소와 이미 예약된 소리 취소를 한 곳에서 처리합니다.
export function soundGroup() {
  let current;
  const stop = () => {
    if (!current) return;
    const { sources, done } = current;
    current = null;
    for (const src of sources) { try { src.stop(); } catch {} }
    done();
  };
  const play = async (loaded, schedule) => {
    stop();
    const sources = new Set();
    let done;
    const ended = new Promise(resolve => { done = resolve; });
    const group = current = { sources, done };
    try {
      await Promise.race([loaded, ended]);
      if (current !== group) return;
      schedule(sources);
      for (const s of sources) s.addEventListener('ended', () => {
        sources.delete(s);
        if (!sources.size) done();
      }, { once: true });
      if (sources.size) await ended;
    } finally { if (current === group) stop(); }
  };
  return { play, stop };
}

const rnd = (a, b) => a + (b - a) * Math.random();
// 본령에 반응한 앞줄, 옆자리, 늦게 펼치는 뒷자리. 초반에 몰리고 끝은 한두 장씩 남습니다.
// 중복되는 책상 저음은 줄이고, 같은 녹음도 시작 위치와 재생 속도를 다르게 합니다.
export function openBooklets(seats, bufs, level, play, lag) {
  const pages = [bufs.page1, bufs.page2, bufs.page3].filter(Boolean);
  if (!pages.length && bufs.page4) pages.push(bufs.page4);
  if (!pages.length || !level || lag > 2.5) return;
  const order = [...seats];
  for (let i = order.length - 1; i; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.forEach((seat, i) => {
    const t = .18 + (i / order.length) ** 2.2 * 1.85 + rnd(0, .14);
    const at = Math.max(.01, t - Math.min(lag, .15));
    const b = pages[i % pages.length];
    const near = seat.dist < 1.6;
    play(b, { seat, at, gain: level * rnd(1.65, 2.32), offset: rnd(.02, .37),
      dur: rnd(1.25, 1.92), rate: rnd(.88, 1.21), hp: near ? 230 : 390, lp: near ? 12500 : 7200 });
    if (i % 4 === 0 && bufs.page4) play(bufs.page4, {
      seat, at: at + rnd(.14, .52), gain: level * .7, rate: rnd(.9, 1.2), hp: 280,
    });
  });
}
