// 계정 · 구독 · 클라우드 동기화 (Supabase)
import { CONFIG } from '../config.js';

// 계정 방식: 로그인한 사람의 기록·노트·공부 데이터는 전부 계정(서버)에 저장하고, 기기에는 빠르게 쓰기 위한 사본만 둬요.
// 기기에만 두는 값: 진행 중 타이머, 화면 설정, 캐시, 이 기기 체험 기록 등. 나머지 md.* 키는 모두 계정에 올려요.
const DEVICE = new Set(['records', 'deleted', 'kvStamp', 'lastSync', 'owner', 'proCache', 'uid', 'theme', 'mig', 'seenWelcome', 'aiCache', 'aiUse', 'aiCapHits',
  'plusTrial', 'plusTrialUsed', 'plusWait', 'plusAsk', 'lastAsk', 'studyRun', 'studyNoise', 'st.pomoRun', 'st.pomoNext', 'recPick', 'toolsRecent', 'lastMode', 'coachFree', 'reloadAt', 'updated']);
export const isSyncKey = k => !!k && !DEVICE.has(k) && !/Draft$|Run$/.test(k) && /^[A-Za-z0-9_.-]{1,48}$/.test(k);
// 예전 이름을 쓰는 코드(store.js)를 위해 남겨 둬요
export const SYNC_KEYS = { includes: isSyncKey };
export const configured = !!(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
// 계정 서버가 연결되면 로그인해야 앱을 쓸 수 있어요
export const required = configured;
let sb = null, user = null, profile = null, recovering = false;
const listeners = new Set();
export const onAuth = fn => listeners.add(fn);
const emit = () => listeners.forEach(fn => { try { fn(user); } catch {} });

// 학원용(lib/academy.js)이 같은 연결을 써요
export const db = () => client();
async function client() {
  if (!configured) return null;
  if (sb) return sb;
  // 응답 없이 멈추는 네트워크에서 로그인 화면이 끝없이 기다리지 않게 15초에서 끊어요
  const { createClient } = await Promise.race([import('https://esm.sh/@supabase/supabase-js@2'), new Promise((_, no) => setTimeout(() => no(new Error('network')), 15000))]);
  if (sb) return sb; // 기다리는 동안 다른 호출이 먼저 만들었으면 그걸 써요
  sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });
  sb.auth.onAuthStateChange((e, s) => {
    if (e === 'PASSWORD_RECOVERY') recovering = true;
    else if (!s?.user) recovering = false;
    const was = user?.id; user = s?.user || null;
    // 콜백 안에서 Supabase를 다시 부르면 멈출 수 있어서 한 박자 뒤에 처리해요
    if (user?.id !== was || e === 'PASSWORD_RECOVERY') setTimeout(async () => { claim(); try { await loadProfile(); } catch {} emit(); }, 0);
  });
  return sb;
}

export async function init() {
  const c = await client(); if (!c) return null;
  const { data } = await c.auth.getSession();
  user = data.session?.user || null;
  claim();
  await loadProfile();
  return user;
}

// 인터넷이 없어도 앱이 열리게: 저장된 로그인 정보가 있으면 서버 확인 전에도 로그인한 것으로 봐요
const ref = (() => { try { return new URL(CONFIG.SUPABASE_URL).hostname.split('.')[0]; } catch { return ''; } })();
function savedUser() {
  try { const s = JSON.parse(localStorage.getItem(`sb-${ref}-auth-token`)); return s?.user?.id ? s.user : null; } catch { return null; }
}
// 오프라인 복원 중에도 현재 사용자의 식별자만 확인할 수 있습니다.
export const userId = () => configured ? (user?.id || savedUser()?.id || '') : '';
export const signedIn = () => !configured || !!(user || savedUser());
export const isRecovering = () => recovering;
export const endRecovery = () => { recovering = false; };

