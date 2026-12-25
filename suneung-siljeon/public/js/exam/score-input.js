import { keyNote, parseKey } from '../domain/answer-key.js';

// 붙여 넣은 상자와 표를 함께 유지합니다. 지운 부분은 붙여 넣기 전에 있던 값으로 되돌아갑니다.
export function bindBulk({ input, target, pts, includePoints, spec, msg, draw, remember, setWarning = () => {}, restoredSeen = null }) {
  let base = {}, last = {}, hand = { key: {}, pts: {} }, applied = input.value;
  // 복원한 상자는 이전에 분석한 채점값과 직접 수정된 표를 구분해야 합니다.
  // 여러 줄 표의 원래 분석 결과는 평탄화된 상자와 다를 수 있으므로 별도로 보존합니다.
  const map = o => o && typeof o === 'object' && !Array.isArray(o);
  const clean = o => Object.fromEntries(Object.entries(map(o) ? o : {})
    .filter(([q,v]) => /^[1-9]\d*$/.test(q) && +q >= 1 && +q <= spec.q && (typeof v === 'string' && v.length <= 20 || typeof v === 'number' && Number.isFinite(v))));
  const original = input.value ? parseKey(input.value, spec) : { key: {}, pts: {} };
  const saved = map(restoredSeen) && map(restoredSeen.key) && map(restoredSeen.pts) ? restoredSeen : original;
  let seen = { key: clean(saved.key), pts: includePoints ? clean(saved.pts) : {} };
  // hand: 붙여 넣은 뒤 표에서 직접 고친 칸. 상자에 글자를 더 쳐도 옛 답으로 되돌리지 않습니다.
  const edited = (k, now) => Object.fromEntries(Object.entries(seen[k]).filter(([q, v]) => String(now[q] ?? '') !== String(v)));
  const mark = () => { base = { key: { ...target }, pts: { ...pts } }; last = {}; hand = { key: edited('key', target), pts: edited('pts', pts) }; };
  const fill = (text, fresh) => {
    const r = parseKey(text, spec), got = { key: { ...r.key }, pts: includePoints ? { ...r.pts } : {} };
    seen = { key: { ...got.key }, pts: { ...got.pts } };
    if (fresh || !text.trim()) hand = { key: {}, pts: {} };
    for (const k of ['key', 'pts']) for (const q in hand[k]) if (String(got[k][q] ?? '') === String(hand[k][q])) delete got[k][q];
    for (const [k, to] of [['key', target], ['pts', pts]]) {
      for (const q in last[k]) to[q] = base[k][q];
      Object.assign(to, got[k]);
    }
    last = got; applied = input.value;
    const preserved = Object.keys(target).some(q => target[q] && !Object.hasOwn(got.key, q));
    const trouble = !!(r.why || r.over.length || r.extra || r.multi?.length || !Object.keys(r.key).length || preserved);
    const answered = Object.values(r.key).filter(Boolean).length, blank = Object.keys(r.key).length - answered;
    const few = a => a.slice(0, 5).join(', ') + (a.length > 5 ? ` 외 ${a.length - 5}개` : '');
    const mineNote = r.why ? r.why.replaceAll('정답', '내 답') : !Object.keys(r.key).length ? '내 답을 읽을 수 없습니다. 예: 12-45' : [`내 답 ${answered}문항 입력 · 미응답 ${blank}칸`, r.multi?.length && `${few(r.multi)}번 중복 표시는 미응답으로 두었습니다`, r.over.length && `${few(r.over)}번은 보기 또는 답의 범위를 확인하세요`, r.extra && `문항 수(${spec.q})보다 ${r.extra}개 더 입력되었습니다`].filter(Boolean).join(' · ');
    const note = includePoints ? keyNote(r, spec.q) : mineNote;
    msg.textContent = text.trim() ? note + (preserved ? ' · 읽지 않은 기존 입력은 유지했습니다.' : '') : '';
    setWarning(text.trim() && trouble ? msg.textContent : '');
    draw(); remember();
  };
  mark(); input.onfocus = mark;
  input.oninput = e => fill(input.value, e?.inputType === 'insertFromPaste');
  input.onchange = () => { if (applied !== input.value) fill(input.value); };
  input.onpaste = e => {
    const v = e.clipboardData?.getData('text') || '';
    if (v.length > 8000) { e.preventDefault(); msg.textContent = '붙여넣은 글이 너무 깁니다. 필요한 답만 복사해 다시 붙여 넣으세요.'; setWarning(msg.textContent); remember(); return; }
    if (!/[\r\n\t]/.test(v)) return;
    // 한 줄 입력칸의 줄바꿈이 제거되기 전에 원래 표로 분석하고, 화면에는 같은 값을 띄웁니다.
    e.preventDefault(); input.value = v.replace(/\s+/g, ' ').trim(); fill(v, true);
  };
  const reset = () => { input.value = ''; applied = ''; seen = { key: {}, pts: {} }; setWarning(''); mark(); };
  reset.snapshot = () => applied === input.value ? { key: { ...seen.key }, pts: { ...seen.pts } } : null;
  return reset;
}
