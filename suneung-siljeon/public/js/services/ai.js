import { go, onNavigate } from '../core/router.js';
import { store } from '../core/store.js';
import { ask, toast } from '../core/ui.js';
import { hm, today } from '../core/util.js';
import { num } from '../domain/model.js';
import * as acct from '../lib/account.js';
import { accountGuard, accountOwnerTag } from '../lib/account-task.js';

import { aiNotice } from './ai-notice.js';
export const AI_LIMIT = 10, PLUS_AI = 40;
// 플러스: 'pro'는 구독 중, 'open'은 아직 파는 상품이 없어서 모든 기능을 여는 때, 'free'는 결제가 켜진 뒤의 무료.
// 하루 횟수는 서버(api/ai.js)가 구독으로만 정해요. 앱이 서버보다 많이 약속하면 안 돼요
export const plusState = () => (acct.isPro() ? 'pro' : acct.hasCheckout() ? 'free' : 'open');
export const isPlus = () => plusState() !== 'free';
// 같은 플러스라도 구독 종료 시각이 바뀌면 이전 이용 기간의 한도를 적용하지 않습니다.
const quotaPlan = () => acct.isPro() ? acct.proUntil() || 'pro' : 'free';
export const aiCap = () => usage().cap;
// 무료 실전쌤 하루 한도에 막힌 횟수 {d: 마지막 날, n: 그날 횟수, t: 누적}. 플러스 화면에서 "내가 얻는 것"을 보여 줄 때 써요
export const capHits = () => { const c = store.get('aiCapHits', { d: '', n: 0, t: 0 }); return { today: c.d === today() ? num(c.n) : 0, total: num(c.t) || num(c.n) }; };
const noteCapHit = () => { const c = store.get('aiCapHits', { d: '', n: 0, t: 0 }); store.set('aiCapHits', { d: today(), n: (c.d === today() ? num(c.n) : 0) + 1, t: (num(c.t) || num(c.n)) + 1 }); };
// why: 막힌 기능을 이름으로 ("종합 성적 리포트 저장·인쇄는"), key: 플러스 화면에서 그 혜택을 맨 위에 보여 줄 때 쓰는 이름(ai·report·coach·ad)
async function offer(msg, key) {
  store.set('plusAsk', { k: key, at: Date.now() });
  if (await ask(msg, '플러스 보기', '닫기')) go('plus');
}
export const paywall = (why, key = '') => offer(`${why} 수능실전 플러스에서 사용할 수 있습니다.`, key);
// 하루 횟수는 이 기기 시각으로 밤 12시에 다시 채워져요. "밤 12시(3시간 20분 뒤)"처럼 남은 시간도 같이 알려 줘요
export function aiReset(now = new Date()) {
  const s = Math.max(60, (new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 1e3);
  return `오늘 밤 12시(${hm(s)} 뒤)`;
}
const quotaCount = n => Number.isSafeInteger(n) && n > 0 ? n : 0;
function usage(plan = quotaPlan()) {
  const nominal = plan === 'free' ? AI_LIMIT : PLUS_AI;
  const u = store.get('aiUse', {});
  if (u.d !== today()) return { cap: nominal, used: 0 };
  const used = quotaCount(num(u.n)), reported = u.forPlan === plan ? quotaCount(u.cap) : 0;
  return { cap: reported && reported <= used ? Math.min(nominal, reported) : nominal, used };
}
export const aiUsed = () => usage().used;
// 무료 한도에 막힌 순간: 오늘 몇 번 썼는지, 언제 다시 쓰는지, 플러스면 오늘 몇 번 더 쓰는지를 숫자로 보여 줘요
export function capMsg(used, now = new Date()) {
  const more = Math.max(0, PLUS_AI - used);
  return `오늘 실전쌤을 ${used}번 사용했습니다. 무료는 하루 ${AI_LIMIT}번이라 오늘 횟수를 모두 사용했습니다.\n${aiReset(now)}에 다시 ${AI_LIMIT}번 사용할 수 있습니다.\n\n`
    + (more ? `수능실전 플러스는 하루 ${PLUS_AI}번이라 지금 바로 ${more}번 더 질문할 수 있습니다.` : `수능실전 플러스는 하루 ${PLUS_AI}번까지 질문할 수 있습니다.`);
}
export const uid = () => { let u = store.get('uid', ''); if (!u) { u = Math.random().toString(36).slice(2, 12); store.set('uid', u); } return u; };
export const aiLeft = () => { const { cap, used } = usage(); return Math.max(0, cap - used); };
export const followHint = (n = aiLeft()) => n ? `오늘 ${n}번 남음. 이어 묻기도 횟수에 포함됩니다` : '오늘 횟수를 모두 사용했습니다';
// 적던 질문과 풀이를 그대로 두고, 같은 화면에 보이는 횟수만 함께 바꿉니다.
let usageTimer;
export function refreshLeft() {
  clearTimeout(usageTimer);
  const labels = globalThis.document?.querySelectorAll?.('[data-ai-left]');
  if (!labels?.length) return;
  const n = aiLeft();
  for (const label of labels) {
    const text = label.dataset.aiLeft === 'follow' ? followHint(n) : String(n);
    if (label.textContent !== text) label.textContent = text;
  }
  if (document.hidden || !document.defaultView) return;
  const midnight = new Date().setHours(24, 0, 0, 0), expiry = Date.parse(acct.proUntil());
  const next = expiry > Date.now() ? Math.min(expiry, midnight) : midnight;
  usageTimer = setTimeout(refreshLeft, Math.max(0, next - Date.now()) + 50);
}
onNavigate(() => queueMicrotask(refreshLeft));
globalThis.document?.addEventListener?.('visibilitychange', refreshLeft);
globalThis.addEventListener?.('focus', refreshLeft);
globalThis.addEventListener?.('md-plan', refreshLeft);
globalThis.addEventListener?.('storage', e => { if (e.key === 'md.aiUse' || e.key === 'md.proCache') refreshLeft(); });
// 같은 질문은 저장해 둔 답을 바로 보여 줘요 (7일, 최근 40개). 하루 횟수도 쓰지 않아요.
export const hash = str => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
export const aiKey = (kind, payload) => kind + ':' + hash(JSON.stringify(payload)) + ':' + String(payload.image?.length || 0);
// 답이 준비되면 바로 보여 줍니다. 체험의 명시적 표시 시간은 유지합니다.
export const THINK_MS = () => (Number.isFinite(globalThis.MK_THINK_MS) ? globalThis.MK_THINK_MS : 0);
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
// Serialize only the shared local read/modify/write after a reply. The
// network calls themselves remain independent and can finish in parallel.
async function commitReply(current,signal,write){
  const live=()=>current()&&!signal?.aborted;
  if(!live())return true;
  let locks;try{locks=globalThis.navigator?.locks;}catch{}
  if(typeof locks?.request!=='function'||typeof AbortController==='undefined')return live()?write():true;
  const control=new AbortController(),stop=()=>control.abort(),timer=setTimeout(stop,1500);
  signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
  let entered=false;
  try{
    return await locks.request('suneung-ai-use-commit-v1',{mode:'exclusive',signal:control.signal},()=>{
      entered=true;return live()&&!control.signal.aborted?write():true;
    });
  }catch(e){
    // Unsupported browsers keep the old best-effort path. Never write
    // outside a timed-out lock, or repeat a callback that already ran.
    if(!entered&&!control.signal.aborted&&live()&&['SecurityError','NotSupportedError','TypeError'].includes(e?.name))return write();
    return false;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);}
}
// The existing synchronous cache key remains compatible with photo retry
// deletion, but only an exact strong owner/request proof can reuse a reply.
async function requestProof(kind,serialized,owner,actor){
  try{const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([1,kind,owner,actor,serialized])));
    return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
  }catch{return null;}
}
function cachedReply(ck,proof){
  if(!proof)return null;
  const cache=store.get('aiCache',{}),x=cache&&Object.hasOwn(cache,ck)?cache[ck]:null;
  return x?.proof===proof&&x.j&&typeof x.j==='object'&&!Array.isArray(x.j)&&Object.keys(x.j).length&&!x.j.check&&!x.j.cut&&Number.isFinite(x.at)&&x.at<=Date.now()&&Date.now()-x.at<7*864e5?x.j:null;
}
const abortError=()=>new DOMException('AI request cancelled or timed out','AbortError');
function interruptible(promise,signal){
  if(!signal)return promise;
  return new Promise((resolve,reject)=>{
    const stop=()=>{signal.removeEventListener('abort',stop);reject(abortError());};
    if(signal.aborted){stop();Promise.resolve(promise).catch(()=>{});return;}
    signal.addEventListener('abort',stop,{once:true});
    Promise.resolve(promise).then(v=>{signal.removeEventListener('abort',stop);resolve(v);},e=>{signal.removeEventListener('abort',stop);reject(e);});
  });
}
async function withRequestLock(proof,signal,run){
  let locks;try{locks=globalThis.navigator?.locks;}catch{}
  if(!proof||!signal||typeof locks?.request!=='function')return run();
  let entered=false;
  try{return await interruptible(locks.request('suneung-ai-request-v1:'+proof,{mode:'exclusive',signal},()=>{entered=true;return run();}),signal);}
  catch(e){
    if(!entered&&!signal.aborted&&['SecurityError','NotSupportedError','TypeError'].includes(e?.name))return run();
    throw e;
  }
}
// 한 번 고른 문제지의 명시된 범위에만 적용합니다. 동의나 파일을 다음 실행으로 넘기지 않습니다.
const pdfRead = Symbol('pdf-read');
export const PAGES_PER_READ = 4;
export async function readExamRange({first,last,total,subject,signal,render,complete}) {
  const guard=accountGuard(), actor=acct.currentUser()?.id ?? null;
  const live=()=>!signal.aborted && guard() && (acct.currentUser()?.id ?? null)===actor;
  if (![first,last,total].every(Number.isSafeInteger)||first<1||last<first||last>total||!live())return false;
  const count=Math.ceil((last-first+1)/PAGES_PER_READ);
  if (!count || count>aiLeft())return false;
  if (!await aiNotice.confirm('paperread',{first,last,count,subject},signal)||!live())return false;
  for (let startPage=first; startPage<=last; startPage+=PAGES_PER_READ) {
    if (!live() || !aiLeft())return false;
    const end=Math.min(last,startPage+PAGES_PER_READ-1);
    const files=await render(startPage,end);
    if (!live() || files.length!==end-startPage+1)return false;
    const reply=await askAI('paperread',{subject,startPage,totalPages:total,files},null,{[pdfRead]:true,signal});
    if (!live() || !Array.isArray(reply?.questions))return false;
    if (complete(reply,startPage,end)===false)return false;
  }
  return true;
}

