import { drawCode } from './qr.js';
import { publicPage } from './public-page.js';
import { SUBJECTS28 } from '../js/domain/data.js';
import { subjects } from './trial-view.js?v=154';
publicPage();

const $ = id => document.getElementById(id),
  poses = ['인사', '집중', '환호', '응원', '시간표'],
  sources = [
    'img/mascot/base-512.webp',
    'img/mascot/think-512.webp',
    'img/mascot/happy-512.webp',
    'img/mascot/cheer-512.webp',
    'img/mascot/clock.webp',
  ];
const canvas = $('art'),
  c = canvas.getContext('2d'),
  images = [],
  load = url =>
    new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = no;
      i.src = url;
    });
const titles = Object.fromEntries(subjects.map(key => [key, SUBJECTS28[key].name]));
for (const key of subjects)
  $('subject').add(new Option(SUBJECTS28[key].period + '교시 · ' + titles[key], key));
const requested = new URLSearchParams(location.search).get('subject');
if (subjects.includes(requested)) $('subject').value = requested;
const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
let ready = false,
  art = null,
  logo,
  key = 3,
  h = 1350;
$('day').value = today();
const blue = '#2852ee',
  ink = '#121f43';
function rect(x, y, w, height, r, color) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + height, r);
  c.arcTo(x + w, y + height, x, y + height, r);
  c.arcTo(x, y + height, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}
function txt(t, x, y, size, weight, color = ink, max = 910, align = 'left') {
  c.fillStyle = color;
  c.font =
    weight +
    ' ' +
    size +
    'px "Pretendard Variable",Pretendard,"Malgun Gothic","Apple SD Gothic Neo",sans-serif';
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillText(t, x, y, max);
}
// 시각과 표정은 이미지에만 사용하고 같은 날짜와 과목은 항상 같은 세트를 엽니다.
function params() {
  const day = $('day').value,
    clock = $('time').value,
    sub = $('subject').value;
  if (
    !day ||
    !$('day').validity.valid ||
    !/^\d{4}-\d\d-\d\d$/.test(day) ||
    !$('time').validity.valid ||
    !titles[sub]
  )
    return null;
  const [yy, m, d] = day.split('-').map(Number),
    set = day.replaceAll('-', ''),
    wd = '일월화수목금토'[new Date(Date.UTC(yy, m - 1, d)).getUTCDay()];
  const date = yy + '년 ' + m + '월 ' + d + '일 (' + wd + ')',
    time = clock ? ' ' + clock : '';
  const route = 'intro.html?set=' + set + '&subject=' + sub + '#trial';
  const url = 'https://suneungsiljeon.vercel.app/' + route,
    name = titles[sub];
  const msg =
    date +
    time +
    (clock ? ' (한국 시각)' : '') +
    '\n' +
    name +
    ' 마킹 30초, 열 칸 같이 옮길래?\n링크를 열고 과목은 그대로, 각자 ‘도전 시작’을 눌러 줘. 점수는 각자 확인하자!\n\n' +
    url;
  return { day, clock, date, time, set, sub, route, url, msg, name };
}
function canShareImage() {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [new File([new Uint8Array([0])], 'invite.png', { type: 'image/png' })] });
  } catch { return false; }
}
const filename = () => '수능실전-' + art.name.replace('/', '·') + '-' + art.set + '-' + h + '.png';
let sharing = false;
function draw() {
  if (!ready) return;
  const v = params();
  art = v;
  ['save', 'copy', 'message'].forEach(id => ($(id).disabled = !v));
  const share = canShareImage();
  $('share').hidden = !share;
  $('share').disabled = !v || sharing;
  $('save').classList.toggle('primary', !share);
  $('open').hidden = !v;
  canvas.hidden = !v;
  $('size').textContent = v ? '1080 × ' + h + ' px' : '';
  if (!v) {
    $('note').textContent = '모임 날짜와 시각을 다시 확인하세요.';
    return;
  }
  $('open').href = v.url;
  $('note').textContent = '';
  canvas.height = h;
  canvas.style.setProperty('--ratio', 1080 / h);
  // 세로 사진도 가운데 정사각형을 잘랐을 때 QR과 안내가 모두 남습니다.
  const shift = (h - 1080) / 2;
  canvas.setAttribute(
    'aria-label',
    v.date + v.time + ', ' + v.name + ' 30초 마킹 초대장, ' + poses[key] + '하는 콕이',
  );
  const bg = c.createLinearGradient(0, 0, 1030, h);
  bg.addColorStop(0, '#f7f9ff');
  bg.addColorStop(0.62, '#e7efff');
  bg.addColorStop(1, '#d4dfff');
  c.fillStyle = bg;
  c.fillRect(0, 0, 1080, h);
  c.save();
  c.translate(0, shift);
  const g = c.createRadialGradient(781, 389, 0, 781, 389, 430);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#ffffff00');
  c.fillStyle = g;
  c.fillRect(320, -65, 760, 901);
  c.drawImage(logo, 76, 67, 240, 59);
  txt('스터디 초대장', 995, 112, 38, 690, '#455b80', 415, 'right');
  c.fillStyle = 'rgba(40,82,238,.115)';
  for (let row = 0; row < 9; row++)
    for (let j = 0; j < 9; j++) {
      c.beginPath();
      c.arc(751 + j * 41, 165 + row * 42, 3.35, 0, Math.PI * 2);
      c.fill();
    }
  txt(v.name + ' 마킹', 72, 254, v.sub === 'lang2' ? 66 : 76, 805, blue, 590);
  txt('열 칸, 같이', 70, 385, 104, 855, ink, 530);
  txt('옮길래?', 70, 508, 104, 855, ink, 500);
  c.lineWidth = 10;
  c.strokeStyle = '#ff8a38';
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(80, 548);
  c.quadraticCurveTo(231, 523, 422, 539);
  c.stroke();
  const im = images[key],
    scale = Math.min((key === 4 ? 510 : 467) / im.naturalWidth, 450 / im.naturalHeight),
    iw = im.naturalWidth * scale,
    ih = im.naturalHeight * scale;
  c.save();
  c.shadowColor = '#122a641f';
  c.shadowOffsetY = 18;
  c.shadowBlur = 24;
  c.drawImage(im, 792 - iw / 2, 591 - ih, iw, ih);
  c.restore();
  c.save();
  c.shadowColor = '#00217022';
  c.shadowOffsetY = 17;
  c.shadowBlur = 39;
  rect(64, 614, 952, 407, 46, '#fff');
  c.restore();
  rect(98, 656, 206, 56, 25, '#eaf0ff');
  txt('30초 도전', 201, 697, 34, 764, blue, 185, 'center');
  txt(v.date, 109, 781, 52, 795, ink, 505);
  txt(v.clock ? v.clock + '  ·  한국 시각' : '시작 시각은 자유롭게', 109, 849, 44, 705, blue, 488);
  txt('QR을 찍고 ‘도전 시작’', 109, 928, 37, 710, ink, 490);
  txt('가입 없이 열어요. 결과는 각자.', 109, 977, 31, 555, '#4b6081', 490);
  drawCode(c, 638, 657, 7, v.route);
  if (h === 1920) {
    txt('2028학년도 수능 연습', 540, -98, 39, 690, '#455b80', 800, 'center');
    txt('수능실전에서 같은 10문항이 열려요.', 540, 1168, 37, 660, '#3d5485', 815, 'center');
  }
  c.restore();
}
function set(keyName, el) {
  document.querySelectorAll(keyName).forEach(x => x.setAttribute('aria-pressed', String(el === x)));
}
poses.forEach((name, i) => {
  const b = document.createElement('button'),
    im = document.createElement('img');
  im.src = sources[i];
  im.alt = '';
  b.append(im, document.createTextNode(name));
  b.setAttribute('aria-pressed', String(i === key));
  b.onclick = () => {
    key = i;
    set('#poses button', b);
    draw();
  };
  $('poses').append(b);
});
for (const b of document.querySelectorAll('[data-height]'))
  b.onclick = () => {
    h = +b.dataset.height;
    set('[data-height]', b);
    draw();
  };
