// 시험 구조 정의 (수능형 / 내신형). 모든 문구·디자인은 수능실전 자체 제작.
export const TAMGU = {
  '사회탐구': ['생활과 윤리', '윤리와 사상', '한국지리', '세계지리', '동아시아사', '세계사', '경제', '정치와 법', '사회·문화'],
  '과학탐구': ['물리학Ⅰ', '화학Ⅰ', '생명과학Ⅰ', '지구과학Ⅰ', '물리학Ⅱ', '화학Ⅱ', '생명과학Ⅱ', '지구과학Ⅱ'],
};

// q: 문항 수, short: 주관식(단답형) 문항 번호, max: 만점, min: 시험 시간(분)
export const SUBJECTS = {
  kor: { name: '국어', period: 1, q: 45, min: 80, max: 100, choices: ['화법과 작문', '언어와 매체'], choiceFrom: 35,
         defaultPts: n => (n % 9 === 0 || n % 9 === 5 ? 3 : 2) },
  math: { name: '수학', period: 2, q: 30, min: 100, max: 100, choices: ['확률과 통계', '미적분', '기하'], choiceFrom: 23,
          short: [16, 17, 18, 19, 20, 21, 22, 29, 30],
          // 선택과목 23~30번은 2점 1개·3점 4개·4점 3개(26점)예요
          defaultPts: n => (n <= 2 || n === 23 ? 2 : [3,4,5,6,7,8,16,17,18,19,24,25,26,27].includes(n) ? 3 : 4) },
  eng: { name: '영어', period: 3, q: 45, min: 70, max: 100, note: '1~17번 듣기 (음원은 따로 재생)',
         defaultPts: n => ([5, 9, 13, 21, 29, 32, 33, 34, 37, 39].includes(n) ? 3 : 2) },
  hist: { name: '한국사', period: 4, q: 20, min: 30, max: 50, defaultPts: n => (n % 2 ? 2 : 3) },
  tam1: { name: '탐구 제1선택', period: 4, q: 20, min: 30, max: 50, tamgu: true, defaultPts: n => (n % 2 ? 2 : 3) },
  tam2: { name: '탐구 제2선택', period: 4, q: 20, min: 30, max: 50, tamgu: true, defaultPts: n => (n % 2 ? 2 : 3) },
  lang2: { name: '제2외국어/한문', period: 5, start: '17:05', end: '17:45', q: 30, min: 40, max: 50, defaultPts: n => (n <= 10 ? 1 : 2) },
};

// 실제 수능 하루 시간표 (break = 쉬는 시간, 분)
export const SUNEUNG_DAY = [
  { key: 'kor', start: '08:40', end: '10:00' },
  { brk: '쉬는 시간', min: 30 },
  { key: 'math', start: '10:30', end: '12:10' },
  { brk: '점심 시간', min: 60 },
  { key: 'eng', start: '13:10', end: '14:20' },
  { brk: '쉬는 시간', min: 30 },
  { key: 'hist', start: '14:50', end: '15:20' },
  { brk: '한국사 회수·탐구 배부', min: 15 },
  { key: 'tam1', start: '15:35', end: '16:05' },
  { brk: '문제지 회수', min: 2 },
  { key: 'tam2', start: '16:07', end: '16:37' },
];

// 2026-12-30 전에는 2027까지 수학의 기본 배점이 24번 2점·27번 4점이었어요. 손대지 않은 옛 기본 배점이 '지난번 정답'이나
// 채점하던 답안에 남아 있으면 지금 기본 배점으로 읽어요. 한 칸이라도 다르면 직접 넣은 배점이라 그대로 둬요
export const currentPts = (spec, pts) => spec?.choiceFrom === 23 && pts && typeof pts === 'object' && Array.from({ length: spec.q }, (_, i) => i + 1)
  .every(n => +pts[n] === (n === 24 ? 2 : n === 27 ? 4 : spec.defaultPts(n))) ? { ...pts, 24: 3, 27: 3 } : pts;

export function naesinSpec(cfg) {
  const q = Math.min(40, Math.max(5, Math.round(+cfg.q) || 25));
  const min = Math.min(300, Math.max(5, Math.round(+cfg.min) || 50));
  // 0.1점 단위로 나눠 합계가 꼭 100이 되게: 앞쪽 r문항만 0.1점 더 (예: 30문항 → 3.4점 10개 + 3.3점 20개)
  const base = Math.floor(1000 / q), r = 1000 - base * q;
  return { name: cfg.subject || '내신', q, min, max: 100, naesin: true,
           defaultPts: n => (base + (n <= r ? 1 : 0)) / 10 };
}