export async function askAI(kind, payload, btn, scope) {
  const batch=kind==='paperread' && scope?.[pdfRead]===true;
  if(kind==='paperread'&&!batch || scope?.signal?.aborted)return null;
  const guard = accountGuard(), actor = acct.currentUser()?.id ?? null, owner=accountOwnerTag();
  let invalidated=false;
  const current = () => !invalidated&&guard() && (acct.currentUser()?.id ?? null) === actor;
  let serialized,snapshot,ck;
  try{serialized=JSON.stringify(payload);snapshot=JSON.parse(serialized);ck=aiKey(kind,snapshot);}catch{return null;}
  const label = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> 실전쌤이 생각 중'; }
  let thought = async () => {};
  let ok = false;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const cancel = e => { if(e?.type==='storage'&&(e.key===null||e.key==='md.owner'&&e.oldValue!==e.newValue))invalidated=true; if (!current()) { controller?.abort(); thought(true); } };
  for (const event of ['md-user', 'md-wipe', 'storage']) globalThis.addEventListener?.(event, cancel);
  const signal=controller?.signal;
  const abortScope=()=>controller?.abort();
  scope?.signal?.addEventListener('abort',abortScope,{once:true});
  let timeout = setTimeout(() => controller?.abort(), 30000);
  const checkLive=()=>{if(signal?.aborted)throw abortError();return current();};
  let proof=null;
  const network=async()=>{
    if(!checkLive())return null;
    // Recheck durable storage after the previous same-request tab releases.
    const cached=cachedReply(ck,proof);if(cached)return cached;
    if (!aiLeft()) {
      if (acct.kind() === 'academy') toast(`오늘 AI 기능 ${aiCap()}번을 모두 사용했습니다. ${aiReset()}에 다시 사용할 수 있습니다.`);
      else if (isPlus() || aiCap() !== AI_LIMIT || aiUsed() >= PLUS_AI) toast(`오늘 실전쌤은 ${aiCap()}번까지 사용할 수 있습니다. ${aiReset()}에 다시 사용할 수 있습니다.`);
      else { noteCapHit(); offer(capMsg(aiUsed()), 'ai'); }
      return null;
    }
    clearTimeout(timeout);
    timeout = setTimeout(() => controller?.abort(), 180000);
    if ((!batch && !await interruptible(aiNotice.confirm(kind,snapshot,signal),signal)) || !checkLive()) return null;
    clearTimeout(timeout);
    // 큰 사진·PDF는 느린 연결에서 올리는 데만 30초가 넘어요. 답을 기다리는 30초에 올리는 시간(1초에 100KB, 최대 1분)을 더해요
    const size = serialized.length;
    timeout = setTimeout(() => controller?.abort(), 30000 + (size > 1e5 ? Math.min(60000, Math.round(size / 100)) : 0));
    if (!batch) thought = thinkStart();
    const tk = await interruptible(acct.accessToken(),signal);
    if (!checkLive()) return null;
    const headers = { 'x-md-ai':'openai-v1', 'content-type': 'application/json', ...(tk ? { authorization: `Bearer ${tk}` } : {}) };
    const requestDay = today(), requestPlan = quotaPlan(), requestCap = usage(requestPlan).cap;
    const r = await interruptible(fetch('api/ai', { method: 'POST', headers, body: JSON.stringify({ kind, payload:snapshot, uid: uid() }), ...(controller ? { signal: controller.signal } : {}) }),signal);
    const j = await interruptible(r.json().catch(() => null),signal);
    if (!checkLive()) return null;
    if (!r.ok) thought(true);
    if (r.status === 428 && j?.reason === 'consent') {
      toast('전송 동의를 확인하지 못했습니다. 작성한 내용을 보관한 뒤 화면을 새로고침해 주세요.');
      return null;
    }
    // api가 아예 없는 곳(로컬 등)은 404, 그 밖에 읽지 못한 응답은 잠깐의 문제로 봐요
    if (!j) throw [404, 405, 501].includes(r.status) ? new Error('off') : Object.assign(new Error('지금 답변할 수 없습니다. 잠시 뒤 다시 눌러 주세요'), { http: 1 });
    // 서버가 "이 사람의 하루 몫을 다 썼다"(reason: 'user')고 하면 이 기기 횟수도 다 쓴 것으로 맞추고,
    // 무료 사용자에게는 숫자와 다시 쓰는 시각이 들어간 플러스 안내 창을 보여 줘요. 전체 한도('all')면 짧은 알림 그대로예요
    if (r.status === 429 && j.reason === 'user') {
      // 응답을 기다리는 동안 구독이 바뀔 수 있습니다. 이전 서버에는 요청 당시 한도를 씁니다.
      const cap = quotaCount(j.cap) || requestCap;
      let used = cap;
      const saved=await commitReply(current,controller?.signal,()=>{
        if(requestDay!==today())return true;
        used = Math.max(cap, aiUsed());
        const row = { d: requestDay, n: used };
        // 같은 요금제의 서버 한도가 더 작을 때만 기록합니다. 요금제가 바뀌면 실제 사용량을 이어 씁니다.
        if (cap < requestCap && requestPlan === quotaPlan()) Object.assign(row, { forPlan: requestPlan, cap });
        return store.set('aiUse', row, { durable: true }) === true;
      });
      if(!current())return null;
      if(!saved)toast('AI 이용 횟수를 이 기기에 저장하지 못했습니다. 서버 한도가 적용됩니다.');
      if (requestDay !== today() || (requestCap < aiCap() && used < aiCap())) {
        toast('이용할 수 있는 횟수가 바뀌었습니다. 다시 시도해 주세요.');
        return null;
      }
      if (!isPlus() && cap === AI_LIMIT && used < PLUS_AI && acct.kind() !== 'academy') {
        noteCapHit(); offer(capMsg(used), 'ai'); return null;
      }
    }
    if (!r.ok) throw Object.assign(new Error(j.error || '실전쌤이 답변하지 못했습니다'), { http: 1 });
    if (typeof j !== 'object' || Array.isArray(j) || !Object.keys(j).length) throw Object.assign(new Error('답변이 비어 있습니다. 잠시 뒤 다시 눌러 주세요'), { http: 1 });
    const saved=await commitReply(current,controller?.signal,()=>{
      let counted=true;
      // A late previous-day response does not consume the new day's count.
      if(!j.cached&&requestDay===today()){
        // 같은 시각 보낸 다른 요청의 한도 응답에 마지막 성공이 이미 반영됐을 수 있습니다.
        const { used: n, cap } = usage(requestPlan);
        if (n < cap) counted = store.set('aiUse', { d: requestDay, n: n + 1 }, { durable: true }) === true;
      }
      if(proof){
        const raw=store.get('aiCache',{}),now=raw&&typeof raw==='object'&&!Array.isArray(raw)?{...raw}:{};
        if(!j.check&&!j.cut)now[ck]={at:Date.now(),proof,j};
        const ks=Object.keys(now).sort((a,b)=>num(now[a]?.at)-num(now[b]?.at));while(ks.length>40)delete now[ks.shift()];
        store.set('aiCache',now);
      }
      return counted;
    });
    if(!current())return null;
    if(!saved&&!j.cached)toast('AI 이용 횟수를 이 기기에 저장하지 못했습니다. 서버 한도가 적용됩니다.');
    return j;
  };
  try {
    proof=kind==='mental'||kind==='readset'||batch?null:await interruptible(requestProof(kind,serialized,owner,actor),signal);
    if(!checkLive())return null;
    const hit=cachedReply(ck,proof),j=hit??await withRequestLock(proof,signal,network);
    if(!j||!current())return null;
    ok = true; await thought();
    return current() ? j : null;
  } catch (e) {
    if (!current() || scope?.signal?.aborted) return null;
    thought(true);
    // 비행기 모드·와이파이 끊김이면 "잠시 뒤"가 아니라 연결부터 하라고 알려 줘요 (오늘 횟수는 쓰지 않았어요)
    const offline = !e.http && e.message !== 'off' && typeof navigator !== 'undefined' && navigator.onLine === false;
    toast(e.http ? e.message : e.message === 'off' ? '실전쌤은 배포된 웹사이트 버전에서 사용할 수 있습니다' : offline ? '인터넷에 연결되어 있지 않습니다. 연결한 뒤 다시 눌러 주세요' : '지금 답변할 수 없습니다. 잠시 뒤 다시 눌러 주세요');
    return null;
  } finally {
    clearTimeout(timeout);
    for (const event of ['md-user', 'md-wipe', 'storage']) globalThis.removeEventListener?.(event, cancel);
    scope?.signal?.removeEventListener('abort',abortScope);
    if (current()) refreshLeft();
    if (!ok) thought(true);
    if (btn) { btn.disabled = false; btn.innerHTML = label; }
  }
}
// 문제 사진은 긴 변 1024px 이하 JPEG(품질 0.7)로 줄여 보내요. 서버는 JPG·PNG 1.5MB까지만 받아요
export async function shrinkImage(file) {
  if (!file || (file.type && !file.type.startsWith('image/')) || file.size > 30e6) throw new Error('bad image');
  const img = await createImageBitmap(file), s = Math.min(1, 1024 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  // JPEG에는 투명이 없어 배경이 투명한 PNG는 검게 나와요. 흰 바탕에 그려요
  try { const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .7).split(',')[1]; }
  finally { img.close?.(); c.width = c.height = 0; } // 원본 사진(수천만 픽셀) 메모리를 바로 돌려줘요. 휴대폰에서 여러 장 올리면 탭이 꺼질 수 있어요
}
export const IMG = image => (image ? { image, mime: 'image/jpeg' } : {});
export const aiBtn = (id, text) => `<button class="btn ai" id="${id}">${text}</button>`;
