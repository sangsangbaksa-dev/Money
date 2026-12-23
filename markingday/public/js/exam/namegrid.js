import { store } from '../core/store.js';

// 성명 칸: 글자마다 초성·중성·종성 동그라미를 칠하면 이름이 채워지고, 이름을 적으면 동그라미가 칠해져요
// (채점과는 상관없어요. 답 기록에 섞지 않아요)
export const JAMO = ['ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', 'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const JONG_ALL = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ']; // 유니코드 종성 28개 순서
const PART = ['초성', '중성', '종성'], COLS = 4;
let html = '';
export const nameGrid = () => (html ||= `<div class="ngrid"><div class="ngh"><b>성&emsp;&emsp;명</b><small>(연습용 · 처음 네 글자)</small></div><div class="ngc">${[...Array(COLS)].map((_, c) => `<div class="ngch"><div class="ngw"></div><div class="ngj">${JAMO.map((s, p) => `<span role="group" aria-label="${c + 1}번째 글자 ${PART[p]}">${[...s].map((j, k) => `<i role="button" tabindex="${k ? -1 : 0}" aria-pressed="false" aria-label="${j}" data-c="${c}" data-p="${p}" data-k="${k}">${j}</i>`).join('')}</span>`).join('')}</div></div>`).join('')}</div></div>`);

// 자모 위치 → 한글 한 글자 (초성·중성이 다 있어야 글자가 돼요)
const toSyl = ([c, v, f]) => {
  if (c >= 0 && v >= 0) return String.fromCharCode(0xAC00 + (c * 21 + v) * 28 + (f >= 0 ? JONG_ALL.indexOf(JAMO[2][f]) : 0));
  return c >= 0 ? JAMO[0][c] : v >= 0 ? JAMO[1][v] : f >= 0 ? JAMO[2][f] : '';
};
// 한글 한 글자 → 자모 위치. 겹받침까지 포함합니다.
const fromChar = ch => {
  const n = ch.charCodeAt(0) - 0xAC00;
  if (n >= 0 && n < 11172) return [Math.floor(n / 588), Math.floor(n % 588 / 28), n % 28 ? JAMO[2].indexOf(JONG_ALL[n % 28]) : -1];
  const c = JAMO[0].indexOf(ch), v = JAMO[1].indexOf(ch);
  return [c, v, -1];
};

export function initName(el, onName = v => store.set('name', v)) {
  const nm = el.querySelector('#nm'), grid = el.querySelector('.ngrid');
  if (!nm) return;
  const save = () => onName(nm.value);
  nm.onchange = nm.oninput = save;
  if (!grid) return;
  const pick = [...Array(COLS)].map(() => [-1, -1, -1]), other = Array(COLS).fill('');
  const assist = grid.closest('.name-assist-grid');
  const heads = assist ? [...grid.querySelectorAll('.ngw')] : [];
  heads.forEach((head, i) => { head.innerHTML = `<span>${i + 1}번째 글자</span><b></b>`; });
  let tail = '';
  const tabStop = (group, index) => [...group.children].forEach((i, k) => i.tabIndex = k === index ? 0 : -1);
  const paint = () => {
    grid.querySelectorAll('i').forEach(i => { const on = pick[+i.dataset.c][+i.dataset.p] === +i.dataset.k; i.classList.toggle('on', on); i.setAttribute('aria-pressed', on); });
    heads.forEach((head, i) => { head.querySelector('b').textContent = toSyl(pick[i]) || other[i] || '—'; });
  };
  const fromText = () => {
    const chars = [...nm.value];
    tail = chars.slice(COLS).join('');
    [...Array(COLS)].forEach((_, c) => {
      const ch = chars[c]; pick[c] = ch ? fromChar(ch) : [-1, -1, -1];
      // 영문 등 자모 칸으로 표현할 수 없는 성명은 직접 수정한 자리 외에는 보존합니다.
      other[c] = ch && pick[c].every(k => k < 0) ? ch : '';
    });
    grid.querySelectorAll('.ngj span').forEach((group, i) => tabStop(group, Math.max(0, pick[Math.floor(i / 3)][i % 3])));
    paint();
  };
  const toText = () => {
    // 한 글자를 지워도 다른 글자나 네 글자 뒤에 이미 기재한 성명을 함께 지우지 않습니다.
    nm.value = pick.map((p, i) => toSyl(p) || other[i]).join('') + tail; save();
  };
  nm.oninput = () => { fromText(); save(); };
  grid.onclick = e => {
    const i = e.target.closest('i[data-k]'); if (!i) return;
    const c = +i.dataset.c, p = +i.dataset.p, k = +i.dataset.k;
    other[c] = '';
    pick[c][p] = pick[c][p] === k ? -1 : k;
    tabStop(i.parentElement, k); i.focus({ preventScroll: true });
    paint(); toText();
  };
  grid.onkeydown = e => {
    const i = e.target.closest?.('i[data-k]'); if (!i) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); i.click(); return; }
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return;
    const to = i.parentElement.children[+i.dataset.k + d]; if (!to) return;
    e.preventDefault(); tabStop(i.parentElement, +to.dataset.k); to.focus();
  };
  fromText();
}
