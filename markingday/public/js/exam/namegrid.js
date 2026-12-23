import { store } from '../core/store.js';

// 성명 칸: 글자마다 초성·중성·종성 동그라미를 칠하면 이름이 채워지고, 이름을 적으면 동그라미가 칠해져요
// (채점과는 상관없어요. 답 기록에 섞지 않아요)
export const JAMO = ['ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', 'ㄱㄲㄴㄷㄹㅁㅂㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const JONG_ALL = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ']; // 유니코드 종성 28개 순서
const PART = ['초성', '중성', '종성'], COLS = 4;
let html = '';
export const nameGrid = () => (html ||= `<div class="ngrid"><div class="ngh"><b>성&emsp;&emsp;명</b><small>(빈칸 없이 왼쪽부터 붙여 적기)</small></div><div class="ngc">${[...Array(COLS)].map((_, c) => `<div class="ngch"><div class="ngw"></div><div class="ngj">${JAMO.map((s, p) => `<span role="group" aria-label="${c + 1}번째 글자 ${PART[p]}">${[...s].map((j, k) => `<i role="button" tabindex="${k ? -1 : 0}" aria-pressed="false" aria-label="${j}" data-c="${c}" data-p="${p}" data-k="${k}">${j}</i>`).join('')}</span>`).join('')}</div></div>`).join('')}</div></div>`);

// 자모 위치 → 한글 한 글자 (초성·중성이 다 있어야 글자가 돼요)
const toSyl = ([c, v, f]) => {
  if (c >= 0 && v >= 0) return String.fromCharCode(0xAC00 + (c * 21 + v) * 28 + (f >= 0 ? JONG_ALL.indexOf(JAMO[2][f]) : 0));
  return c >= 0 ? JAMO[0][c] : v >= 0 ? JAMO[1][v] : f >= 0 ? JAMO[2][f] : '';
};
// 한글 한 글자 → 자모 위치. 격자에 없는 겹받침은 종성만 비워요
const fromChar = ch => {
  const n = ch.charCodeAt(0) - 0xAC00;
  if (n >= 0 && n < 11172) return [Math.floor(n / 588), Math.floor(n % 588 / 28), n % 28 ? JAMO[2].indexOf(JONG_ALL[n % 28]) : -1];
  const c = JAMO[0].indexOf(ch), v = JAMO[1].indexOf(ch);
  return [c, v, -1];
};
// 격자 → 이름. 빈 칸 뒤의 글자는 넣지 않아요 (앞으로 당겨져 화면과 어긋나는 걸 막아요)
// 칠한 그대로인 칸은 적어 둔 글자를 살려요: 격자에 없는 겹받침(닭)·영문, 다섯째 글자부터가 한 번 누르면 사라지던 것
export const gridName = (cur, pick) => {
  const was = [...cur], syl = pick.map((p, c) => (was[c] && fromChar(was[c]).every((v, i) => v === p[i]) ? was[c] : toSyl(p))), gap = syl.indexOf('');
  return gap < 0 ? syl.join('') + was.slice(COLS).join('') : syl.slice(0, gap).join('');
};

export function initName(el) {
  const nm = el.querySelector('#nm'), grid = el.querySelector('.ngrid');
  if (!nm) return;
  const save = () => store.set('name', nm.value);
  nm.onchange = save;
  if (!grid) return;
  const pick = [...Array(COLS)].map(() => [-1, -1, -1]);
  const paint = () => grid.querySelectorAll('i').forEach(i => { const on = pick[+i.dataset.c][+i.dataset.p] === +i.dataset.k; i.classList.toggle('on', on); i.setAttribute('aria-pressed', on); });
  const fromText = () => { [...Array(COLS)].forEach((_, c) => { const ch = [...nm.value][c]; pick[c] = ch ? fromChar(ch) : [-1, -1, -1]; }); paint(); };
  const toText = () => { nm.value = gridName(nm.value, pick); save(); };
  nm.oninput = () => { fromText(); save(); };
  grid.onclick = e => {
    const i = e.target.closest('i[data-k]'); if (!i) return;
    const c = +i.dataset.c, p = +i.dataset.p, k = +i.dataset.k;
    pick[c][p] = pick[c][p] === k ? -1 : k;
    paint(); toText();
  };
  grid.onkeydown = e => {
    const i = e.target.closest?.('i[data-k]'); if (!i) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); i.click(); return; }
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return;
    const to = i.parentElement.children[+i.dataset.k + d]; if (!to) return;
    e.preventDefault(); i.tabIndex = -1; to.tabIndex = 0; to.focus();
  };
  fromText();
}
