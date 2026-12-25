// 녹음 로딩 중 취소와 이미 예약된 소리 취소를 한 곳에서 처리합니다.
export function soundGroup(stopSource = s => s.stop()) {
  let current;
  const stop = () => {
    if (!current) return;
    const { sources, done } = current;
    current = null;
    for (const src of sources) { try { stopSource(src); } catch {} }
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
      const scheduled = sources.size > 0;
      if (scheduled) await ended;
      return scheduled;
    } finally { if (current === group) stop(); }
  };
  return { play, stop };
}

// 이미 울리는 소리는 한 번에 끊지 않고 감쇠합니다. 아직 시작 전인 소리는 재생하지 않습니다.
export function fadeOut(src, volume, at) {
  try {
    const now = src.context.currentTime;
    if (at >= now) { src.stop(); return; }
    if (volume.cancelAndHoldAtTime) volume.cancelAndHoldAtTime(now);
    else { const value = volume.value; volume.cancelScheduledValues(now); volume.setValueAtTime(value, now); }
    volume.linearRampToValueAtTime(0, now + .012);
    src.stop(now + .014);
  } catch { try { src.stop(); } catch {} }
}

// 재생할 때 정한 위치와 마이크 거리는 유지하고, 조절한 음량은 재생 중·예약 중인 소리에도 반영합니다.
// 미리듣기와 첫 장 넘김은 별도 묶음(group)이므로 방송 중에도 의도한 크기로 들립니다.
export function soundStage(ctx, dryBus, wetBus, level) {
  const live = new Map();
  function stop(src) {
    const shot = live.get(src);
    if (!shot) return;
    live.delete(src);
    fadeOut(src, shot.fade, shot.at);
  }
  function adjust(kind, seconds) {
    for (const s of live.values()) {
      if (!s.kind || (kind && s.kind !== kind)) continue;
      s.volume.setTargetAtTime(s.scale * level(s.kind), ctx.currentTime, seconds);
    }
  }
  function play(b, { seat, kind, group, gain = 1, offset = 0, dur, rate = 1, at = 0, lp, hp, loop }) {
    if (!b || !seat || !(gain > 0) || !(rate > 0)) return;
    const total = b.duration || b.length / ctx.sampleRate;
    offset = Math.max(0, Math.min(offset, total));
    const len = loop ? dur || Infinity : Math.min(dur ?? total, total - offset) / rate;
    if (!(len > 0)) return;

    const t = ctx.currentTime + Math.max(0, at), src = ctx.createBufferSource();
    src.buffer = b;
    if (src.playbackRate) src.playbackRate.value = rate;
    if (loop) { src.loop = true; src.loopStart = loop.start; src.loopEnd = loop.end; }
    const env = ctx.createGain(), v = ctx.createGain(), nodes = [src, env, v];
    const fade = Math.min(loop ? .14 : .055, len / 5);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + fade);
    if (Number.isFinite(len)) {
      env.gain.setValueAtTime(1, t + len - fade);
      env.gain.linearRampToValueAtTime(0, t + len);
    }
    src.connect(env);
    let node = env;
    const filter = (type, freq) => {
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = Math.min(freq, ctx.sampleRate * .49);
      node.connect(f); node = f; nodes.push(f);
    };
    if (hp) filter('highpass', hp);
    filter('lowpass', Math.min(lp || 18000, 16000 / (.55 + seat.dist * .4)) * (seat.back ? .78 : 1));

    const scale = gain / (.55 + seat.dist * .45);
    v.gain.value = scale * (kind ? level(kind) : 1);
    node.connect(v); node = v;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = seat.pan; node.connect(p); node = p; nodes.push(p);
    }
    node.connect(dryBus);
    if (!loop) {
      const send = ctx.createGain(); send.gain.value = .08 + seat.dist * .06;
      node.connect(send); send.connect(wetBus); nodes.push(send);
    }
    live.set(src, { kind, scale, volume: v.gain, fade: env.gain, at: t });
    group?.add(src);
    src.onended = () => {
      live.delete(src);
      for (const n of nodes) n.disconnect();
    };
    src.start(t, offset);
    if (Number.isFinite(len)) src.stop(t + len + .01);
    return src;
  }
  return { play, stop, adjust, stopAll() { for (const src of live.keys()) stop(src); } };
}

const rnd = (a, b) => a + (b - a) * Math.random();
// 본령에 반응한 앞줄, 옆자리, 늦게 펼치는 뒷자리. 초반에 몰리고 끝은 한두 장씩 남습니다.
// 중복되는 책상 저음은 줄이고, 같은 녹음도 시작 위치와 재생 속도를 다르게 합니다.
export function openBooklets(seats, bufs, level, play, lag = 0) {
  const pages = [bufs.page1, bufs.page2, bufs.page3].filter(Boolean);
  if (!pages.length && bufs.page4) pages.push(bufs.page4);
  if (!seats.length || !pages.length || !(level > 0) || lag > 2.5) return;
  const order = [...seats];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  // 첫 무리에서 바로 옆자리 한 장이 또렷하게 들리고 멀리서는 가벼운 마찰음만 남습니다.
  const nearest = order.findIndex(s => s.dist < 1.6);
  if (nearest > 2) [order[nearest], order[2]] = [order[2], order[nearest]];
  // 한 가지 녹음만 준비됐을 때 수십 번 겹치지 않습니다. 확보된 실제 소리만 사용합니다.
  if (pages.length === 1) order.splice(6);
  const first = Math.floor(Math.random() * pages.length);
  order.forEach((seat, i) => {
    const t = .19 + (i / order.length) ** 2.1 * 1.86 + rnd(0, .12);
    const at = Math.max(.01, t - Math.min(lag, .17));
    const b = pages[(first + i) % pages.length];
    // 녹음마다 첫 마찰음 위치가 다릅니다. 모두 같은 지점에서 겹치면 쿵 하는 소리가 납니다.
    const offset = b === bufs.page1 ? rnd(.34, .78) : b === bufs.page2 ? rnd(.02, .4) : b === bufs.page3 ? rnd(.16, .5) : 0;
    const near = seat.dist < 1.6;
    play(b, { seat, at, gain: level * rnd(1.65, 2.32), offset,
      dur: rnd(1.12, 1.58), rate: rnd(.91, 1.16), hp: near ? 310 : 500, lp: near ? 12500 : 7600 });
    if (i % 6 === 2 && bufs.page4 && b !== bufs.page4) play(bufs.page4, {
      seat, at: at + rnd(.14, .55), gain: level * .5, rate: rnd(.9, 1.2), hp: 370,
    });
  });
}
