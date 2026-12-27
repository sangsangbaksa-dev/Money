// 학원이 학생에게 나눠 주는 안내지. 넣은 학원 이름과 한마디는 이 화면에만 쓰고 저장하거나 보내지 않습니다.
import { openPrint, wireCopy } from './print-help.js';
import { publicPage } from './public-page.js';
import { drawCode } from './qr.js';

export const START = '#setup'; // QR로 여는 자리. 앱의 시험 보기 화면입니다.

// qr.js는 캔버스에 칸을 하나씩 칠합니다. 인쇄가 흐려지지 않게 그 칸을 받아 벡터로 옮깁니다.
export function qrSVG(route, label = '수능실전 시험 보기 화면 주소 QR') {
  let d = '', color = '';
  drawCode({ set fillStyle(v) { color = v; }, fillRect(x, y, w, h) { if (color !== '#fff') d += `M${x} ${y}h${w}v${h}h${-w}z`; } }, 0, 0, 1, route);
  return `<svg viewBox="0 0 45 45" role="img" aria-label="${label}"><path d="M0 0h45v45H0z" fill="#fff"/><path d="${d}" fill="#101c38" shape-rendering="crispEdges"/></svg>`;
}

export function wireHandout(doc = document, print = () => window.print()) {
  const form = doc.getElementById('handout-form'), box = doc.getElementById('h-word');
  doc.getElementById('h-qr').innerHTML = qrSVG(START);
  const show = () => {
    const name = form.elements.academy.value.trim(), word = form.elements.word.value.trim();
    for (const el of doc.querySelectorAll('[data-academy]')) { el.textContent = name; el.hidden = !name; }
    doc.getElementById('h-word-text').textContent = word;
    box.hidden = !word;
  };
  form.addEventListener('input', show);
  form.addEventListener('submit', e => {
    e.preventDefault(); show();
    openPrint(doc.getElementById('print-help'), print);
  });
  show();
}

if (typeof document !== 'undefined' && document.getElementById('handout-form')) { wireHandout(); wireCopy(document.getElementById('print-help')); publicPage(); } // publicPage: 이 탭을 열어 두어도 앱이 새 버전으로 바뀔 수 있게 답합니다
