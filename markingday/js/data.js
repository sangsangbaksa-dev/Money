// 시험 구조 정의 (수능형 / 내신형). 모든 문구·디자인은 마킹데이 자체 제작.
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
          defaultPts: n => (n <= 2 || n === 23 || n === 24 ? 2 : [3,4,5,6,7,8,16,17,18,19,25,26].includes(n) ? 3 : 4) },
  eng: { name: '영어', period: 3, q: 45, min: 70, max: 100, note: '1~17번 듣기 (음원은 따로 재생)',
         defaultPts: n => ([5, 9, 13, 21, 29, 32, 33, 34, 37, 39].includes(n) ? 3 : 2) },
  hist: { name: '한국사', period: 4, q: 20, min: 30, max: 50, defaultPts: n => (n % 2 ? 2 : 3) },
  tam1: { name: '탐구 제1선택', period: 4, q: 20, min: 30, max: 50, tamgu: true, defaultPts: n => (n % 2 ? 2 : 3) },
  tam2: { name: '탐구 제2선택', period: 4, q: 20, min: 30, max: 50, tamgu: true, defaultPts: n => (n % 2 ? 2 : 3) },
  lang2: { name: '제2외국어/한문', period: 5, q: 30, min: 40, max: 50, defaultPts: n => (n <= 10 ? 1 : 2) },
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
  { brk: '탐구 준비', min: 15 },
  { key: 'tam1', start: '15:35', end: '16:05' },
  { brk: '답안지 회수', min: 2 },
  { key: 'tam2', start: '16:07', end: '16:37' },
];

// 과목별 수능 시작 시각 (아날로그 시험장 시계용). 제2외국어/한문은 5교시
export const START_AT = { ...Object.fromEntries(SUNEUNG_DAY.filter(s => s.key).map(s => [s.key, s.start])), lang2: '17:05' };

export function naesinSpec(cfg) {
  const q = Math.min(40, Math.max(5, +cfg.q || 25));
  return { name: cfg.subject || '내신', q, min: +cfg.min || 50, max: 100, naesin: true,
           defaultPts: () => Math.round((100 / q) * 10) / 10 };
}

export const NOISE_PRESETS = {
  quiet: { name: '조용한 고사실', hum: .25, paper: .15, pencil: .2, cough: .05, chair: .05, steps: .1, clock: .3 },
  normal: { name: '보통 고사실', hum: .4, paper: .35, pencil: .4, cough: .2, chair: .15, steps: .25, clock: .25 },
  loud: { name: '예민해지는 고사실', hum: .55, paper: .6, pencil: .6, cough: .45, chair: .4, steps: .4, clock: .2 },
  suneung: { name: '수능 당일 (28명 고사실)', hum: .45, paper: .5, pencil: .7, cough: .35, chair: .3, steps: .5, clock: .15 },
  winter: { name: '겨울 감기철', hum: .5, paper: .35, pencil: .45, cough: .85, chair: .2, steps: .25, clock: .2 },
};
export const NOISE_LABELS = { hum: '실내 공조음', paper: '시험지 넘기는 소리', pencil: '필기 소리', cough: '기침', chair: '의자 소리', steps: '감독관 발소리', clock: '시계 초침' };
