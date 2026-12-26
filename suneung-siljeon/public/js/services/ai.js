import { go } from '../core/router.js';
import { store } from '../core/store.js';
import { ask, icon, toast } from '../core/ui.js';
import { hm, today } from '../core/util.js';
import { num } from '../domain/model.js';
import * as acct from '../lib/account.js';
import { accountGuard } from '../lib/account-task.js';

// ───────── AI (구글 Gemini 무료 등급, 배포 버전의 서버 함수가 키를 가짐) ─────────
export const AI_LIMIT = 10, PLUS_AI = 40;
// 수능실전 플러스: 계정에 구독(pro)이 있으면 그걸, 아니면 이 기기의 7일 무료 체험을 써요. 가격·결제는 출시 때 정해요
export function plusState() {
  if (acct.isPro()) return 'pro';
  const t = num(store.get('plusTrial', 0));
  return t && Date.now() < t ? 'trial' : 'free';
}
export const isPlus = () => plusState() !== 'free';
export const aiCap = () => (isPlus() ? PLUS_AI : AI_LIMIT);
export const trialDays = () => Math.max(0, Math.ceil((num(store.get('plusTrial', 0)) - Date.now()) / 864e5));
export const trialUsed = () => !!store.get('plusTrialUsed', false);
// 체험은 이 기기에서 한 번만 7일 동안 열려요 (결제 연결 전이라 결제 정보를 받지 않아요)
export const canTrial = () => !trialUsed() && plusState() === 'free';
// 무료 실전쌤 하루 한도에 막힌 횟수 {d: 마지막 날, n: 그날 횟수, t: 누적}. 플러스 화면에서 "내가 얻는 것"을 보여 줄 때 써요
export const capHits = () => { const c = store.get('aiCapHits', { d: '', n: 0, t: 0 }); return { today: c.d === today() ? num(c.n) : 0, total: num(c.t) || num(c.n) }; };
const noteCapHit = () => { const c = store.get('aiCapHits', { d: '', n: 0, t: 0 }); store.set('aiCapHits', { d: today(), n: (c.d === today() ? num(c.n) : 0) + 1, t: (num(c.t) || num(c.n)) + 1 }); };
// why: 막힌 기능을 이름으로 ("종합 성적 리포트 저장·인쇄는"), key: 플러스 화면에서 그 혜택을 맨 위에 보여 줄 때 쓰는 이름(ai·report·coach·ad)
const plusTail = () => (canTrial() ? ' 7일 동안 무료로 먼저 사용해 볼 수 있습니다.' : trialUsed() && !acct.hasCheckout() ? ' 무료 체험은 이미 사용했습니다. 정식 출시 때 알림을 받아 볼 수 있습니다.' : '');
async function offer(msg, key) {
  store.set('plusAsk', { k: key, at: Date.now() });
  if (await ask(msg, canTrial() ? '무료 체험 보기' : '플러스 보기', '닫기')) go('plus');
}
export const paywall = (why, key = '') => offer(`${why} 수능실전 플러스에서 사용할 수 있습니다.${plusTail()}`, key);
// 하루 횟수는 이 기기 시각으로 밤 12시에 다시 채워져요. "밤 12시(3시간 20분 뒤)"처럼 남은 시간도 같이 알려 줘요
export function aiReset(now = new Date()) {
  const s = Math.max(60, (new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 1e3);
  return `오늘 밤 12시(${hm(s)} 뒤)`;
}
export const aiUsed = () => { const u = store.get('aiUse', { d: '', n: 0 }); return u.d === today() ? num(u.n) : 0; };
// 무료 한도에 막힌 순간: 오늘 몇 번 썼는지, 언제 다시 쓰는지, 플러스면 오늘 몇 번 더 쓰는지를 숫자로 보여 줘요
export function capMsg(used, now = new Date()) {
  const more = Math.max(0, PLUS_AI - used);
  return `오늘 실전쌤을 ${used}번 사용했습니다. 무료는 하루 ${AI_LIMIT}번이라 오늘 횟수를 모두 사용했습니다.\n${aiReset(now)}에 다시 ${AI_LIMIT}번 사용할 수 있습니다.\n\n`
    + (more ? `수능실전 플러스는 하루 ${PLUS_AI}번이라 지금 바로 ${more}번 더 질문할 수 있습니다.` : `수능실전 플러스는 하루 ${PLUS_AI}번까지 질문할 수 있습니다.`) + plusTail();
}
export const uid = () => { let u = store.get('uid', ''); if (!u) { u = Math.random().toString(36).slice(2, 12); store.set('uid', u); } return u; };
export function aiLeft() { const u = store.get('aiUse', { d: '', n: 0 }); return u.d === today() ? Math.max(0, aiCap() - u.n) : aiCap(); }
// 같은 질문은 저장해 둔 답을 바로 보여 줘요 (7일, 최근 40개). 하루 횟수도 쓰지 않아요.
export const hash = str => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
export const aiKey = (kind, payload) => kind + ':' + hash(JSON.stringify(payload)) + ':' + String(payload.image?.length || 0);
// 실전쌤은 답하기 전에 2.5초쯤 생각하는 모습을 보여 줘요. 실제 답이 더 늦으면 그만큼만 기다려요(더 붙이지 않아요)
export const THINK_MS = () => (Number.isFinite(globalThis.MK_THINK_MS) ? globalThis.MK_THINK_MS : 2500);
export const MK = (pose, size = 256) => `img/mascot/${pose}-${size}.webp`;
export function thinkStart() {
  const t0 = Date.now(), d = document.createElement('div');
  d.className = 'mkthink'; d.setAttribute('role', 'status'); d.setAttribute('aria-live', 'polite');
  d.innerHTML = `<img src="${MK('think', 128)}" alt="" width="52" height="52"><p><b>실전쌤이 생각 중</b><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></p>`;
  document.body.append(d);
  let closed = false;
  return async immediate => {
    if (closed) return;
    if (immediate) { closed = true; d.remove(); return; }
    const left = THINK_MS() - (Date.now() - t0); if (left > 0) await new Promise(r => setTimeout(r, left));
    if (!closed) { closed = true; d.classList.add('out'); setTimeout(() => d.remove(), 220); }
  };
}
export async function askAI(kind, payload, btn) {
  const guard = accountGuard(), actor = acct.currentUser()?.id ?? null;
  const current = () => guard() && (acct.currentUser()?.id ?? null) === actor;
  const ck = aiKey(kind, payload), cache = store.get('aiCache', {}), hit = kind === 'mental' ? null : cache[ck];
  if (!(hit && Date.now() - hit.at < 7 * 864e5) && !aiLeft()) { if (acct.kind() === 'academy') toast(`오늘 AI 기능 ${aiCap()}번을 모두 사용했습니다. ${aiReset()}에 다시 사용할 수 있습니다.`); else if (isPlus()) toast(`오늘 실전쌤은 ${aiCap()}번까지 사용할 수 있습니다. ${aiReset()}에 다시 사용할 수 있습니다.`); else { noteCapHit(); offer(capMsg(Math.max(AI_LIMIT, aiUsed())), 'ai'); } return null; }
  const label = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> 실전쌤이 생각 중'; }
  const thought = thinkStart();
  let ok = false;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const cancel = () => { if (!current()) { controller?.abort(); thought(true); } };
  for (const event of ['md-user', 'md-wipe', 'storage']) globalThis.addEventListener?.(event, cancel);
  const timeout = setTimeout(() => controller?.abort(), 30000);
  try {
    if (hit && Date.now() - hit.at < 7 * 864e5) { await thought(); ok = true; return current() ? hit.j : null; }
    const tk = await acct.accessToken();
    if (!current()) return null;
    const headers = { 'content-type': 'application/json', ...(tk ? { authorization: `Bearer ${tk}` } : {}) };
    const r = await fetch('api/ai', { method: 'POST', headers, body: JSON.stringify({ kind, payload, uid: uid() }), ...(controller ? { signal: controller.signal } : {}) });
    const j = await r.json().catch(() => null);
    if (!current()) return null;
    // api가 아예 없는 곳(로컬 등)은 404, 그 밖에 읽지 못한 응답은 잠깐의 문제로 봐요
    if (!j) throw [404, 405, 501].includes(r.status) ? new Error('off') : Object.assign(new Error('지금 답변할 수 없습니다. 잠시 뒤 다시 눌러 주세요'), { http: 1 });
    // 서버가 "이 사람의 하루 몫을 다 썼다"(reason: 'user')고 하면 이 기기 횟수도 다 쓴 것으로 맞추고,
    // 무료 사용자에게는 숫자와 다시 쓰는 시각이 들어간 플러스 안내 창을 보여 줘요. 전체 한도('all')면 짧은 알림 그대로예요
    if (r.status === 429 && j.reason === 'user') {
      const u = store.get('aiUse', { d: '', n: 0 }), used = Math.max(aiCap(), u.d === today() ? num(u.n) : 0);
      store.set('aiUse', { d: today(), n: used });
      if (!isPlus() && acct.kind() !== 'academy') { noteCapHit(); offer(capMsg(used), 'ai'); return null; }
    }
    if (!r.ok) throw Object.assign(new Error(j.error || '실전쌤이 답변하지 못했습니다'), { http: 1 });
    if (typeof j !== 'object' || Array.isArray(j) || !Object.keys(j).length) throw Object.assign(new Error('답변이 비어 있습니다. 잠시 뒤 다시 눌러 주세요'), { http: 1 });
    const u = store.get('aiUse', { d: '', n: 0 }); store.set('aiUse', { d: today(), n: (u.d === today() ? u.n : 0) + (j.cached ? 0 : 1) });
    const now = store.get('aiCache', {}); if (kind !== 'mental' && !j.check && !j.cut) now[ck] = { at: Date.now(), j }; /* 확인이 필요하거나 잘린 답은 남기지 않아서, 다시 누르면 새로 받아요 */ // 기다리는 동안 다른 답이 먼저 왔을 수 있어서 다시 읽어요. 상담 답은 남기지 않아요
    const ks = Object.keys(now).sort((a, b) => num(now[a]?.at) - num(now[b]?.at)); while (ks.length > 40) delete now[ks.shift()];
    store.set('aiCache', now);
    ok = true; await thought();
    return current() ? j : null;
  } catch (e) {
    if (!current()) return null;
    // 비행기 모드·와이파이 끊김이면 "잠시 뒤"가 아니라 연결부터 하라고 알려 줘요 (오늘 횟수는 쓰지 않았어요)
    const offline = !e.http && e.message !== 'off' && typeof navigator !== 'undefined' && navigator.onLine === false;
    toast(e.http ? e.message : e.message === 'off' ? '실전쌤은 배포된 웹사이트 버전에서 사용할 수 있습니다' : offline ? '인터넷에 연결되어 있지 않습니다. 연결한 뒤 다시 눌러 주세요' : '지금 답변할 수 없습니다. 잠시 뒤 다시 눌러 주세요');
    return null;
  } finally {
    clearTimeout(timeout);
    for (const event of ['md-user', 'md-wipe', 'storage']) globalThis.removeEventListener?.(event, cancel);
    if (!ok) thought(!current());
    if (btn) { btn.disabled = false; btn.innerHTML = label; }
  }
}
// 문제 사진은 긴 변 1024px 이하 JPEG(품질 0.7)로 줄여 보내요. 서버는 JPG·PNG 1.5MB까지만 받아요
export async function shrinkImage(file) {
  if (!file || (file.type && !file.type.startsWith('image/')) || file.size > 30e6) throw new Error('bad image');
  const img = await createImageBitmap(file), s = Math.min(1, 1024 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  try { c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .7).split(',')[1]; }
  finally { img.close?.(); c.width = c.height = 0; } // 원본 사진(수천만 픽셀) 메모리를 바로 돌려줘요. 휴대폰에서 여러 장 올리면 탭이 꺼질 수 있어요
}
export const IMG = image => (image ? { image, mime: 'image/jpeg' } : {});
export const aiBtn = (id, text) => `<button class="btn ai" id="${id}">${icon('spark')}${text}</button>`;
