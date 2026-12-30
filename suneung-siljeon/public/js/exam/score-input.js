import { keyNote, parseKey } from '../domain/answer-key.js';
import { shortAnswerToken } from '../lib/exam-record.js';
// 이 파일은 화면 없이 도는 검사에서도 불러서, 화면을 바로 건드리는 core/util.js는 가져오지 않아요
const $ = s => document.querySelector(s);

// 붙여 넣은 상자와 표를 함께 유지합니다. 지운 부분은 붙여 넣기 전에 있던 값으로 되돌아갑니다.
export function bindBulk({ input, target, pts, includePoints, spec, msg, draw, remember, setWarning = () => {}, restoredSeen = null, restoredRaw = null, onRead = () => {} }) {
  let base = {}, last = {}, hand = { key: {}, pts: {} }, applied = input.value;
  const flat = v => v.replace(/\s+/g, ' ').trim();
  const validRaw = v => typeof v === 'string' && v.length <= 8000 && /[\r\n\t]/.test(v) && flat(v) === input.value;
  // 한 줄 표시값과 일치하는 원래 표만 복원합니다. 수정된 입력에 예전 표를 적용하지 않습니다.
  let raw = validRaw(restoredRaw) ? restoredRaw : null;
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
    raw = validRaw(text) ? text : null;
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
    const answered = Object.values(r.key).filter(Boolean).length, blank = Math.max(0,spec.q - answered);
    const few = a => a.slice(0, 5).join(', ') + (a.length > 5 ? ` 외 ${a.length - 5}개` : '');
    const mineNote = r.why ? r.why.replaceAll('정답', '내 답') : !Object.keys(r.key).length ? '내 답을 읽을 수 없습니다. 예: 12-45' : [`내 답 ${answered}문항 입력 · 미응답 ${blank}칸`, r.multi?.length && `${few(r.multi)}번 중복 표시는 미응답으로 두었습니다`, r.over.length && `${few(r.over)}번은 보기 또는 답의 범위를 확인하세요`, r.extra && `문항 수(${spec.q})보다 ${r.extra}개 더 입력되었습니다`].filter(Boolean).join(' · ');
    const note = includePoints ? keyNote(r, spec.q) : mineNote;
    msg.textContent = text.trim() ? note + (preserved ? ' · 읽지 않은 기존 입력은 유지했습니다.' : '') : '';
    setWarning(text.trim() && trouble ? msg.textContent : '');
    onRead(text);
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
    // 한 줄로 펴면 빈 칸이 사라져, 이어서 고칠 때 뒤의 답이 밀려요. 빈 칸은 -로 보여 줘요
    const text = parseKey(v, spec).filled ?? v;
    e.preventDefault(); input.value = flat(text); fill(text, true);
  };
  const reset = () => { input.value = ''; applied = ''; raw = null; seen = { key: {}, pts: {} }; setWarning(''); mark(); };
  // 줄바꿈이 있는 원래 표 그대로 다시 읽어요 (배열을 바꿨을 때)
  reset.apply = text => { mark(); input.value = text.replace(/\s+/g, ' ').trim(); fill(text, true); };
  reset.snapshot = () => applied === input.value ? { key: { ...seen.key }, pts: { ...seen.pts } } : null;
  reset.raw = () => applied === input.value && validRaw(raw) ? raw : null;
  return reset;
}

// 내 답을 번호마다 큰 버튼으로 넣어요. 하나 누르면 다음 번호로 넘어가요
export const padMarkup = () => `<div class="minepad" id="minepad" role="group" aria-label="내 답 번호별 입력">
  <p class="padnow" role="status"><b id="padq"></b> 내 답 <span id="padv"></span></p>
  <div class="padbtns" id="padbtns">${[1, 2, 3, 4, 5].map(v => `<button type="button" class="btn" data-pad="${v}">${v}</button>`).join('')}</div>
  <div class="padshort" id="padshort" hidden><input id="padnum" inputmode="numeric" autocomplete="off" aria-label="단답형 내 답" aria-describedby="padnum-msg"><button type="button" class="btn" id="padok">입력</button></div><small id="padnum-msg" role="status" hidden></small>
  <div class="padnav"><button type="button" class="btn" id="padprev">이전 번호</button><button type="button" class="btn" id="padskip">못 푼 문항</button></div></div>`;
