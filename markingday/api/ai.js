// 마킹데이 AI 서버 함수 (Vercel). 구글 Gemini API 무료 등급을 씁니다.
// 키는 Vercel 환경 변수 GEMINI_API_KEY 에만 둡니다. 페이지 코드에는 절대 넣지 않아요.
import { createHash } from 'node:crypto';
// 선택 환경 변수: GEMINI_MODEL(기본 gemini-3.5-flash-lite, 없으면 gemini-3.1-flash-lite로 한 번 다시 시도), AI_PER_USER(사람당 하루, 기본 10), AI_DAILY_CAP(전체 하루, 기본 300)

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const FALLBACK = 'gemini-3.1-flash-lite';
const PER_USER = +process.env.AI_PER_USER || 10;
const DAILY_CAP = +process.env.AI_DAILY_CAP || 300;

// 서버가 켜져 있는 동안만 세는 간단한 카운터예요. 무료 한도를 지키는 1차 방어선이고,
// 진짜 상한은 Google AI Studio 쪽 무료 한도가 막아 줍니다.
const box = { day: '', all: 0, by: new Map() };
// 같은 질문에는 저장해 둔 답을 돌려줘요. Gemini를 다시 부르지 않고, 하루 횟수도 쓰지 않아요.
const memo = new Map(), MEMO_MAX = 300, MEMO_MS = 7 * 864e5;
const memoGet = k => { const v = memo.get(k); if (!v) return null; if (Date.now() - v.at > MEMO_MS) { memo.delete(k); return null; } memo.delete(k); memo.set(k, v); return v.out; };
const memoSet = (k, out) => { memo.set(k, { at: Date.now(), out }); while (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value); };
function allow(id) {
  const d = new Date().toISOString().slice(0, 10);
  if (box.day !== d) { box.day = d; box.all = 0; box.by.clear(); }
  const n = box.by.get(id) || 0;
  if (n >= PER_USER || box.all >= DAILY_CAP) return false;
  box.by.set(id, n + 1); box.all++;
  return true;
}

const SYSTEM = `너는 한국 고등학생의 수능·내신 공부를 돕는 친절한 과외 선생님이야.
- 반말 말고 부드러운 존댓말로, 짧고 분명하게 써. 중요한 말은 **굵게** 표시해도 돼.
- 문제 사진이 없으면 문제 내용을 지어내지 마. 번호·정답·학생 답·단원·메모만으로 할 수 있는 말을 해.
- 이름, 학교, 연락처 같은 개인 정보는 묻지도 말고 적지도 마.
- 공부와 상관없는 요청은 정중하게 거절해.`;

const clip = (s, n) => String(s ?? '').slice(0, n);
const j = v => clip(JSON.stringify(v ?? null), 1500);
// 사진은 JPG·PNG만, 원본 1.5MB(base64 약 2MB)까지. 파일 머리 바이트로도 확인해요
const IMG_MAX = 2_000_000;
const mimeOf = p => (p.mime === 'image/png' ? 'image/png' : 'image/jpeg');
function badImage(p) {
  if (!p.image) return '';
  if (p.mime != null && p.mime !== 'image/jpeg' && p.mime !== 'image/png') return 'JPG나 PNG 사진만 보낼 수 있어요';
  if (typeof p.image !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(p.image)) return '사진을 읽을 수 없어요';
  if (p.image.length > IMG_MAX) return '사진이 너무 커요. 1.5MB 이하로 보내 주세요';
  if (!(mimeOf(p) === 'image/png' ? p.image.startsWith('iVBORw0KGgo') : p.image.startsWith('/9j/'))) return 'JPG나 PNG 사진만 보낼 수 있어요';
  return '';
}

