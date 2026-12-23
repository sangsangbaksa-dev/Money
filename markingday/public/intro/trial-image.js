import { SUBJECTS28 } from '../js/domain/data.js';
import { drawCode } from './qr.js';

export function drawTrial(ctx, x, y, scale, seed, subject) {
  const query = new URLSearchParams({ set: seed, subject });
  drawCode(ctx, x, y, scale, 'intro.html?' + query + '#trial');
}

// 결과 카드에 일치 개수와 시간은 보이지만, QR에는 세트와 과목만 들어갑니다.
export function saveTrialImage(subject, count, elapsed, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  const ink = '#101c38', blue = '#265cf6', gray = '#516485';
  const face = '"Pretendard Variable",Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  function box(x, y, w, h, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.fill();
  }
  function text(value, x, y, size, weight, color, align = 'left') {
    ctx.font = `${weight} ${size}px ${face}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
    return ctx.measureText(value).width;
  }
  const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, '#386eff'); bg.addColorStop(1, '#143ec3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1350);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.arc(1040, 40, 240 + i * 90, 0, Math.PI * 2);
    ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff38'; ctx.stroke();
  }

  box(72, 72, 936, 968, 48, 'white');
  text('마킹데이', 146, 188, 44, 800, blue);
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.ellipse(776 + i * 36, 170, 11, 15, 0, 0, 2 * Math.PI);
    ctx.lineWidth = 3;
    ctx.strokeStyle = blue;
    if (i === 2) ctx.fill(); else ctx.stroke();
  }
  box(146, 238, 788, 3, 1, '#e1e8f4');
  text('30초 마킹 도전', 146, 359, 82, 820, ink);
  text('일치한 문항', 146, 456, 37, 670, gray);
  const scoreWidth = text(String(count), 136, 697, 266, 820, blue);
  text('/ 10', 172 + scoreWidth, 692, 102, 700, ink);
  box(146, 756, 788, 21, 10, '#e7edfc');
  if (count > 0) box(146, 756, 78.8 * count, 21, 10, blue);
  text('과목', 146, 868, 36, 620, gray);
  text(SUBJECTS28[subject].name, 934, 868, 47, 780, ink, 'right');
  text('소요 시간', 146, 961, 36, 620, gray);
  text((elapsed / 1000).toFixed(1) + '초', 934, 961, 47, 780, ink, 'right');
  text('같은 10문항에 도전하세요', 89, 1152, 50, 780, 'white');
  text('QR로 바로 시작  ·  가입 없이 30초', 91, 1221, 33, 620, 'white');
  text('markingday.vercel.app', 91, 1276, 31, 540, '#d6e3ff');
  drawTrial(ctx, 781, 1081, 5, seed, subject);

  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  if (!a.href.startsWith('data:image/png')) throw new Error('image');
  a.download = 'markingday-30s.png';
  document.body.append(a);
  a.click();
  a.remove();
}
