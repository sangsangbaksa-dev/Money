// 가정통신문 → 할 일 목록 서버 함수 (Vercel). 구글 Gemini API를 markingday/api/ai.js 와 같은 방식으로 불러요.
// 키는 환경 변수 GEMINI_API_KEY 에만 둡니다. 선택: GEMINI_MODEL (기본 gemini-3.5-flash-lite)
// 사진은 이번 요청에만 Gemini로 보내고, 서버에는 저장하지 않아요.

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const FALLBACK = 'gemini-3.1-flash-lite';
const LANGS = { vi: '베트남어(Tiếng Việt)', zh: '중국어 간체(简体中文)', en: '영어(English)' };
// 사진은 JPG·PNG만, base64 약 4MB(원본 약 3MB)까지
const IMG_MAX = 4_000_000;
const MAGIC = { 'image/jpeg': '/9j/', 'image/png': 'iVBORw0KGgo' };

const S = (type, extra = {}) => ({ type, ...extra });
const SCHEMA = S('OBJECT', {
  properties: {
    summary: S('STRING'),
    isNotice: S('BOOLEAN'),
    tasks: S('ARRAY', { items: S('OBJECT', { properties: {
      title: S('STRING'), due: S('STRING', { nullable: true }), items: S('ARRAY', { items: S('STRING') }),
      cost: S('STRING', { nullable: true }), reply: S('BOOLEAN'),
    }, required: ['title', 'items', 'reply'] }) }),
  },
  required: ['summary', 'isNotice', 'tasks'],
});

const system = lang => `너는 한국 학교 가정통신문을 학부모에게 쉽게 설명해 주는 도우미야.
- 사진 속 통신문을 읽고, 아래 JSON으로만 답해. 모든 글은 ${LANGS[lang]}로 써. 쉬운 말로 짧게.
- summary: 통신문이 무슨 내용인지 3문장 안쪽 요약.
- tasks: 학부모가 해야 할 일. 한 가지 일에 한 항목. title(할 일), due(마감일, 통신문에 적힌 날짜 그대로. 없으면 null), items(준비물 목록, 없으면 빈 배열), cost(비용, 통신문에 적힌 금액. 없으면 null), reply(회신서·동의서 제출이 필요하면 true).
- 통신문에 없는 날짜·금액·준비물은 절대 지어내지 마. 글씨가 흐려 확실하지 않으면 그 항목은 "확인 필요"라고 적어.
- 사진이 가정통신문이 아니면 isNotice를 false로 하고 tasks는 빈 배열로 둬.
- 이름, 전화번호 같은 개인 정보는 적지 마.`;

const clip = (s, n) => String(s ?? '').slice(0, n);
function badImage(p) {
  if (typeof p.image !== 'string' || !p.image) return [400, '통신문 사진을 올려 주세요'];
  if (!/^[A-Za-z0-9+/=]+$/.test(p.image)) return [400, '사진을 읽을 수 없어요'];
  const mime = p.mime || (p.image.startsWith(MAGIC['image/png']) ? 'image/png' : 'image/jpeg');
  if (!MAGIC[mime] || !p.image.startsWith(MAGIC[mime])) return [400, 'JPG나 PNG 사진만 보낼 수 있어요'];
  if (p.image.length > IMG_MAX) return [413, '사진이 너무 커요. 4MB 이하로 보내 주세요'];
  return null;
}
// AI 답을 그대로 믿지 않고 모양을 다시 확인해요
function clean(o) {
  const tasks = (Array.isArray(o?.tasks) ? o.tasks : []).slice(0, 20).map(x => ({
    title: clip(x?.title, 200).trim(),
    due: x?.due ? clip(x.due, 60).trim() : null,
    items: (Array.isArray(x?.items) ? x.items : []).slice(0, 20).map(i => clip(i, 100).trim()).filter(Boolean),
    cost: x?.cost ? clip(x.cost, 60).trim() : null,
    reply: !!x?.reply,
  })).filter(x => x.title);
  return { isNotice: o?.isNotice !== false, summary: clip(o?.summary, 1200).trim(), tasks };
}

// 하루 사용 제한. 서버 메모리에 세므로 인스턴스가 여러 개거나 새로 뜨면 초기화돼요(대략적인 상한).
// 선택 환경 변수: NOTICE_PER_IP(기기당 하루, 기본 5), NOTICE_DAILY_CAP(전체 하루, 기본 200)
const PER_IP = +process.env.NOTICE_PER_IP || 5;
const DAILY_CAP = +process.env.NOTICE_DAILY_CAP || 200;
const box = { day: '', all: 0, by: new Map() };
function allow(id) {
  const d = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10); // 한국 날짜 기준
  if (box.day !== d) { box.day = d; box.all = 0; box.by.clear(); }
  const n = box.by.get(id) || 0;
  if (n >= PER_IP || box.all >= DAILY_CAP) return false;
  box.by.set(id, n + 1); box.all++;
  return true;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST로만 부를 수 있어요' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: '아직 AI 키가 설정되지 않았어요' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body !== 'object') return res.status(400).json({ error: '요청을 읽지 못했어요' });
  const lang = body.lang;
  if (!LANGS[lang]) return res.status(400).json({ error: '언어를 골라 주세요' });
  const bad = badImage(body);
  if (bad) return res.status(bad[0]).json({ error: bad[1] });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (!allow(ip)) return res.status(429).json({ error: '오늘 쓸 수 있는 횟수를 다 썼어요. 내일 다시 써 주세요' });
  const mime = body.mime || (body.image.startsWith(MAGIC['image/png']) ? 'image/png' : 'image/jpeg');

  const payload = JSON.stringify({
    system_instruction: { parts: [{ text: system(lang) }] },
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data: body.image } }, { text: '이 가정통신문에서 학부모가 할 일을 뽑아 주세요.' }] }],
    generationConfig: { maxOutputTokens: 2500, temperature: 0.2, responseMimeType: 'application/json', responseSchema: SCHEMA },
  });
  const call = m => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: payload,
  });

  try {
    let r = await call(MODEL);
    // 모델이 없거나 지금 붐비면 대체 모델로 한 번만 다시 불러요
    if (!r.ok && MODEL !== FALLBACK && [404, 500, 503].includes(r.status)) r = await call(FALLBACK);
    if (r.status === 429) return res.status(429).json({ error: '지금 AI 무료 한도가 찼어요. 조금 뒤에 다시 해 주세요' });
    if (r.status === 400 || r.status === 401 || r.status === 403) return res.status(502).json({ error: 'AI 설정에 문제가 있어요. 잠시 뒤에 다시 해 주세요' });
    if (!r.ok) return res.status(502).json({ error: 'AI가 지금 답하지 못했어요' });
    const data = await r.json();
    const text = (data?.candidates?.[0]?.content?.parts || []).filter(x => x && !x.thought && typeof x.text === 'string').map(x => x.text).join('').trim();
    if (!text) return res.status(502).json({ error: 'AI가 빈 답을 보냈어요. 다시 눌러 주세요' });
    const out = clean(JSON.parse(text.replace(/^```(?:json)?|```$/g, '')));
    if (out.isNotice && !out.summary) return res.status(502).json({ error: 'AI가 내용을 읽지 못했어요. 더 선명한 사진으로 다시 올려 주세요' });
    return res.status(200).json(out);
  } catch {
    return res.status(502).json({ error: 'AI에 연결하지 못했어요. 잠시 뒤에 다시 해 주세요' });
  }
}
