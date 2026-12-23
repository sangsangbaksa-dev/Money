// 테스트용 가짜 계정 서버(Supabase 흉내). 브라우저 안에서만 돌고 바깥으로 요청하지 않아요
export const FAKE = `
const L = (k, d) => { try { return JSON.parse(localStorage.getItem('fake.' + k)) ?? d; } catch { return d; } }, W = (k, v) => localStorage.setItem('fake.' + k, JSON.stringify(v));
const cbs = []; const TK = 'sb-fake-auth-token';
const sess = () => { const u = L('user', null); return u && localStorage.getItem(TK) ? { user: u, access_token: 'x' } : null; };
const fire = e => cbs.forEach(f => f(e, sess()));
const login = u => { W('user', u); localStorage.setItem(TK, JSON.stringify({ user: u, access_token: 'x' })); setTimeout(() => fire('SIGNED_IN'), 0); };
const q = t => { let one = false; const o = { select: () => o, order: () => o, eq: () => o, in: () => o, gte: () => o, limit: () => o, delete: () => o, insert: () => o, update: () => o, maybeSingle: async () => ({ data: null, error: null }), single: async () => ({ data: null, error: null }),
  range: async (a, b) => { if (window.__down) throw new Error('Failed to fetch'); return { data: L('t.' + t, []).slice(a, b + 1), error: null }; },
  upsert: async l => { if (window.__down) throw new Error('Failed to fetch'); const k = t === 'records' ? 'id' : 'key', d = L('t.' + t, []); for (const x of [].concat(l)) { const i = d.findIndex(r => r[k] === x[k]); if (i < 0) d.push({ deleted: false, ...x }); else d[i] = { ...d[i], ...x }; } W('t.' + t, d); return { error: null }; }, then: r => r({ data: [], error: null }) }; return o; };
export const createClient = () => ({ from: q, rpc: async () => ({ data: null, error: null }), channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {},
  auth: { onAuthStateChange: f => { cbs.push(f); return { data: { subscription: { unsubscribe() {} } } }; }, getSession: async () => ({ data: { session: sess() } }),
    signUp: async ({ email, password, options }) => { const u = { id: 'u-' + email, email, identities: [1], user_metadata: options.data }; W('pw.' + email, { password, u }); login(u); return { data: { user: u, session: {} }, error: null }; },
    signInWithPassword: async ({ email, password }) => { const a = L('pw.' + email, null); if (!a || a.password !== password) return { error: new Error('Invalid login credentials') }; login(a.u); return { error: null }; },
    updateUser: async ({ data }) => { const u = L('user', null); if (data) Object.assign(u.user_metadata, data); login(u); return { data: { user: u }, error: null }; }, resetPasswordForEmail: async () => ({ error: null }),
    signOut: async () => { localStorage.removeItem(TK); fire('SIGNED_OUT'); return {}; } } });`;