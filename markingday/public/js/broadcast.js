// 시험장 안내방송 대본 (교시별) + 음성 재생
//
// 출처 메모
// [S3] 한국교육과정평가원 「2027학년도 대학수학능력시험 실시요강」 21~24쪽 '시험시간표 및 시험 진행', '4교시 시험 진행', 수험생 유의사항
//      https://csatcdn.kice.re.kr/resources/pdf/guideline.pdf (2026-12-13 확인)
//      → 교시별 감독관 입실·예비령·준비령·본령·종료령 시각과 그때 하는 일(답안지·문제지 배부, 문형·페이지수 확인,
//        필적확인문구 기재), 3교시 13:07~13:10 음질 테스트·듣기평가 안내 방송과 "타종 없이 듣기평가 안내방송에 의해 시작",
//        4교시 한국사 종료 후 답안지·문제지 회수, 탐구 제1선택 16:05 종료령 → 2분 회수 → 16:07 제2선택 본령,
//        "매 교시 종료령 이후의 답안 작성은 부정행위"
// [S1] 경기도교육청 「2026학년도 대학수학능력시험 수험생 유의사항」 붙임1 시험시간표
//      https://www.goe.go.kr/resource/goe/na/bbs_2675/2025/10/12bd5d19-8b4c-4630-993a-28565e60c30a.pdf
//      → 같은 시각표(2026학년도), 종료 10분 전 확인 사항
// [S2] 전자신문 2025-11-12 대성학원 수능 유의사항 https://www.etnews.com/20251112000349
//      → "매 교시 예비령, 준비령, 본령, 종료령 순으로 타종", 종료령이 울리면 즉시 필기구를 내려놓을 것
//
// 공식 방송 원고(대본)는 2026-12-13에 평가원·교육청 자료를 다시 찾아봤지만 공개본을 찾지 못했어요.
// (평가원 실시요강에도 '진행요령'만 있고 방송 문구는 없어요. 커뮤니티에 도는 비공식 원고는 쓰지 않았어요.)
// 그래서 줄마다 두 가지를 따로 표시해요.
//   status: 시각과 절차가 출처로 확인됐는지 ('확인됨' | '추정'), source: 그 출처
//   wording: 방송 문구가 원문인지. 원문을 못 찾았으니 모두 '추정' (출처의 진행요령을 바탕으로 쓴 문구)
// 실제 수능 방송 녹음은 쓰지 않아요(저작권). 음성 파일은 sounds/broadcast/ 참고.
//
// off: 본령(시험 시작) 기준 초. 음수는 본령 전, 'end'는 종료령, 'end-600'은 종료 10분 전.
// bell: noise.js bell() 종류. null이면 타종 없이 방송만 (3교시 본령).

const S1 = 'https://www.goe.go.kr/resource/goe/na/bbs_2675/2025/10/12bd5d19-8b4c-4630-993a-28565e60c30a.pdf';
const S2 = 'https://www.etnews.com/20251112000349';
const S3 = 'https://csatcdn.kice.re.kr/resources/pdf/guideline.pdf';
const OK = '확인됨', GUESS = '추정';

const e = (id, off, bell, text, status = OK, source = S3) => ({ id, off, bell, text, status, source, wording: GUESS });
// 공통 순서: 예비령 → 준비령(5분 전) → 본령 → 종료 10분 전 → 종료령
const W10 = e('w10', 'end-600', 'warn', '시험 종료 10분 전입니다. 답안지에 성명과 수험번호, 문형을 정확히 기재하고 표기했는지 다시 한 번 확인하십시오.', OK, S1);
const W5 = e('w5', 'end-300', 'warn', '시험 종료 5분 전입니다.', GUESS, ''); // S1·S3에 5분 전 안내는 없어요 · 연습용으로 남겨 둠
const END = (t = '시험이 끝났습니다. 필기구를 내려놓고 감독관의 지시에 따르십시오. 종료령 이후에는 답안을 작성하거나 고칠 수 없습니다.') => e('end', 'end', 'end', t, OK, `${S3} ${S2}`);
const PRE = (off, t) => e('pre', off, 'ready', t);
const READY = t => e('ready', -300, 'ready', t);
const START = (t = '시험을 시작하세요. 지금부터 문제지를 넘겨 풀어도 됩니다.') => e('start', 0, 'start', t);

