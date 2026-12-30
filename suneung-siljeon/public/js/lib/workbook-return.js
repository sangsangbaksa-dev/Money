// 문제별로 이전 오답과 날짜가 다른 첫 답만 비교합니다.
// 정답표를 고쳤거나 오래된 풀이가 사라진 경우 확인 가능한 기록까지만 씁니다.
import { validDay } from './calendar-day.js';

function latestCheck(item, start, today) {
  const { history, tries } = item;
  if (!item.misses || history.length < 2) return null;
  const correction = item.corrections?.at(-1);
  const offset = Math.max(0, (correction?.tries ?? 0) - (tries - history.length));
  let lastDay = '', missedOn = '', check = null;
  for (let i = offset; i < history.length; i++) {
    const { day, ok } = history[i];
    if (day < lastDay || day > today || day < item.created || (correction && day < correction.day)) return null;
    if (day !== lastDay && missedOn && day >= start) {
      check = { item, missedOn, day, firstRight: ok };
    }
    if (!ok) missedOn = day;
    lastDay = day;
  }
  return check && { ...check, wrong: !history.at(-1).ok };
}

// 오늘을 포함한 7일입니다. 하루에 여러 번 풀어도, 여러 날 복습해도 한 문제는 한 번만 셉니다.
export function recentReturns(items, today) {
  const empty = { checks: [], firstRight: 0, retry: [] };
  if (!validDay(today)) return empty;
  const date = new Date(today + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() - 6);
  const start = date.toISOString().slice(0, 10);
  const checks = [];
  for (const q of items) {
    const check = latestCheck(q, start, today);
    if (check) checks.push(check);
  }
  // 아직 틀리는 문제와, 그날 여러 번 풀고 맞힌 문제를 위에 둡니다.
  checks.sort((a, b) => Number(b.wrong) - Number(a.wrong) ||
    Number(a.firstRight) - Number(b.firstRight) || b.day.localeCompare(a.day));
  return {
    checks,
    firstRight: checks.filter(c => c.firstRight).length,
    retry: checks.filter(c => c.wrong).map(c => c.item.id)
  };
}