// 이 기기의 데이터가 누구 것인지(md.owner). 다른 계정이 로그인하면 앞 사람 사본을 지우고 새 계정 것을 받아요.
// 주인이 없는 예전 기기 기록(가입 전 로컬 모드)은 처음 로그인한 계정으로 옮겨요.
const lsKeys = () => { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith('md.')) out.push(k.slice(3)); } } catch {} return out; };
export function wipeLocal() {
  for (const k of lsKeys()) if (isSyncKey(k) || ['records', 'deleted', 'kvStamp', 'lastSync', 'owner', 'proCache', 'examRun'].includes(k)) localStorage.removeItem('md.' + k);
}
function claim() {
  if (!user) return;
  let owner = null; try { owner = JSON.parse(localStorage.getItem('md.owner')); } catch {}
  if (owner && owner !== user.id) wipeLocal();
  try { localStorage.setItem('md.owner', JSON.stringify(user.id)); } catch {}
}
// 가입 전에 이 기기에 쌓인 기록 수 (가입 화면 안내용)
export const legacyCount = () => { try { return localStorage.getItem('md.owner') ? 0 : (JSON.parse(localStorage.getItem('md.records')) || []).length; } catch { return 0; } };

async function loadProfile() {
  if (!user) { profile = null; return; }
  if (profile && profile._uid !== user.id) profile = null; // 다른 계정의 상태가 남지 않게
  // 오프라인·서버 오류면 마지막으로 확인한 상태(proCache)를 그대로 둬요. 구독이 풀린 것처럼 보이면 안 돼요
  let res; try { res = await sb.from('profiles').select('plan, pro_until').eq('id', user.id).maybeSingle(); } catch { return; }
  if (!res || res.error) return;
  profile = res.data ? { ...res.data, _uid: user.id } : null;
  try { localStorage.setItem('md.proCache', JSON.stringify(isPro())); } catch {}
}

export const currentUser = () => user;
// 서버(api/ai)가 구독을 직접 확인할 때 쓰는 로그인 토큰. 로그인 안 했으면 null
export async function accessToken() { if (!configured || !user) return null; try { const { data } = await (await client()).auth.getSession(); return data?.session?.access_token || null; } catch { return null; } }
// 로컬 모드(설정 없음)는 전부 열어 둔다. 오프라인일 때는 마지막으로 확인한 상태를 쓴다.
export function isPro() {
  if (!configured) return false;
  if (!profile) { try { return !user ? false : JSON.parse(localStorage.getItem('md.proCache')) === true; } catch { return false; } }
  return profile.plan === 'pro' && (!profile.pro_until || new Date(profile.pro_until) > new Date());
}
export const proUntil = () => profile?.pro_until || null;