// step: 소음 빈도 1~5단계 (5 = 가장 자주). 2026-12-15 Waldo: 단계는 크기가 아니라 소리가 나는 빈도로.
// 그래서 세 프리셋의 소리별 크기는 같고 step(빈도)만 달라요. 실제 간격 배수는 stepRate(step).
const NZ_MIX = { hum: .4, paper: .35, pencil: .4, cough: .2, chair: .15, steps: .25, clock: .25 };
export const NOISE_PRESETS = {
  quiet: { name: '드물게', step: 2, ...NZ_MIX },
  normal: { name: '보통', step: 3, ...NZ_MIX },
  loud: { name: '자주', step: 5, ...NZ_MIX },
};
// 2026-12-13 Waldo: 실제 시험장보다 너무 크다는 피드백으로 전체를 크게 낮춤(.8 → .3, 약 -8.5dB). 단계 비율은 그대로: 3단계 .18, 4단계 .24, 5단계 .3.
export const NOISE_MASTER = .3;
// 이슈 #8: 녹음 음량을 종류별로 고르게 맞춘 뒤에도 .3 유지. 대신 noise.js에서 바탕음(공조·시계)을 낮추고 소리 빈도를 줄여 '조용한 바탕 위에 가끔 들리는' 고사실에 맞춤.
// 크기는 단계와 상관없이 하나로 고정(예전 '보통' 크기 .24). 단계는 stepRate로 소리 사이 간격만 바꿔요.
export const stepGain = () => NOISE_MASTER * .8;
const STEP_RATE = [2.6, 1.7, 1, .62, .4];   // 1단계: 간격 2.6배(드물게) … 5단계: 0.4배(자주)
export const stepRate = s => STEP_RATE[Math.min(5, Math.max(1, Math.round(+s) || 3)) - 1];
export const NOISE_LABELS = { hum: '실내 공조음', paper: '시험지 넘기는 소리', pencil: '필기 소리', cough: '기침', chair: '의자 소리', steps: '감독관 발소리', clock: '시계 초침' };

// 2028학년도 수능부터 (2022 개정 · 통합형). 문항 수·시간·배점 합계는 교육부 2025.1 안내와 평가원 예시문항 기준.
// 일반 수험생 시간표. 단답형 번호와 문항별 배점 위치는 연습용입니다.
// https://www.korea.kr/news/policyNewsView.do?newsId=148938778
// 2028 제2외국어/한문은 아래 아홉 과목 중 하나를 선택합니다.
export const LANG2_28 = ['독일어','프랑스어','스페인어','중국어','일본어','러시아어','아랍어','베트남어','한문'];
export const SUBJECTS28 = {
  kor: { name: '국어', period: 1, q: 45, min: 80, max: 100, defaultPts: SUBJECTS.kor.defaultPts },
  // 새 시험의 기본 배열은 여기가 아니라 시험 설정(exam/setup.js)의 mathLayout 'sample28'(22~30번 단답형)이에요.
  // 이 배열은 mathLayout이 적히지 않은 옛 기록·정답을 읽는 기준이라 바꾸면 옛 기록의 단답형 표시와 옮겨 적기 채점이 달라져요
  math: { name: '수학', period: 2, q: 30, min: 100, max: 100, short: [16, 17, 18, 19, 20, 21, 22, 29, 30],
          defaultPts: n => (n <= 3 ? 2 : [4,5,6,7,8,9,16,17,18,19,23,24,25,26].includes(n) ? 3 : 4) },
  eng: SUBJECTS.eng,
  hist: SUBJECTS.hist,
  tam1: { name: '통합사회', period: 4, q: 25, min: 40, max: 50, defaultPts: n => (n % 5 === 1 ? 1.5 : n % 5 === 0 ? 2.5 : 2) },
  tam2: { name: '통합과학', period: 4, q: 25, min: 40, max: 50, defaultPts: n => (n % 5 === 1 ? 1.5 : n % 5 === 0 ? 2.5 : 2) },
  lang2: { name: '제2외국어/한문', period: 5, start: '17:35', end: '18:05', q: 20, min: 30, max: 50, defaultPts: n => (n % 2 ? 2 : 3) },
};
export const SUNEUNG_DAY28 = [
  { key: 'kor', start: '08:40', end: '10:00' },
  { brk: '쉬는 시간', min: 30 },
  { key: 'math', start: '10:30', end: '12:10' },
  { brk: '점심 시간', min: 60 },
  { key: 'eng', start: '13:10', end: '14:20' },
  { brk: '쉬는 시간', min: 30 },
  { key: 'hist', start: '14:50', end: '15:20' },
  { brk: '한국사 회수·통합사회 배부', min: 15 },
  { key: 'tam1', start: '15:35', end: '16:15' },
  { brk: '통합사회 회수·통합과학 배부', min: 15 },
  { key: 'tam2', start: '16:30', end: '17:10' },
];
export const SYSTEMS = {
  y28: { label: '2028학년도 · 통합형 수능', short: '2028~', SUBJECTS: SUBJECTS28, DAY: SUNEUNG_DAY28 },
  y27: { label: '2027 수능까지 · 2015 개정 선택과목', short: '~2027', SUBJECTS, DAY: SUNEUNG_DAY },
};

