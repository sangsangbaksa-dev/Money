// 시험 일정 하나를 휴대폰 달력에 넣을 파일(.ics, RFC 5545)로 만듭니다. 서버도 권한도 쓰지 않습니다.
// 시각은 한국 시각을 UTC로 바꿔 적어 시간대 정의(VTIMEZONE)가 필요 없습니다. 시각이 없는 시험은 하루 종일 일정입니다.
import { TAMGU } from '../domain/data.js';
import { validDay } from './calendar-day.js';

export const APP_URL = 'https://suneungsiljeon.vercel.app/';
const HOST = 'suneungsiljeon.vercel.app', DAY = 864e5, pad = n => String(n).padStart(2, '0');
const SUBJECTS = new Set(['국어', '수학', '영어', '한국사', '통합사회', '통합과학', '제2외국어/한문', ...Object.values(TAMGU).flat()]);

// 쉼표, 쌍반점, 역슬래시, 줄바꿈은 달력 앱이 구분 기호로 읽으므로 바꿔 적습니다. 그 밖의 제어문자는 뺍니다.
export const escText = s => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');

// 한 줄은 줄바꿈을 빼고 75바이트까지. 넘으면 다음 줄을 빈칸 하나로 시작합니다. 한글(3바이트) 가운데를 자르지 않습니다.
export function foldLine(line) {
  const enc = new TextEncoder(); let out = '', n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > 75) { out += '\r\n '; n = 1; }
    out += ch; n += b;
  }
  return out;
}

const clock = t => /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t ?? '');
const stamp = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z').replace(/[-:]/g, '');
const dayMs = date => { const [y, m, d] = date.split('-').map(Number); return Date.UTC(y, m - 1, d); };
// 한국 시각(UTC+9, 서머타임 없음)을 UTC 시점으로
export const kstMs = (date, time) => { const [, h, m] = clock(time); return dayMs(date) + ((+h - 9) * 60 + +m) * 6e4; };

// 같은 시험은 늘 같은 이름표를 가집니다. 그래야 파일을 두 번 열어도 일정이 두 개가 되지 않습니다.
export function icsUid(x) {
  const id = String(x.id ?? '');
  if (/^[\w-]{1,64}$/.test(id)) return `${id}@${HOST}`;
  const hex = [...new TextEncoder().encode(`${x.date}|${x.name}|${id}`)].map(b => b.toString(16).padStart(2, '0')).join('');
  return `x${hex.slice(0, 200)}@${HOST}`;
}

export const icsTitle = name => { const n = String(name ?? '').trim(); return `수능실전: ${SUBJECTS.has(n) ? n + ' 모의고사' : n}`; };

// 알림: 시각이 있으면 하루 전 같은 시각, 하루 종일 일정이면 전날 오전 9시(자정에 울리지 않게)
const alarmMs = x => clock(x.time) ? kstMs(x.date, x.time) - DAY : kstMs(x.date, '09:00') - DAY;
export const alarmText = (x, now = Date.now()) => alarmMs(x) <= now ? '' : clock(x.time) ? `하루 전 ${x.time}` : '전날 오전 9시';

// 내일부터의 시험만 달력에 넣습니다. today는 이 기기의 날짜('YYYY-MM-DD')입니다.
export const canAddCal = (x, today) => validDay(x?.date) && !!String(x.name ?? '').trim() && x.date > today;

// x: { id, name, date, memo?, time? 'HH:MM'(한국 시각), min? 시험 시간(분) }
export function icsText(x, now = Date.now()) {
  const day = ms => stamp(ms).slice(0, 8), timed = clock(x.time), at = timed && kstMs(x.date, x.time);
  const title = icsTitle(x.name), memo = String(x.memo ?? '').trim();
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${HOST}//exam//KO`, 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${icsUid(x)}`, `DTSTAMP:${stamp(now)}`,
    // 끝나는 때를 분으로 더하므로 자정을 넘기는 시험도 다음 날 시각으로 끝납니다. 하루 종일 일정의 끝은 다음 날입니다.
    ...timed ? [`DTSTART:${stamp(at)}`, ...+x.min > 0 ? [`DTEND:${stamp(at + Math.round(+x.min) * 6e4)}`] : []]
      : [`DTSTART;VALUE=DATE:${day(dayMs(x.date))}`, `DTEND;VALUE=DATE:${day(dayMs(x.date) + DAY)}`],
    `SUMMARY:${escText(title)}`, `DESCRIPTION:${escText([memo, APP_URL].filter(Boolean).join('\n'))}`, `URL:${APP_URL}`,
    ...alarmMs(x) > now ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escText(title)}`, `TRIGGER:${timed ? '-P1D' : '-PT15H'}`, 'END:VALARM'] : [],
    'END:VEVENT', 'END:VCALENDAR'];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export const icsFile = x => `수능실전_${String(x.name).trim().replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, '_')}_${x.date}.ics`;

// 파일을 내려받고, 단추 옆에 보여 줄 말을 돌려줍니다. 앱 안의 브라우저가 내려받기를 막았는지는 알 수 없어 늘 함께 적습니다.
export function saveIcs(x) {
  try {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([icsText(x)], { type: 'text/calendar;charset=utf-8' })), when = alarmText(x);
    a.href = url; a.download = icsFile(x); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    return `받은 파일을 열어 달력에 추가하세요.${when ? ` 알림은 ${when}입니다.` : ''} 카카오톡이나 네이버 같은 앱 안에서는 파일을 받지 못할 수 있습니다. 그때는 Safari나 Chrome에서 여세요.`;
  } catch { return '파일을 만들지 못했습니다. Safari나 Chrome에서 수능실전을 열어 다시 눌러 주세요.'; }
}
