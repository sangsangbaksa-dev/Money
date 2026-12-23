// 화면 꺼짐 방지(Wake Lock). 시험 중과 집중 타이머에서 켜요
let wakeLock = null, wantAwake = false;
export async function keepAwake(on) {
  wantAwake = on;
  if (wakeLock?.released) wakeLock = null; // 브라우저가 이미 푼 잠금은 버려요
  try {
    if (on && !wakeLock && navigator.wakeLock && document.visibilityState !== 'hidden') { const l = await navigator.wakeLock.request('screen'); if (!wantAwake || wakeLock) { l.release?.(); return; } wakeLock = l; l.addEventListener?.('release', () => { if (wakeLock !== l) return; wakeLock = null; if (wantAwake && document.visibilityState === 'visible') keepAwake(true); }); } // 화면이 보이는 중에 브라우저가 풀면 다시 켜요
    else if (!on && wakeLock) { const l = wakeLock; wakeLock = null; await l.release?.(); }
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { wakeLock = null; return; } // 숨겨지면 브라우저가 잠금을 풀어요
  if (wantAwake) keepAwake(true);
});
