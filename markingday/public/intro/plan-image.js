import { drawCode } from './qr.js';
import { artReady, artLoad } from './trial-image.js?v=154';

// 기기 안에서만 만드는 세로형 시간표입니다. 이름, 날짜별 기록, 현재 주소를 담지 않습니다.
// 글꼴과 이미지가 준비돼 있으면 바로 저장하고(실패하면 오류), 기다려야 하면 성공 여부를 Promise로 돌려줍니다.
export function savePlan(plan) {
  const canvas = document.createElement('canvas');
  const n = plan.rows.filter(row => row.spec).length;
  canvas.width = 1080;
  canvas.height = 530 + 120 * n + 64 * (n - 1);
  const ctx = canvas.getContext('2d');
  const ink = '#121f43', muted = '#4b6081', blue = '#2852ee';
  const face = '"Pretendard Variable",Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  const used = new Set();
  function text(value, x, y, size, weight, color, align = 'left', width = 956) {
    for (const ch of value) used.add(ch);
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px ${face}`;
    ctx.textAlign = align;
    ctx.fillText(value, x, y, width);
  }
  function rect(x, y, width, height, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  }

  const symbol = document.querySelector('.brand img');
  const buddy = document.getElementById('plan-buddy');
  const loaded = img => img?.complete && img.naturalWidth;

  function paint() {
    rect(0, 0, 1080, canvas.height, '#fff');
    rect(0, 0, 1080, 332, blue);
    if (loaded(symbol)) ctx.drawImage(symbol, 55, 30, 68, 68);
    text('마킹데이', loaded(symbol) ? 130 : 62, 79, 38, 820, '#fff');
    text(`2028 수능 연습 시간표  ·  ${plan.label}`, 749, 78, 32, 670, '#fff', 'right', 425);
    text(`${plan.start} → ${plan.end}`, 58, 194, 78, 820, '#fff', 'left', 702);
    text(`${plan.custom ? '내 연습 시각' : '일반 수험생 기준'}  ·  쉬는 시간 포함 ${plan.duration}`, 62, 265, 33, 630, '#e8efff', 'left', 695);
    const query = new URLSearchParams({ range: plan.scope, start: plan.start });
    drawCode(ctx, 795, 54, 5, '2028.html?' + query);
    let y = 357;
    for (const { spec, min, interval, brk } of plan.rows) {
      if (spec) {
        text(spec.period + '교시', 62, y + 73, 33, 710, blue);
        text(spec.name, 200, y + 73, 43, 770, ink, 'left', 350);
        text(interval, 1018, y + 52, 43, 740, ink, 'right', 444);
        text(`${spec.q}문항  ·  ${min}분`, 1018, y + 98, 31, 540, muted, 'right');
        y += 120;
      } else {
        rect(58, y, 964, 64, '#f2f5fc');
        text(brk + '  ·  ' + min + '분', 540, y + 43, 28, 570, muted, 'center');
        y += 64;
      }
    }
    rect(60, y + 31, 960, 2, '#dce4f4');
    text('사회·과학탐구 기준 연습용입니다. 실제 시험장 안내를 확인하세요.', 62, y + 88, 27, 550, muted, 'left', 761);
    if (loaded(buddy)) ctx.drawImage(buddy, 876, y + 46, 139, 105);
    text('QR로 이 시간표 열기', 62, y + 135, 30, 720, blue);
    text('markingday.vercel.app/2028.html', 376, y + 135, 28, 600, muted, 'left', 437);
  }

  function save() {
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    if (!link.href.startsWith('data:image/png')) throw new Error('image');
    link.download = `markingday-2028-${plan.scope}-${plan.start.replace(':', '')}.png`;
    document.body.append(link);
    link.click();
    link.remove();
  }

  paint();
  const sample = [...used].join(''), images = [symbol, buddy];
  if (artReady(sample, images)) return save();
  return artLoad(sample, images).then(() => { paint(); save(); return true; }).catch(() => false);
}
