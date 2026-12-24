// 시험장 안내방송 대본 (교시별) + 방송 음성 재생
//
// 출처 (2026-12 다시 확인)
// [S1] 경기도교육청 게시 「2026학년도 대학수학능력시험 수험생 유의사항」(평가원 안내 재게시) 붙임1 시험시간표·매 교시 유의사항
//      https://www.goe.go.kr/resource/goe/na/bbs_2675/2025/10/12bd5d19-8b4c-4630-993a-28565e60c30a.pdf
//      → 예비령 "답안지 배부 및 작성 시 유의사항 설명", 준비령 "문제지 배부", 3교시 본령 "타종 없이 듣기평가 안내방송에 의해 시작",
//        "시험 종료 10분 전에는 답안지에 성명과 수험번호 등을 정확히 기재 및 표기하였는지를 다시 한 번 확인",
//        "종료령이 울리면 필기도구를 놓고 답안지는 오른쪽에, 문제지는 왼쪽에", 4교시 "한국사 영역 문·답지 회수",
//        탐구 "시험 본 과목의 문제지 회수 시간은 2분", 교시별 입실 완료·예비령·준비령·본령·종료령 시각
//      2027학년도 시행세부계획(평가원 공고 제2026-91호, 2026-07-01)의 교시별 시각과 탐구 문제지 회수 2분도 같습니다.
//      https://www.goe.go.kr/resource/goe/na/bbs_2675/2026/07/4a580487-f61a-43df-8675-ab378e391777.pdf
// [S2] 전자신문 2025-11-12 https://www.etnews.com/20251112000349
//      → "매 교시 예비령, 준비령, 본령, 종료령 순으로 타종"
// [S3] 뉴시스 2024-11-13 https://www.newsis.com/view/NISX20241113_0002957896
//      → 감독관 유의사항은 교육부·평가원이 대외비로 관리. 듣기평가 방송 장애 시 처리
// [S4] 내일신문 「평가원 2026학년도 수능 수험생 유의사항 가이드」 https://www.localnaeil.com/News/View/653650/1
//      → 예비령: 답안지 배부, 해당 교시 답안지인지 확인, 유의사항 듣고 성명·수험번호 기재 /
//        준비령: 문형(홀수형/짝수형)·면수·인쇄 상태 확인, 이상 있으면 손 들어 교체 요청 /
//        탐구: 제1선택 문제지 위에 답안지를 올려 두고 본령까지 조용히 대기
//
// 확인 범위
// · status(시각·절차): 그 시각에 그 절차가 있다는 것이 출처로 확인되면 '확인됨', 아니면 '추정'.
// · 문구는 연습용 화면 안내입니다. 2021학년도 실제 녹음과 일대일로 일치하지 않습니다.
// · 기기에 가져온 교육청 녹음은 exam-recordings.js에서, 기본 합성 음성은 CLIPS에서 찾습니다.
//
// off: 본령(시험 시작) 기준 초. 음수는 본령 전, 'end'는 종료령, 'end-600'은 종료 10분 전.
// bell: noise.js bell() 종류. null이면 타종 없이 방송만 (3교시 본령).

const S1 = 'https://www.goe.go.kr/resource/goe/na/bbs_2675/2025/10/12bd5d19-8b4c-4630-993a-28565e60c30a.pdf';
const S2 = 'https://www.etnews.com/20251112000349';
const S4 = 'https://www.localnaeil.com/News/View/653650/1';
const OK = '확인됨', GUESS = '추정';

