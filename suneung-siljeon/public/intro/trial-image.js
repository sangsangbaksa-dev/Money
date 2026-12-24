import { SUBJECTS28 } from '../js/domain/data.js';
import { drawCode } from './qr.js';

// 화면에 아직 쓰지 않은 글자는 글꼴 조각을 늦게 받습니다. 받기 전에 그리면 한 줄 안에서 글꼴이 섞입니다.
// 글꼴 기능이 없는 브라우저는 기다리지 않고, 오프라인이거나 느리면 0.8초 뒤 기본 글꼴로 저장합니다.
const FONT = '700 40px "Pretendard Variable"';
function artReady(sample, images) {
  if (images.some(image => image && !image.complete)) return false;
  try { return !document.fonts?.load || document.fonts.check(FONT, sample); } catch { return true; }
}
function artLoad(sample, images) {
  const tasks = images.filter(image => image && !image.complete).map(image => image.decode?.().catch(() => {}));
  if (document.fonts?.load) tasks.push(document.fonts.load(FONT, sample).catch(() => {}));
  return Promise.race([Promise.all(tasks), new Promise(resolve => setTimeout(resolve, 800))]);
}
// 준비돼 있으면 바로 저장합니다(실패하면 오류). 기다려야 하면 성공 여부를 Promise로 돌려줍니다.
// 기다리는 동안 같은 이미지를 다시 누르면 새로 저장하지 않고 진행 중인 저장을 돌려줘, 파일이 두 번 받아지지 않습니다.
const waiting = new Map();
export function artSave(key, sample, images, paint, save) {
  if (waiting.has(key)) return waiting.get(key);
  if (artReady(sample, images)) return save();
  const job = artLoad(sample, images)
    .then(() => { paint(); save(); return true; })
    .catch(() => false)
    .finally(() => waiting.delete(key));
  waiting.set(key, job);
  return job;
}

export function drawTrial(ctx, x, y, scale, seed, subject) {
  const query = new URLSearchParams({ set: seed, subject });
  drawCode(ctx, x, y, scale, 'intro.html?' + query + '#trial');
}

// 초대장에는 세트와 과목만, 본인용 카드에는 일치 개수와 시간까지 표시합니다.
// 이미 화면에 표시한 로고와 콕이를 씁니다. 이미지가 없거나 오프라인이어도 저장할 수 있습니다.
// 저장 방식과 반환값은 artSave와 같습니다.
export function saveTrialImage(subject, seed, summary, logo, buddy) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  const ink = '#121f43', blue = '#2852ee', gray = '#4c5d81', orange = '#ff8a38';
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
  const used = new Set();
  function text(value, x, y, size, weight, color, maxWidth, align = 'left') {
    for (const ch of value) used.add(ch);
    ctx.font = `${weight} ${size}px ${face}`;
    ctx.letterSpacing = `-${size * .035}px`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y, maxWidth);
    return Math.min(ctx.measureText(value).width, maxWidth);
  }
  function art(image, x, y, side) {
    if (!image?.complete || !image.naturalWidth) return false;
    ctx.drawImage(image, x, y, side, side);
    return true;
  }
  // 문항의 답이나 마킹 위치가 유출되지 않는 빈 답안지입니다.
  function sheet(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.1);
    box(0, 10, 400, 232, 18, '#203d9615');
    box(0, 0, 400, 232, 18, 'white');
    const red = '#c53c52';
    box(26, 22, 348, 4, 2, red);
    for (let row = 0; row < 3; row++) {
      const top = 60 + row * 52;
      text('0' + (row + 1), 34, top + 10, 28, 740, gray, 42);
      for (let col = 0; col < 5; col++) {
        const left = 110 + col * 60;
        ctx.beginPath();
        ctx.ellipse(left, top, 17, 20, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#df8393'; ctx.lineWidth = 2; ctx.stroke();
        text(String(col + 1), left, top + 8, 22, 640, red, 24, 'center');
      }
    }
    for (let i = 0; i < 16; i++) box(26 + i * 22, 201, 15, 9, 0, ink);
    ctx.restore();
  }

  function paint() {
    ctx.fillStyle = blue;
    ctx.fillRect(0, 0, 1080, 1350);
    box(44, 72, 992, 1206, 52, 'white');
    ctx.save();
    ctx.clip();
    const bg = ctx.createLinearGradient(80, 80, 760, 880);
    bg.addColorStop(0, 'white'); bg.addColorStop(1, '#e3ecff');
    ctx.fillStyle = bg; ctx.fillRect(44, 72, 992, 808);
    ctx.restore();
    // 메신저가 가운데 정사각형만 보여 줘도 로고와 QR 여백을 포함합니다(y=135~1215).
    const branded = art(logo, 110, 153, 72);
    text('수능실전', branded ? 201 : 110, 207, 48, 830, ink, 280);
    text(SUBJECTS28[subject].name, 968, 204, 41, 740, blue, 420, 'right');
    box(110, 258, 858, 3, 1, '#dce5fc');

    if (summary) {
      text('30초 마킹 도전', 106, 362, 76, 830, ink, 770);
      const width = text(String(summary.count), 96, 594, 230, 850, blue, 276);
      text('/ 10', 123 + width, 588, 84, 730, ink, 150);
      text('문항 일치', 110, 669, 47, 720, ink, 376);
      text('소요 시간', 110, 792, 38, 600, gray, 158);
      text((summary.elapsed / 1000).toFixed(1) + '초', 284, 792, 48, 780, ink, 222);
      if (!art(buddy, 522, 364, 470)) sheet(555, 520);
    } else {
      text('10문항 마킹,', 106, 366, 86, 830, ink, 850);
      text('30초면 될까요?', 105, 471, 86, 830, blue, 610);
      const shown = art(buddy, 548, 402, 450);
      sheet(shown ? 125 : 334, 574);
    }
    for (let i = 0; i < 40; i++) box(105 + i * 22, 878, 12, 4, 2, '#c3d0ee');
    for (const x of [44, 1036]) {
      ctx.beginPath(); ctx.arc(x, 880, 28, 0, Math.PI * 2);
      ctx.fillStyle = blue; ctx.fill();
    }

    box(108, 926, 66, 10, 5, orange);
    text('답은 같이, 결과는 각자.', 106, 1010, 53, 830, ink, 525);
    text('카메라로 QR을 비추면', 108, 1082, 38, 590, gray, 515);
    text('같은 10문항이 열립니다.', 108, 1134, 38, 590, gray, 515);
    text('suneungsiljeon.vercel.app', 108, 1191, 32, 700, blue, 480);
    drawTrial(ctx, 679, 893, 7, seed, subject);
  }

  function save() {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    if (!a.href.startsWith('data:image/png')) throw new Error('image');
    a.download = summary ? 'suneungsiljeon-30s.png' : 'suneungsiljeon-invite.png';
    document.body.append(a);
    a.click();
    a.remove();
  }

  paint();
  const name = summary ? `30s|${summary.count}|${summary.elapsed}` : 'invite';
  return artSave(`trial|${name}|${subject}|${seed}`, [...used].join(''), [logo, buddy], paint, save);
}
