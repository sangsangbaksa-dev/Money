// 수능 답안지 한 장. 평가원 2027학년도 실시요강 붙임 5 '답안지(연습용)'에서 잰 좌표를 그대로 씁니다.
// 단위는 견본을 170dpi로 펼친 점(용지 1382 × 1065). 기관 로고는 넣지 않습니다.
// 2028학년도는 공식 답안지가 나오지 않아 같은 양식에 문항 수만 맞춥니다.
import { S } from '../core/state.js';
import { esc } from '../core/util.js';
import { bubbles, chipMark, digitCol } from './omr.js';
import { hasForm } from './candidate.js';

export const FORM = { W: 1382, H: 1065 };
const O = 8; // 견본 그림에서 용지가 시작하는 자리
const at = (x, y, r, b, cls, inner, extra = '') => `<div class="sx ${cls}" style="--x:${x - O};--y:${y - O};--w:${r - x};--h:${b - y}"${extra}>${inner}</div>`;
// 과목별 순서(용지 가장자리의 줄 수), 인적사항 칸의 오른쪽 끝, 위쪽 유의사항 자리
const SHEETS = {
  kor: { nth: 1, right: 411, note: [540, 71] }, math: { nth: 2, right: 411, note: [530, 63] }, eng: { nth: 3, right: 411, note: [530, 78] },
  hist: { nth: 4, right: 411, note: [480, 65] }, tam: { nth: 5, right: 424, note: [524, 65] }, lang: { nth: 6, right: 417, note: [535, 76] }
};
const TOP = 169, PITCH = 42.1; // 첫 문항 줄의 위쪽과 줄 간격
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const rowHTML = (q, sess, hint) => `<div class="r${q % 5 === 0 ? ' five' : ''}"><span class="n">${q}</span>${bubbles(q, sess)}${hint(q)}</div>`;
// 지금 치르지 않는 선택과목 답란: 이미 낸 답만 보이고 마킹할 수 없습니다.
const sideRow = (q, marks) => `<div class="r r0${q % 5 === 0 ? ' five' : ''}"><i class="n0">${q}</i>${range(1, 5).map(v => `<i class="b${marks?.[q]?.includes(v) ? ' on' : ''}">${v}</i>`).join('')}</div>`;
const head = group => `<div class="colh${group ? ' grouped' : ''}">${group ? `<b class="colgroup">${group.trim()}</b>` : ''}<span>문번</span><span>답란</span></div>`;

/** 객관식 한 단. x는 단의 왼쪽, w는 폭, n은 문번 칸 폭입니다. */
function column(qs, x, { sess, hint, group = '', w = 179, n = 39, top = TOP, y = top - (group ? 48 : 43), cls = '', marks }) {
  const rows = qs.map(q => marks === undefined ? rowHTML(q, sess, hint) : sideRow(q, marks)).join('');
  return at(x, y, x + w, top + PITCH * qs.length, `col ${cls}`, head(group) + rows, ` data-n="${n}"${marks === undefined ? '' : ' aria-hidden="true"'}`).replace('style="', `style="--n:${n};--hd:${top - y};`);
}
const shortBox = (q, x, top, sess, hint, val) => at(x, top, x + 78, top + 462, 'sq',
  `<div class="sqh"><span class="n">${q}</span><span class="bn">번</span>${hint(q)}</div><div class="sd">${['백', '십', '일'].map((l, k) => digitCol(`${q}_${k}`, sess, l, true)).join('')}</div><output id="o${q}">${val(q) ?? '-'}</output>`);

