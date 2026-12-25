// 화면 꺼짐 방지(Wake Lock). 시험 중과 집중 타이머에서 켜요
let wakeLock = null, wantAwake = false, retries = 0, pending = 0;
const MAX_RETRY = 3; // 브라우저가 잠금을 곧바로 계속 풀면 이만큼만 다시 켜고 멈춰요
async function acquire(on) {
  wantAwake = on;
  if (wakeLock?.released) wakeLock = null; // 브라우저가 이미 푼 잠금은 버려요
  try {
    if (on && !wakeLock && navigator.wakeLock && document.visibilityState !== 'hidden') {
      let l; pending++;
      try { l = await navigator.wakeLock.request('screen'); } finally { pending--; }
      if (!wantAwake || wakeLock || l.released || document.visibilityState === 'hidden') { await l.release?.(); return; } // 끈 뒤에 늦게 온 잠금, 겹친 잠금은 바로 풀어요
      wakeLock = l; const t0 = Date.now();
      l.addEventListener?.('release', () => {
        if (wakeLock !== l) return;
        wakeLock = null;
        if (Date.now() - t0 > 10000) retries = 0; // 오래 유지됐으면 새로 세요
        // 화면이 보이는 중에 브라우저가 풀면 다시 켜요
        if (wantAwake && document.visibilityState === 'visible' && retries++ < MAX_RETRY) acquire(true);
      });
    } else if (!on && wakeLock) { const l = wakeLock; wakeLock = null; await l.release?.(); }
  } catch {}
}
export function keepAwake(on) { retries = 0; return acquire(on); }
// 시험 시계를 보는 수험생에게 잠금 가능 여부를 그대로 알립니다.
export function wakeLockState() {
  if (!wantAwake) return 'off';
  if (document.visibilityState === 'hidden') return 'hidden';
  if (!navigator.wakeLock) return 'unsupported';
  if (wakeLock && !wakeLock.released) return 'active';
  return pending ? 'pending' : 'unavailable';
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { const l = wakeLock; wakeLock = null; if (l && !l.released) l.release?.()?.catch?.(() => {}); return; } // 브라우저가 늦게 풀어도 남기지 않아요
  if (wantAwake) { retries = 0; acquire(true); }
});
