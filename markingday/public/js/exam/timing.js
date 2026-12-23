import { offsetOf, prepSeconds } from '../lib/broadcast.js';

// 탭이 오래 멈춰 있다가 깨어나도 현재 시각에 맞는 방송만 한 번 울립니다.
// 초 단위 타이머 지연은 허용하되, 몇 분 지난 '10분 전'이 뒤늦게 나오면 안 됩니다.
const GRACE = 5;
export function cueClock(sess, script, total, warm) {
  const before = sess.bc ??= {}, after = sess.said ??= {};
  const times = script
    .filter(x => (x.id !== 'w10' || total > 900) && (x.id !== 'w5' || total > 300))
    .map(entry => ({ entry, at: offsetOf(entry, total) }));
  let primed;
  return elapsed => {
    let cue;
    for (const { entry, at } of times) {
      const seen = at < 0 ? before : after;
      if (seen[entry.id]) continue;
      if (elapsed < at) {
        // 대본은 시각순입니다. 다음 방송 하나만 미리 읽고, 음소거를 풀면 다시 확인합니다.
        if (entry !== primed && at - elapsed <= 20 && warm?.(entry)) primed = entry;
        break;
      }
      seen[entry.id] = 1;
      if (elapsed - at < GRACE) cue = entry;
    }
    return cue;
  };
}

// 절전이나 화면 이탈 중 지나간 돌발 상황은 건너뜁니다.
export function eventDue(sess, elapsed) {
  let due = false;
  while (sess.evAt.length && sess.evAt[0] <= elapsed) due = elapsed - sess.evAt.shift() < GRACE;
  return due;
}

// 쉬는 시간에 다음 과목의 예비·준비 시간을 포함합니다. 자동 전환은 이전 종료령을
// 기준으로 삼고, 답안지를 일찍 제출했다면 제출한 때부터 쉬는 시간을 셉니다.
export function breakTimes(run, item, next) {
  const prev = run.queue[run.i - 1], now = Date.now();
  const duration = prev?.spec?.min * 60000;
  // 기존 답안에는 used만 있고 새 답안에는 실제 제출 시각도 있습니다.
  // 초기 쉬는 시간 저장 직전 새로고침됐어도 다시 전체 휴식 시간을 부여하지 않습니다.
  const submitted = Number.isFinite(prev?.endedAt) && prev.endedAt >= 0 && prev.endedAt <= now ? prev.endedAt :
    Number.isFinite(prev?.used) && prev.used >= 0 && prev.used * 1000 <= duration ? prev.t0 + prev.used * 1000 : prev?.t0 + duration;
  const start = prev?.t0 == null ? now : Math.min(now, prev.t0 + duration, submitted);
  const lead = next ? prepSeconds(next.key, next.at && run.cfg.prep !== 'in' ? { ...run.cfg, prep: 'pre' } : run.cfg) * 1000 : 0;
  const end = item.end ??= next?.at ? next.at - lead : start + Math.max(0, item.min * 60000 - lead);
  return { end, nextStart: next?.at ?? end + lead };
}