const EXAMPLE = v => `<b class="ex">${v}</b>`;
const shortGuide = (x, y, r, b) => at(x, y, r, b, 'sbox showto', `<b>※ 단답형 답란 표기방법</b>
  <p class="dot">십진법에 의하되, 반드시 자리에 맞추어 표기</p>
  <p class="dot">정답이 한 자리인 경우 일의 자리에만 표기하거나, 십의 자리에 ${EXAMPLE(0)}을 표기하고 일의 자리에 표기</p>
  <p>※ 예시</p>
  <p class="dot"><u>정답 100</u> → 백의 자리 ${EXAMPLE(1)}, 십의 자리 ${EXAMPLE(0)}, 일의 자리 ${EXAMPLE(0)}</p>
  <p class="dot"><u>정답 98</u> → 십의 자리 ${EXAMPLE(9)}, 일의 자리 ${EXAMPLE(8)}</p>
  <p class="dot"><u>정답 5</u> → 일의 자리 ${EXAMPLE(5)} 또는 십의 자리 ${EXAMPLE(0)}, 일의 자리 ${EXAMPLE(5)}</p>`);

const TAM_NOTE = `<b>〈유 의 사 항〉</b>
  <p class="no" data-no="1.">탐구 영역 시간별(30분)로 해당 선택과목이 아닌 본인의 다른 선택과목 문제지를 보거나 동시에 본인이 선택한 2과목의 문제지를 보는 것은 부정행위에 해당되어 모든 시험이 무효 처리됩니다.</p>
  <p class="no" data-no="2.">탐구 영역 시간별(30분)로 종료령이 울린 후에도 계속해서 종료된 과목의 답안을 작성하거나 수정하는 것은 부정행위에 해당되어 모든 시험이 무효 처리됩니다.</p>
  <p class="no strong" data-no="※">탐구 영역 2개 과목 선택자의 경우, 제2선택 과목 시험시간 중 종료된 제1선택 과목 답안 작성 및 수정 불가</p>
  <p class="no" data-no="3.">탐구 영역 선택과목 수에 관계없이 제1선택 답란부터 수험표에 표기된 순서대로 답안지에 표기해야 합니다.</p>
  <p class="no strong" data-no="※">탐구 영역 1개 과목 선택자는 제1선택 과목 답안지에 답안 작성</p>`;

function answers(kind, sess, hint, val) {
  const spec = sess.spec, short = spec.short || [], mc = range(1, spec.q).filter(q => !short.includes(q)), o = { sess, hint };
  if (kind === 'kor' && spec.choices) return column(mc.slice(0, 20), 539, { ...o, group: ' ', cls: 'joinl' }) + column(mc.slice(20, 34), 718, { ...o, group: ' ', cls: 'joinr', w: 178 }) + at(541, 123, 894, 146, 'common', '공통과목') + column(mc.slice(34), 1031, { ...o, group: '선 택 과 목', cls: 'pick' });
  if (kind === 'math') {
    if (spec.choices) return column(mc.slice(0, 10), 440, { ...o, group: ' ', top: 148, y: 107, w: 183, n: 45, cls: 'joinl low' }) + column(mc.slice(10, 15), 623, { ...o, group: ' ', top: 148, y: 107, w: 174, n: 40, cls: 'joinr low' }) + at(442, 109, 795, 129, 'common', '공통과목')
      + shortGuide(822, 107, 1102, 568) + [16, 17].map((q, i) => shortBox(q, 1127 + 101 * i, 107, sess, hint, val)).join('')
      + [18, 19, 20, 21, 22].map((q, i) => shortBox(q, 440 + 101 * i, 590, sess, hint, val)).join('')
      + column(mc.slice(15), 931, { ...o, group: '선 택 과 목', top: 632, y: 590, w: 185, n: 43, cls: 'pick low' }) + [29, 30].map((q, i) => shortBox(q, 1127 + 101 * i, 590, sess, hint, val)).join('');
    // 2028: 객관식 21문항과 단답형 9문항. 문항 번호가 다른 옛 연습 배열도 같은 자리에 차례로 놓습니다.
    return [0, 1, 2].map(i => column(mc.slice(i * 7, i * 7 + 7), 440 + 179 * i, { ...o, top: 148, y: 107, cls: i === 0 ? 'joinl' : i === 2 ? 'joinr' : 'joinm' })).join('')
      + shortGuide(1002, 107, 1305, 568) + short.map((q, i) => shortBox(q, 440 + 98.4 * i, 590, sess, hint, val)).join('');
  }
  if (kind === 'hist') return column(mc, 577, o) + at(974, 126, 1153, 1011, 'sbox tnote', `<p class="no" data-no="※">한국사 영역에 응시하지 않으면 수능 응시 자체가 무효 처리되고, 성적 전체가 제공되지 않습니다.</p>`);
  if (kind === 'tam' && spec.tamgu) {
    const second = sess.key === 'tam2', other = (S.run?.done || []).concat(S.run?.queue || []).find(x => x?.key === (second ? 'tam1' : 'tam2'));
    const side = { ...o, marks: second ? other?.marks || {} : {} };
    return column(range(1, 20), 526, { ...(second ? side : o), group: '제 1 선 택', cls: second ? 'side' : '', w: 180, n: 40 }) + at(798, 121, 1014, 1011, 'sbox tnote rules', TAM_NOTE)
      + column(range(1, 20), 1093, { ...(second ? o : side), group: '제 2 선 택', cls: second ? '' : 'side', w: 179, n: 39 });
  }
  if (kind === 'tam') return column(mc.slice(0, 20), 528, o) + column(mc.slice(20), 831, o);
  if (kind === 'lang') return column(mc.slice(0, 20), 528, o) + (mc.length > 20 ? column(mc.slice(20), 831, o) : '');
  return column(mc.slice(0, 20), 528, o) + column(mc.slice(20, 40), 805, o) + column(mc.slice(40), 1083, o);
}
// 문형이 없는 영역은 견본처럼 문형 자리에 안내를 적습니다.
const sideNote = (kind, spec) => kind === 'lang' ? at(317, 486, 417, 633, 'sbox tnote hint2', '<p class="no" data-no="※">제2외국어/한문 영역은 문형(홀수형/짝수형)구분 없음</p>')
  : kind === 'tam' && spec.tamgu ? at(319, 490, 424, 782, 'sbox tnote hint2', '<p class="no" data-no="※">탐구 영역은 문형(홀수형/짝수형)구분 없음</p><p class="no" data-no="※">수험표에 부착된 스티커의 선택과목 순서대로 답란에 표기</p>') : '';

