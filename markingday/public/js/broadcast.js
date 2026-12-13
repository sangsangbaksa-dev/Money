// 시험장 안내방송 대본 (교시별) + 음성 읽기
//
// 출처 메모
// [S1] 경기도교육청 「2026학년도 대학수학능력시험 수험생 유의사항」 붙임1 시험시간표
//      https://www.goe.go.kr/resource/goe/na/bbs_2675/2025/10/12bd5d19-8b4c-4630-993a-28565e60c30a.pdf
//      → 교시별 입실 완료·감독관 입실·예비령·준비령·본령·종료령 시각, 3교시 "타종 없이 듣기평가 안내방송에 의해 시작",
//        듣기 안내방송 13:07~13:10, 4교시 한국사 종료 후 문제지·답안지 회수, 탐구 선택과목별 2분 회수, 종료 10분 전 확인 사항
// [S2] 전자신문 2025-11-12 대성학원 수능 유의사항 https://www.etnews.com/20251112000349
//      → "매 교시 예비령, 준비령, 본령, 종료령 순으로 타종", 종료령이 울리면 즉시 필기구를 내려놓을 것
//
// 공식 방송 원문(대본)은 공개된 것을 찾지 못했어요. 그래서 시각(off)은 출처로 확인된 것만 '확인됨'이고,
// 방송 문구(text)는 모두 유의사항 내용을 바탕으로 만든 '추정' 문구예요. 실제 방송 녹음은 쓰지 않아요.
// status: 시각과 절차가 출처로 확인됐는지 (문구는 늘 추정)
//
// off: 본령(시험 시작) 기준 초. 음수는 본령 전, 'end'는 종료령, 'end-600'은 종료 10분 전.
// bell: noise.js bell() 종류. null이면 타종 없이 방송만 (3교시 본령).

const S1 = 'https://www.goe.go.kr/resource/goe/na/bbs_2675/2025/10/12bd5d19-8b4c-4630-993a-28565e60c30a.pdf';
const S2 = 'https://www.etnews.com/20251112000349';
const OK = '확인됨', GUESS = '추정';

const e = (id, off, bell, text, status = OK, source = S1) => ({ id, off, bell, text, status, source });
// 공통 순서: 예비령(본령 10분 전) → 준비령(5분 전) → 본령 → 종료 10분 전 → 종료령
const W10 = e('w10', 'end-600', 'warn', '시험 종료 10분 전입니다. 답안지에 성명과 수험번호, 문형을 정확히 기재하고 표기했는지 다시 한 번 확인하십시오.');
const W5 = e('w5', 'end-300', 'warn', '시험 종료 5분 전입니다.', GUESS, ''); // S1에 5분 전 안내는 없어요 · 연습용으로 남겨 둠
const END = (t = '시험이 끝났습니다. 필기구를 내려놓고 감독관의 지시에 따르십시오.') => e('end', 'end', 'end', t, OK, S2);
const PRE = (off, t) => e('pre', off, 'ready', t);
const READY = t => e('ready', -300, 'ready', t);
const START = (t = '시험을 시작하세요. 지금부터 문제지를 넘겨 풀어도 됩니다.') => e('start', 0, 'start', t);

