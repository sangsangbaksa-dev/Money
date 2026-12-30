// 계정 · 구독 · 클라우드 동기화 (Supabase)
import { CONFIG } from '../config.js';
import {orderedRecords} from './exam-record.js';
import { mergeRecord } from './merge-record.js';
import { wipePapers } from './paper.js';
import { SyncConflict, syncKv, writeKvRows, writeRecordRows } from './sync-kv.js';

// 계정 방식: 로그인한 사람의 기록·노트·공부 데이터는 전부 계정(서버)에 저장하고, 기기에는 빠르게 쓰기 위한 사본만 둬요.
// 기기에만 두는 값: 진행 중 타이머, 화면 설정, 캐시, 이 기기 체험 기록 등. 나머지 md.* 키는 모두 계정에 올려요.
const DEVICE = new Set(['records', 'deleted', 'revived', 'kvStamp', 'kvBase', 'lastSync', 'owner', 'proCache', 'uid', 'theme', 'mig', 'seenWelcome', 'aiCache', 'aiUse', 'aiCapHits',
  'plusTrial', 'plusTrialUsed', 'plusWait', 'plusAsk', 'lastAsk', 'studyRun', 'studyNoise', 'focus', 'st.pomoRun', 'st.pomoNext', 'recPick', 'toolsRecent', 'lastMode', 'coachFree', 'reloadAt', 'updated',
  'ai2.mental', 'name']); // 상담 글은 화면에 약속한 대로 이 기기에만 둬요. 로그아웃하면 지워요(wipeLocal)
export const isSyncKey = k => !!k && !DEVICE.has(k) && !/Draft$|Run$/.test(k) && /^[A-Za-z0-9_.-]{1,48}$/.test(k);
// 예전 이름을 쓰는 코드(store.js)를 위해 남겨 둬요
export const SYNC_KEYS = { includes: isSyncKey };
export const configured = !!(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
// 계정 서버가 연결되면 로그인해야 앱을 쓸 수 있어요
export const required = configured;
let sb = null, user = null, profile = null, recovering = false, authEpoch = 0, loads = 0, emits = 0;
function setUser(next) {
  if (next?.id !== user?.id) { authEpoch++; profile = null; }
  user = next || null;
}
const listeners = new Set();
export const onAuth = fn => listeners.add(fn);
const emit = () => { emits++; listeners.forEach(fn => { try { fn(user); } catch {} }); };

// 학원용(lib/academy.js)이 같은 연결을 써요
export const db = () => client();
async function client() {
  if (!configured) return null;
  if (sb) return sb;
  // 응답 없이 멈추는 네트워크에서 로그인 화면이 끝없이 기다리지 않게 15초에서 끊어요
  // 한 번 못 받은 모듈은 같은 주소로 다시 불러도 바로 실패하는 브라우저가 있어, 다시 받을 때는 #숫자를 붙여요(서버로 가는 주소는 같아요)
  const url = 'https://esm.sh/@supabase/supabase-js@2' + (loads ? '#' + loads : ''); loads++;
  const { createClient } = await Promise.race([import(url), new Promise((_, no) => setTimeout(() => no(new Error('network')), 15000))]);
  if (sb) return sb; // 기다리는 동안 다른 호출이 먼저 만들었으면 그걸 써요
  sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });
  sb.auth.onAuthStateChange((e, s) => {
    if (e === 'PASSWORD_RECOVERY') recovering = true;
    else if (!s?.user) recovering = false;
    const was = user?.id; setUser(s?.user);
    const epoch = authEpoch;
    // 콜백 안에서 Supabase를 다시 부르면 멈출 수 있어서 한 박자 뒤에 처리해요
    if (user?.id !== was || e === 'PASSWORD_RECOVERY') setTimeout(async () => { if (epoch !== authEpoch) return; claim(); try { await loadProfile(); } catch {} if (epoch === authEpoch) emit(); }, 0);
  });
  return sb;
}

