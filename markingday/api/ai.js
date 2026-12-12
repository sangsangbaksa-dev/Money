// 마킹데이 AI 서버 함수 (Vercel). 구글 Gemini API 무료 등급을 씁니다.
// 키는 Vercel 환경 변수 GEMINI_API_KEY 에만 둡니다. 페이지 코드에는 절대 넣지 않아요.
import { createHash } from 'node:crypto';
// 선택 환경 변수: GEMINI_MODEL(기본 gemini-2.5-flash-lite), AI_PER_USER(사람당 하루, 기본 10), AI_DAILY_CAP(전체 하루, 기본 300)

const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite';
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

function build(kind, p) {
  if (kind === 'explain') {
    const t = `${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''} ${+p.q || '?'}번 문항을 틀렸어요.
내 답: ${clip(p.mine, 10)} / 정답: ${clip(p.answer, 10)}${p.unit ? ` / 단원: ${clip(p.unit, 30)}` : ''}${p.memo ? `\n내 메모: ${clip(p.memo, 400)}` : ''}
${p.image ? '첨부한 사진이 그 문제예요. 정답에 이르는 풀이를 단계별로 설명하고, 내 답이 왜 틀렸을지 짚어 주세요.' : '문제 사진은 없어요. 이 정보로 틀린 이유로 흔한 경우와, 다시 풀 때 점검할 것을 알려 주세요.'}
마지막에 비슷한 실수를 막는 습관 한 가지를 적어 주세요. 400자 안팎.`;
    const parts = [{ text: t }];
    if (p.image) parts.unshift({ inline_data: { mime_type: 'image/jpeg', data: p.image } });
    return { parts, max: 900 };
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
    if (p.image) parts.unshift({ inline_data: { mime_type: 'image/jpeg', data: p.image } });
    return { parts, max: 900 };
  }
  if (kind === 'review') {
    return { parts: [{ text: `방금 본 모의고사 결과예요.\n과목: ${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''}\n점수: ${+p.score}/${+p.max}, 맞은 문항 ${+p.right}/${+p.total}\n걸린 시간: ${clip(p.used, 10)}${p.limit ? ` / 제한 ${clip(p.limit, 10)}` : ''}, 답 고친 횟수 ${+p.edits || 0}\n틀린 문항: ${j(p.wrong)}\n구간별 걸린 시간: ${j(p.pace)}\n지난번 점수: ${clip(p.prev, 15) || '없음'}, 목표: ${clip(p.target, 10) || '없음'}\n\n총평을 써 주세요: 잘한 점 1개, 틀린 번호 분포로 본 약점, 시간 운영 조언, 다음 시험 전까지 할 일 3개. 300자 안팎.` }], max: 700 };
  }
  if (kind === 'ask') {
    const t = `과목: ${clip(p.subject, 20)}\n질문: ${clip(p.question, 600) || '(사진 속 문제를 풀어 주세요)'}\n${p.image ? '첨부 사진은 학생이 보낸 문제나 필기예요. 정답만 주지 말고 단계별로 풀이해 주세요.' : '개념을 고등학생 눈높이로 예시와 함께 설명해 주세요.'} 500자 안팎.`;
    const parts = [{ text: t }];
    if (p.image) parts.unshift({ inline_data: { mime_type: 'image/jpeg', data: p.image } });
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
  const { kind, payload = {}, uid = '' } = body;
  const job = build(kind, payload || {});
  if (!job) return res.status(400).json({ error: '모르는 요청이에요' });
  if (payload.image && (typeof payload.image !== 'string' || payload.image.length > 1_400_000 || !/^[A-Za-z0-9+/=]+$/.test(payload.image)))
    return res.status(400).json({ error: '사진이 너무 크거나 읽을 수 없어요' });

  const ck = createHash('sha256').update(MODEL + '|' + kind + '|' + JSON.stringify(payload)).digest('hex');
  const cached = memoGet(ck);
  if (cached) return res.status(200).json({ ...cached, cached: true });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (!allow(`${clip(uid, 20)}|${ip}`)) return res.status(429).json({ error: '오늘 AI 사용 횟수를 다 썼어요. 내일 다시 써 주세요' });

  const generationConfig = { maxOutputTokens: job.max, temperature: 0.5 };
  if (job.json) generationConfig.responseMimeType = 'application/json';
  if (/2\.5/.test(MODEL)) generationConfig.thinkingConfig = { thinkingBudget: 0 };

  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ system_instruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: job.parts }], generationConfig }),
    });
    if (r.status === 429) return res.status(429).json({ error: '지금 AI 무료 한도가 찼어요. 조금 뒤에 다시 해 주세요' });
    if (!r.ok) return res.status(502).json({ error: 'AI가 지금 답하지 못했어요' });
    const data = await r.json();
    const text = (data.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('').trim();
    if (!text) return res.status(502).json({ error: 'AI가 빈 답을 보냈어요' });
    if (job.json) {
      try {
        const o = JSON.parse(text.replace(/^```(?:json)?|```$/g, ''));
        if (kind === 'cards') {
          const cards = (Array.isArray(o.cards) ? o.cards : []).slice(0, 15).map(x => ({ front: clip(x?.front, 120).trim(), back: clip(x?.back, 300).trim() })).filter(x => x.front && x.back);
          if (!cards.length) return res.status(502).json({ error: 'AI가 카드를 만들지 못했어요. 내용을 조금 더 붙여 주세요' });
          const out = { cards }; memoSet(ck, out);
          return res.status(200).json(out);
        }
        const items = (Array.isArray(o.items) ? o.items : []).slice(0, 8).map(x => ({ t: clip(x.t, 60), min: Math.max(0, Math.min(240, +x.min || 0)) })).filter(x => x.t);
        const out = { items, note: clip(o.note, 300) }; memoSet(ck, out);
        return res.status(200).json(out);
      } catch { return res.status(502).json({ error: kind === 'cards' ? 'AI 카드를 읽지 못했어요. 다시 눌러 주세요' : 'AI 계획을 읽지 못했어요. 다시 눌러 주세요' }); }
    }
    const out = { text: clip(text, 2000) }; memoSet(ck, out);
    return res.status(200).json(out);
  } catch {
    return res.status(502).json({ error: 'AI에 연결하지 못했어요' });
  }
}