export function bindPad({ spec, mine, changed }) {
  const short = spec.short || [];
  let q = 1,edit=null,composing=false;
  const first = () => { edit=null;composing=false;q = 1; while (q < spec.q && mine[q]) q++; }; // 비어 있는 첫 번호
  first();
  const paint = () => {
    const isShort = short.includes(q), v = String(mine[q] ?? '');
    $('#padq').textContent = `${q}번`;
    $('#padv').textContent = !v ? '없음' : v === '-' ? '못 품' : isShort ? v : '①②③④⑤'[v - 1] || v;
    $('#padbtns').hidden = isShort; $('#padshort').hidden = !isShort;
    document.querySelectorAll('#padbtns [data-pad]').forEach(b => { b.hidden = +b.dataset.pad > (spec.nch?.[q] === 4 ? 4 : 5); b.setAttribute('aria-pressed', String(v === b.dataset.pad)); });
    if (isShort) {
      const input=$('#padnum'),text=edit?.q===q?edit.text:v === '-' ? '' : v;
      if(!composing&&input.value!==text)input.value=text;
      if(edit?.q!==q)message('');
    }else message('');
  };
  const message=(text,invalid=!!text)=>{const msg=$('#padnum-msg'),input=$('#padnum');msg.textContent=text;msg.hidden=!text;input.setAttribute('aria-invalid',String(invalid));};
  const put = v => {
    edit=null;composing=false;message('');mine[q] = v; changed(q);
    if (q < spec.q) q++;
    paint();
  };
  $('#minepad').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pad) put(b.dataset.pad);
    else if (b.id === 'padskip') put('-');
    else if (b.id === 'padprev') { edit=null;composing=false;message('');q = Math.max(1, q - 1); paint(); }
    else if (b.id === 'padok') {
      if(composing)return;
      const input=$('#padnum'),v=shortAnswerToken(input.value);
      if(v===null){edit={q,text:input.value};message('0~999의 숫자만 입력해 주세요.');input.focus();return;}
      put(v||'-');
    }
  };
  $('#padnum').onkeydown = e => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.isComposing && !composing) { e.preventDefault(); $('#padok').click(); if (short.includes(q)) $('#padnum').focus(); } };
  $('#padnum').addEventListener('compositionstart',()=>{composing=true;});
  $('#padnum').addEventListener('compositionend',e=>{composing=false;edit={q,text:e.target.value};message(shortAnswerToken(edit.text)===null?'0~999의 숫자만 입력해 주세요.':'');});
  $('#padnum').oninput = e => {e.stopPropagation();edit={q,text:e.target.value};if(!composing&&!e.isComposing)message(shortAnswerToken(edit.text)===null?'0~999의 숫자만 입력해 주세요.':'');};
  paint();
  paint.first = first; // 내 답을 모두 지우면 1번부터 다시 넣어요
  paint.pending=()=>{if(!short.includes(q))return false;const v=shortAnswerToken($('#padnum').value),before=String(mine[q]??'');return composing||!!edit&&(v===null||v!==(before==='-'?'':before));};
  paint.focusPending=()=>{message('번호별 내 답을 입력하거나 못 푼 문항으로 기록해 주세요.',shortAnswerToken($('#padnum').value)===null);$('#padnum').focus();};
  return paint;
}

// 종이에 채점한 학생용: 틀린 번호만 눌러요
export const wrongPickMarkup = (spec, picks) => `<div class="wrongpick" id="wrongpick" role="group" aria-label="틀린 번호 고르기">${Array.from({ length: spec.q }, (_, i) =>
  `<button type="button" data-w="${i + 1}" aria-pressed="${picks.has(i + 1)}" aria-label="${i + 1}번 틀림">${i + 1}</button>`).join('')}</div>`;
export function bindWrongPick(picks, changed) {
  $('#wrongpick').onclick = e => {
    const b = e.target.closest('[data-w]'); if (!b) return;
    const q = +b.dataset.w;
    if (!picks.delete(q)) picks.add(q);
    b.setAttribute('aria-pressed', String(picks.has(q))); changed();
  };
}