let opening = null;
export const init = () => (opening ||= open().finally(() => { opening = null; }));
async function open() {
  const c = await client(); if (!c) return null;
  const epoch = authEpoch, { data, error } = await c.auth.getSession();
  // 로그인 시간이 지난 기기에서 인터넷이나 계정 서버가 답하지 않으면 세션이 빈 채로 와요. 로그아웃이 아니라 아직 확인하지 못한 거예요.
  // 로그아웃으로 알리면 보던 시험이 계정 화면으로 바뀌므로 실패로 끝내고, 저장된 로그인은 그대로 둔 채 다음에 다시 확인해요(reopen)
  if (error && !data?.session && !user && savedUser()) throw error;
  if (epoch === authEpoch) setUser(data.session?.user);
  claim();
  await loadProfile();
  return user;
}

// 인터넷이 없어도 앱이 열리게: 저장된 로그인 정보가 있으면 서버 확인 전에도 로그인한 것으로 봐요
const ref = (() => { try { return new URL(CONFIG.SUPABASE_URL).hostname.split('.')[0]; } catch { return ''; } })();
function savedUser() {
  try { const s = JSON.parse(localStorage.getItem(`sb-${ref}-auth-token`)); return s?.user?.id ? s.user : null; } catch { return null; }
}
// 인터넷 없이 연 앱은 계정을 확인하지 못해 동기화도 멈춰 있어요. 연결되면 앱을 다시 켜지 않아도 이어서 확인해요.
// 확인이 끝나면 화면을 다시 그리므로, 적던 칸이나 열린 창이 있으면 다음에(화면을 옮기거나 돌아올 때) 해요
const writing = () => !!document.querySelector('.dlg') || [...document.querySelectorAll('#app textarea, #app input')].some(el => (el.type === 'file' ? el.files?.length > 0 : !/^(checkbox|radio|range|hidden)$/.test(el.type) && (el === document.activeElement || el.value !== el.defaultValue)));
async function reopen() {
  if (!configured || user || opening || navigator.onLine === false || document.visibilityState === 'hidden' || !savedUser() || writing()) return;
  const n = emits, u = await init().catch(() => null);
  setTimeout(() => { if (u && user?.id === u.id && emits === n) emit(); }, 0);
}
for (const e of ['online', 'hashchange']) globalThis.addEventListener?.(e, () => setTimeout(reopen, 0));
globalThis.document?.addEventListener?.('visibilitychange', () => setTimeout(reopen, 0));
// 오프라인 복원 중에도 현재 사용자의 식별자만 확인할 수 있습니다.
export const userId = () => configured ? (user?.id || savedUser()?.id || '') : '';
export const signedIn = () => !configured || !!(user || savedUser());
export const isRecovering = () => recovering;
export const endRecovery = () => { recovering = false; };

// 이 기기의 데이터가 누구 것인지(md.owner). 다른 계정이 로그인하면 앞 사람 사본을 지우고 새 계정 것을 받아요.
// 주인이 없는 예전 기기 기록(가입 전 로컬 모드)은 처음 로그인한 계정으로 옮겨요.
const lsKeys = () => { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith('md.')) out.push(k.slice(3)); } } catch {} return out; };
// 화면과 무료 체험 설정 외의 데이터는 계정 교체 시 제거합니다.
const KEEP = new Set(['theme', 'uid', 'seenWelcome', 'mig', 'plusTrial', 'plusTrialUsed', 'plusWait', 'coachFree']);
const wipeFns = new Set();
export const onLocalWipe = fn => wipeFns.add(fn);
export function wipeLocal() {
  try { for (const k of lsKeys()) if (!KEEP.has(k)) localStorage.removeItem('md.' + k); }
  finally { wipeFns.forEach(fn => { try { fn(); } catch {} }); globalThis.dispatchEvent?.(new Event('md-wipe')); }
  return wipePapers().catch(() => {});
}
function claim() {
  if (!user) return;
  let owner = null; try { owner = JSON.parse(localStorage.getItem('md.owner')); } catch {}
  if (owner && owner !== user.id) wipeLocal();
  try { localStorage.setItem('md.owner', JSON.stringify(user.id)); } catch {}
}
// 로그아웃하지 않았는데 로그인이 풀린 기기인지(앞 사람의 사본이 남아 있음). 다른 계정으로 로그인하면 그 사본은 지워져요
export const leftover = () => { try { return configured && !signedIn() && !!localStorage.getItem('md.owner'); } catch { return false; } };
// 가입 전에 이 기기에 쌓인 기록 수 (가입 화면 안내용)
export const legacyCount = () => { try { return localStorage.getItem('md.owner') ? 0 : (JSON.parse(localStorage.getItem('md.records')) || []).length; } catch { return 0; } };

