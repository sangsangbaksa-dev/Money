import { drawCode } from './qr.js';
import { recordCountEvidence, recordScoreEvidence } from './exam-record.js';
import { validDay } from './calendar-day.js';

// 선택한 항목으로만 1080×1350 PNG를 만듭니다. 저장과 전송은 사용자가 직접 누른 뒤에만 합니다.
const W = 1080, H = 1350;
const C = { ink: '#101c38', ink2: '#506082', line: '#d6dff0', acc: '#264ff2' };
const FONT = '"Pretendard Variable", "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
const pad = n => String(n).padStart(2, '0');
const mmss = s => { s = Math.max(0, Math.round(+s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}시간 ${m}분` : `${m}분 ${pad(s % 60)}초`; };
const dateLabel = s => validDay(s) ? s.split('-').map(Number).join('. ') + '.' : '날짜 미확인';
const txt = v => (v == null ? '' : String(v).slice(0, 300)).replace(/\s+/g, ' ').trim();
const scoreText = n => String(+n.toFixed(2));

// 글자 크기를 min까지 줄여 보고, 그래도 넘치면 끝을 …로 잘라요
function fit(x, text, max, size, weight, min = 28) {
  let s = size;
  for (;;) { x.font = `${weight} ${s}px ${FONT}`; if (x.measureText(text).width <= max || s - 4 < min) break; s -= 4; }
  if (x.measureText(text).width <= max) return text;
  const ch = [...text.slice(0, 140)];
  while (ch.length && x.measureText(ch.join('') + '…').width > max) ch.pop();
  return ch.join('').trimEnd() + '…';
}

function draw(cv, d) {
  const x = cv.getContext('2d'); if (!x) throw new Error('canvas 2d');
  const L = 80, R = W - L, description = [];
  const rect = (x0, y, w, h, color) => { x.fillStyle = color; x.fillRect(x0, y, w, h); };
  function label(text, left, y, size, color = C.ink, weight = 600, limit = R - L, anchor = 'left') {
    x.fillStyle = color; x.textAlign = anchor;
    const value = fit(x, text, limit, size, weight);
    x.fillText(value, left, y);
    description.push(value);
  }
  rect(0, 0, W, H, '#fff');
  rect(0, 0, W, 25, C.acc);
  rect(0, 999, W, H - 999, '#f1f5ff');
  label('수능실전', L, 155, 55, C.acc, 850);
  if (d.showTiming !== false) label(dateLabel(d.date), R, 155, 38, C.ink2, 540, 550, 'right');
  rect(L, 210, R - L, 3, C.ink);
  const sub = [txt(d.subject), txt(d.choice)].filter(Boolean).join(' · ') || '실전 연습';
  label(sub, L, 337, 66, C.ink, 800);
  if (txt(d.title) && txt(d.title) !== txt(d.subject) && txt(d.title) !== sub) label(txt(d.title), L, 405, 38, C.ink2, 520);

  const score = recordScoreEvidence(d), count = recordCountEvidence(d);
  const time = d.showTiming !== false && ['number', 'string'].includes(typeof d.used) && Number.isFinite(+d.used) && +d.used > 0 ? mmss(d.used) : '';
  if (d.showScore !== false && score.status === 'verified') {
    const tail = '/ ' + scoreText(score.max) + '점';
    const suffix = fit(x, tail, 360, 62, 650);
    const width = x.measureText(suffix).width;
    const main = fit(x, scoreText(score.score), R - L - width - 36, 256, 850, 80);
    x.fillStyle = C.acc; x.fillText(main, L - 6, 700); description.push(main);
    const left = x.measureText(main).width + L + 26;
    label(tail, left, 698, 62, C.ink2, 650, 360);
    const right = count.right === null ? '확인 필요' : `${count.right} / ${count.total}문항`;
    row('맞힌 문항', right, 829);
    if (time) row('걸린 시간', time, 949);
  } else {
    if (time || sub !== '실전 연습') label(time ? '걸린 시간' : '실전 연습', L, 542, 42, C.ink2, 540);
    label(time || '채점 완료', L, 720, 158, C.acc, 850);
    for (let i = 0; i < 5; i++) {
      const left = L + 42 + i * 109;
      x.lineWidth = 4; x.strokeStyle = C.acc;
      x.beginPath(); x.arc(left, 905, 40, 0, Math.PI * 2);
      if (i === 2) { x.fillStyle = C.acc; x.fill(); } else x.stroke();
      x.font = '650 37px ' + FONT; x.fillStyle = i === 2 ? '#fff' : C.acc; x.textAlign = 'center';
      x.fillText(String(i + 1), left, 919);
    }
  }
  function row(k, v, y) {
    rect(L, y - 83, R - L, 2, C.line);
    label(k, L, y, 39, C.ink2, 510);
    label(v, R, y, 47, C.ink, 700, 620, 'right');
  }
  label('수능 시간표로 함께 연습하기', L, 1163, 46, C.ink, 760, 581);
  label('suneungsiljeon.vercel.app', L, 1233, 37, C.ink2, 550, 581);
  // QR에는 누구나 볼 수 있는 소개 주소만 담습니다.
  drawCode(x, R - 315, 1017, 7, 'intro.html');
  return description.join(' · ');
}

// 웹폰트(Pretendard 동적 서브셋)는 캔버스가 쓰기 전에 필요한 글자만큼 불러 둬요. 최대 1.5초만 기다려요
async function loadFonts(d) {
  const f = document.fonts; if (!f?.load) return;
  const sample = ['수능실전 수능 시간표로 함께 연습하기 채점 완료 확인 필요 맞힌 문항 걸린 시간 분초점 0123456789/·…', d.subject, d.choice, d.title].map(txt).join(' ');
  const jobs = [500, 600, 700, 800].map(w => f.load(`${w} 40px "Pretendard Variable"`, sample).catch(() => {}));
  await Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 1500))]);
}

// 파일 생성과 전송을 분리합니다. 미리 본 이미지가 준비된 뒤 누른 동작만 실행합니다.
export async function makeResultCard(input, preview) {
  const data = input && typeof input === 'object' ? input : {};
  try { await loadFonts(data); } catch { /* 기본 글꼴로 그립니다. */ }
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  try {
    const description = draw(canvas, data);
    if (typeof canvas.toBlob !== 'function' || (preview && !preview(canvas, description))) return null;
    const blob = await new Promise(resolve => {
      const stop = setTimeout(() => resolve(null), 10000);
      const finish = png => { clearTimeout(stop); resolve(png); };
      try { canvas.toBlob(finish, 'image/png'); } catch { finish(null); }
    });
    if (!blob) return null;
    const name = data.showTiming !== false && validDay(data.date) ? 'suneungsiljeon-' + data.date + '.png' : 'suneungsiljeon.png';
    const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
    return { blob, file, name };
  } catch { return null; }
}
