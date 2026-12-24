import { store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { $, esc, fmt, rich, today } from '../core/util.js';
import { S } from '../core/state.js';
import { isObj, num } from '../domain/model.js';
import { aiBtn, askAI, isPlus } from '../services/ai.js';

// ───────── AI 시험 코치 (결과 화면) ─────────
// 플러스는 시험마다, 무료는 7일에 한 번 맛보기예요. 받은 코칭은 기록(rec.coach)에 같이 저장해요
const FREE_DAYS = 7;
const freeReady = () => { const d = store.get('coachFree', ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return true; return Date.now() - new Date(d + 'T00:00:00').getTime() >= FREE_DAYS * 864e5; };

export function coachCard(rec) {
  const has = typeof rec.coach === 'string' && rec.coach;
  const head = `<p class="xh">AI 시험 코치</p>`;
  if (has) return `<div class="card coachcard" id="coachbox">${head}<div class="aiout" id="coachout">${rich(rec.coach)}</div></div>`;
  const locked = !isPlus() && !freeReady();
  return `<div class="card coachcard" id="coachbox">${head}<p class="muted">${locked ? '플러스에서 시험마다 코칭을 받을 수 있습니다' : '틀린 문항과 시간 쓴 흐름을 보고, 다음 시험 전략을 짧게 안내합니다'}</p>
    ${locked ? '<button class="btn" data-go="plus" data-plusk="coach">플러스 보기</button>' : aiBtn('aicoach', '이번 시험 코칭 받기')}<div class="aiout" id="coachout" hidden></div></div>`;
}

export function coachPayload(rec) {
  const limit = num(rec.limit) || (S.run?.done.find(s => s.title === rec.subject)?.spec.min || 0) * 60;
  const qt = isObj(rec.qt) ? Object.entries(rec.qt).map(([q, s]) => [+q, num(s)]) : [], wq = new Set((rec.wrong || []).map(w => +w.q));
  const med = qt.length ? qt.map(x => x[1]).sort((a, b) => a - b)[qt.length >> 1] : 0;
  const trap = qt.filter(([q]) => wq.has(q)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([q, s]) => ({ q, sec: Math.round(s) }));
  return { subject: rec.subject, score: rec.score, max: rec.max, grade: rec.grade || null, used: Math.round(num(rec.used) || 0), limit: Math.round(limit), median: Math.round(med),
    wrong: (rec.wrong || []).slice(0, 40).map(w => +w.q), trap, slow: (rec.slow || []).slice(0, 5).map(x => ({ q: +x.q, sec: Math.round(num(x.sec)), ok: !!x.ok })),
    pace: (rec.pace || []).slice(0, 12).map(p => ({ s: p.s, e: p.e, sec: p.sec == null ? null : Math.round(p.sec) })),
    tags: Object.values(isObj(rec.why) ? rec.why : {}).slice(0, 20).map(String) };
}

export function bindCoach(rec) {
  const b = $('#aicoach'), o = $('#coachout'); if (!b) return;
  b.onclick = async () => {
    const free = !isPlus();
    if (free && !freeReady()) return toast('이번 주 맛보기는 이미 사용했습니다.');
    const j = await askAI('coach', coachPayload(rec), b);
    if (!j?.text) return;
    if (free) store.set('coachFree', today());
    rec.coach = j.text.slice(0, 2000);
    const R = store.get('records', []); const r = Array.isArray(R) && R.find(x => isObj(x) && String(x.id) === String(rec.id));
    if (r) { r.coach = rec.coach; store.set('records', R); }
    // 기록은 원래 시험에 저장하되 현재 다른 결과 화면이라면 그곳의 코칭 칸을 건드리지 않습니다.
    b.remove(); if (!o?.isConnected) return; o.hidden = false; o.innerHTML = rich(rec.coach);
    // 무료 맛보기를 막 쓴 순간에만 한 줄 안내 (다음 무료 날짜 + 플러스로 가는 길)
    if (free) o.insertAdjacentHTML('afterend', `<p class="muted coachnext">다음 무료 코칭은 ${FREE_DAYS}일 뒤에 받을 수 있습니다. 플러스는 시험마다 바로 받을 수 있습니다.</p><button class="btn sm" data-go="plus" data-plusk="coach">플러스 보기</button>`);
  };
}
