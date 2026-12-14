// 화면 꺼짐 방지(Wake Lock). 시험 중과 집중 타이머에서 켜요
let wakeLock = null, wantAwake = false;
export async function keepAwake(on) {
  wantAwake = on;
  try {
    if (on && !wakeLock && navigator.wakeLock && document.visibilityState !== 'hidden') { const l = await navigator.wakeLock.request('screen'); if (!wantAwake || wakeLock) { l.release?.(); return; } wakeLock = l; l.addEventListener?.('release', () => { if (wakeLock === l) wakeLock = null; }); }
    else if (!on && wakeLock) { const l = wakeLock; wakeLock = null; await l.release?.(); }
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { wakeLock = null; return; } // 숨겨지면 브라우저가 잠금을 풀어요
  if (wantAwake) keepAwake(true);
});
