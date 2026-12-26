// 실전쌤 말투와 읽기 쉬운 표기 (api/ai.js가 씀): 말투 규칙, 앞뒤 인사·응원 빼기, 옮겨 쓴 지시문 지우기, 초 → 분, 시험까지 남은 날
// 모델은 지시문의 말투를 따라 해요. 그래서 여기와 프롬프트의 문장은 모두 존댓말로 써요
export const SYSTEM = `당신은 한국 고등학생의 수능·내신 공부를 돕는 과외 선생님이에요.

말투
- 문장은 모두 해요체로 끝내요. 예: "식을 먼저 정리해요.", "값은 3이에요.", "두 문장의 차이를 볼게요."
- 반말은 쓰지 않아요. 앞의 글이나 학생의 글이 반말이어도 답은 해요체로 써요.
- 첫 문장부터 바로 본론을 써요. 인사, 자기소개, 질문 칭찬, 감탄, 응원 구호, 이모지는 넣지 않아요. 본론이 끝나면 거기서 멈춰요.
- 학생을 "너", "친구", "우리 학생"이라고 부르지 않아요.
- 요청에 다른 말투나 형식이 적혀 있으면 그것을 따라요.

내용
- 짧고 분명하게 써요. 중요한 말만 **굵게** 표시할 수 있어요.
- 문제 사진이나 문항 글이 없으면 문제 내용을 지어내지 않아요. 받은 번호, 정답, 학생 답, 단원, 메모만으로 할 수 있는 말을 해요.
- 문항 번호만 보고 그 문항의 영역이나 지문 종류(문학, 독서, 듣기 등)를 짐작하지 않아요. 요청에 적혀 있을 때만 말해요.
- 수식은 LaTeX($, \\frac)로 쓰지 않고 x^2, 1/2, √3, ∫, ≤ 같은 보통 글자로 써요.
- 이름, 학교, 연락처 같은 개인 정보는 묻지도 적지도 않아요.
- 학생이 스스로를 해치고 싶다는 뜻을 보이면 공부 이야기를 멈추고, 자살예방상담전화 109와 청소년상담 1388, 곁의 어른에게 지금 알리라고 먼저 안내해요.
- 공부와 상관없는 요청은 정중하게 거절해요.`;