export const SCRIPT = {
  // 1교시 국어: 08:10 입실 완료·감독관 입실(유의사항 설명, 답안지 배부), 08:25 예비령(성명·수험번호 기재),
  //           08:35 준비령(문제지 배부, 문형·페이지수 확인, 필적확인문구), 08:40 본령, 10:00 종료령 [S3·S1]
  kor: [
    e('in', -1800, null, '수험생은 시험실 입실을 완료해 주십시오. 감독관이 입실합니다. 휴대전화 등 반입 금지 물품은 지금 제출하십시오.'),
    PRE(-900, '예비령입니다. 답안지에 성명과 수험번호를 기재하고 표기하십시오.'),
    READY('준비령입니다. 문제지를 배부합니다. 문형과 페이지 수를 확인하고, 답안지에 문형을 표기한 뒤 필적 확인란을 작성하십시오. 본령 전까지 문제지를 넘기지 마십시오.'),
    START(), W10, W5, END(),
  ],
  // 2교시 수학: 10:20 예비령, 10:25 준비령(문제지 문형 확인 및 표기), 10:30 본령, 12:10 종료령 [S3·S1]
  math: [
    PRE(-600, '예비령입니다. 수험생은 자리에 앉아 답안지를 받으십시오.'),
    READY('준비령입니다. 문제지를 배부합니다. 문형과 페이지 수를 확인하고 답안지에 문형을 표기하십시오. 본령 전까지 문제지를 넘기지 마십시오.'),
    START(), W10, W5, END(),
  ],
  // 3교시 영어: 13:00 예비령(본인 여부·시계 확인), 13:05 준비령, 13:07~13:10 음질 테스트·듣기평가 안내 방송,
  //           13:10 타종 없이 듣기평가 안내방송으로 시작, 14:20 종료령 [S3·S1]
  // 실제 듣기 방송은 평가원이 만든 CD예요. 여기 문구는 그 방송이 아니라 연습용 안내예요.
  eng: [
    PRE(-600, '예비령입니다. 감독관이 본인 확인과 시계 점검을 합니다.'),
    READY('준비령입니다. 문제지를 배부합니다. 문형과 페이지 수를 확인하고 필적 확인란을 작성하십시오.'),
    e('lis', -180, null, '지금부터 듣기 평가 안내방송을 시작합니다. 소리가 잘 들리는지 확인하십시오.'),
    e('start', 0, null, '지금부터 영어 듣기 평가를 시작합니다. 시험을 시작하세요. 1번부터 17번까지는 듣고 답하는 문제입니다.'),
    W10, W5, END(),
  ],
  // 4교시 한국사: 14:40 예비령(감독관 입실 완료, 한국사 답안지 배부), 14:45 준비령(문제지 배부, 문형 표기, 필적확인문구),
  //             14:50 본령, 15:20 종료령 → 한국사 답안지·문제지 회수, 탐구 미선택자 대기실 이동 [S3]
  hist: [
    PRE(-600, '예비령입니다. 4교시 한국사 영역 답안지를 배부합니다. 성명과 수험번호를 기재하십시오.'),
    READY('준비령입니다. 한국사 문제지를 배부합니다. 답안지에 문형을 표기하고 필적 확인란을 작성하십시오.'),
    START(), W10, W5,
    END('한국사 시험이 끝났습니다. 필기구를 내려놓으십시오. 한국사 답안지와 문제지를 회수합니다. 탐구 영역을 선택하지 않은 수험생은 대기실로 이동하십시오.'),
  ],
  // 4교시 탐구 제1선택: 15:25 예비령(답안지·전 과목 문제지·개인 문제지 보관용 봉투 배부, 필적확인문구),
  //                  15:30 준비령(제1선택 문제지 준비, 답안지를 문제지 위에), 15:35 본령, 16:05 종료령 → 문제지 회수 2분 [S3]
  tam1: [
    PRE(-600, '예비령입니다. 탐구 영역 답안지와 문제지, 개인 문제지 보관용 봉투를 배부합니다. 답안지에 필적 확인 문구를 기재하십시오.'),
    READY('준비령입니다. 제1선택 과목 문제지만 책상 위에 두고, 문제가 보이지 않게 답안지를 문제지 위에 올려놓으십시오. 나머지 문제지는 보관용 봉투에 넣어 바닥에 내려놓으십시오.'),
    START('제1선택 과목 시험을 시작하세요.'), W10, W5,
    END('제1선택 과목 시험이 끝났습니다. 필기구를 내려놓으십시오. 제1선택 과목 문제지를 회수합니다.'),
  ],
  // 4교시 탐구 제2선택: 16:05 제1선택 종료령 → 제1선택 문제지 회수·제2선택 문제지 준비(2분) → 16:07 본령, 16:37 종료령 [S3]
  tam2: [
    e('ready', -120, 'ready', '제1선택 과목 문제지를 회수합니다. 제2선택 과목 문제지를 꺼내 확인하고, 답안지를 문제지 위에 올려놓으십시오. 제2선택 과목 시간에는 제1선택 과목 답안을 작성하거나 고칠 수 없습니다.'),
    e('start', 0, 'start', '제2선택 과목 시험을 시작하세요.'),
    W10, W5, END(),
  ],
  // 5교시 제2외국어/한문: 16:55 예비령, 17:00 준비령(문제지 배부, 필적확인문구), 17:05 본령, 17:45 종료령 [S3·S1]
  lang2: [
    PRE(-600, '예비령입니다. 5교시 수험생은 자리에 앉아 답안지를 받으십시오.'),
    READY('준비령입니다. 문제지를 배부합니다. 문형과 페이지 수를 확인하고 필적 확인란을 작성하십시오.'),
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

// ── 음성 파일 ─────────────────────────────────────────────────────────────
// sounds/broadcast/<문구 해시>.mp3 를 먼저 틀고, 파일이 없거나(목록에 없음·404) 오프라인이거나
// 재생이 막히면 브라우저 음성 합성(ko-KR)으로 읽어요. 문구를 고치면 해시가 바뀌어서 옛 파일은 저절로 안 쓰여요.
// 어느 파일이 있는지는 sounds/broadcast/manifest.json { "files": ["<해시>", ...] } 로 알려 줘요.
// 문구별 해시와 파일 이름은 voiceLines()로 뽑을 수 있어요 (sounds/broadcast/CREDITS.md 참고).
export const voiceId = text => { // FNV-1a 32비트 → 8자리 16진수
  let h = 0x811c9dc5;
  for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
};
export const voiceLines = () => {
  const seen = new Map();
  for (const [key, list] of [...Object.entries(SCRIPT), ['naesin', DEFAULT_SCRIPT]]) for (const x of list) {
    const id = voiceId(x.text); if (!seen.has(id)) seen.set(id, { id, file: `${id}.mp3`, first: `${key}.${x.id}`, text: x.text });
  }
  return [...seen.values()];
};
const DIR = (() => { try { return new URL('../sounds/broadcast/', import.meta.url).href; } catch { return 'sounds/broadcast/'; } })();
let have = null, haveP = null; // 파일이 있는 해시 Set
export function loadVoices() {
  if (haveP) return haveP;
  haveP = (typeof fetch === 'function' && typeof Audio === 'function'
    ? fetch(DIR + 'manifest.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null)
    : Promise.resolve(null))
    .then(j => (have = new Set(Array.isArray(j?.files) ? j.files : [])));
  return haveP;
}
try { if (typeof window !== 'undefined') loadVoices(); } catch {}
export const hasVoiceFile = text => !!have?.has(voiceId(text));
let cur = null, curFin = null; // 지금 재생 중인 Audio와 그 끝 처리

function speakTTS(text, onstart, fin) {
  const s = synth(); if (!s) { fin(); return false; }
  try {
    const u = new window.SpeechSynthesisUtterance(String(text));
    u.lang = 'ko-KR'; u.rate = .9; u.pitch = 1; u.volume = 1;
    const v = s.getVoices?.().find(x => /^ko/i.test(x.lang)); if (v) u.voice = v;
    u.onstart = onstart; u.onend = fin; u.onerror = fin;
    s.cancel(); s.speak(u);
    setTimeout(fin, 4000 + String(text).length * 250); // onend가 안 오는 브라우저 대비
    return true;
  } catch { fin(); return false; }
}
function speakFile(text, onstart, fin) {
  let a, started = false, gaveUp = false;
  const fallback = () => { if (started || gaveUp) return; gaveUp = true; if (cur === a) cur = null; try { a.pause(); } catch {} speakTTS(text, onstart, fin); };
  try {
    a = new Audio(DIR + voiceId(text) + '.mp3'); a.preload = 'auto'; a.volume = 1;
    a.onplaying = () => { if (gaveUp) return; started = true; onstart(); };
    a.onended = fin; curFin = fin;
    a.onerror = () => (started ? fin() : fallback());
    cur = a;
    const p = a.play(); if (p?.catch) p.catch(fallback); // 자동 재생 차단 등
    setTimeout(() => { if (!started) fallback(); }, 2500); // 오프라인에서 응답이 늦을 때
    setTimeout(() => { if (started) fin(); }, 60000); // ended가 안 오는 브라우저 대비
  } catch { fallback(); }
}

// 안내방송 한 줄 재생 (차분한 속도). 음성 파일 → 없으면 음성 합성. 둘 다 못 하면 false.
export function speak(text, { delay = 0, onstart, onend } = {}) {
  if (!text) return false;
  const file = typeof Audio === 'function' && hasVoiceFile(text);
  if (!file && !synth()) return false;
  const go = () => {
    let ended = false;
    const fin = () => { if (!ended) { ended = true; try { onend?.(); } catch {} } };
    const st = () => { try { onstart?.(); } catch {} };
    hush();
    try { file ? speakFile(text, st, fin) : speakTTS(text, st, fin); } catch { fin(); }
  };
  try { delay > 0 ? setTimeout(go, delay) : go(); } catch { return false; }
  return true;
}
export const canSpeak = () => !!synth() || !!have?.size;
export function hush() {
  try { synth()?.cancel(); } catch {}
  const f = curFin; curFin = null;
  try { if (cur) { cur.onended = cur.onerror = cur.onplaying = null; cur.pause(); } } catch {}
  cur = null;
  try { f?.(); } catch {} // 끊긴 방송도 끝난 것으로 (소음 다시 켜기)
}