// wording은 늘 추정 (원고 비공개 [S3])
const e = (id, off, bell, text, status = OK, source = S1) => ({ id, off, bell, text, status, wording: GUESS, source });
// 공통 순서: 예비령 → 준비령(본령 5분 전) → 본령 → 종료 10분 전 → 종료령
const W10 = e('w10', 'end-600', 'warn', '시험 종료 10분 전입니다. 답안지에 성명과 수험번호, 문형을 정확히 기재하고 표기했는지 다시 한 번 확인하십시오.'); // 확인됨 [S1] 원문 문장
const W10_NO_FORM = { ...W10, text: '시험 종료 10분 전입니다. 답안지에 성명과 수험번호를 정확히 기재하고 표기했는지 다시 한 번 확인하십시오.' };
const W5 = e('w5', 'end-300', 'warn', '시험 종료 5분 전입니다.', GUESS, ''); // 추정 · 출처 없음 (S1에 5분 전 안내 없음, 연습용)
const END = (t = '시험이 끝났습니다. 필기구를 내려놓고, 답안지는 오른쪽에, 문제지는 왼쪽에 놓은 뒤 감독관의 지시에 따르십시오.') => e('end', 'end', 'end', t, OK, S1); // 확인됨 [S1][S2] 원문 문장
const PRE = (off, t = '예비령입니다. 답안지를 배부합니다. 해당 교시의 답안지인지 확인하고, 답안지 작성 시 유의사항을 들은 뒤 컴퓨터용 사인펜으로 성명과 수험번호를 기재하십시오.') => e('pre', off, 'ready', t, OK, S1); // 확인됨 [S1][S4]
const READY = (t = '준비령입니다. 문제지를 배부합니다. 안내에 따라 문제지의 문형과 면수, 인쇄 상태를 꼼꼼히 확인하십시오. 이상이 있으면 손을 들어 감독관에게 알리십시오. 본령이 울릴 때까지 문제지를 넘기지 마십시오.') => e('ready', -300, 'ready', t, OK, S1); // 확인됨 [S1][S4]
const START = (t = '본령입니다. 시험을 시작하십시오. 지금부터 문제지를 넘겨 풀어도 됩니다.') => e('start', 0, 'start', t, OK, S2); // 확인됨 [S1][S2]

// 2021학년도 경남교육청 녹음의 입실 순서를 참고한 연습입니다. 시각은 2028학년도 본령에 맞춥니다.
const PROCTOR = period => e('in', -900, null, `감독관 입실 시간입니다. 감독관께서는 ${period}교시 시험에 필요한 물품을 지참하고 입실해 주십시오.`,
  GUESS, 'https://jinhak.gne.go.kr/board.do?act=read&bbsid=notice&bbsidx=414&page=1');

