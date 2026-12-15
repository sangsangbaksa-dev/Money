// 시험 결과 카드: 1080x1350 PNG를 그려서 공유하거나 저장해요 (의존성 없음)
// shareCard({ subject, title, choice, score, max, right, total, used, date })
// 돌려주는 값: 'shared' | 'saved' | 'cancel' | 'fail'
const W = 1080, H = 1350;
const C = { bg: '#f4f1ea', ink: '#1a1a1a', ink2: '#5c5a55', line: '#d9d3c7', acc: '#d93a2b' };
const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
const pad = n => String(n).padStart(2, '0');
const mmss = s => { s = Math.max(0, Math.round(+s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}시간 ${m}분` : `${m}분 ${pad(s % 60)}초`; };
const ymd = d => { const t = d ? new Date(`${d}T00:00:00`) : new Date(); return Number.isNaN(+t) ? String(d) : `${t.getFullYear()}. ${t.getMonth() + 1}. ${t.getDate()}.`; };

function fit(x, text, max, size, weight) {
  let s = size;
  do { x.font = `${weight} ${s}px ${FONT}`; if (x.measureText(text).width <= max) break; s -= 4; } while (s > 24);
  return text;
}

function draw(cv, d) {
  const x = cv.getContext('2d');
  const L = 96, R = W - 96;
  x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
  x.textBaseline = 'alphabetic'; x.textAlign = 'left';

  // 머리: 앱 이름 + 날짜
  x.fillStyle = C.acc; x.fillRect(L, 120, 16, 56);
  x.fillStyle = C.ink; x.font = `800 52px ${FONT}`; x.fillText('마킹데이', L + 36, 170);
  x.fillStyle = C.ink2; x.font = `500 34px ${FONT}`; x.textAlign = 'right'; x.fillText(ymd(d.date), R, 166);
  x.textAlign = 'left';
  x.fillStyle = C.ink; x.fillRect(L, 228, R - L, 4);

  // 과목 · 교시
  const sub = [d.subject, d.choice].filter(Boolean).join(' · ') || '실전 연습';
  x.fillStyle = C.ink; fit(x, sub, R - L, 64, 800); x.fillText(sub, L, 340);
  if (d.title && d.title !== d.subject) { x.fillStyle = C.ink2; fit(x, d.title, R - L, 38, 500); x.fillText(d.title, L, 400); }

  // 점수
  const sc = String(d.score ?? '-');
  x.fillStyle = C.ink; x.font = `800 260px ${FONT}`; x.fillText(sc, L - 8, 720);
  const sw = x.measureText(sc).width;
  x.fillStyle = C.ink2; x.font = `600 64px ${FONT}`; x.fillText(`/ ${d.max ?? '-'}점`, L + sw + 16, 720);
  x.fillStyle = C.acc; x.fillRect(L, 760, 120, 10);

  // 정보 줄
  const rows = [['맞힌 문항', d.total ? `${d.right ?? 0} / ${d.total}문항` : null], ['걸린 시간', +d.used > 0 ? mmss(d.used) : null]].filter(r => r[1]);
  let y = 880;
  for (const [k, v] of rows) {
    x.fillStyle = C.line; x.fillRect(L, y - 66, R - L, 2);
    x.fillStyle = C.ink2; x.font = `500 38px ${FONT}`; x.textAlign = 'left'; x.fillText(k, L, y);
    x.fillStyle = C.ink; x.font = `700 46px ${FONT}`; x.textAlign = 'right'; x.fillText(v, R, y);
    y += 120;
  }
  x.textAlign = 'left';
  if (rows.length) { x.fillStyle = C.line; x.fillRect(L, y - 66, R - L, 2); }

  // 꼬리
  x.fillStyle = C.ink; x.fillRect(L, H - 190, R - L, 4);
  x.fillStyle = C.ink2; x.font = `500 36px ${FONT}`; x.fillText('마킹데이로 실전 연습했어요', L, H - 112);
}

function download(blob, name) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}

export async function shareCard(data = {}) {
  try { await document.fonts?.ready; } catch { /* 글꼴 없이도 그려요 */ }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  try { draw(cv, data); } catch (e) { console.warn('sharecard', e); return 'fail'; }
  const blob = await new Promise(res => { try { cv.toBlob(res, 'image/png'); } catch { res(null); } });
  if (!blob) return 'fail';
  const name = `markingday-result-${String(data.date || '').replace(/[^\d-]/g, '') || Date.now()}.png`;
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: '마킹데이 시험 결과' }); return 'shared'; }
  } catch (e) { if (e?.name === 'AbortError') return 'cancel'; }
  try { download(blob, name); return 'saved'; } catch { return 'fail'; }
}