// 계정 종류: 'academy'(학원: 원장·강사) | 'student' | ''(종류를 고르기 전에 만든 예전 계정, 둘 다 열어 둬요)
export const kind = () => { const k = (user || savedUser())?.user_metadata?.kind; return k === 'academy' || k === 'student' ? k : ''; };
export async function setKind(k) {
  if (k !== 'academy' && k !== 'student') throw new Error('bad kind');
  const c = await client();
  const { data, error } = await c.auth.updateUser({ data: { kind: k } });
  if (error) throw error;
  if (data?.user) user = data.user;
  emit();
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
export async function signOut() { const c = await client(); try { await c?.auth.signOut(); } catch {} try { localStorage.removeItem(`sb-${ref}-auth-token`); } catch {} wipeLocal(); user = null; profile = null; emit(); }
export async function refreshProfile() { await loadProfile(); return isPro(); }

export function checkoutUrl() {
  if (!CONFIG.CHECKOUT_URL || !user) return null;
  const u = new URL(CONFIG.CHECKOUT_URL);
  u.searchParams.set('client_reference_id', user.id);
  if (user.email) u.searchParams.set('prefilled_email', user.email);
  return u.toString();
}
export const portalUrl = () => CONFIG.PORTAL_URL || null;
export const priceLabel = () => CONFIG.PRICE_LABEL || '';
export const hasCheckout = () => !!CONFIG.CHECKOUT_URL;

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
const readStamp = () => { try { return JSON.parse(localStorage.getItem('md.kvStamp')) || {}; } catch { return {}; } };
// 지금 저장된 stamp 위에 이번 sync에서 쓴 키만 얹어요. 동기화 도중 로컬에서 더 최근에 바뀐 키는 그대로 둬요
export function mergeStamp(cur, wrote) {
  const out = { ...cur };
  for (const k in wrote) if (!((out[k] || 0) > wrote[k])) out[k] = wrote[k];
  return out;
}
export async function sync(store) {
  if (!user) return { skipped: true };
  const before = JSON.stringify(store.get('records', []));
  const local = (x => (Array.isArray(x) ? x : []).filter(r => r && r.id != null))(store.get('records', []));
  const deleted = store.get('deleted', []);
  const { data: rows, error } = await fetchAll((a, b) => sb.from('records').select('id, data, deleted').order('id').range(a, b));
  if (error) throw error;
  const remote = new Map(rows.map(r => [r.id, r]));
  const gone = new Set([...deleted, ...rows.filter(r => r.deleted).map(r => r.id)]);
  const merged = new Map();
  // 기록은 바뀌지 않지만 시험 메모는 나중에 고쳐요: memoAt이 더 최근인 쪽 메모를 쓰고, 이 기기가 이기면 서버에도 올려요
  const loc = new Map(local.filter(r => r && r.id != null).map(r => [r.id, r])), memoUp = [];
  for (const r of rows) if (!r.deleted) {
    const l = loc.get(r.id), d = r.data || {};
    const lt = +l?.memoAt || 0, rt = +d.memoAt || 0;
    if (l && (l.memo || '') !== (d.memo || '') && (lt > rt || (lt === rt && l.memo && !d.memo))) {
      const m = { ...d, memo: l.memo || undefined, memoAt: lt || undefined }; merged.set(r.id, m); memoUp.push(m);
    } else if (r.data || l) merged.set(r.id, r.data || l);
  }
  for (const r of local) if (!merged.has(r.id)) merged.set(r.id, r);
  const out = [...merged.values()].filter(r => !gone.has(r.id)).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
  const up = local.filter(r => !remote.has(r.id) && !gone.has(r.id)).concat(memoUp.filter(r => !gone.has(r.id))).map(r => ({ id: r.id, user_id: user.id, data: r }));
  const del = deleted.filter(id => !remote.get(id)?.deleted).map(id => ({ id, user_id: user.id, data: {}, deleted: true }));
  if (up.length || del.length) { const { error: e } = await sb.from('records').upsert([...up, ...del]); if (e) throw e; }
  // 서버를 기다리는 동안 이 기기에서 더하거나 지우거나 고친 기록은 살려요
  const nowR = (Array.isArray(store.get('records', [])) ? store.get('records', []) : []).filter(r => r && r.id != null), nowD = store.get('deleted', []);
  const sentDel = new Set(deleted), newDel = (Array.isArray(nowD) ? nowD : []).filter(id => !sentDel.has(id)), nowM = new Map(nowR.map(r => [r.id, r]));
  const fresh = out.filter(r => !newDel.includes(r.id) && !(loc.has(r.id) && !nowM.has(r.id)))
    .map(r => (loc.has(r.id) && nowM.has(r.id) && JSON.stringify(nowM.get(r.id)) !== JSON.stringify(loc.get(r.id)) ? nowM.get(r.id) : r))
    .concat(nowR.filter(r => !loc.has(r.id) && !merged.has(r.id)))
    .sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
  store.set('records', fresh); store.set('deleted', newDel);

  const { data: kv, error: e2 } = await fetchAll((a, b) => sb.from('user_data').select('key, value, updated_at').order('key').range(a, b));
  if (e2) throw e2;
  const stamp = { ...store.get('kvStamp', {}) }, wrote = {};
  const push = [], pulled = [], now = Date.now();
  const keys = new Set([...(kv || []).map(r => r.key), ...lsKeys()].filter(isSyncKey));
  for (const k of keys) {
    const r = kv?.find(x => x.key === k), has = localStorage.getItem('md.' + k) !== null;
    const lt = stamp[k] || 0, rt = r ? Date.parse(r.updated_at) : 0;
    if (r && (rt > lt || !has)) { localStorage.setItem('md.' + k, JSON.stringify(r.value)); stamp[k] = rt; wrote[k] = rt; pulled.push(k); }
    else if (has && (lt > rt || !r)) { const t = lt || now; stamp[k] = t; wrote[k] = t; push.push({ user_id: user.id, key: k, value: store.get(k, null), updated_at: new Date(t).toISOString() }); }
  }
  for (let i = 0; i < push.length; i += 50) { const { error: e3 } = await sb.from('user_data').upsert(push.slice(i, i + 50)); if (e3) throw e3; }
  localStorage.setItem('md.kvStamp', JSON.stringify(mergeStamp(readStamp(), wrote)));
  return { count: fresh.length, changed: pulled.length > 0 || JSON.stringify(fresh) !== before };
}
