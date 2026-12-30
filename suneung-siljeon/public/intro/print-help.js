// 답안지·안내지 인쇄 페이지가 함께 쓰는 인쇄 도우미.
// public-page.js에 넣지 않습니다. 앱을 설치한 사람은 새 페이지를 열어도 public-page.js는 예전 버전 저장본을 받아,
// 거기에 없는 이름을 부르면 페이지 전체가 멈춥니다(sw.js: 앱 파일은 워커와 같은 버전 저장본 먼저).

// 인쇄 창을 엽니다. 카카오톡이나 네이버 같은 앱 안의 브라우저는 눌러도 아무 일이 없을 수 있어,
// 인쇄가 시작됐다는 신호(beforeprint)가 없으면 help에 적어 둔 다음 할 일과 주소 복사를 보여 줍니다.
export function openPrint(help, print = () => window.print(), wait = 1500) {
  let began = false;
  const on = () => { began = true; };
  globalThis.addEventListener?.('beforeprint', on);
  help.hidden = true;
  const check = () => { globalThis.removeEventListener?.('beforeprint', on); help.hidden = began; };
  try { print(); } catch { check(); return; }
  setTimeout(check, wait);
}
export function wireCopy(help, copy = url => navigator.clipboard.writeText(url)) {
  const btn = help.querySelector('button'), note = help.querySelector('[role=status]'), url = 'https://' + help.querySelector('b').textContent;
  btn.onclick = async () => {
    try { await copy(url); note.textContent = '주소를 복사했습니다.'; } catch { note.textContent = '복사할 수 없습니다. 위 주소를 길게 눌러 복사하세요.'; }
  };
}

// 화면의 다른 인쇄 양식과 섞이지 않도록 인쇄하는 동안에만 별도 용지를 둡니다.
let dispose;

export function clearPrintSheet() {
  dispose?.();
}

export function printSheet(id, className, render, help) {
  if (dispose || document.getElementById('clip-sheet')) return;
  const host = document.createElement('div');
  host.id = id;
  host.setAttribute('aria-hidden', 'true');
  render(host);
  if (!host.childElementCount) throw Error();
  const begin = () => { began = true; };
  let timer, began = false;
  const finish = dispose = () => {
    clearTimeout(timer);
    window.removeEventListener('beforeprint', begin);
    window.removeEventListener('afterprint', finish);
    document.body.classList.remove(className);
    host.remove();
    dispose = null;
  };
  document.body.append(host);
  document.body.classList.add(className);
  window.addEventListener('beforeprint', begin);
  window.addEventListener('afterprint', finish);
  openPrint(help, () => {
    try { window.print(); }
    catch (err) { finish(); throw err; }
    if (!began && dispose === finish) timer = setTimeout(() => { if (!began) finish(); }, 1500);
  });
}
