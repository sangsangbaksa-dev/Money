import { store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { $, $$, esc } from '../core/util.js';
import { isObj, setNote } from '../domain/model.js';
import { askAI } from '../services/ai.js';

// ───────── AI 복기 질문: 틀린 문항마다 스스로 되돌아보게 묻고, 답은 오답노트 메모에 남겨요 ─────────
export function reflectPayload(rec) {
  const st0 = store.get('notes', {}), st = isObj(st0) ? st0 : {};
  return { subject: rec.subject, choice: rec.choice || '', score: rec.score, max: rec.max,
    wrong: rec.wrong.slice(0, 20).map(w => { const n = isObj(st[`${rec.id}:${w.q}`]) ? st[`${rec.id}:${w.q}`] : {}; return { q: w.q, mine: w.a === '-' && w.k === '?' ? '' : String(w.a ?? ''), answer: w.k === '?' ? '' : String(w.k ?? ''), why: (Array.isArray(n.tags) ? n.tags : []).join(', ') }; }) };
}
export function saveReflect(rec, q, ask, ans) {
  const id = `${rec.id}:${q}`, st0 = store.get('notes', {}), st = isObj(st0) ? st0 : {}, cur = String((isObj(st[id]) && st[id].memo) || '');
  const flat = t => String(t).replace(/\s*\n\s*/g, ' ').trim(); // 줄바꿈이 섞이면 다음 저장 때 지워지지 않고 쌓여요
  const a = flat(ask), line = `[복기] ${a} → ${flat(ans)}`;
  // 직접 쓴 메모의 빈 줄은 그대로 두고, 같은 질문의 지난 복기 줄만 바꿔요
  const keep = (cur.trim() ? cur.replace(/\s+$/, '').split('\n') : []).filter(l => !l.startsWith('[복기] ' + a.slice(0, 20)));
  // 400자를 넘으면 직접 쓴 메모는 두고, 오래된 복기 줄부터 빼요
  const size = () => keep.join('\n').length + (keep.length ? 1 : 0) + line.length;
  while (size() > 400) { const i = keep.findIndex(l => l.startsWith('[복기] ')); if (i < 0) break; keep.splice(i, 1); }
  const room = 400 - keep.join('\n').length - (keep.length ? 1 : 0);
  if (room < 12) return false;
  setNote(id, { memo: [...keep, line.slice(0, room)].join('\n') });
  return true;
}
export function bindReflect(btn, out, rec) {
  if (!btn || !out) return;
  btn.onclick = async e => {
    const j = await askAI('reflect', reflectPayload(rec), e.currentTarget);
    if (!out.isConnected) return;
    const qs = (Array.isArray(j?.questions) ? j.questions : []).filter(x => x && x.ask);
    if (!qs.length) return;
    const wq = new Set(rec.wrong.map(w => +w.q)), used = new Set();
    out.hidden = false;
    out.innerHTML = `<p class="muted">정답을 찾기보다 그때 내 생각을 떠올려 적어 보세요. 적은 답은 해당 문항의 오답노트 메모에 저장됩니다.</p>` + qs.map((x, i) => {
      const q = wq.has(+x.q) ? +x.q : +(rec.wrong.find(w => !used.has(+w.q)) || rec.wrong[0]).q; used.add(q);
      return `<div class="rfq" data-q="${q}" data-ask="${esc(x.ask)}"><b>${q}번</b><p>${esc(x.ask)}</p><textarea rows="2" maxlength="200" placeholder="내 생각을 짧게" aria-label="${q}번 복기 답"></textarea><div class="rfqr"><button class="btn" data-rsave="1">메모에 저장</button><small class="muted" aria-live="polite"></small></div></div>`;
    }).join('');
    // 새로 나온 질문을 화면낭독기가 바로 읽도록 초점을 질문 칸으로 옮겨요. 기다리는 동안 다른 칸에 적고 있었으면 커서를 빼앗지 않아요
    const at = document.activeElement; out.tabIndex = -1; if (!at || at === document.body || at === btn) out.focus({ preventScroll: true });
    $$('[data-rsave]', out).forEach(b => b.onclick = () => {
      const box = b.closest('.rfq'), v = $('textarea', box).value.trim();
      if (!v) return toast('생각을 한 줄이라도 적어 주세요.');
      if (!saveReflect(rec, +box.dataset.q, box.dataset.ask, v)) return toast('이 문항의 메모가 가득 찼습니다. 오답노트에서 메모를 줄여 주세요.');
      $('small', box).textContent = '오답노트 메모에 저장됨';
    });
  };
}
