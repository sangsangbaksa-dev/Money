import { keyNote, parseKey } from '../domain/answer-key.js';

// 붙여 넣은 상자와 표를 함께 유지합니다. 지운 부분은 붙여 넣기 전에 있던 값으로 되돌아갑니다.
export function bindBulk({ input, target, pts, includePoints, spec, msg, draw, remember }) {
  let base = {}, last = {}, applied = input.value;
  const mark = () => { base = { key: { ...target }, pts: { ...pts } }; last = {}; };
  const fill = text => {
    const r = parseKey(text, spec), got = { key: r.key, pts: includePoints ? r.pts : {} };
    for (const [k, to] of [['key', target], ['pts', pts]]) {
      for (const q in last[k]) to[q] = base[k][q];
      Object.assign(to, got[k]);
    }
    last = got; applied = input.value;
    const preserved = Object.keys(target).some(q => target[q] && !Object.hasOwn(got.key, q));
    msg.textContent = text.trim() ? keyNote(r, spec.q) + (preserved ? ' · 읽지 않은 기존 입력은 유지했습니다.' : '') : '';
    draw(); remember();
  };
  mark(); input.onfocus = mark;
  input.oninput = () => fill(input.value);
  input.onchange = () => { if (applied !== input.value) fill(input.value); };
  input.onpaste = e => {
    const v = e.clipboardData?.getData('text') || '';
    if (v.length > 8000) { e.preventDefault(); msg.textContent = '붙여넣은 글이 너무 깁니다. 정답표 부분만 복사해 다시 붙여 넣으세요.'; return; }
    if (!/[\r\n\t]/.test(v)) return;
    // 한 줄 입력칸의 줄바꿈이 제거되기 전에 원래 표로 분석하고, 화면에는 같은 값을 띄웁니다.
    e.preventDefault(); input.value = v.replace(/\s+/g, ' ').trim(); fill(v);
  };
  return () => { input.value = ''; applied = ''; mark(); };
}