// 평가원 2028 공개 예시문항의 수학 배열입니다. 실제 2028 수능 확정 배열로 쓰지 않고 별도 연습 옵션으로 제공합니다.
// 예시문항 안내 자료집 부록 p.120 (인천광역시 학교 누리집에 게시된 평가원 자료)
// https://yeonsug.icehs.kr/boardCnts/fileDown.do?fileSeq=32644d2af86357cd83988e75444fd229#page=126
export function subjectSpec(sys, key, mathLayout) {
  const current = typeof sys === 'string' && Object.hasOwn(SYSTEMS, sys) ? SYSTEMS[sys] : SYSTEMS.y28;
  if (typeof key !== 'string' || !Object.hasOwn(current.SUBJECTS, key)) return undefined;
  const base = current.SUBJECTS[key];
  if (current !== SYSTEMS.y28 || key !== 'math' || mathLayout !== 'sample28') return base;
  return { ...base, mathLayout: 'sample28', short: [22, 23, 24, 25, 26, 27, 28, 29, 30],
    defaultPts: n => n <= 3 ? 2 : n <= 13 || (n >= 22 && n <= 25) ? 3 : 4 };
}

// 정해진 시간의 4분의 1도 안 쓰고 끝낸 수능 과목인지 (눌러 보기만 한 시험을 알아보는 데 써요)
export function endedEarly(r) {
  if (r?.type !== 'suneung' || !(r.used > 0)) return false;
  const spec = Object.values((SYSTEMS[r.sys === 'y27' ? 'y27' : 'y28']).SUBJECTS).find(s => s.name === r.subject);
  return !!spec && r.used < spec.min * 15;
}

// 한 교시 종료부터 다음 본령까지의 간격은 순수 휴식만이 아니라 입실·준비를 포함합니다.
export const breakLabel = name => name === '쉬는 시간' ? '휴식·다음 교시 준비'
  : name === '점심 시간' ? '점심·다음 교시 준비' : name;

// 공개 시간표의 시각은 분 단위로 옮깁니다. 실제 시작은 사용자가 시험 시작을 누른 뒤에만 예약합니다.
export const validClock = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const clockMinutes = v => +v.slice(0, 2) * 60 + +v.slice(3);
export function shiftedClock(start, minutes) {
  const m = clockMinutes(start) + minutes, day = Math.floor(m / 1440), n = ((m % 1440) + 1440) % 1440;
  return (day > 0 ? '다음 날 ' : '') + String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
}

// 터치가 가능한 PC도 주 입력이 마우스라면 창 너비와 관계없이 PC로 봅니다.
// 포인터 정보를 제공하지 않는 브라우저에서만 터치 지점 수에 의존합니다.
export function examDevice(surface = globalThis.screen, touchPoints = globalThis.navigator?.maxTouchPoints,
  coarse = globalThis.matchMedia?.('(pointer: coarse)')?.matches,
  mouse = globalThis.matchMedia?.('(pointer: fine) and (hover: hover)')?.matches) {
  if (!coarse && (mouse || !(Number(touchPoints) > 0))) return 'desktop';
  const short = Math.min(Number(surface?.width) || Infinity, Number(surface?.height) || Infinity);
  return short < 600 ? 'phone' : 'tablet';
}
// 휴대폰은 종이 시험(시계·방송만), 태블릿·PC는 화면 OMR이 기본입니다.
// 이 기기에서 명시적으로 고른 모드가 우선이며 계정 동기화 값은 따르지 않습니다.
export const defaultAnswerMode = (chosen, device=examDevice()) => ['paper','digital'].includes(chosen) ? chosen : device==='phone'?'paper':'digital';
