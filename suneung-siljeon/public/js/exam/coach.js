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
  const box = `<div class="card coachcard" id="coachbox" data-rec="${esc(String(rec.id ?? ''))}">`;
  if (has) return `${box}${head}<div class="aiout" id="coachout">${rich(rec.coach)}</div></div>`;
  const locked = !isPlus() && !freeReady();
  return `${box}${head}<p class="muted">${locked ? '플러스에서 시험마다 코칭을 받을 수 있습니다' : '틀린 문항과 시간 쓴 흐름을 보고, 다음 시험 전략을 짧게 안내합니다'}</p>
    ${locked ? '<button class="btn" data-go="plus" data-plusk="coach">플러스 보기</button>' : aiBtn('aicoach', '이번 시험 코칭 받기')}<div class="aiout" id="coachout" hidden></div></div>`;
}

export function coachPayload(rec) {
  // 기록에 남은 시험 시간(rec.limit)을 먼저 씁니다. 없을 때만 진행 중인 회차에서 과목 이름으로 찾아요
  const limit = num(rec.limit) > 0 ? num(rec.limit) : (S.run?.done?.find(s => s.title === rec.subject)?.spec?.min || 0) * 60;
  const qt = isObj(rec.qt) ? Object.entries(rec.qt).map(([q, s]) => [+q, num(s)]).filter(([q]) => q >= 1) : [], wq = new Set((rec.wrong || []).map(w => +w.q));
  const med = qt.length ? qt.map(x => x[1]).sort((a, b) => a - b)[qt.length >> 1] : 0;
  // 0초 문항은 시간을 잡아먹은 문항이 아니므로 시간 함정에서 뺍니다
  const trap = qt.filter(([q, s]) => wq.has(q) && s > 0).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([q, s]) => ({ q, sec: Math.round(s) }));
  return { subject: rec.subject, score: rec.score, max: rec.max, grade: rec.grade || null, used: Math.round(num(rec.used) || 0), limit: Math.round(limit), median: Math.round(med),
    wrong: (rec.wrong || []).slice(0, 40).map(w => +w.q), trap, slow: (rec.slow || []).slice(0, 5).map(x => ({ q: +x.q, sec: Math.round(num(x.sec)), ok: !!x.ok })),
    pace: (rec.pace || []).slice(0, 12).map(p => ({ s: p.s, e: p.e, sec: p.sec == null ? null : Math.round(p.sec) })),
    tags: Object.values(isObj(rec.why) ? rec.why : {}).slice(0, 20).map(String) };
}

export function bindCoach(rec) {
  const b = $('#aicoach'); if (!b) return;
  b.onclick = async () => {
    const free = !isPlus();
    if (free && !freeReady()) return toast('이번 주 맛보기는 이미 사용했습니다.');
    const j = await askAI('coach', coachPayload(rec), b);
    if (!j?.text) return;
    if (free) store.set('coachFree', today());
    rec.coach = j.text.slice(0, 2000);
    const R = store.get('records', []); const r = Array.isArray(R) && R.find(x => isObj(x) && String(x.id) === String(rec.id));
    if (r) { r.coach = rec.coach; store.set('records', R); }
    // 기다리는 동안 다른 시험 결과로 옮겼으면 그 화면에는 쓰지 않아요. 같은 결과를 다시 열었으면 새 화면에 보여 줘요
    const box = $('#coachbox'), o = $('#coachout'); if (!box || !o || box.dataset.rec !== String(rec.id ?? '')) return;
    $('#aicoach', box)?.remove(); o.hidden = false; o.innerHTML = rich(rec.coach);
    // 누른 버튼이 사라지므로 키보드 초점을 받은 코칭으로 옮겨요. 기다리는 동안 단원·메모를 적고 있었으면 커서를 빼앗지 않아요
    const at = document.activeElement; o.tabIndex = -1; if (!at || at === document.body) o.focus({ preventScroll: true });
    // 무료 맛보기를 막 쓴 순간에만 한 줄 안내 (다음 무료 날짜 + 플러스로 가는 길)
    if (free) o.insertAdjacentHTML('afterend', `<p class="muted coachnext">다음 무료 코칭은 ${FREE_DAYS}일 뒤에 받을 수 있습니다. 플러스는 시험마다 바로 받을 수 있습니다.</p><button class="btn sm" data-go="plus" data-plusk="coach">플러스 보기</button>`);
  };
}