// 시험지 → OMR: JPG·PNG 사진 최대 6장 또는 PDF 1개(3MB 미만), 합계 base64 약 3.5MB까지.
// 파일은 이번 요청에만 Gemini로 보내고 서버에는 남기지 않아요 (캐시 키에는 해시만).
const SCAN_MAX = 3_500_000, SCAN_PDF = 4_000_000, SCAN_IMGS = 6;
const SCAN_BIG = '파일이 너무 커요. 페이지나 사진 수를 줄여서 다시 올려 주세요';
const MAGIC = { 'image/jpeg': '/9j/', 'image/png': 'iVBORw0KGgo', 'application/pdf': 'JVBER' };
function badScan(p) {
  const f = p.files;
  if (!Array.isArray(f) || !f.length) return '시험지 파일을 올려 주세요';
  let imgs = 0, pdfs = 0, total = 0;
  for (const x of f) {
    if (!x || typeof x !== 'object' || !MAGIC[x.mime]) return 'JPG·PNG 사진이나 PDF만 올릴 수 있어요';
    if (typeof x.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(x.data)) return '파일을 읽을 수 없어요';
    if (!x.data.startsWith(MAGIC[x.mime])) return 'JPG·PNG 사진이나 PDF만 올릴 수 있어요';
    if (x.mime === 'application/pdf') { pdfs++; if (x.data.length > SCAN_PDF) return SCAN_BIG; } else imgs++;
    total += x.data.length;
  }
  if (imgs > SCAN_IMGS || pdfs > 1 || total > SCAN_MAX) return SCAN_BIG;
  return '';
}
const SCAN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    subject: { type: 'STRING' }, minutes: { type: 'INTEGER', nullable: true },
    questions: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
      n: { type: 'INTEGER' }, type: { type: 'STRING', enum: ['mc', 'short'] }, choices: { type: 'INTEGER', nullable: true },
      points: { type: 'NUMBER', nullable: true }, answer: { type: 'STRING' }, unsure: { type: 'BOOLEAN' } }, required: ['n', 'type', 'answer'] } },
  },
  required: ['questions'],
};
// AI가 준 구조를 믿지 않고 다시 확인해요: 최대 100문항, 선지 4·5개, 배점 0~10점
export function cleanScan(o) {
  const qs = new Map();
  for (const x of (Array.isArray(o?.questions) ? o.questions : []).slice(0, 300)) {
    const n = Math.round(+x?.n);
    if (!Number.isFinite(n) || n < 1 || n > 100 || qs.has(n)) continue;
    const type = x?.type === 'short' ? 'short' : 'mc';
    const choices = type === 'mc' ? (+x?.choices === 4 ? 4 : 5) : null;
    let unsure = !!x?.unsure, answer = String(x?.answer ?? '').trim().replace(/[①-⑤]/g, c => '①②③④⑤'.indexOf(c) + 1);
    if (type === 'mc') { if (!/^[1-5]$/.test(answer) || +answer > choices) { answer = ''; unsure = true; } }
    else if (!/^\d{1,3}$/.test(answer)) { answer = ''; unsure = true; } else answer = String(+answer);
    const pt = x?.points == null || x.points === '' ? null : +x.points;
    const points = Number.isFinite(pt) ? Math.round(Math.min(10, Math.max(0, pt)) * 10) / 10 : null;
    if (points == null && x?.points != null && x.points !== '') unsure = true;
    qs.set(n, { n, type, choices, points, answer, unsure });
  }
  const questions = [...qs.values()].sort((a, b) => a.n - b.n);
  const m = Math.round(+o?.minutes);
  return { subject: clip(o?.subject, 20).trim(), minutes: Number.isFinite(m) && m >= 5 && m <= 300 ? m : null, questions };
}

