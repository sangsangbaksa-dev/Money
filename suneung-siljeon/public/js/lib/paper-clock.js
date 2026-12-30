// 학생이 채점으로 이동할 때만 한 건을 같은 탭에 둡니다. 주소·서버·계정 기록에는 넣지 않습니다.
import { SUBJECTS28 } from '../domain/data.js';

const STORAGE = 'md.paperClockGrade';
const MINUTE = 60000;
function valid(row, now) {
  if (!row || typeof row.key !== 'string' || !Object.hasOwn(SUBJECTS28, row.key)) return false;
  const { start, used, sent } = row;
  return [start, used, sent].every(Number.isSafeInteger) && start > 0 && used > 0 &&
    used <= SUBJECTS28[row.key].min * 60 && start + used * 1000 <= sent &&
    sent <= now && now - sent < 30 * MINUTE && sent - start <= 24 * 60 * MINUTE;
}

export function offerClock(key, start, used) {
  const sent = Date.now(), row = { key, start, used, sent };
  if (!valid(row, sent)) return false;
  try {
    const raw = JSON.stringify(row);
    sessionStorage.setItem(STORAGE, raw);
    return sessionStorage.getItem(STORAGE) === raw;
  } catch { return false; }
}

export function readClock(key) {
  try {
    const row = JSON.parse(sessionStorage.getItem(STORAGE));
    if (row && !valid(row, Date.now())) sessionStorage.removeItem(STORAGE);
    else if (row && row.key === key) {
      const { start, used, sent } = row;
      return { key, start, used, sent };
    }
  } catch { /* 탭 저장소가 막혀 있으면 정상 시험 설정으로 돌아갈 수 있습니다. */ }
  return null;
}

export function sameClock(row) {
  const current = row && readClock(row.key);
  return !!current && current.start === row.start && current.used === row.used && current.sent === row.sent;
}

export function releaseClock(row) {
  try { if (sameClock(row)) sessionStorage.removeItem(STORAGE); } catch {}
}