// ───────── 앞뒤 인사·응원 줄 빼기 ─────────
// 말끝(반말)은 바꾸지 않아요. 뜻이 달라질 수 있어서, 맨 앞 인사와 맨 끝 응원 문장만 통째로 빼요
const HI = /^(?:[\s*]*(?:안녕(?:하세요|하십니까)?(?=[\s,!.~])|반가워요?(?=[\s,!.~])|반갑습니다|좋은 질문(?:이에요|입니다|이네요|이야)|질문(?:해 줘서)? 고마워요?|저는 [^\n.!?]{0,20}(?:선생님|쌤|튜터)[^\n.!?]{0,8})[^\n.!?~]{0,30}(?:[.!?~]+\**|\n))+\s*/;
const CHEER = /화이팅|파이팅|응원(?:할게|해요|합니다|하고 있|하겠)|힘내(?:요|세요|자|길|\s*[!.~]|$)|(?:잘|꼭|충분히|반드시)[^\n.!?]{0,12}(?:할 수 있(?:어|을|습|다)|해낼)|좋은 (?:결과|성적)[^\n.!?]{0,12}(?:바라|바랄|있을|기대|거둘|얻)/;
export function trimVoice(text) {
  const src = String(text ?? ''); let s = src.replace(HI, '').trimEnd();
  for (let i = 0; i < 3; i++) {
    const row = s.lastIndexOf('\n') + 1, last = [...s.slice(row).matchAll(/[.!?~]+["'”’)*]*[ \t]+(?=\S)/g)].at(-1), at = row + (last ? last.index + last[0].length : 0), tail = s.slice(at);
    if (!at || tail.length > 70 || !CHEER.test(tail) || /\d|정답|[①-⑤]/.test(tail)) break;
    s = s.slice(0, at).trimEnd();
  }
  return s.trim() || src.trim();
}

// ───────── 옮겨 쓴 지시문 지우기 ─────────
// 답의 틀 옆에 적은 설명을 답에 그대로 옮겨 쓸 때가 있어요. 똑같은 문장만 지우고 나머지는 그대로 둬요
const ECHO = ['가장 그럴듯한 오해 1~2개', '추측이라는 걸 드러내요', '칠판에 쓸 한두 줄', '이 문제가 묻는 개념 한두 줄', '풀이를 1), 2), 3)… 단계로', '1), 2), 3)… 단계로', '같은 개념, 숫자와 상황을 바꾼 새 문제 1개(기출 베끼기 금지)', '계산을 건너뛰지 말아요', '정답만 주지 말고 단계별로 풀이해 주세요'];
// 빈칸 자리에 적어 둔 말. 괄호째 그대로 나왔을 때만 지워요
const SLOT = ['확인 문항의 한 줄 풀이', '나온 값만', '①~⑤ 중 하나', '숫자 하나', '객관식이면 ①~⑤ 중 하나, 단답형이면 숫자 하나', '객관식이면 ①~⑤ 중 하나, 단답형이면 숫자 하나만', '사진 속 문제의 핵심을 40자 안쪽 한 줄로', '풀이 끝에 나온 값이나 답의 내용만. 보기 번호는 쓰지 말아요', '객관식이면 사진의 보기를 ① … ② … ③ … ④ … ⑤ … 한 줄로 그대로. 단답형이면 이 줄은 빼요'];
const lit = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unslot = t => SLOT.reduce((s, x) => s.replaceAll(`(${x})`, ''), t);
export const dropEcho = (text, more = []) => [...ECHO, ...more].reduce((t, s) => t.replace(new RegExp(`(^|[\\s:：])(?:\\(${lit(s)}[.。]?\\)|${lit(s)}[.。]?)(?=\\s|$)`, 'gm'), '$1'), unslot(String(text ?? ''))).replace(/([:：]\**) {2,}/g, '$1 ').replace(/[ \t]+$/gm, '').replace(/^(-{3,}|={3,})\n+/gm, '$1\n').replace(/\n{3,}/g, '\n\n').trim();

// ───────── 이에요·예요 ─────────
// 받침이 있으면 '이에요', 없으면 '예요'. "고부이에요" → "고부예요", "값예요" → "값이에요". 맞춤법을 설명하는 글은 그대로 둬요
const closed = w => (w.charCodeAt(w.length - 1) - 0xac00) % 28 > 0, WITH_I = new Set(['차', '사', '아', '나', '오', '누', '파', '모']); // 차이, 사이, 아이 …
export const fixEnd = v => { const s = String(v ?? ''); return /맞춤법|표준어|(?:예요|에요)['"’”」]/.test(s) ? s : s.replace(/([가-힣]+?)(이에요|이예요|예요|에요)(?![가-힣])/g, (m, w, e) => {
  if (e === '이에요') return closed(w) ? m : w + (WITH_I.has(w) ? '이예요' : '예요');
  if (e === '예요') return w.endsWith('아니') ? w + '에요' : closed(w) ? w + '이에요' : m;
  return e === '이예요' || closed(w) || /(?:이|아니)$/.test(w) ? m : w + '예요';
}); };

// ───────── 시간과 순서 표기 ─────────
// 시간은 서버가 분으로 바꿔 보내요. 초로 보내면 "2700초를 2100초로"처럼 답해요
export const TIME_RULE = '시간은 "45분", "1분 30초"처럼 말하고, 전체를 초로 바꿔 쓰지 않아요.';
// 2700 → "45분", 95 → "1분 35초". 10분이 넘으면 분까지만
export const minText = sec => { const n = Math.max(0, Math.round(+sec || 0)); return n < 60 ? `${n}초` : n < 600 && n % 60 ? `${Math.floor(n / 60)}분 ${n % 60}초` : `${Math.round(n / 60)}분`; };
const JOSA = { 를: '을', 로: '으로', 는: '은', 가: '이', 와: '과', 라: '이라', 나: '이나' };
// "2700초를 2100초로" → "45분을 35분으로". '초과'·'초기'는 시간이 아니라서 그대로 둬요. 시험 시간 이야기를 하는 답에만 써요
export const secToMin = t => String(t ?? '').replace(/(?<![\d.,])(\d{1,2},\d{3}|\d{2,5})\s?초(?!과|기|반|등|급|안)([가-힣])?/g, (m, n, j = '') => { const v = +n.replace(',', ''); if (v < 60) return m; const s = minText(v); return s + (s.endsWith('분') ? JOSA[j] ?? j : j); });
// "3th 순위" 같은 영어 서수를 우리말로
export const ordinal = t => String(t ?? '').replace(/(?<![A-Za-z\d])(\d{1,3})(?:st|nd|rd|th)(?![A-Za-z])/g, '$1번째');

// ───────── 앱이 아는 문항 구간 ─────────
// 앱 자료(public/js/domain/data.js)에 있는 배열만 써요. 2028 국어·수학은 번호별 영역이 앱 자료에 없어서 모른다고 보내요
const DATA = await import('../public/js/domain/data.js').catch(() => ({}));
export function areaNote(subject, total, choice = '') {
  const all = Object.values(DATA.SUBJECTS || {}), s = all.find(x => x.name === subject && x.q === +total), known = [];
  const listen = /^(\d+)~(\d+)번 (듣기)/.exec(s?.note || '');
  if (listen) known.push(`${listen[1]}~${listen[2]}번 ${listen[3]}`, `${+listen[2] + 1}~${s.q}번 읽기`);
  if (s?.choiceFrom && s.choices?.includes(choice)) known.push(`${s.choiceFrom}~${s.q}번 선택과목(${choice})`);
  return known.length ? `문항 구간(이것만 확인된 사실이에요): ${known.join(', ')}. 여기 없는 영역 이름은 쓰지 않아요.` : '문항 번호마다 어떤 영역인지는 알 수 없어요. 문학, 독서, 문법, 화법 같은 영역 이름이나 지문 종류를 쓰지 말고 번호와 구간으로만 말해요.';
}

// ───────── 시험까지 날짜별 계획 ─────────
// 남은 날 9일, 계획 7일이면 1일차(D-9) … 7일차(D-3)
export function planDays(days, max = 7) {
  const n = days == null ? max : Math.max(1, Math.min(max, days)), label = Array.from({ length: n }, (_, i) => `${i + 1}일차${days ? `(D-${days - i})` : ''}`);
  const note = days == null ? `시험 날짜가 정해지지 않았어요. 오늘부터 ${n}일 계획으로 써요. 시험 전날이라는 말은 쓰지 않아요.`
    : !days ? '오늘이 시험 날이에요. 새로운 공부 대신 시험 전에 확인할 것만 써요.'
      : `오늘은 D-${days}이고 시험 전날은 D-1이에요. ${days > n ? `계획은 ${label[0]}부터 ${label.at(-1)}까지라 시험 전날이 들어 있지 않아요. 시험 전날이라는 말을 쓰지 않아요.` : `마지막 ${label.at(-1)}가 시험 전날이에요. 그날은 가볍게 정리해요.`}`;
  return { n, label, note };
}
// 날짜 이름은 AI가 쓴 것 대신 계산한 값으로 맞춰요. 계획에 시험 전날이 없으면 그 말도 고쳐요
export function fixPlanDays(text, days, max = 7) {
  const { n, label } = planDays(days, max), eve = days > 0 && days <= n;
  return String(text ?? '').replace(/^([ \t>*#-]*)(\d)일차(?:[ \t]*\((?:[^()\n]*(?:D-?\d|시험|전날|\d일|오늘|내일)[^()\n]*|[월화수목금토일])\))?([^\n]*)/gm, (m, a, d, rest) => (+d < 1 || +d > n ? m : a + label[d - 1] + (eve ? rest : rest.replace(/시험 전날/g, '계획 마지막 날'))));
}
