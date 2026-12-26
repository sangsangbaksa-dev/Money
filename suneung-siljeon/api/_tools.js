// 실전쌤 학습 도구: 개념 퀴즈·영단어·시간 배분·시험 불안·서술형 첨삭·요약 노트 (api/ai.js가 씀)
import { clip, j, line } from './_kinds.js';
import { QUIZ_EMPTY, quizJob } from './_quiz.js';
import { TIME_RULE, areaNote, minText } from './_voice.js';
import { inPassage, isPassage } from './_words.js';

const SAFE = `실제 기출 문제나 교재 문장을 그대로 베끼지 마세요. 확실하지 않은 사실은 지어내지 말고 모른다고 하세요.`;
export const CRISIS_RE = /자살|자해|죽고\s*싶|죽어\s*버리|죽을\s*래|죽을까|살기\s*싫|살고\s*싶지\s*않|사라지고\s*싶|없어지고\s*싶|목숨|극단적|손목|뛰어내리|유서|목을\s*매/;
export const CRISIS_NOTE = '**지금 많이 힘들다면 혼자 견디지 말아 주세요.** 자살예방상담전화 **109**나 청소년상담 **1388**에 전화하면 상담 선생님과 바로 이야기할 수 있어요. 위급하면 **112**나 **119**에 연락하고, 곁에 있는 어른에게도 꼭 알려 주세요.';
const S = (type, extra = {}) => ({ type, ...extra });
const AI_SCHEMA = {
  vocab: S('OBJECT', { properties: { words: S('ARRAY', { items: S('OBJECT', { properties: { word: S('STRING'), meaning: S('STRING'), example: S('STRING'), exampleKo: S('STRING'), again: S('STRING') }, required: ['word', 'meaning', 'example', 'exampleKo', 'again'] }) }) }, required: ['words'] }),
  essay: S('OBJECT', { properties: { criteria: S('ARRAY', { items: S('OBJECT', { properties: { name: S('STRING'), level: S('STRING', { enum: ['좋음', '보통', '부족'] }), comment: S('STRING') }, required: ['name', 'level', 'comment'] }) }), good: S('ARRAY', { items: S('STRING') }), fix: S('ARRAY', { items: S('STRING') }), rewrite: S('STRING') }, required: ['criteria', 'good', 'fix', 'rewrite'] }),
  summary: S('OBJECT', { properties: { title: S('STRING'), points: S('ARRAY', { items: S('STRING') }), traps: S('ARRAY', { items: S('STRING') }) }, required: ['title', 'points', 'traps'] }),
};
const strs = (a, max, n) => (Array.isArray(a) ? a : []).map(x => line(x, n)).filter(Boolean).slice(0, max);
// 단어 뜻은 두 번 쓰게 해서 견줘요. 한쪽에만 글자가 빠져 있으면("마 내키지 않는") 빠지지 않은 쪽을 써요
export function fuller(a, b) {
  const x = a.replace(/\s/g, ''), y = b.replace(/\s/g, ''), d = y.length - x.length; let i = 0;
  if (d < 1 || d > 2) return a; // 뜻을 새로 덧붙인 것은 오타가 아니에요
  for (const c of y) if (c === x[i]) i++;
  return i === x.length && !/[않안못불비무]/.test(y) === !/[않안못불비무]/.test(x) ? b : a;
}
// AI가 준 JSON을 그대로 믿지 않고 모양을 다시 확인해요. 문제가 있으면 { error } 를 돌려줘요
export function cleanAI(kind, o, p = {}) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { error: 'AI 답변 형식이 올바르지 않습니다. 다시 눌러 주세요' };
  if (kind === 'vocab') {
    // 지문을 붙여 넣었으면 그 지문에 나온 단어만 남겨요(파생어를 더해 오는 일이 있어요)
    const seen = new Set(), words = [], from = isPassage(p.text) ? clip(p.text, 2000) : '';
    for (const x of Array.isArray(o.words) ? o.words : []) {
      const word = line(x?.word, 40), key = word.toLowerCase();
      if (!/^[A-Za-z][A-Za-z' -]*[A-Za-z]$/.test(word) || seen.has(key) || (from && !inPassage(word, from))) continue;
      const w = { word, meaning: fuller(line(x?.meaning, 80), line(x?.again, 80)), example: line(x?.example, 200), exampleKo: line(x?.exampleKo, 200) };
      if (!w.meaning || !w.example) continue;
      seen.add(key); words.push(w);
      if (words.length >= 10) break;
    }
    if (words.length < 3) return { error: 'AI가 단어를 고르지 못했습니다. 지문을 조금 더 붙여 주세요' };
    return { out: { words } };
  }
  if (kind === 'essay') {
    const LV = ['좋음', '보통', '부족'];
    const criteria = (Array.isArray(o.criteria) ? o.criteria : []).map(x => ({ name: line(x?.name, 30), level: LV.includes(x?.level) ? x.level : '보통', comment: line(x?.comment, 240) })).filter(x => x.name && x.comment).slice(0, 5);
    const good = strs(o.good, 3, 200), fix = strs(o.fix, 4, 240), rewrite = clip(o.rewrite, 800).trim();
    if (!criteria.length || (!good.length && !fix.length)) return { error: 'AI가 첨삭을 만들지 못했습니다. 다시 눌러 주세요' };
    return { out: { criteria, good, fix, rewrite } };
  }
  if (kind === 'summary') {
    const title = line(o.title, 60), points = strs(o.points, 5, 200), traps = strs(o.traps, 3, 200);
    if (!title || points.length < 3) return { error: 'AI가 요약을 만들지 못했습니다. 내용을 조금 더 붙여 주세요' };
    return { out: { title, points, traps } };
  }
  return { error: '알 수 없는 요청입니다' };
}
export const AI_JSON_ERR = { vocab: 'AI 단어장을 읽을 수 없습니다. 다시 눌러 주세요', essay: 'AI 첨삭을 읽을 수 없습니다. 다시 눌러 주세요', summary: 'AI 요약을 읽을 수 없습니다. 다시 눌러 주세요' };
export const AI_EMPTY = { quiz: QUIZ_EMPTY, vocab: '주제나 영어 지문을 적어 주세요', pacecoach: '시간을 분석할 시험 기록이 없습니다', mental: '걱정되는 마음을 조금 적어 주세요', essay: '문제와 내 답안을 모두 적어 주세요', summary: '요약할 내용을 10자 넘게 붙여 주세요' };

const paceText = o => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).slice(0, 12).map(([k, v]) => [k, Number.isFinite(+v) ? minText(v) : '-'])) : null);
export function buildTools(kind, p) {
  if (kind === 'quiz') return quizJob(p);
  if (kind === 'vocab') {
    const text = clip(p.text, 2000).trim();
    if (text.length < 2) return null;
    const passage = isPassage(text);
    return {
      parts: [{ text: `학생이 적은 ${passage ? '영어 지문' : '주제'}:\n"""\n${text}\n"""\n\n${passage ? '이 지문에 실제로 나온 낱말 가운데 수능 수준 핵심 어휘를 12개까지 골라 주세요(너무 쉬운 중학 단어는 빼고). 지문에 없는 낱말은 넣지 않아요. 지문에 endorse만 있으면 endorsement 같은 파생어로 바꾸지 말고 endorse를 써요. 알맞은 낱말이 적으면 적은 대로 둬요.' : '이 주제로 수능 영어 지문에 자주 나올 만한 수능 수준 핵심 영어 어휘 10개를 골라 주세요(너무 쉬운 중학 단어는 빼고).'}
- word: 영어 단어나 짧은 숙어(기본형. 복수는 단수로, 과거형은 원형으로)
- meaning: 한국어 뜻(문맥에 맞는 뜻 먼저, 40자 이내). 국어사전에 있는 말로 쓰고, 다 쓴 뒤 빠진 글자나 오타가 없는지 다시 읽어요.
- example: 그 단어를 쓴 새 영어 예문 한 문장(지문 문장을 그대로 베끼지 말고)
- exampleKo: 예문의 자연스러운 한국어 해석
- again: meaning을 처음부터 한 번 더 써요. 빠진 글자가 있었으면 바르게 고쳐 써요.
${SAFE}
JSON으로만 답하세요: {"words":[{"word":"","meaning":"","example":"","exampleKo":"","again":""}]}` }],
      max: 1800, json: true, schema: AI_SCHEMA.vocab, temp: 0.4,
    };
  }
  if (kind === 'pacecoach') {
    const exams = (Array.isArray(p.exams) ? p.exams : []).slice(-12);
    if (!exams.length) return null;
    return {
      parts: [{ text: `학생의 최근 모의고사 시간 기록 요약이에요 (개인 정보 없음).\n시험별(날짜·과목·점수·걸린 분·제한 분·틀린 번호): ${j(exams)}\n10문항 구간별 틀린 수: ${j(p.bins)}\n구간별 평균 걸린 시간(마킹 기준 어림): ${j(paceText(p.pace))}\n다음에 볼 과목: ${line(p.next, 20) || '정하지 않음'}\n\n이 숫자만 근거로 다음 시험의 시간 배분 전략을 짜 주세요.
**1. 지금 시간 쓰는 습관**: 숫자로 보이는 특징 2가지.
**2. 다음 시험 시간표**: 구간별로 몇 분까지 쓸지, 검토·마킹 시간 포함.
**3. 버릴 문제 기준**: 몇 분 넘게 막히면 넘길지.
**4. 연습 방법**: 이번 주에 할 시간 훈련 2가지.
기록에 없는 사실은 지어내지 말고, 기록이 적으면 그렇다고 말해 주세요. 공식 시험 시간을 모르면 학생 기록의 제한 시간을 쓰세요. ${TIME_RULE} ${areaNote('', 0)} 450자 안팎.` }],
      max: 1000,
    };
  }
  if (kind === 'mental') {
    const text = clip(p.text, 800).trim();
    if (!text) return null;
    const crisis = CRISIS_RE.test(text);
    return {
      parts: [{ text: `시험을 앞둔 학생이 걱정을 털어놓았어요.\n"""\n${text}\n"""\n\n${crisis ? '이 글에는 스스로를 해치는 생각이 보여요. **맨 먼저** 학생의 마음을 진지하게 받아 주고, 자살예방상담전화 109와 청소년상담 1388에 지금 연락할 수 있다는 것, 믿을 수 있는 어른에게 바로 알리라는 것을 안내하세요. 공부 조언은 하지 말고 짧고 따뜻하게 쓰세요.' : `먼저 한두 문장으로 학생의 마음에 공감해 주세요. 그다음 **지금 바로 해 볼 수 있는 구체적인 대처 3가지**를 1), 2), 3)으로 짧게 써 주세요(호흡·생각 정리·시험 당일 루틴처럼 실제로 할 수 있는 것). 마지막은 구호 대신 차분한 격려 한 문장으로 끝내요. 글에 스스로를 해치려는 생각이 조금이라도 보이면 대처법 대신 맨 먼저 109·1388 상담 전화와 믿을 수 있는 어른에게 알리라는 안내를 해 주세요.`}
- 의학적 진단이나 병명을 말하지 말고, 약을 권하지 마세요.
- 걱정이 몇 주 넘게 이어지거나 잠·식사가 크게 흔들리면 학교 상담 선생님이나 전문가와 이야기해 보라고 부드럽게 권하세요.
- 모르는 건 지어내지 마세요. 350자 안팎.` }],
      max: 800, temp: 0.6, crisis,
    };
  }
  if (kind === 'essay') {
    const q = clip(p.question, 800).trim(), a = clip(p.answer, 2500).trim();
    if (!q || a.length < 10) return null;
    const subject = line(p.subject, 20), rubric = clip(p.rubric, 500).trim();
    return {
      parts: [{ text: `${subject ? `과목: ${subject}\n` : ''}문제:\n"""\n${q}\n"""\n${rubric ? `학생이 적은 채점 기준:\n"""\n${rubric}\n"""\n` : ''}학생 답안:\n"""\n${a}\n"""\n\n고등학교 서술형·논술 답안을 첨삭해 주세요. 점수는 매기지 마세요.
- criteria: 채점 기준 3~5개(${rubric ? '학생이 적은 기준을 먼저 쓰고' : '문제 요구 반영, 핵심 개념 정확성, 논리 전개, 근거, 표현·분량 중에서'}), 각각 level('좋음'·'보통'·'부족')과 80자 이내 comment.
- good: 잘한 점 1~3개.
- fix: 고칠 점 1~4개(무엇을 어떻게 바꿀지 구체적으로).
- rewrite: 답안에서 가장 아쉬운 한 부분만 골라 고쳐 쓴 예시(300자 이내, 전체를 다 써 주지 말 것).
문제의 정답을 확실히 모르면 내용 정확성은 '확인 필요'라고 comment에 쓰세요. ${SAFE}
JSON으로만 답하세요: {"criteria":[{"name":"","level":"보통","comment":""}],"good":[""],"fix":[""],"rewrite":""}` }],
      max: 1600, json: true, schema: AI_SCHEMA.essay, temp: 0.3,
    };
  }
  if (kind === 'summary') {
    const text = clip(p.text, 3000).trim();
    if (text.length < 10) return null;
    const subject = line(p.subject, 20);
    return {
      parts: [{ text: `${subject ? `과목: ${subject}\n` : ''}학생이 붙여 넣은 교과서·필기 내용:\n"""\n${text}\n"""\n\n이 내용만으로 시험 대비 요약 노트를 만들어 주세요.
- title: 내용을 대표하는 제목(30자 이내)
- points: 꼭 외울 요점 5개(각 100자 이내, 정의·조건·공식처럼 구체적으로)
- traps: 시험에서 자주 나오는 함정이나 헷갈리는 점 3개(각 100자 이내)
붙여 넣은 내용에 없는 사실은 지어내지 마세요. 내용이 부족하면 있는 것만 정리하세요. ${SAFE}
JSON으로만 답하세요: {"title":"","points":["","","","",""],"traps":["","",""]}` }],
      max: 1200, json: true, schema: AI_SCHEMA.summary, temp: 0.3,
    };
  }
  return null;
}