let planRequests = 0, latestPlan = 0;
// 다른 탭에서 새로 확인한 이용 범위를 반영하고, 이전 탭에 남은 구매 승인은 다시 확인합니다.
globalThis.addEventListener?.('storage', e => {
  if (e.key !== 'md.proCache' || !user) return;
  latestPlan = ++planRequests;
  profile = null;
});
async function loadProfile() {
  if (!user) { profile = null; return; }
  if (profile && profile._uid !== user.id) profile = null;
  // 마지막 이용 범위는 유지하되, 조회 중이거나 실패한 경우에는 새 구매를 권하지 않습니다.
  if (profile) profile.confirmedFree = false;
  const id = user.id, epoch = authEpoch, request = ++planRequests;
  let res, timer;
  try {
    const query = sb.from('profiles').select('plan, pro_until').eq('id', id).maybeSingle();
    res = await Promise.race([query, new Promise(ok => { timer = setTimeout(() => ok(null), 15000); })]);
  } catch { return; } finally { clearTimeout(timer); }
  // 같은 계정의 이전 조회가 늦게 도착해도 더 최근에 확인한 결과를 지킵니다.
  if (!res || res.error || epoch !== authEpoch || user?.id !== id || request < latestPlan) return;
  latestPlan = request;
  const { plan = 'free', pro_until = null } = res.data || {};
  const confirmedFree = request === planRequests && res.data?.plan === 'free';
  profile = { plan, pro_until, _uid: id, confirmedFree };
  try { localStorage.setItem('md.proCache', JSON.stringify({ plan, pro_until })); } catch {}
  globalThis.dispatchEvent?.(new Event('md-plan'));
}

export const currentUser = () => user;
// 서버(api/ai)가 구독을 직접 확인할 때 쓰는 로그인 토큰. 로그인 안 했으면 null
export async function accessToken() { if (!configured || !user) return null; try { const { data } = await (await client()).auth.getSession(); return data?.session?.access_token || null; } catch { return null; } }
function knownPlan() {
  if (!configured || !user) return null;
  if (profile) return profile;
  try {
    if (JSON.parse(localStorage.getItem('md.owner')) !== user.id) return null;
    const cache = JSON.parse(localStorage.getItem('md.proCache'));
    // 이전 버전은 구독 여부만 저장했습니다. 다음 정상 조회에서 만료일도 저장합니다.
    return cache === true ? { plan: 'pro', pro_until: null } : cache;
  } catch { return null; }
}
export function isPro() {
  const p = knownPlan();
  return p?.plan === 'pro' && (p.pro_until === null || Date.parse(p.pro_until) > Date.now());
}
export const proUntil = () => knownPlan()?.pro_until || null;

