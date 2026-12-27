import { validDay } from '../lib/calendar-day.js';
// ───────── 암기 카드 빠른 퀴즈: 복습 간격 · 문제 만들기 · 하루 목표 (화면·저장과 떨어진 계산만) ─────────
export const QUIZ_N = 10, QUIZ_GOAL = 2, QUIZ_SEC = 10;
const n0 = v => (Number.isFinite(+v) ? Math.max(0, +v) : 0);
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const plusDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const same = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

// 수식의 거듭제곱(x**2 + y**2)은 그대로 두고, **강조**만 따로 표시합니다.
export function cardParts(value) {
  const s = String(value ?? ''), parts = [];
  let start = 0;
  for (const m of s.matchAll(/(?<![\p{L}\p{N}_)\]}*])\*\*([^\s*](?:[^\r\n*]*[^\s*])?)\*\*(?!\*)/gu)) {
    if (start < m.index) parts.push({ text: s.slice(start, m.index), bold: false });
    parts.push({ text: m[1], bold: true });
    start = m.index + m[0].length;
  }
  if (start < s.length) parts.push({ text: s.slice(start), bold: false });
  return parts;
}
// 검색과 퀴즈는 화면에 보이는 글자를 비교합니다. 저장 원문과 가져오기의 중복 기준은 유지합니다.
export function cardSearchKey(value) {
  const text = String(value ?? '');
  const shown = text.includes('**') ? cardParts(text).map(p => p.text).join('') : text;
  return same(shown.replace(/\p{Default_Ignorable_Code_Point}/gu, '').normalize('NFC'));
}

// 0 다시 · 1 어려움 · 2 보통 · 3 쉬움 (SM-2를 단순하게). 옛 카드에 칸이 없으면 새 카드로 봐요
export function spaceCard(c, g, t) {
  let ivl = n0(c.ivl), ease = +c.ease || 2.5, reps = n0(c.reps), lapses = n0(c.lapses);
  if (g === 0) { ivl = 0; reps = 0; lapses++; ease -= .2; }
  else if (g === 1) { ivl = Math.max(1, Math.round(ivl * 1.2)); ease -= .15; reps++; }
  else if (g === 2) { ivl = !reps ? 1 : reps === 1 ? Math.max(3, ivl + 1) : Math.max(ivl + 1, Math.round(ivl * ease)); reps++; }
  else { ivl = !reps ? 3 : Math.max(ivl + 2, Math.round(ivl * ease * 1.3)); ease += .15; reps++; }
  ease = Math.round(Math.min(2.8, Math.max(1.3, ease)) * 100) / 100; ivl = Math.min(365, ivl);
  return { ...c, ...(fresh(c) ? { first: t } : {}), ivl, ease, reps, lapses, due: plusDays(t, ivl) }; // first = 처음 본 날(하루 새 카드 장수 세기)
}
// 오늘 복습 순서: 밀린 지 오래된 복습 카드 → 오늘 차례인 복습 카드 → 새 카드(넣은 순서). 중간에 그만둬도 잊어 가는 카드부터 보게 해요
const fresh = c => !n0(c.reps) && !n0(c.lapses);
// 하루에 새로 볼 카드 장수. 0은 제한 없음, 정한 적이 없으면 20장
export const NEW_LIMITS = [10, 20, 30, 50, 0], newLimit = v => (NEW_LIMITS.includes(v) ? v : 20);
// 같은 ID가 여러 번 나오는 백업도 원문은 유지합니다. 한 장을 특정할 수 없으면 채점하지 않습니다.
export function repeatedIds(cards) {
  const seen = new Set(), blocked = new Set();
  for (const { id } of cards) {
    if (id == null) continue;
    if (seen.has(id)) blocked.add(id);
    seen.add(id);
  }
  return blocked;
}
// 오늘 볼 카드: 복습할 카드는 모두, 새 카드는 넣은 순서대로 하루 장수까지. wait = 내일부터 나올 새 카드
// 덱 하나만 골라도(cards) 오늘 처음 본 카드는 모든 덱(all)에서 세요
export function todayCards(cards, t, limit, all = cards) {
  let left = limit ? Math.max(0, limit - all.filter(c => c.first === t).length) : Infinity, wait = 0;
  const blocked = repeatedIds(all);
  const due = cards.filter(c => !blocked.has(c.id) && c.due <= t && (!fresh(c) || (left > 0 ? left-- : (wait++, false))));
  return { due, wait, blocked };
}
export const studyOrder = cards => [...cards].sort((a, b) => fresh(a) - fresh(b) || (fresh(a) || a.due === b.due ? 0 : a.due < b.due ? -1 : 1));
// 붙여 넣은 줄에서 같은 덱에 이미 있는 카드와 서로 겹치는 줄(앞뒤가 모두 같은 것)을 빼요. 뜻이 다른 같은 단어는 남겨요
export function newRows(rows, cards, deck) {
  const key = c => same(c.front) + '\n' + same(c.back), seen = new Set(cards.filter(c => (c.deck || '') === deck).map(key));
  return rows.filter(r => { const k = key(r); if (seen.has(k)) return false; seen.add(k); return true; });
}
// 퀴즈 채점: 틀리면 처음으로. 맞히면 복습할 날이 된 카드만 간격을 늘려요
// (같은 날 여러 판을 풀었다고 간격이 몇 달로 뛰지 않게)
export function quizCard(c, ok, t) {
  if (!ok) return spaceCard(c, 0, t);
  return !c.due || c.due <= t ? spaceCard(c, 2, t) : c;
}

