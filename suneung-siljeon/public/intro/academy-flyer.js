// 원장님께 보여 줄 한 장: 예시 반으로 가는 QR과 인쇄 단추. 입력도 저장도 없습니다.
import { qrSVG } from './handout.js';
import { openPrint, wireCopy } from './print-help.js';
import { publicPage } from './public-page.js';

export const DEMO = '?demo=scan#acdemo'; // 가입하지 않아도 열리는 예시 반의 사진 채점

export function wireFlyer(doc = document, print = () => window.print()) {
  doc.getElementById('f-qr').innerHTML = qrSVG(DEMO, '예시 반 사진 채점 주소 QR');
  doc.getElementById('flyer-print').onclick = () => openPrint(doc.getElementById('print-help'), print);
}

if (typeof document !== 'undefined' && document.getElementById('flyer-print')) { wireFlyer(); wireCopy(document.getElementById('print-help')); publicPage(); }