export const SCRIPT = {
  // 1교시 국어: 08:10 입실 완료·감독관 입실, 08:25 예비령(답안지 배부), 08:35 준비령(문제지 배부), 08:40 본령, 10:00 종료령 [S1]
  kor: [
    e('in', -1800, null, '수험생은 시험실에 입실을 완료해 주십시오. 감독관이 입실합니다. 휴대전화 등 반입 금지 물품은 지금 제출하십시오.'),
    PRE(-900, '예비령입니다. 답안지를 배부합니다. 답안지에 성명과 수험번호를 기재하십시오.'),
    READY('준비령입니다. 문제지를 배부합니다. 문형과 쪽수를 확인하고 필적 확인란을 작성하십시오. 본령 전까지 문제지를 넘기지 마십시오.'),
    START(), W10, W5, END(),
  ],
  // 2교시 수학: 10:20 예비령, 10:25 준비령, 10:30 본령, 12:10 종료령 [S1]
  math: [
    PRE(-600, '예비령입니다. 수험생은 자리에 앉아 답안지를 받으십시오.'),
    READY('준비령입니다. 문제지를 배부합니다. 문형과 쪽수를 확인하십시오. 본령 전까지 문제지를 넘기지 마십시오.'),
    START(), W10, W5, END(),
  ],
  // 3교시 영어: 13:00 예비령, 13:05 준비령, 13:07~13:10 듣기 안내방송, 13:10 타종 없이 듣기평가 방송으로 시작, 14:20 종료령 [S1]
  eng: [
    PRE(-600, '예비령입니다. 감독관이 본인 확인과 시계 점검을 합니다.'),
    READY('준비령입니다. 문제지를 배부합니다. 문형과 쪽수를 확인하고 필적 확인란을 작성하십시오.'),
    e('lis', -180, null, '지금부터 듣기 평가 안내방송을 시작합니다. 소리가 잘 들리는지 확인하십시오.'),
    e('start', 0, null, '지금부터 영어 듣기 평가를 시작합니다. 시험을 시작하세요. 1번부터 17번까지는 듣고 답하는 문제입니다.'),
    W10, W5, END(),
  ],
  // 4교시 한국사: 14:40 입실 완료(예비령), 14:45 준비령, 14:50 본령, 15:20 종료령 → 한국사 문제지·답안지 회수 [S1]
  hist: [
    PRE(-600, '예비령입니다. 4교시 수험생은 모두 입실을 완료해 주십시오.'),
    READY('준비령입니다. 한국사 문제지를 배부합니다. 문형을 확인하십시오.'),
    START(), W10, W5,
    END('한국사 시험이 끝났습니다. 필기구를 내려놓으십시오. 한국사 문제지와 답안지를 회수합니다.'),
  ],
  // 4교시 탐구 제1선택: 15:25 예비령, 15:30 준비령, 15:35 본령, 16:05 종료 → 문제지 회수 2분 [S1]
  tam1: [
    PRE(-600, '예비령입니다. 탐구 영역 답안지를 배부합니다.'),
    READY('준비령입니다. 탐구 문제지를 배부합니다. 제1선택 과목 문제지만 책상 위에 두고, 나머지는 문제지 보관용 봉투에 넣어 바닥에 내려놓으십시오.'),
    START('제1선택 과목 시험을 시작하세요.'), W10, W5,
    END('제1선택 과목 시험이 끝났습니다. 필기구를 내려놓으십시오. 제1선택 과목 문제지를 회수합니다.'),
  ],
  // 4교시 탐구 제2선택: 회수 2분 뒤 16:07 시작, 16:37 종료령 [S1] (16:07에 타종하는지는 확인 못 함 → 추정)
  tam2: [
    e('ready', -120, 'ready', '제2선택 과목 문제지를 꺼내 책상 위에 올려놓으십시오. 제1선택 과목 답안은 고칠 수 없습니다.', GUESS),
    e('start', 0, 'start', '제2선택 과목 시험을 시작하세요.', GUESS),
    W10, W5, END(),
  ],
  // 5교시 제2외국어/한문: 16:55 예비령, 17:00 준비령, 17:05 본령, 17:45 종료령 [S1]
  lang2: [
    PRE(-600, '예비령입니다. 5교시 수험생은 자리에 앉아 답안지를 받으십시오.'),
    READY('준비령입니다. 문제지를 배부합니다. 문형과 쪽수를 확인하십시오.'),
    START(), W10, W5, END(),
  ],
};
// 내신·그 밖의 과목: 실제 방송이 없어서 기본 흐름만
export const DEFAULT_SCRIPT = [
  e('ready', -300, 'ready', '5분 뒤 시험이 시작됩니다. 답안지에 이름과 번호를 적으십시오.', GUESS, ''),
  START(), W10, W5, END(),
];

export const scriptFor = key => SCRIPT[key] || DEFAULT_SCRIPT;
// 'end-600' 같은 값을 본령 기준 초로
export const offsetOf = (ent, total) => typeof ent.off === 'number' ? ent.off : ent.off === 'end' ? total : total - +String(ent.off).slice(4);

// 차임(bell) 길이: 차임이 끝난 뒤에 말하도록
export const CHIME_MS = { ready: 1700, start: 2700, warn: 1700, end: 2700 };

const synth = () => { try { return typeof window !== 'undefined' && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function' ? window.speechSynthesis : null; } catch { return null; } };
export const canSpeak = () => !!synth();

// 안내방송 한 줄 읽기 (차분한 속도). speechSynthesis가 없으면 아무것도 안 하고 false.
export function speak(text, { delay = 0, onstart, onend } = {}) {
  const s = synth(); if (!s || !text) return false;
  const go = () => {
    try {
      const u = new window.SpeechSynthesisUtterance(String(text));
      u.lang = 'ko-KR'; u.rate = .9; u.pitch = 1; u.volume = 1;
      const v = s.getVoices?.().find(x => /^ko/i.test(x.lang)); if (v) u.voice = v;
      let ended = false; const fin = () => { if (!ended) { ended = true; try { onend?.(); } catch {} } };
      u.onstart = () => { try { onstart?.(); } catch {} };
      u.onend = fin; u.onerror = fin;
      s.cancel(); s.speak(u);
      setTimeout(fin, 4000 + String(text).length * 250); // onend가 안 오는 브라우저 대비
    } catch { try { onend?.(); } catch {} }
  };
  try { delay > 0 ? setTimeout(go, delay) : go(); } catch { return false; }
  return true;
}
export function hush() { try { synth()?.cancel(); } catch {} }