for (const id of ['subject', 'day', 'time']) $(id).oninput = $(id).onchange = draw;
$('reset').onclick = () => {
  $('day').value = today();
  draw();
};
$('clear').onclick = () => {
  $('time').value = '';
  draw();
};
$('save').onclick = () => {
  if (!art) return;
  const a = document.createElement('a');
  a.download = filename();
  a.href = canvas.toDataURL('image/png');
  document.body.append(a);
  a.click();
  a.remove();
  $('note').textContent = '초대장 이미지를 저장할 수 있습니다.';
};
$('share').onclick = async () => {
  if (!art || sharing || !canShareImage()) return;
  sharing = true; $('share').disabled = true;
  const msg = art.msg, name = filename();
  try {
    // 사용자 클릭 안에서 파일을 바로 만들어 모바일 브라우저의 공유 권한이 끊기지 않게 합니다.
    const raw = atob(canvas.toDataURL('image/png').split(',')[1]), bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
    const file = new File([bytes], name, { type: 'image/png' });
    const payload = { files: [file], text: msg, title: '수능실전 스터디 초대장' };
    if (!navigator.canShare(payload)) throw new Error('unsupported share');
    await navigator.share(payload);
    $('note').textContent = '공유 메뉴에 초대장을 전달했습니다.';
  } catch (e) {
    // 취소는 사용자 선택입니다. 자동으로 저장하거나 다른 곳에 복사하지 않습니다.
    if (e?.name !== 'AbortError') $('note').textContent = '이미지 저장과 공지 복사를 사용해 공유할 수 있습니다.';
  } finally { sharing = false; $('share').disabled = !art; }
};
async function copyText(t) {
  if (!t) return;
  try {
    await navigator.clipboard.writeText(t);
    $('note').textContent = '복사했습니다.';
  } catch {
    const m = $('manual'),
      f = m.querySelector('textarea');
    f.value = t;
    m.showModal();
    f.focus();
    f.select();
  }
}
$('copy').onclick = () => copyText(art?.url);
$('message').onclick = () => copyText(art?.msg);
(async () => {
  try {
    const urls = [document.querySelector('header img').src, ...sources];
    const [all] = await Promise.all([Promise.all(urls.map(load)), document.fonts.ready]);
    logo = all.shift();
    images.push(...all);
    ready = true;
    draw();
  } catch {
    $('note').textContent = '초대장을 열 수 없습니다. 페이지를 다시 열어 주세요.';
  }
})();