// 계정 종류: 'academy'(학원: 원장·강사) | 'student' | ''(종류를 고르기 전에 만든 예전 계정, 둘 다 열어 둬요)
export const kind = () => { const k = (user || savedUser())?.user_metadata?.kind; return k === 'academy' || k === 'student' ? k : ''; };
export async function setKind(k) {
  if (k !== 'academy' && k !== 'student') throw new Error('bad kind');
  const c = await client(), epoch = authEpoch;
  const { data, error } = await c.auth.updateUser({ data: { kind: k } });
  // 답을 기다리는 동안 로그아웃하거나 계정이 바뀌었으면, 늦게 온 앞 계정으로 다시 로그인한 것처럼 되지 않게 버려요
  if (epoch !== authEpoch) return false;
  if (error) throw error;
  if (data?.user) setUser(data.user);
  emit(); return true;
}
export async function signUp(email, password, name = '', k = 'student') {
  const c = await client();
  const meta = { kind: k === 'academy' ? 'academy' : 'student' }; if (name) meta.name = name;
  const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname, data: meta } });
  if (error) throw error;
  // 이미 가입된 메일이면 Supabase가 오류 대신 빈 사용자를 돌려줘요
  if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) throw new Error('User already registered');
  return !data.session; // true면 메일 인증 필요
}
export async function resendSignup(email) {
  const c = await client();
  const { error } = await c.auth.resend({ type: 'signup', email, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
}
export async function setPassword(password) {
  const c = await client();
  const { error } = await c.auth.updateUser({ password });
  if (error) throw error;
  recovering = false;
}
// 간편 로그인. 계정 서버에서 켜 둔 곳만 누를 수 있게 열린 목록을 먼저 물어봅니다.
export const SOCIAL = { google: '구글', kakao: '카카오톡', facebook: '페이스북' };
let social = null;
export function socialOn() {
  if (!configured) return Promise.resolve({});
  return (social ||= fetch(CONFIG.SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: CONFIG.SUPABASE_ANON_KEY } })
    .then(r => { if (!r.ok) throw new Error('settings'); return r.json(); })
    .then(j => Object.fromEntries(Object.keys(SOCIAL).map(k => [k, j?.external?.[k] === true])))
    .catch(() => { social = null; return {}; }));
}
export async function signInSocial(provider) {
  if (!Object.hasOwn(SOCIAL, provider)) throw new Error('provider');
  const c = await client();
  const { error } = await c.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname } });
  if (error) throw error;
}
// 가입할 때 적은 이름. 간편 로그인은 그쪽에서 받은 이름입니다.
export const userName = () => { const m = user?.user_metadata || {}; return String(m.name || m.full_name || '').trim().slice(0, 20); };
export async function signIn(email, password) {
  const c = await client();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function resetPassword(email) {
  const c = await client();
  const { error } = await c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw error;
}
// 로그아웃하면 이 기기의 사본도 지워요 (다음 사람이 보지 못하게). 기록은 계정에 남아 있어요
export async function signOut() {
  // 이 기기만 로그아웃해요. 기본값(global)은 다른 기기의 로그인까지 끊어서, 다른 기기에서 보던 시험이 로그인 화면으로 바뀌어요.
  // 서버 응답이 없어도 5초 뒤에는 기기 사본을 지우고 끝내요
  try { const c = await client(); await Promise.race([c?.auth.signOut({ scope: 'local' }), new Promise(r => setTimeout(r, 5000))]); } catch {}
  try { localStorage.removeItem(`sb-${ref}-auth-token`); } catch {}
  const files = wipeLocal(); setUser(null); emit();
  await Promise.race([files, new Promise(r => setTimeout(r, 3000))]); // 파일 지우기가 늦어도 로그아웃은 끝나요
}
export async function refreshProfile() { await loadProfile(); return isPro(); }

function paymentUrl(value) {
  if (typeof value !== 'string' || !/^https:\/\/[^/]/i.test(value) || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url;
  } catch { return null; }
}
// 결제 확인이 늦어져도 같은 탭에서 재결제를 먼저 권하지 않습니다. 계정 정보는 저장하지 않습니다.
const HOLD = 'ss.checkoutWait';
export let checkoutPending = false;
try { checkoutPending = sessionStorage.getItem(HOLD) === '1'; } catch {}
export function holdCheckout(hold) {
  checkoutPending = hold;
  try { hold ? sessionStorage.setItem(HOLD, '1') : sessionStorage.removeItem(HOLD); } catch {}
}
export const clearCheckout = () => { if (checkoutPending) holdCheckout(false); };
onLocalWipe(clearCheckout);
globalThis.addEventListener?.('md-user', clearCheckout);

// 판매 준비 중에도 기존 구독자는 유효한 관리 페이지를 그대로 이용합니다.
export const portalUrl = () => paymentUrl(CONFIG.PORTAL_URL)?.href || null;
export const priceLabel = () => typeof CONFIG.PRICE_LABEL === 'string' ? CONFIG.PRICE_LABEL.trim() : '';
// 가입, 가격 표시, 결제와 구독 관리가 모두 준비될 때까지 무료 기능을 열어 둡니다.
const checkout = () => configured && priceLabel() && portalUrl() ? paymentUrl(CONFIG.CHECKOUT_URL) : null;
export const hasCheckout = () => !!checkout();
export function checkoutUrl() {
  const u = checkout();
  if (!u || !user || !profile?.confirmedFree) return null;
  // 결제와 계정은 참조값으로 연결합니다. 설정에 남은 이메일도 결제 주소에 싣지 않습니다.
  u.searchParams.set('client_reference_id', user.id);
  u.searchParams.delete('prefilled_email');
  u.searchParams.delete('locked_prefilled_email');
  return u.toString();
}

// ── 동기화: 기록은 id 단위로 합치고, 나머지 데이터(노트·목표·공부 기록 등)는 키마다 최신 것이 이긴다.
// 서버 쪽은 RLS로 본인 행만 읽고 쓸 수 있다.
// 한 번에 1000행씩 끝까지 받아요 (서버 기본 행 제한 때문에 일부가 빠지지 않게). 에러는 그대로 돌려줘요
async function fetchAll(page, size = 1000) {
  const data = [];
  for (let from = 0; ; ) {
    const { data: part, error } = await page(from, from + size - 1);
    if (error) return { data: null, error };
    data.push(...(part || [])); from += (part || []).length;
    if (!part || !part.length) return { data, error: null }; // 서버 행 제한이 1000보다 작아도 빈 페이지가 나올 때까지 받아요
  }
}
const validId = id => typeof id === 'string' && !!id || typeof id === 'number' && Number.isFinite(id);
const recordIds = v => Array.isArray(v) ? [...new Set(v.filter(validId).map(String))] : [];
function recordRows(v) {
  const out = new Map();
  for (const r of Array.isArray(v) ? v : []) if (r && validId(r.id)) {
    const id = String(r.id), copy = { ...r, id };
    out.set(id, out.has(id) ? mergeRecord(out.get(id), copy).rec : copy);
  }
  return [...out.values()];
}
async function syncRecords(store, actor, current, page) {
  const local = recordRows(store.get('records', []));
  const deleted = recordIds(store.get('deleted', []));
  // 백업으로 되살린 기록은 서버에 '지움'으로 남아 있어도 다시 올려요
  const revived = () => recordIds(store.get('revived', [])), sentBack = revived(), back = new Set(sentBack.filter(id => !deleted.includes(id)));
  const { data: rows, error } = await fetchAll(page('records'));
  if (!current()) return { skipped: true };
  if (error) throw error;
  const server = rows.map(r => ({ ...r, id: String(r.id) })), remote = new Map(server.map(r => [r.id, r]));
  const gone = new Set([...deleted, ...server.filter(r => r.deleted && !back.has(r.id)).map(r => r.id)]);
  const merged = new Map();
  // 메모·등급·AI 코칭은 채점 뒤에도 바뀌어요. 이 기기가 더 최근이면 서버에도 올려요
  const loc = new Map(local.map(r => [r.id, r])), editUp = [];
  for (const r of server) if (!r.deleted) {
    const { rec, up } = mergeRecord(loc.get(r.id), r.data && typeof r.data === 'object' ? { ...r.data, id: r.id } : null);
    if (rec) merged.set(r.id, rec);
    if (up) editUp.push(rec);
  }
  for (const r of local) if (!merged.has(r.id)) merged.set(r.id, r);
  const out=orderedRecords([...merged.values()].filter(r=>!gone.has(r.id)).sort((a,b)=>(a.date+a.id).localeCompare(b.date+b.id)));
  // deleted도 꼭 적어요: 지운 기록과 한 번에 올리면 빠진 칸이 null로 채워져 서버가 전부 거절해요
  const up = local.filter(r => (!remote.has(r.id) || remote.get(r.id).deleted) && !gone.has(r.id)).concat(editUp.filter(r => !gone.has(r.id))).map(r => ({ id: r.id, user_id: actor, data: r, deleted: false }));
  // 목록을 받는 동안 사용자가 백업에서 되살렸다면 오래된 삭제 요청을 보내지 않습니다.
  // 응답이 더 늦게 돌아오는 경우도 아래에서 최신 로컬 복원을 보존합니다.
  const beforeWriteD = new Set(recordIds(store.get('deleted', []))), beforeWriteBack = new Set(revived());
  const cancelledDeletes = new Set(deleted.filter(id => !beforeWriteD.has(id) && beforeWriteBack.has(id)));
  const del = deleted.filter(id => !cancelledDeletes.has(id) && !remote.get(id)?.deleted).map(id => ({ id, user_id: actor, data: {}, deleted: true }));
  const now = Date.now();
  const writes = [...up, ...del].map(r => ({ ...r, updated_at: new Date(Math.max(now, (Date.parse(remote.get(r.id)?.updated_at) || 0) + 1)).toISOString() }));
  // 서버가 받지 않은 기록은 이 기기에 그대로 두고, 지움·복원 표시도 남겨 다음에 다시 보내요
  const refused = new Set(await writeRecordRows({ client: sb, rows: writes, remote: server, current }));
  if (!current()) return { skipped: true };
  // 서버를 기다리는 동안 이 기기에서 더하거나 지우거나 고친 기록은 살려요
  const rawNow = store.get('records', []), nowR = recordRows(rawNow), rawD = store.get('deleted', []), nowD = recordIds(rawD);
  const initialDel = new Set(deleted), sentDel = new Set(deleted.filter(id => !cancelledDeletes.has(id))), newDel = nowD.filter(id => !sentDel.has(id) || refused.has(id)), nowDeleted = new Set(nowD), nowM = new Map(nowR.map(r => [r.id, r]));
  const oldBack = new Set(sentBack), nowBack = revived();
  // 삭제 전송 중에 백업으로 되살린 시험은 옛 서버 스냅샷에 같은 ID가 있더라도
  // 최신 로컬 자료를 유지하고 다음 동기화에서 복원할 수 있도록 복원 ID도 남겨요.
  const lateBack = new Set(nowBack.filter(id => nowM.has(id) && !nowDeleted.has(id) &&
    (!oldBack.has(id) || initialDel.has(id) || !loc.has(id) || JSON.stringify(nowM.get(id)) !== JSON.stringify(loc.get(id)))));
  const freshMap = new Map(out.filter(r => !nowDeleted.has(r.id) && !(loc.has(r.id) && !nowM.has(r.id)))
    .map(r => [r.id, loc.has(r.id) && nowM.has(r.id) && JSON.stringify(nowM.get(r.id)) !== JSON.stringify(loc.get(r.id)) ? nowM.get(r.id) : r]));
  for (const r of nowR) if (!nowDeleted.has(r.id) && (lateBack.has(r.id) || (!loc.has(r.id) && !merged.has(r.id)))) freshMap.set(r.id, r);
  const fresh=orderedRecords([...freshMap.values()].sort((a,b)=>(a.date+a.id).localeCompare(b.date+b.id)));
  // 기기에 새 기록과 삭제/복원 표시를 함께 반영합니다. 한 항목만 실패해도 표시부터
  // 지워 버리거나 메모리에만 성적을 남기지 않고, 다음 동기화에서 다시 처리할 수 있습니다.
  const changes = [], stage = (k, next, prev) => {
    const raw = JSON.stringify(next); if (raw !== JSON.stringify(prev)) changes.push(['md.' + k, raw]);
  };
  stage('records', fresh, rawNow); stage('deleted', newDel, rawD);
  if (sentBack.length) stage('revived', nowBack.filter(id => !oldBack.has(id) || lateBack.has(id) || refused.has(id)), nowBack);
  // 같은 값을 다시 쓰면 불필요한 동기화가 계속 예약되므로 바뀐 값만 저장합니다.
  if (changes.length) {
    const result = store.restore(changes, { flushMemory: false });
    if (!result.ok) { const error = new Error('record sync local save failed'); error.recordSyncStorage = true; error.rollback = result.rollback; throw error; }
  }

  return { fresh, refused };
}
// 한 기기의 두 탭이 동시에 맞추면, 한 탭이 먼저 받아 둔 옛 값으로 다른 탭이 방금 맞춘 값을 덮을 수 있어요. 한 탭씩 차례로 해요.
// 멈춘 탭을 끝없이 기다리지 않게 10초 뒤에는 그냥 진행해요
async function oneTab(work) {
  const locks = globalThis.navigator?.locks; if (!locks?.request) return work();
  let got = false; const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 10000);
  try { return await locks.request('md-sync', { signal: stop.signal }, () => { got = true; clearTimeout(timer); return work(); }); }
  catch (e) { if (got) throw e; return work(); }
  finally { clearTimeout(timer); }
}
export const sync = (store, shouldContinue = () => true) => (user ? oneTab(() => syncAll(store, shouldContinue)) : Promise.resolve({ skipped: true }));
async function syncAll(store, shouldContinue) {
  if (!user) return { skipped: true };
  const actor = user.id, epoch = authEpoch;
  // 네트워크 응답을 기다리다 계정이 바뀌거나 제한 시간이 지나면 앞 작업의 응답을 버립니다.
  const current = () => {
    try { return shouldContinue() && authEpoch === epoch && user?.id === actor && JSON.parse(localStorage.getItem('md.owner')) === actor; }
    catch { return false; }
  };
  if (!current()) return { skipped: true };
  const page = table => (a, b) => current() ? sb.from(table).select(table === 'records' ? 'id, data, deleted, updated_at' : 'key, value, updated_at').order(table === 'records' ? 'id' : 'key').range(a, b) : { data: [], error: null };
  const before = JSON.stringify(store.get('records', []));
  let fresh; const refused = new Set();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await syncRecords(store, actor, current, page);
      if (result.skipped) return result;
      fresh = result.fresh; if (result.refused.size) refused.add('records');
      break;
    } catch (e) {
      if (!(e instanceof SyncConflict) || attempt === 2) throw e;
    }
  }

  let pulled = false;
  const mergeMissingBase = new Set();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: kv, error: e2 } = await fetchAll(page('user_data'));
    if (!current()) return { skipped: true };
    if (e2) throw e2;
    const keys = new Set([...(kv || []).map(r => r.key), ...lsKeys()].filter(isSyncKey));
    try {
      const no = new Set();
      pulled = await syncKv({ rows: kv || [], keys, uid: actor, current, mergeMissingBase, refused: no,
        upsert: rows => writeKvRows({ client: sb, rows, remote: kv || [], current }) }) || pulled;
      no.forEach(k => refused.add(k));
      break;
    } catch (e) {
      if (!(e instanceof SyncConflict) || attempt === 2) throw e;
      e.keys.forEach(k => mergeMissingBase.add(k));
      pulled = true; // 조회한 값을 일부 화면에 이미 반영했을 수도 있어요.
    }
  }
  if (!current()) return { skipped: true };
  return { count: fresh.length, refused: [...refused], changed: pulled || JSON.stringify(fresh) !== before };
}