export const SCRIPT = {
  // 1교시 국어: 08:10 입실 완료·감독관 입실, 08:25 예비령, 08:35 준비령, 08:40 본령, 10:00 종료령 [S1]
  kor: [
    e('in', -1800, null, '수험생은 시험실 입실을 완료해 주십시오. 곧 감독관이 입실합니다. 휴대전화와 스마트기기 등 반입 금지 물품은 지금 감독관에게 제출하십시오.'), // 확인됨 [S1] 08:10 입실 완료
    PRE(-900),     // 확인됨 [S1] 08:25
    READY(),       // 확인됨 [S1][S4] 08:35
    START(),       // 확인됨 [S1] 08:40
    W10, W5,       // 확인됨 [S1] / 추정
    END(),         // 확인됨 [S1] 10:00
  ],
  // 2교시 수학: 10:20 예비령, 10:25 준비령, 10:30 본령, 12:10 종료령 [S1]
  math: [PROCTOR(2), PRE(-600), READY(), START(), W10, W5, END()],
  // 3교시 영어: 13:00 예비령, 13:05 준비령, 13:07~13:10 듣기 안내방송, 13:10 타종 없이 듣기평가 방송으로 시작, 14:20 종료령 [S1]
  eng: [
    PROCTOR(3), PRE(-600),     // 확인됨 [S1] 13:00
    READY(),       // 확인됨 [S1][S4] 13:05
    e('lis', -180, null, '지금부터 영어 영역 듣기 평가 안내방송을 시작합니다. 방송 소리가 잘 들리지 않는 수험생은 손을 들어 감독관에게 알리십시오.'), // 확인됨 [S1] 13:07
    e('start', 0, null, '지금부터 영어 영역 듣기 평가를 시작합니다. 1번부터 17번까지는 듣고 답하는 문제입니다. 방송을 잘 듣고 답을 고르십시오.'), // 확인됨 [S1] 13:10 타종 없음
    W10, W5, END(),
  ],
  // 4교시 한국사: 14:40 입실 완료, 14:45 준비령, 14:50 본령, 15:20 종료령 → 한국사 문·답지 회수 [S1]
  hist: [
    PROCTOR(4), PRE(-600, '예비령입니다. 4교시 수험생은 모두 시험실 입실을 완료하십시오. 답안지를 배부합니다. 성명과 수험번호를 기재하십시오.'), // 확인됨 [S1] 14:40
    READY('준비령입니다. 한국사 영역 문제지를 배부합니다. 문형과 면수, 인쇄 상태를 확인하십시오.'), // 확인됨 [S1][S4] 14:45
    START(), W10, W5,
    END('한국사 영역 시험이 끝났습니다. 필기구를 내려놓으십시오. 한국사 영역 문제지와 답안지를 회수합니다.'), // 확인됨 [S1] 15:20 문·답지 회수
  ],
  // 4교시 탐구 제1선택: 15:25 예비령, 15:30 준비령, 15:35 본령, 16:05 종료 → 문제지 회수 2분 [S1]
  tam1: [
    PRE(-600, '예비령입니다. 탐구 영역 답안지를 배부합니다. 해당 교시의 답안지인지 확인하고, 성명과 수험번호를 기재하십시오.'), // 확인됨 [S1][S4] 15:25
    READY('준비령입니다. 탐구 영역 문제지를 배부합니다. 제1선택 과목 문제지 위에 답안지를 올려 두고, 나머지 문제지는 개인 문제지 보관용 봉투에 넣으십시오. 본령이 울릴 때까지 조용히 기다리십시오.'), // 확인됨 [S1][S4] 15:30
    START('본령입니다. 제1선택 과목 시험을 시작하십시오.'), // 확인됨 [S1] 15:35
    W10_NO_FORM, W5,
    END('제1선택 과목 시험이 끝났습니다. 필기구를 내려놓으십시오. 제1선택 과목 문제지를 회수합니다. 회수 시간은 2분입니다.'), // 확인됨 [S1] 16:05 회수 2분
  ],
  // 4교시 탐구 제2선택: 회수 2분 뒤 16:07 시작, 16:37 종료령 [S1]
  tam2: [
    // -60(16:06): 16:05 제1선택 종료 방송(회수 2분)과 겹치지 않게 회수 1분 뒤에. -120이면 종료 방송을 끊어 버려요.
    e('ready', -60, 'ready', '제2선택 과목 문제지를 봉투에서 꺼내 책상 위에 올려놓으십시오. 지금부터 제1선택 과목의 답안은 고칠 수 없습니다.', GUESS), // 추정 [S1] (회수 2분은 확인, 이때 타종·방송 여부와 시각은 미확인)
    e('start', 0, 'start', '제2선택 과목 시험을 시작하십시오.', GUESS), // 추정 [S1] (16:07 시작은 확인, 타종 여부 미확인)
    W10_NO_FORM, W5, END(),
  ],
  // 5교시 제2외국어/한문: 16:55 예비령, 17:00 준비령, 17:05 본령, 17:45 종료령 [S1]
  lang2: [PROCTOR(5), PRE(-600), READY('준비령입니다. 제2외국어/한문 영역의 응시 과목, 면수와 인쇄 상태를 확인하십시오. 본령이 울릴 때까지 대기하십시오.'), START(), W10_NO_FORM, W5, END()],
};
// 내신·그 밖의 과목: 실제 방송이 없어서 기본 흐름만
export const DEFAULT_SCRIPT = [
  e('ready', -300, 'ready', '5분 뒤 시험이 시작됩니다. 답안지에 이름과 번호를 적으십시오.', GUESS, ''), // 추정 · 출처 없음
  START(), W10_NO_FORM, W5, END(),
];

// 2028 통합사회·통합과학은 서로 다른 답안지를 쓰고 사이에 회수·배부 15분을 둡니다.
// 예비·준비 안내는 연습용이며 실제 시험일의 방송 대본은 아닙니다.
function integrated(name, next) {
  const source = 'https://jinhak.jje.go.kr/board.do?act=read&bbsid=030500&bbsidx=3041';
  // 2028 시행일의 공식 방송 대본은 아직 없으므로 기기 음성으로 넘어가더라도 연습용 영역명을 사용합니다.
  const message = (cue, text = cue.text) => ({ ...cue, text, integrated: true, audioText: text, status: GUESS, source });
  return [
    message(PRE(-600), `${name} 예비령입니다. 배부된 답안지의 영역을 확인하고 성명과 수험번호를 기재하십시오.`),
    message(READY(), `${name} 준비령입니다. 문제지의 과목과 인쇄 상태를 확인하고 본령까지 대기하십시오.`),
    message(START(), `${name} 본령입니다. 시험을 시작하십시오.`),
    message(W10_NO_FORM), message(W5),
    message(END(), `${name} 시험이 끝났습니다. 필기구를 내려놓으십시오.${next ? ' 통합사회 문·답지 회수와 통합과학 문·답지 배부 시간은 15분입니다.' : ''}`),
  ];
}
const integratedScripts = { tam1: integrated('통합사회', true), tam2: integrated('통합과학', false) };
export const scriptFor = (key, sys = 'y28') => (sys !== 'y27' && integratedScripts[key]) || SCRIPT[key] || DEFAULT_SCRIPT;
export function prepSeconds(key, cfg) {
  const script = scriptFor(key, cfg.sys);
  const first = script.find(x => x.id === 'pre') || script.find(x => x.id === 'ready');
  if (cfg.prep === 'in') return -(script.find(x => x.id === 'in') || first).off;
  // 구 체제 탐구 두 번째 시험은 회수 시간이 2분뿐입니다.
  return Math.min(-first.off, cfg.prep === 'pre' ? -first.off : Math.max(0, +cfg.prep || 0));
}
// 'end-600' 같은 값을 본령 기준 초로
export const offsetOf = (ent, total) => typeof ent.off === 'number' ? ent.off : ent.off === 'end' ? total : total - +String(ent.off).slice(4);