// 먼저 낼 순서: 틀려서 처음으로 돌아간 카드 → 복습할 날이 된 카드 → 새 카드 → 아직 날이 안 된 카드
const rank = (c, t) => (c.due && c.due > t ? 3 : n0(c.reps) ? 1 : n0(c.lapses) ? 0 : 2);
const shuffle = (a, rnd) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
// dir 'back' = 앞면을 보고 뒷면(뜻) 고르기, 'front' = 뒷면을 보고 앞면(단어) 고르기
export function makeQuiz(cards, { dir = 'back', n = QUIZ_N, t, rnd = Math.random, pool = cards } = {}) {
  const to = dir === 'front' ? 'front' : 'back', from = to === 'back' ? 'front' : 'back';
  const keys = new Map(), answers = new Map(), choices = new Set();
  for (const c of new Set([...pool, ...cards])) {
    const ask = cardSearchKey(c[from]), answer = cardSearchKey(c[to]);
    if (ask && answer) keys.set(c, { ask, answer });
  }
  const blocked = repeatedIds(pool);
  if (cards !== pool) for (const id of repeatedIds(cards)) blocked.add(id);
  const full = c => keys.has(c) && !blocked.has(c.id), all = pool.filter(full), out = [], used = new Set();
  for (const c of all) choices.add(keys.get(c).answer);
  // 같은 질문에 맞는 답을 다른 덱에서 가져와 오답으로 내지 않습니다.
  for (const { ask, answer } of keys.values()) {
    if (!answers.has(ask)) answers.set(ask, new Set());
    if (choices.has(answer)) answers.get(ask).add(answer);
  }
  const order = shuffle(cards.filter(full), rnd).sort((a, b) => rank(a, t) - rank(b, t) || (rank(a, t) === 3 ? (a.due < b.due ? -1 : a.due > b.due ? 1 : 0) : 0));
  for (const c of order) {
    if (out.length >= n) break;
    const { ask } = keys.get(c), correct = answers.get(ask);
    if (used.has(ask) || choices.size - correct.size < 3) continue;
    const seen = new Set(correct), wrong = [];
    for (const x of shuffle(all, rnd).sort((a, b) => (b.deck === c.deck) - (a.deck === c.deck))) {
      const k = keys.get(x).answer; if (seen.has(k)) continue;
      seen.add(k); wrong.push(x[to]); if (wrong.length === 3) break;
    }
    if (wrong.length < 3) continue;
    const opts = shuffle([c[to], ...wrong], rnd);
    used.add(ask); out.push({ id: c.id, ask: c[from], opts, ans: opts.indexOf(c[to]) });
  }
  return out;
}

// 출제한 뒤 다른 탭에서 같은 질문의 다른 뜻을 추가하면 오답 보기까지 정답이 될 수 있습니다.
export function quizStillValid(q, dir, cards) {
  const to = dir === 'front' ? 'front' : 'back', from = to === 'back' ? 'front' : 'back';
  const ask = cardSearchKey(q.ask), wrong = new Set(q.opts.filter((_, i) => i !== q.ans).map(cardSearchKey));
  let found = false;
  for (const c of cards) {
    if (c.id === q.id) {
      if (found || c[from] !== q.ask || c[to] !== q.opts[q.ans]) return false;
      found = true;
    }
    if (cardSearchKey(c[from]) === ask && wrong.has(cardSearchKey(c[to]))) return false;
  }
  return found;
}

// 하루 목표: 끝까지 푼 판만 세요. 공부 시간·공부 인증 챌린지와는 따로예요
export function quizLog(v) {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {}, days = {};
  for (const [k, x] of Object.entries(o.days && typeof o.days === 'object' ? o.days : {})) if (validDay(k) && n0(x)) days[k] = Math.round(n0(x));
  return { dir: o.dir === 'front' ? 'front' : 'back', sec: +o.sec === QUIZ_SEC ? QUIZ_SEC : 0, days };
}
export function addRound(v, t) {
  const o = quizLog(v); if (!validDay(t)) return o; o.days[t] = (o.days[t] || 0) + 1;
  for (const k of Object.keys(o.days).sort().slice(0, -400)) delete o.days[k];
  return o;
}
// 목표를 채운 날이 며칠 이어졌는지. 오늘 아직 못 채웠으면 어제까지로 세요
export function quizStreak(v, t, goal = QUIZ_GOAL) {
  const { days } = quizLog(v); let d = (days[t] || 0) >= goal ? t : plusDays(t, -1), n = 0;
  while ((days[d] || 0) >= goal) { n++; d = plusDays(d, -1); }
  return n;
}
