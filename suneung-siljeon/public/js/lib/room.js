// 스터디방: 초대 코드로 최대 20명, 오늘·이번 주 공부 시간 순위 (Supabase sr_* 테이블, RLS로 다른 방은 못 읽어요)
// 순위에는 방마다 정한 닉네임만 보여요. 참가비·환급은 만들지 않아요(Waldo 승인 전 금지).
import { configured, currentUser, db } from './account.js';

export const ready = () => configured && !!currentUser();
const run = async q => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
const T = async t => (await db()).from(t);
export const cleanNick = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 12);
// 초대 코드 8자. "수능실전 스터디방 … 초대 코드: AB12CD34"처럼 문장째 붙여도 따로 떨어진 8자 덩어리(맨 뒤 것)를 찾아요
export const cleanCode = v => {
  const s = String(v ?? '').toUpperCase();
  const hit = s.split(/[^A-Z0-9]+/).filter(t => t.length === 8).pop(); // 옛 iOS는 정규식 뒤보기(?<!)를 몰라서 split으로 나눠요
  return hit || s.replace(/[^A-Z0-9]/g, '').slice(0, 8);
};
// 서버 오류를 쉬운 말로
export function why(e) {
  const m = String(e?.message || e || '');
  if (/invalid code/.test(m)) return '코드가 맞지 않습니다. 방장에게 코드를 다시 받아 주세요.';
  if (/too many tries/.test(m)) return '코드를 여러 번 잘못 입력했습니다. 10분 뒤에 다시 시도해 주세요.';
  if (/room full/.test(m)) return '이 방은 정원 20명이 가득 찼습니다.';
  if (/too many rooms/.test(m)) return '방은 최대 5개까지 참여할 수 있습니다.';
  if (/bad nick/.test(m)) return '닉네임은 1~12자로 입력해 주세요.';
  if (/owner only/.test(m)) return '방장만 할 수 있습니다.';
  if (/login required|JWT/.test(m)) return '로그인이 필요합니다.';
  // 표·함수가 아직 없을 때만 (sr_ 이름이 들어간 다른 오류, 예: 제약 위반까지 "준비 중"으로 보이지 않게)
  if (/does not exist|schema cache/.test(m)) return '스터디방 서버를 준비하고 있습니다.';
  // 인터넷이 끊겼으면 "잠시 뒤" 대신 연결부터 확인하라고 알려요 (fetch 실패·모듈 못 받음 모두 여기로 와요)
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return '인터넷에 연결되어 있지 않습니다. 연결한 뒤 다시 시도해 주세요.';
  return '연결이 불안정합니다. 잠시 뒤 다시 시도해 주세요.';
}

export async function myRooms() {
  const me = currentUser()?.id; if (!me) return [];
  const rows = await run((await T('sr_members')).select('nick, room:sr_rooms(id, name, code, owner)').eq('user_id', me));
  return (rows || []).filter(r => r.room).map(r => ({ ...r.room, nick: r.nick, mine: r.room.owner === me }));
}
export const createRoom = async (name, nick) => run((await db()).rpc('sr_create', { p_name: String(name ?? '').trim().slice(0, 30) || '우리 스터디방', p_nick: cleanNick(nick) }));
// 틀린 코드면 서버가 null을 줘요(시도 횟수를 세려고 예외 대신)
export const joinRoom = async (code, nick) => { const id = await run((await db()).rpc('sr_join', { p_code: cleanCode(code), p_nick: cleanNick(nick) })); if (!id) throw new Error('invalid code'); return id; };
export const newCode = async room => run((await db()).rpc('sr_new_code', { p_room: room }));
export const leave = async room => run((await T('sr_members')).delete().eq('room_id', room).eq('user_id', currentUser()?.id));
// 방장이 내보내기: 순위표의 mid로 (user_id는 안 받아요)
export const kick = async (room, mid) => run((await db()).rpc('sr_kick', { p_room: room, p_mid: String(mid) }));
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
  await run((await T('sr_daily')).upsert(rows, { onConflict: 'user_id,day' }));
  lastPush = Date.now(); lastBody = body;
  return true;
}

// 순위표: 서버 함수 sr_board가 더해서 줘요 → [{ mid, nick, badges, today, week, me }] (user_id 없음)
export async function board(room, from, day) {
  const rows = await run((await db()).rpc('sr_board', { p_room: room, p_from: from, p_day: day }));
  return (rows || []).map(r => ({ mid: String(r.mid), nick: String(r.nick ?? ''), badges: r.badges | 0, today: +r.today || 0, week: +r.week || 0, me: !!r.is_me }));
}