// ───────── 방송 음성 파일 ─────────
// 문구 → 파일 이름. 여러 교시가 같이 쓰는 문구는 common-<id>, 나머지는 <교시>-<id> (naesin = 기본 대본).
// 파일 만들기: 이 목록을 그대로 읽어 합성해요 (sounds/broadcast/CREDITS.md).
export const CLIPS = (() => {
  const all = [...Object.entries(SCRIPT), ['naesin', DEFAULT_SCRIPT]], n = new Map(), m = new Map();
  for (const [, l] of all) for (const x of l) n.set(x.text, (n.get(x.text) || 0) + 1);
  for (const [k, l] of all) for (const x of l) {
    if (x.id === 'in' && k !== 'kor') continue; // 새 입실 안내는 연습 방송에만 있습니다.
    if (!m.has(x.text)) m.set(x.text, `${n.get(x.text) > 1 ? 'common' : k}-${x.id}`);
  }
  return m;
})();
let DIR = 'sounds/broadcast/';
try { DIR = new URL('../../sounds/broadcast/', import.meta.url).href; } catch {}
export const clipUrl = text => (CLIPS.has(String(text)) ? `${DIR}${CLIPS.get(String(text))}.mp3` : null);

const synth = () => { try { return typeof window !== 'undefined' && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function' ? window.speechSynthesis : null; } catch { return null; } };
const hasAudio = () => { try { return typeof window !== 'undefined' && typeof window.Audio === 'function'; } catch { return false; } };
export const canSpeak = () => !!synth() || hasAudio();

// 휴대폰(특히 iOS)은 손을 대기 전에는 소리를 못 내요. 첫 터치·클릭 때 재생기 하나를 미리 열어 두고 계속 같은 것을 써요.
let player = null, seq = 0, bad = new Map(), last = null;
function getPlayer() {
  if (!player && hasAudio()) { try { player = new window.Audio(); player.preload = 'auto'; } catch { player = null; } }
  return player;
}
function silentWav() { // 0.05초 무음 (재생기 열기용)
  const n = 400, b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
// 손가락 터치의 pointerdown은 소리 권한을 주지 않습니다. 열기에 실패하면 다음 터치(touchend)에서 다시 시도합니다.
// 계속 실패하는 기기에서 시험 내내 모든 입력을 붙잡지 않도록 다섯 번까지만 시도합니다.
if (typeof document !== 'undefined' && hasAudio()) {
  const ev = ['pointerdown', 'touchend', 'keydown'];
  let u = '', tries = 0;
  const free = () => { if (u) { URL.revokeObjectURL(u); u = ''; } };
  const done = () => { ev.forEach(t => document.removeEventListener(t, unlock, true)); free(); };
  const unlock = () => {
    const p = getPlayer(); if (!p || (p.src && p.src !== u)) return done(); // 방송이 이미 재생기를 썼습니다.
    if (++tries > 5) { p.muted = false; return done(); }
    try {
      if (!u) { p.muted = true; u = silentWav(); p.src = u; }
      const mine = u, r = p.play();
      const opened = () => { if (p.src === mine) { p.pause(); p.muted = false; } done(); };
      if (r?.then) r.then(opened, () => {}); else opened();
    } catch { p.muted = false; done(); }
  };
  ev.forEach(t => document.addEventListener(t, unlock, { capture: true, passive: true }));
}

// 브라우저 음성 읽기 (파일이 없을 때 대신)
// onend는 한 번만, 그리고 hush() 때 바로 불러요(녹음 파일 쪽과 같게). Safari는 cancel() 뒤 onend를 안 줄 때가 있어서,
// 그대로 두면 아래 안전 타이머가 수십 초 뒤에 옛 방송의 onend를 불러 다음 방송 중에 시험장 소리가 다시 커져요.
function speakTTS(text, { delay = 0, volume = 1, onstart, onend } = {}, my = seq) {
  const s = synth(); if (!s || !text) { try { onend?.(false); } catch {} return false; }
  let ended = false, started = false, guard, wait;
  const fin = (ok = true) => {
    if (ended) return;
    ended = true; clearTimeout(guard); clearTimeout(wait);
    if (last === fin) last = null;
    try { onend?.(ok); } catch {}
  };
  const expired = () => {
    if (my !== seq || ended) return;
    fin(false);
    try { s.cancel(); } catch {}
  };
  if (my === seq) last = fin;
  const go = () => {
    if (my !== seq || ended) return;
    try {
      const u = new window.SpeechSynthesisUtterance(String(text));
      u.lang = 'ko-KR'; u.rate = .9; u.pitch = 1; u.volume = volume;
      const v = s.getVoices?.().find(x => /^ko/i.test(x.lang)); if (v) u.voice = v;
      u.onstart = () => {
        if (my !== seq || ended || started) return;
        started = true; clearTimeout(wait);
        try { onstart?.(); } catch {}
      };
      u.onend = () => fin(); u.onerror = () => fin(my !== seq);
      // 일부 기기는 음성 엔진이 없을 때 시작과 오류 이벤트가 모두 오지 않습니다.
      wait = setTimeout(() => { if (!started && !s.speaking) expired(); }, 3000);
      guard = setTimeout(expired, 4000 + String(text).length * 250);
      s.cancel(); s.speak(u);
    } catch { fin(false); }
  };
  try { delay > 0 ? setTimeout(go, delay) : go(); } catch { fin(false); return false; }
  return true;
}

export function setSpeechVolume(level) {
  if (player) { try { player.volume = level; } catch {} }
}

// 파일을 읽지 못하면 기기 음성으로 안내합니다. 재생 실패에만 onend(false)를 호출합니다.
// 사용자가 정지했을 때는 뒤늦게 알림음이 울리지 않도록 정상 종료로 처리합니다.
export function speak(text, { delay = 0, volume = 1, preferred, onstart, onend } = {}) {
  if (!text) { onend?.(false); return false; }
  hush();
  const my = seq, url = preferred || clipUrl(text), p = url && getPlayer();
  if (!p || (bad.get(url) || 0) > Date.now()) return speakTTS(text, { delay, volume, onstart, onend }, my);
  const t0 = Date.now();
  let started = false, ended = false, guard = 0, wait = 0;
  const off = () => { clearTimeout(guard); clearTimeout(wait); p.onplaying = p.onended = p.onerror = p.onloadedmetadata = null; };
  const fin = (ok = true) => {
    if (ended) return;
    ended = true; off(); try { p.pause(); } catch {}
    if (last === fin) last = null;
    try { onend?.(ok); } catch {}
  };
  const fallback = broken => {
    if (my !== seq || started || ended) return;
    off(); ended = true; if (last === fin) last = null;
    if (broken) bad.set(url, Date.now() + 5 * 60000); // 5분 동안은 바로 음성으로
    try { p.pause(); } catch {}
    speakTTS(text, { volume, delay: Math.max(0, delay - (Date.now() - t0)), onstart, onend }, my);
  };
  last = fin;
  try {
    p.onplaying = () => { if (my !== seq || started) return; started = true; clearTimeout(wait); try { onstart?.(); } catch {} };
    p.onended = () => { if (my === seq) fin(); };
    p.onerror = () => started ? fin(false) : fallback(true);
    p.onloadedmetadata = () => { if (Number.isFinite(p.duration)) { clearTimeout(guard); guard = setTimeout(() => fin(false), delay + p.duration * 1000 + 3000); } };
    p.muted = false; p.volume = volume; p.src = url; p.load?.(); // 차임이 울리는 동안 미리 받아 둬요
  } catch { fallback(true); return true; }
  guard = setTimeout(() => fin(false), delay + 60000);
  const go = () => {
    if (my !== seq || ended) return;
    wait = setTimeout(() => fallback(false), 3000); // 3초 안에 소리가 안 나면 음성으로
    try { const r = p.play(); r?.catch?.(() => fallback(false)); } catch { fallback(false); }
  };
  try { delay > 0 ? setTimeout(go, delay) : go(); } catch { fallback(false); }
  return true;
}
export function hush() {
  seq++;
  try { synth()?.cancel(); } catch {}
  if (player) { try { player.pause(); } catch {} }
  const f = last; last = null; if (f) f();
}
