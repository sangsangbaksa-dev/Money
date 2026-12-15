// 계정 · 구독 · 클라우드 동기화 (Supabase)
import { CONFIG } from '../config.js';

// 클라우드에 함께 올리는 설정·노트 (서버 user_data.key 허용 목록과 같아야 해요: migrations/002)
export const SYNC_KEYS = ['notes', 'goals', 'noiseLv', 'study', 'todos', 'cards', 'exams', 'cuts', 'cp', 'syllabus', 'blank', 'psets', 'reflect'];
export const configured = !!(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
let sb = null, user = null, profile = null;
const listeners = new Set();
export const onAuth = fn => listeners.add(fn);
const emit = () => listeners.forEach(fn => { try { fn(user); } catch {} });

async function client() {
  if (!configured) return null;
  if (sb) return sb;
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });
  sb.auth.onAuthStateChange(async (_e, s) => {
    const was = user?.id; user = s?.user || null;
    if (user?.id !== was) { await loadProfile(); emit(); }
  });
  return sb;
}

export async function init() {
  const c = await client(); if (!c) return null;
  const { data } = await c.auth.getSession();
  user = data.session?.user || null;
  await loadProfile();
  return user;
}

async function loadProfile() {
  profile = null;
  if (!user) return;
  const { data } = await sb.from('profiles').select('plan, pro_until').eq('id', user.id).maybeSingle();
  profile = data;
  try { localStorage.setItem('md.proCache', JSON.stringify(isPro())); } catch {}
}

export const currentUser = () => user;
// 서버(api/ai)가 구독을 직접 확인할 때 쓰는 로그인 토큰. 로그인 안 했으면 null
export async function accessToken() { if (!configured || !user) return null; try { const { data } = await (await client()).auth.getSession(); return data?.session?.access_token || null; } catch { return null; } }
// 로컬 모드(설정 없음)는 전부 열어 둔다. 오프라인일 때는 마지막으로 확인한 상태를 쓴다.
export function isPro() {
  if (!configured) return true;
  if (!profile) { try { return !user ? false : JSON.parse(localStorage.getItem('md.proCache')) === true; } catch { return false; } }
  return profile.plan === 'pro' && (!profile.pro_until || new Date(profile.pro_until) > new Date());
}
export const proUntil = () => profile?.pro_until || null;

export async function signUp(email, password) {
  const c = await client();
  const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
  return !data.session; // true면 메일 인증 필요
}
export async function signIn(email, password) {
  const c = await client();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function resetPassword(email) {
  const c = await client();
  const { error } = await c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '#account' });
  if (error) throw error;
}
export async function signOut() { const c = await client(); await c?.auth.signOut(); user = null; profile = null; emit(); }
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

// ── 동기화: 기록은 id 단위로 합치고, 설정류(오답 메모·목표·D-day)는 최신 것이 이긴다.
// 서버 쪽은 Pro만 쓰고 읽을 수 있게 RLS로 막혀 있다.
export async function sync(store) {
  if (!user || !isPro()) return { skipped: true };
  const local = store.get('records', []);
  const deleted = store.get('deleted', []);
  const { data: rows, error } = await sb.from('records').select('id, data, deleted');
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
    } else merged.set(r.id, r.data);
  }
  for (const r of local) if (!merged.has(r.id)) merged.set(r.id, r);
  const out = [...merged.values()].filter(r => !gone.has(r.id)).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
  const up = local.filter(r => !remote.has(r.id) && !gone.has(r.id)).concat(memoUp.filter(r => !gone.has(r.id))).map(r => ({ id: r.id, user_id: user.id, data: r }));
  const del = deleted.filter(id => !remote.get(id)?.deleted).map(id => ({ id, user_id: user.id, data: {}, deleted: true }));
  if (up.length || del.length) { const { error: e } = await sb.from('records').upsert([...up, ...del]); if (e) throw e; }
  store.set('records', out); store.set('deleted', []);

  const KV = SYNC_KEYS;
  const { data: kv } = await sb.from('user_data').select('key, value, updated_at');
  const stamp = store.get('kvStamp', {});
  const push = [];
  for (const k of KV) {
    const r = kv?.find(x => x.key === k);
    const lt = stamp[k] || 0, rt = r ? Date.parse(r.updated_at) : 0;
    if (r && rt > lt) { store.set(k, r.value); stamp[k] = rt; }
    else if (lt > rt && store.get(k, null) !== null) push.push({ user_id: user.id, key: k, value: store.get(k, null), updated_at: new Date(lt).toISOString() });
  }
  if (push.length) await sb.from('user_data').upsert(push);
  store.set('kvStamp', stamp);
  return { count: out.length };
}
