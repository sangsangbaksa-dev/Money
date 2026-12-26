import { CIRCLED } from '../core/util.js';
import { keyCheck, wrongCrowd } from './academy-check.js';
// ───────── 다음 수업 계획: 채점이 끝난 시험에서 짚을 문항·시간·숙제를 정해요 ─────────
// 순서와 시간은 여기서 숫자로만 정하고(AI 없이도 나와요), AI는 문항마다 짚을 말만 보태요.
export const LESSON_MINS = [30, 50, 80, 100];
export const EASY = 80; // 정답률이 이 이상이면 수업에서 다루지 않고 틀린 학생만 따로 봐요
const CLOSE = 5; // 마무리·질문에 남겨 두는 최소 시간(분)
const cost = r => (r < 30 ? 6 : r < 50 ? 5 : r < 65 ? 4 : 3);
const baseSay = x => (x.pick ? `${CIRCLED[x.pick] || x.pick}번을 고른 이유부터 확인` : x.rate < 30 ? '풀이를 처음부터 함께' : x.rate < 50 ? '조건 정리부터 함께' : '막힌 단계만 확인');

// x: 시험, S: classStats 결과. items 수업에서 짚을 문항(순서대로) · home 숙제 · solo 틀린 학생만 볼 문항 · check 정답부터 확인할 문항
export function lessonPlan(x, S, min = 50) {
  const got = S?.got || [], tags = x.tags || [], crowd = new Map(wrongCrowd(x, got).map(c => [c.q, c])), odd = new Set(keyCheck(x, got).map(c => c.q));
  const all = got.length ? Array.from({ length: x.n }, (_, i) => i).filter(i => +x.answers?.[i] > 0).map(i => {
    const c = crowd.get(i + 1), o = { q: i + 1, type: String(tags[i] || ''), rate: S.rate[i], ans: +x.answers[i], pick: c?.pick || 0, share: c?.share || 0 };
    return { ...o, min: cost(o.rate) + (c ? 1 : 0), say: baseSay(o) };
  }) : [];
  // 정답을 잘못 넣었을 수 있는 문항은 수업에 넣기 전에 정답부터 확인해요
  const check = all.filter(o => odd.has(o.q)), rest = all.filter(o => !odd.has(o.q) && o.rate < 100);
  const low = rest.filter(o => o.rate < EASY).sort((a, b) => a.rate - b.rate || b.share - a.share || a.q - b.q), room = Math.max(CLOSE, min - CLOSE);
  let used = 0, k = 0; while (k < low.length && used + low[k].min <= room) used += low[k++].min;
  // 같은 유형은 이어서 다뤄요. 유형 순서는 가장 낮은 문항이 먼저
  const pick = low.slice(0, k), items = [];
  for (const o of pick) if (!items.includes(o)) items.push(o, ...pick.filter(p => p !== o && o.type && p.type === o.type));
  return { min, n: got.length, items, used, close: Math.max(0, min - used), home: low.slice(k).sort((a, b) => a.q - b.q), solo: rest.filter(o => o.rate >= EASY), check };
}
// AI 메모는 문항 글이 있어야 쓸 수 있어요(번호와 유형만으로는 "개념 점검" 같은 빈말만 나와요). 서버는 8자 넘는 글만 받아요
export const textOf = (texts, q) => { const t = String(texts?.[q - 1] || '').replace(/\s+/g, ' ').trim(); return t.length >= 8 ? t.slice(0, 260) : ''; };
export const memoItems = (P, texts) => P.items.filter(o => textOf(texts, o.q));
// AI에 보내는 것: 과목·학년·숫자·유형 이름과 시험지 문항 글. 학생 이름은 넣지 않아요
export const lessonPayload = (P, x, grade = '', texts = []) => ({
  subject: x.subject || '', grade, n: P.n, min: P.min,
  items: memoItems(P, texts).map(({ q, rate, type, ans, pick, share, min }) => ({ q, t: textOf(texts, q), rate, type, min, ...(pick ? { ans, pick, share } : {}) })), home: P.home.slice(0, 20).map(({ q, rate, type }) => ({ q, rate, type })),
});
// AI 메모를 번호로 맞춰 붙여요. 없는 번호는 버리고, 메모가 없는 문항은 기본 말 그대로
export function withMemo(P, j) {
  const m = new Map((Array.isArray(j?.items) ? j.items : []).filter(o => o && typeof o.say === 'string' && o.say.trim()).map(o => [+o.q, o.say.trim().slice(0, 90)]));
  return { ...P, ai: true, open: String(j?.open || '').slice(0, 120), homeSay: String(j?.home || '').slice(0, 120), items: P.items.map(o => (m.has(o.q) ? { ...o, say: m.get(o.q) } : o)) };
}
export const qList = a => a.map(o => `${o.q}번`).join(', ');
export function lessonText(P, title = '') {
  return [`${title ? title + ' ' : ''}다음 수업 계획 (${P.min}분)`, P.open, ...P.items.map((o, i) => `${i + 1}. ${o.q}번${o.type ? ` ${o.type}` : ''}, 정답률 ${o.rate}%, ${o.min}분: ${o.say}`),
    `마무리와 질문 ${P.close}분`, P.home.length && `숙제: ${qList(P.home)}${P.homeSay ? ` (${P.homeSay})` : ''}`, P.solo.length && `틀린 학생만 개별 확인: ${qList(P.solo)}`, P.check.length && `수업 전에 정답 확인: ${qList(P.check)}`].filter(Boolean).join('\n');
}
