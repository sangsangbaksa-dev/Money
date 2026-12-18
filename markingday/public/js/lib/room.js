// 스터디방: 초대 코드로 최대 20명, 오늘·이번 주 공부 시간 순위 (Supabase sr_* 테이블, RLS로 다른 방은 못 읽어요)
// 순위에는 방마다 정한 닉네임만 보여요. 참가비·환급은 만들지 않아요(Waldo 승인 전 금지).
import { configured, currentUser, db } from './account.js';

export const ready = () => configured && !!currentUser();
const run = async q => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
const T = async t => (await db()).from(t);
export const cleanNick = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 12);
export const cleanCode = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
// 서버 오류를 쉬운 말로
export function why(e) {
  const m = String(e?.message || e || '');
  if (/invalid code/.test(m)) return '코드가 맞지 않아요. 방장에게 다시 받아 주세요';
  if (/room full/.test(m)) return '이 방은 20명이 다 찼어요';
  if (/too many rooms/.test(m)) return '방은 5개까지 들어갈 수 있어요';
  if (/bad nick/.test(m)) return '닉네임은 1~12자로 정해 주세요';
  if (/login required|JWT/.test(m)) return '로그인이 필요해요';
  if (/sr_|does not exist|schema cache/.test(m)) return '스터디방 서버가 아직 준비 중이에요';
  return '연결이 불안정해요. 잠시 뒤 다시 해 주세요';
}

export async function myRooms() {
  const me = currentUser()?.id; if (!me) return [];
  const rows = await run((await T('sr_members')).select('nick, room:sr_rooms(id, name, code, owner)').eq('user_id', me));
  return (rows || []).filter(r => r.room).map(r => ({ ...r.room, nick: r.nick, mine: r.room.owner === me }));
}
export const createRoom = async (name, nick) => run((await db()).rpc('sr_create', { p_name: String(name ?? '').trim().slice(0, 30) || '우리 스터디방', p_nick: cleanNick(nick) }));
export const joinRoom = async (code, nick) => run((await db()).rpc('sr_join', { p_code: cleanCode(code), p_nick: cleanNick(nick) }));
export const newCode = async room => run((await db()).rpc('sr_new_code', { p_room: room }));
export const leave = async (room, uid = currentUser()?.id) => run((await T('sr_members')).delete().eq('room_id', room).eq('user_id', uid));
export const setNick = async (room, nick) => run((await T('sr_members')).update({ nick: cleanNick(nick) }).eq('room_id', room).eq('user_id', currentUser()?.id));
export const setBadges = async n => {
  const me = currentUser()?.id; if (!me) return;
  return run((await T('sr_members')).update({ badges: Math.max(0, Math.min(999, n | 0)) }).eq('user_id', me));
};

// 내 날짜별 공부 시간 올리기 { 'YYYY-MM-DD': 초 }. 1분에 한 번까지(force면 바로).
let lastPush = 0, lastBody = '';
export async function pushDays(totals, force = false) {
  const me = currentUser()?.id; if (!configured || !me) return false;
  const rows = Object.entries(totals || {}).filter(([d, s]) => /^\d{4}-\d\d-\d\d$/.test(d) && s > 0)
    .map(([day, sec]) => ({ user_id: me, day, sec: Math.min(86400, Math.round(sec)), updated_at: new Date().toISOString() }));
  const body = JSON.stringify(rows.map(r => [r.day, r.sec]));
  if (!rows.length || (!force && (body === lastBody || Date.now() - lastPush < 60000))) return false;
  lastPush = Date.now();
  await run((await T('sr_daily')).upsert(rows, { onConflict: 'user_id,day' }));
  lastBody = body;
  return true;
}

// 순위표: 방 사람 + from 이후 날짜별 시간 → [{ user_id, nick, badges, today, week }]
export async function board(room, from, day) {
  const mem = await run((await T('sr_members')).select('user_id, nick, badges, joined_at').eq('room_id', room).order('joined_at'));
  const ids = (mem || []).map(m => m.user_id);
  const rows = ids.length ? await run((await T('sr_daily')).select('user_id, day, sec').in('user_id', ids).gte('day', from).lte('day', day)) : [];
  const by = {}; (rows || []).forEach(r => { const o = (by[r.user_id] ||= { today: 0, week: 0 }); o.week += +r.sec || 0; if (r.day === day) o.today += +r.sec || 0; });
  return (mem || []).map(m => ({ ...m, ...(by[m.user_id] || { today: 0, week: 0 }) }));
}