function identity(kind, sess, title, year) {
  const spec = sess.spec, right = SHEETS[kind].right;
  let h = at(80, 68, 465, 102, 'fyear', `${year}학년도 대학수학능력시험 답안지`)
    + at(80, 110, right + (kind === 'lang' ? 24 : 14), 164, 'sh1', `<div class="sh2">${spec.period ? `<b class="per">${spec.period}</b><em>교시</em>` : ''}<strong class="stt" data-len="${Math.min(9, title.length)}">${esc(title)}</strong></div>`)
    + at(80, 181, right, 257, 'sbox supervisor', `<b>결시자 확인 <small>(수험생은 표기하지 말 것.)</small></b><p>검은색 컴퓨터용 사인펜으로 수험번호란과 옆란 표기</p><span><i class="b"></i></span>`)
    + at(84, 260, right, 292, 'snote', `※ 문제지 표지에 안내된 필적 확인 문구를 아래<br>&emsp;‘필적 확인란’에 정자로 반드시 기재하여야 합니다.`)
    + at(80, 294, right, 366, 'hwbox', `<i>필&emsp;적<br>확인란</i><div class="hwin" data-ink="hw"><textarea id="hw" rows="2" maxlength="60" aria-label="필적확인 문구" aria-required="true">${esc(sess.hw || '')}</textarea></div>`)
    + at(80, 374, 310, 416, 'namebox candidate-name', `<div class="nr"><i>성 명</i><div class="nmin" data-ink="nm"><input id="nm" maxlength="10" value="${esc(sess.name ?? '')}" aria-label="성명" aria-required="true"></div></div>`)
    + at(80, 416, 310, 903, 'idbox', `<i class="bh">수 험 번 호</i><div class="digits">${range(0, 7).map(k => digitCol(`id${k}`, sess, '', true) + (k === 3 ? '<span class="dash"><i></i><i></i></span>' : '')).join('')}</div>`)
    + sideNote(kind, spec)
    + at(80, 913, right, 1011, 'sign', `<i>감독관<br>확&emsp;인<small>(수험생은 표기<br>하지 말 것.)</small></i><span>서 명<br>또는<br>날 인</span><p>${hasForm(sess) ? '본인 여부, 수험번호 및 문형의 표기가 정확한지 확인, 옆란에 서명 또는 날인' : '본인 여부, 수험번호의 표기가 정확한지 확인, 옆란에 서명 또는 날인'}</p>`);
  if (hasForm(sess)) h += at(332, 442, 411, 628, 'forms', `<div class="formbox"><i>문 형</i>${chipMark('form', 1, '홀수형', sess)}${chipMark('form', 2, '짝수형', sess)}</div>`)
    + at(332, 654, 411, 761, 'sbox tnote hint2', '<p class="no" data-no="※">문제지 문형을 확인 후 표기</p>');
  return h;
}
// 판독기가 읽는 검은 표시. 마킹하는 동그라미가 있는 세로줄마다 위쪽에 하나씩 있습니다.
function timing(kind, right, sess) {
  const spec = sess.spec, five = x => range(0, 4).map(i => x + 25.2 * i), three = x => [x, x + 25, x + 50];
  const cols = { kor: spec.choices ? [...five(593), ...five(771), ...five(1085)] : [...five(581), ...five(859), ...five(1136)], eng: [...five(581), ...five(859), ...five(1136)],
    math: spec.choices ? [...five(499), 449, 474, ...five(600), 727, ...five(777), 903, ...five(991), ...three(1136), ...three(1237)] : [...five(493), ...five(672), ...five(851), ...three(1040), ...three(1138), ...three(1237)],
    hist: five(630), tam: spec.tamgu ? [...five(580), ...five(1147)] : [...five(581), ...five(884)], lang: [...five(581), ...five(884), 1300] }[kind] || [];
  const top = [64, 89, 115, 141, 165, 216, 241, 266, 292, right - 44, ...(hasForm(sess) ? [392] : []), ...cols, 1325], nth = SHEETS[kind].nth;
  const box = (x, y, w, h, c = '') => `<i class="${c}" style="--x:${x - O};--y:${y - O};--w:${w};--h:${h}"></i>`;
  return `<div class="ftime" aria-hidden="true">${top.map(x => box(x, 31, 10, 19)).join('')}${box(64, 1023, 10, 17)}${box(1325, 1023, 10, 17)}${range(0, nth - 1).map(i => box(1325, 981 - 21.1 * i, 10, 17)).join('')}${
    range(0, nth - 1).map(i => box(246 + 50.4 * i, 8, 38, 5, 'e') + box(8, 542 + 50.4 * i, 4, 38, 'e') + box(1386, 542 + 50.4 * i, 4, 38, 'e')).join('')}</div>`;
}
// The two-line instruction area is fixed by the practice sheet layout. Keep
// the same caution in concise Korean so text never covers the answer bubbles.
const NOTE = '<p>※ <u>검은색 컴퓨터용 사인펜만 사용</u>하십시오. 연필·샤프 사용 금지.</p><p>※ 뒷면의 수험생 준수사항을 확인하십시오. 위반 시 불이익을 받을 수 있습니다.</p>';

/** 수능 답안지의 안쪽. only='id'면 왼쪽 인적사항만 그립니다(옮겨 적기 전). */
export function realForm(sess, { sub, title, year, hint, val, only }) {
  const kind = ['soc', 'sci', 'tam'].includes(sub) ? 'tam' : SHEETS[sub] ? sub : 'eng', id = identity(kind, sess, title, year);
  if (only === 'id') return id;
  const [nx, ny] = SHEETS[kind].note;
  return timing(kind, SHEETS[kind].right, sess) + id + at(nx, ny, 1325, ny + 46, 'snote top', NOTE) + answers(kind, sess, hint, val)
    + (kind === 'math' ? at(80, 1017, 411, 1047, 'sfoot start', '수능실전 연습용') : at(1050, 1016, 1303, 1046, 'sfoot', '수능실전 연습용'));
}