function build(kind, p) {
  if (kind === 'omrscan') {
    const parts = p.files.map(x => ({ inline_data: { mime_type: x.mime, data: x.data } }));
    const kt = clip(p.keyText, 3000).trim();
    parts.push({ text: `첨부한 파일은 학생이 직접 올린 시험지${p.keyFiles ? '와 정답지' : ''}예요.${kt ? `\n학생이 적은 정답:\n${kt}` : ''}
이 시험의 답안지(OMR)를 만들 수 있게 구조만 읽어 주세요. 문제를 풀지 말고, 정답은 정답지나 학생이 적은 정답에서만 가져오세요.
- subject: 과목 이름 추정(20자 이내)
- minutes: 시험지에 시험 시간이 적혀 있으면 분, 없으면 null
- questions: 문항마다 n(번호), type('mc' 객관식 또는 'short' 단답형·서답형 숫자), choices(객관식 선지 수 4 또는 5), points(문항 옆 배점이 인쇄돼 있으면 그 숫자, 없으면 null), answer(객관식은 1~5 숫자 하나, 단답형은 0~999 정수; 모르면 빈 문자열), unsure(번호·유형·정답을 확실히 읽지 못했으면 true)
최대 100문항. 지어내지 말고, 읽을 수 없는 것은 비우고 unsure를 true로 하세요.
JSON으로만 답하세요: {"subject":"","minutes":null,"questions":[{"n":1,"type":"mc","choices":5,"points":null,"answer":"3","unsure":false}]}` });
    return { parts, max: 8000, json: true, schema: SCAN_SCHEMA, temp: 0.1 };
  }
  if (kind === 'explain') {
    const t = `${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''} ${+p.q || '?'}번 문항을 틀렸어요.
내 답: ${clip(p.mine, 10)} / 정답: ${clip(p.answer, 10)}${p.unit ? ` / 단원: ${clip(p.unit, 30)}` : ''}${p.memo ? `\n내 메모: ${clip(p.memo, 400)}` : ''}
${p.image ? `첨부한 사진이 그 문제예요. 아래 순서와 제목 그대로 써 주세요.
**1. 단계별 풀이**: 정답에 이르는 풀이를 1), 2), 3)… 단계로.
**2. 핵심 개념**: 이 문제가 묻는 개념 한두 줄.
**3. 함정**: 내 답(${clip(p.mine, 10)})이 나오기 쉬운 이유와 출제자가 판 함정.
**4. 비슷한 연습 문제**: 같은 개념, 숫자와 상황을 바꾼 새 문제 1개(기출 베끼기 금지).
그다음 줄에 --- 만 쓰고, 그 아래에 연습 문제의 정답과 짧은 풀이를 써 주세요. 700자 안팎.` : '문제 사진은 없어요. 이 정보로 틀린 이유로 흔한 경우와, 다시 풀 때 점검할 것을 알려 주세요.\n마지막에 비슷한 실수를 막는 습관 한 가지를 적어 주세요. 400자 안팎.'}`;
    const parts = [{ text: t }];
    if (p.image) parts.unshift({ inline_data: { mime_type: mimeOf(p), data: p.image } });
    return { parts, max: p.image ? 1400 : 900 };
  }
  if (kind === 'diagnose') {
    return { parts: [{ text: `과목: ${clip(p.subject, 30)}\n최근 점수(날짜 점수 소요시간): ${j(p.scores)}\n목표 점수: ${j(p.target)}\n문항 구간별 오답률: ${j(p.bins)}\n오답노트 약한 단원(단원, 개수): ${j(p.units)}\n이번 주 순공: ${clip(p.study, 20)}\n\n이 기록으로 지금 약점을 3가지 이내로 진단하고, 다음 일주일 동안 할 일을 구체적으로 3개 제안해 주세요. 350자 안팎.` }], max: 800 };
  }
  if (kind === 'similar') {
    const t = `${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''}${p.unit ? ` · 단원 ${clip(p.unit, 30)}` : ''}에서 ${+p.q || '?'}번을 틀렸어요(정답 ${clip(p.answer, 10)}).
${p.image ? '첨부한 사진의 문제와 같은 개념·비슷한 난이도로' : '이 단원의 수능형으로'} 새 연습 문제 1개를 만들어 주세요. 실제 기출을 그대로 베끼지 말고 숫자와 상황을 바꿔 주세요.
${p.short ? '답이 자연수 하나인 단답형으로.' : '①~⑤ 다섯 선택지 객관식으로.'}
형식: 먼저 문제만 쓰고, 그다음 줄에 --- 만 쓰고, 그 아래에 정답과 짧은 풀이를 써 주세요.`;
    const parts = [{ text: t }];
    if (p.image) parts.unshift({ inline_data: { mime_type: mimeOf(p), data: p.image } });
    return { parts, max: 900 };
  }
  if (kind === 'review') {
    return { parts: [{ text: `방금 본 모의고사 결과예요.\n과목: ${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''}\n점수: ${+p.score || 0}/${+p.max || 100}, 맞은 문항 ${+p.right || 0}/${+p.total || 0}\n걸린 시간: ${clip(p.used, 10)}${p.limit ? ` / 제한 ${clip(p.limit, 10)}` : ''}, 답 고친 횟수 ${+p.edits || 0}\n틀린 문항: ${j(p.wrong)}\n구간별 걸린 시간: ${j(p.pace)}\n지난번 점수: ${clip(p.prev, 15) || '없음'}, 목표: ${clip(p.target, 10) || '없음'}\n\n총평을 써 주세요: 잘한 점 1개, 틀린 번호 분포로 본 약점, 시간 운영 조언, 다음 시험 전까지 할 일 3개. 300자 안팎.` }], max: 700 };
  }
  if (kind === 'ask') {
    const t = `과목: ${clip(p.subject, 20)}\n질문: ${clip(p.question, 600) || '(사진 속 문제를 풀어 주세요)'}\n${p.image ? '첨부 사진은 학생이 보낸 문제나 필기예요. 정답만 주지 말고 단계별로 풀이해 주세요.' : '개념을 고등학생 눈높이로 예시와 함께 설명해 주세요.'} 500자 안팎.`;
    const parts = [{ text: t }];
    if (p.image) parts.unshift({ inline_data: { mime_type: mimeOf(p), data: p.image } });
    return { parts, max: 1000 };
  }
  if (kind === 'plan') {
    return {
      parts: [{ text: `D-day: ${clip(p.dday, 30)}\n목표 점수: ${j(p.targets)}\n최근 점수: ${j(p.latest)}\n아직 못 푼 오답(과목·단원, 개수): ${j(p.weak)}\n지난 7일 과목별 공부(분): ${j(p.week)}\n오늘 이미 적은 할 일: ${j(p.done)}\n\n오늘 할 공부를 3~6개 짜 주세요. 이미 적은 할 일과 겹치지 않게, 약한 곳과 덜 공부한 과목을 먼저 넣고, 각 항목은 30자 이내의 구체적인 행동으로 써 주세요.\nJSON으로만 답하세요: {"items":[{"t":"할 일","min":분}],"note":"한두 문장 조언"}` }],
      max: 700, json: true,
    };
  }
  if (kind === 'cards') {
    return {
      parts: [{ text: `과목: ${clip(p.subject, 20)}\n학생이 붙여 넣은 공부 내용:\n${clip(p.text, 1500)}\n\n이 내용으로 암기 카드를 5~15장 만들어 주세요. 앞면은 짧은 질문이나 용어, 뒷면은 짧고 정확한 답(60자 이내). 내용에 없는 사실은 지어내지 마세요. 영어 단어는 앞면에 단어, 뒷면에 한국어 뜻과 짧은 예문을 써 주세요. 한국어로 쓰세요.\nJSON으로만 답하세요: {"cards":[{"front":"앞면","back":"뒷면"}]}` }],
      max: 1500, json: true,
    };
  }
  if (kind === 'mistakes') {
    return { parts: [{ text: `오답노트 기록이에요 (개인 정보 없음).\n틀린 이유별 문항 수: ${j(p.tags)}\n과목별 틀린 번호(최근 시험): ${j(p.wrong)}\n최근 점수: ${j(p.scores)}\n\n자주 반복되는 오답 원인을 가장 중요한 것부터 3개 골라 주세요. 각각 1) 원인 2) 왜 그렇게 보는지(위 숫자 근거) 3) 바로 할 수 있는 구체적인 고치는 법 하나를 써 주세요. 기록에 없는 사실은 지어내지 마세요. 300자 안팎.` }], max: 800 };
  }
  if (kind === 'reflect') {
    const wrong = (Array.isArray(p.wrong) ? p.wrong : []).slice(0, 20).map(w => ({ q: +w?.q || 0, mine: clip(w?.mine, 10), answer: clip(w?.answer, 10), why: clip(w?.why, 40) })).filter(w => w.q);
    if (!wrong.length) return null;
    return {
      parts: [{ text: `방금 본 시험에서 틀린 문항이에요 (개인 정보 없음).\n과목: ${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''}, 점수 ${+p.score || 0}/${+p.max || 100}\n틀린 문항(번호·내 답·정답·학생이 고른 이유): ${j(wrong)}\n\n학생이 스스로 틀린 이유를 깨닫도록 소크라테스식 복기 질문을 꼭 3개 만들어 주세요. 정답이나 풀이를 알려 주지 말고, 그 순간 무엇을 보고 왜 그 답을 골랐는지 되돌아보게 묻는 질문이어야 해요. 각 질문은 위 틀린 번호 하나에 붙이고, 80자 이내로 쓰세요.\nJSON으로만 답하세요: {"questions":[{"q":번호,"ask":"질문"}]}` }],
      max: 600, json: true,
    };
  }
  if (kind === 'weakplan') {
    const days = Number.isFinite(+p.days) && p.days !== null && p.days !== '' ? Math.max(0, Math.min(365, Math.round(+p.days))) : null;
    const show = days == null ? 7 : Math.max(1, Math.min(7, days));
    return { parts: [{ text: `과목별 최근 점수와 흐름: ${j(p.subjects)}\n10문항 구간별 오답률: ${j(p.bins)}\n다음 시험까지: ${days == null ? '날짜 없음(7일 계획으로)' : `${days}일`}${p.exam ? ` (${clip(p.exam, 30)})` : ''}\n\n1) 가장 약한 과목·구간을 약한 순서로 3개까지 순위를 매기고 근거를 한 줄씩 써 주세요.\n2) 다음 시험까지 날짜별 계획을 최대 ${show}일치만 써 주세요(1일차, 2일차…). 날마다 약한 곳 먼저, 시험 전날은 가볍게 정리. 400자 안팎.` }], max: 1000 };
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST로만 부를 수 있어요' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: '아직 AI 키가 설정되지 않았어요' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body !== 'object') return res.status(400).json({ error: '요청을 읽지 못했어요' });
  const { kind, uid = '' } = body;
  const payload = body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload) ? body.payload : {};
  const bad = kind === 'omrscan' ? badScan(payload) : badImage(payload);
  if (bad) return res.status(bad === SCAN_BIG ? 413 : 400).json({ error: bad });
  const job = build(kind, payload);
  if (!job) return res.status(400).json({ error: kind === 'reflect' ? '복기할 틀린 문항이 없어요' : '모르는 요청이에요' });

  // 캐시 키에는 사진 원본 대신 사진의 해시만 넣어요 (메모리 절약)
  // 시험지 파일도 원본이 아니라 해시만 캐시 키에 넣어요. 파일 바이트는 어디에도 남기지 않아요
  const scanKey = kind === 'omrscan' ? { files: payload.files.map(x => x.mime + ':' + createHash('sha256').update(x.data).digest('hex')), keyText: clip(payload.keyText, 3000), keyFiles: !!payload.keyFiles } : null;
  const keyPayload = scanKey || (payload.image ? { ...payload, image: createHash('sha256').update(payload.image).digest('hex') } : payload);
  const ck = createHash('sha256').update(MODEL + '|' + kind + '|' + JSON.stringify(keyPayload)).digest('hex');
  const cached = memoGet(ck);
  if (cached) return res.status(200).json({ ...cached, cached: true });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (!allow(`${clip(uid, 20)}|${ip}`)) return res.status(429).json({ error: '오늘 AI 사용 횟수를 다 썼어요. 내일 다시 써 주세요' });

  const generationConfig = { maxOutputTokens: job.max, temperature: job.temp ?? 0.5 };
  if (job.json) generationConfig.responseMimeType = 'application/json';
  if (job.schema) generationConfig.responseSchema = job.schema;
  const mkBody = m => {
    const gc = { ...generationConfig };
    if (/2\.5/.test(m)) gc.thinkingConfig = { thinkingBudget: 0 };
    return JSON.stringify({ system_instruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: job.parts }], generationConfig: gc });
  };
  const call = m => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: mkBody(m),
  });
  // 모델이 없거나(404) 이 키로 쓸 수 없다고 하면 대체 모델로 한 번만 다시 불러요
  const missing = async r => {
    if (r.status === 404) return true;
    if (r.status !== 400 && r.status !== 403) return false;
    try { const t = typeof r.text === 'function' ? await r.text() : JSON.stringify(await r.json()); return /not found|not supported|is not available|unsupported model/i.test(t); } catch { return false; }
  };

  try {
    let r = await call(MODEL);
    if (!r.ok && MODEL !== FALLBACK && await missing(r)) r = await call(FALLBACK);
    if (r.status === 429) return res.status(429).json({ error: '지금 AI 무료 한도가 찼어요. 조금 뒤에 다시 해 주세요' });
    if (r.status === 400 || r.status === 401 || r.status === 403) return res.status(502).json({ error: 'AI 설정에 문제가 있어요. 잠시 뒤에 다시 해 주세요' });
    if (!r.ok) return res.status(502).json({ error: 'AI가 지금 답하지 못했어요' });
    const data = await r.json();
    const text = (data?.candidates?.[0]?.content?.parts || []).filter(x => x && !x.thought && typeof x.text === 'string').map(x => x.text).join('').trim();
    if (!text) return res.status(502).json({ error: 'AI가 빈 답을 보냈어요. 다시 눌러 주세요' });
    if (job.json) {
      try {
        const o = JSON.parse(text.replace(/^```(?:json)?|```$/g, ''));
        if (kind === 'omrscan') {
          const out = cleanScan(o);
          if (!out.questions.length) return res.status(502).json({ error: 'AI가 문항을 찾지 못했어요. 더 선명한 사진으로 다시 올려 주세요' });
          memoSet(ck, out);
          return res.status(200).json(out);
        }
        if (kind === 'reflect') {
          const questions = (Array.isArray(o.questions) ? o.questions : []).slice(0, 3).map(x => ({ q: Math.max(0, Math.round(+x?.q || 0)), ask: clip(x?.ask, 160).trim() })).filter(x => x.ask);
          if (!questions.length) return res.status(502).json({ error: 'AI가 복기 질문을 만들지 못했어요. 다시 눌러 주세요' });
          const out = { questions }; memoSet(ck, out);
          return res.status(200).json(out);
        }
        if (kind === 'cards') {
          const cards = (Array.isArray(o.cards) ? o.cards : []).slice(0, 15).map(x => ({ front: clip(x?.front, 120).trim(), back: clip(x?.back, 300).trim() })).filter(x => x.front && x.back);
          if (!cards.length) return res.status(502).json({ error: 'AI가 카드를 만들지 못했어요. 내용을 조금 더 붙여 주세요' });
          const out = { cards }; memoSet(ck, out);
          return res.status(200).json(out);
        }
        const items = (Array.isArray(o.items) ? o.items : []).slice(0, 8).map(x => ({ t: clip(x.t, 60), min: Math.max(0, Math.min(240, +x.min || 0)) })).filter(x => x.t);
        const out = { items, note: clip(o.note, 300) }; memoSet(ck, out);
        return res.status(200).json(out);
      } catch { return res.status(502).json({ error: kind === 'omrscan' ? 'AI가 읽은 결과를 이해하지 못했어요. 다시 눌러 주세요' : kind === 'cards' ? 'AI 카드를 읽지 못했어요. 다시 눌러 주세요' : kind === 'reflect' ? 'AI 복기 질문을 읽지 못했어요. 다시 눌러 주세요' : 'AI 계획을 읽지 못했어요. 다시 눌러 주세요' }); }
    }
    const out = { text: clip(text, 2000) }; memoSet(ck, out);
    return res.status(200).json(out);
  } catch {
    return res.status(502).json({ error: 'AI에 연결하지 못했어요' });
  }
}
