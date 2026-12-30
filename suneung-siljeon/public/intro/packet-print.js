// 쪽지는 개인별 원문 번호만 담고, 인쇄 창을 닫으면 본문의 원래 인쇄 양식으로 돌아간다.
import { renderPacketSlips } from '../js/lib/packet-slip.js';
import { openPrint } from './print-help.js';

let dispose;

export function clearSlips() {
  dispose?.();
}

export function printSlips(personal, help) {
  if (dispose || document.getElementById('clip-sheet')) return;
  const host = document.createElement('div');
  host.id = 'packet-slips';
  host.setAttribute('aria-hidden', 'true');
  renderPacketSlips(host, personal);
  if (!host.childElementCount) throw Error();
  const begin = () => { began = true; };
  let timer, began = false;
  const finish = dispose = () => {
    clearTimeout(timer);
    window.removeEventListener('beforeprint', begin);
    window.removeEventListener('afterprint', finish);
    document.body.classList.remove('packet-slip-print');
    host.remove();
    dispose = null;
  };
  document.body.append(host);
  document.body.classList.add('packet-slip-print');
  window.addEventListener('beforeprint', begin);
  window.addEventListener('afterprint', finish);
  openPrint(help, () => {
    try { window.print(); }
    catch (err) { finish(); throw err; }
    if (!began && dispose === finish) timer = setTimeout(() => { if (!began) finish(); }, 1500);
  });
}
