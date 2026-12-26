// 수능실전 AI 서버 함수 (Vercel). 구글 Gemini API 무료 등급을 씁니다.
// 키는 Vercel 환경 변수 GEMINI_API_KEY 에만 둡니다. 페이지 코드에는 절대 넣지 않아요.
import { createHash } from 'node:crypto';
import { checkSolve, pickCheck, plainText, readAnswer, readJson, trimText } from './_answer.js';
import { MORE_EMPTY, buildMore, cleanLesson, clip, isMath, line } from './_kinds.js';
import { QUIZ_EMPTY, QUIZ_ERR, cleanQuiz, quizJob, runQuiz } from './_quiz.js';
import { SYSTEM, areaNote, dropEcho, fixPlanDays, minText, ordinal, planDays, secToMin, trimVoice } from './_voice.js';
import { inPassage, isPassage } from './_words.js';
// 선택 환경 변수: GEMINI_MODEL(기본 gemini-3.5-flash-lite, 없으면 gemini-3.1-flash-lite로 한 번 다시 시도), AI_PER_USER(사람당 하루, 기본 10), AI_DAILY_CAP(전체 하루, 기본 300), AI_PLUS_PER_USER(플러스 사람당 하루, 기본 40), AI_PER_IP(로그인 확인이 안 된 요청의 인터넷 주소당 하루, 기본 60), SUPABASE_URL·SUPABASE_ANON_KEY(로그인·구독 확인, 없으면 public/js/config.js 값)

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const FALLBACK = 'gemini-3.1-flash-lite';
const PER_USER = +process.env.AI_PER_USER || 10;
const DAILY_CAP = +process.env.AI_DAILY_CAP || 300;
const PLUS_PER_USER = +process.env.AI_PLUS_PER_USER || 40;
const PER_IP = +process.env.AI_PER_IP || 60;
const TRY_TIMES = 3; // 실패까지 더한 하루 시도는 사람 몫의 3배까지
// 계정 서버가 있는 배포(SUPABASE_URL·SUPABASE_ANON_KEY)면 로그인 토큰을 계정 서버에 보내 확인해요. 앱이 보낸 '플러스' 말이나 uid는 믿지 않아요
// 환경 변수를 안 넣은 배포에서도 로그인한 학생을 손님으로 세지 않게, 없으면 앱과 같은 공개 설정(config.js)을 써요. 빈 값을 넣으면 꺼져요
const PUB = await import('../public/js/config.js').then(m => m.CONFIG || {}).catch(() => ({}));
const SB_URL = (process.env.SUPABASE_URL ?? PUB.SUPABASE_URL ?? '').replace(/\/$/, ''), SB_KEY = process.env.SUPABASE_ANON_KEY ?? PUB.SUPABASE_ANON_KEY ?? '';
const AUTH_ON = !!(SB_URL && SB_KEY);
// 확인된 로그인이면 { id: 계정 id, pro }, 아니면 { id: '', pro: false }(게스트). 계정 서버가 답하지 않아 확인을 못 했으면 lost. 토큰 속 id는 계정 서버가 토큰을 받아 준 뒤에만 읽어요
async function whoIs(req) {
  const guest = { id: '', pro: false }, lost = { ...guest, lost: true }, m = /^Bearer ([\w.-]{20,4000})$/.exec(String(req.headers.authorization || ''));
  if (!AUTH_ON || !m) return guest;
  try {
    const r = await fetch(`${SB_URL}/rest/v1/rpc/is_pro`, { method: 'POST', headers: { apikey: SB_KEY, authorization: `Bearer ${m[1]}`, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(3000) });
    if (!r.ok) return r.status >= 500 ? lost : guest;
    const pro = (await r.json()) === true, { sub } = JSON.parse(Buffer.from(m[1].split('.')[1] || '', 'base64url').toString('utf8'));
    return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(sub)) ? { id: String(sub).toLowerCase(), pro } : guest;
  } catch { return lost; }
}

// 서버가 켜져 있는 동안만 세는 간단한 카운터예요. 무료 한도를 지키는 1차 방어선이고,
// 진짜 상한은 Google AI Studio 쪽 무료 한도가 막아 줍니다.
// all 전체 · guest 게스트 전체 · by 사람마다 성공한 횟수 · tries 사람마다 실패까지 더한 횟수 · ip 게스트의 인터넷 주소마다
const box = { day: '', all: 0, guest: 0, by: new Map(), tries: new Map(), ip: new Map() };
// 같은 질문에는 저장해 둔 답을 돌려줘요. Gemini를 다시 부르지 않고, 하루 횟수도 쓰지 않아요.
const memo = new Map(), MEMO_MAX = 300, MEMO_MS = 7 * 864e5;
const memoGet = k => { const v = memo.get(k); if (!v) return null; if (Date.now() - v.at > MEMO_MS) { memo.delete(k); return null; } memo.delete(k); memo.set(k, v); return v.out; };
const memoSet = (k, out) => { if (!k) return; memo.set(k, { at: Date.now(), out }); while (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value); };
// 로그인한 사람은 계정 id로만 세요. 같은 학교 와이파이를 쓰는 학생끼리 서로 막지 않게 주소는 보지 않아요.
// 게스트(로그인이 끊긴 학생, 예전 버전 앱)도 쓸 수 있지만 주소당 하루 몫이 있고, 게스트를 모두 합쳐 전체 몫의 절반까지만 써요.
// 쓸 수 있으면 ''를, 막히면 이유를 돌려줘요: 'user'(이 사람의 하루 몫) · 'fail'(실패가 너무 많음) · 'all'(서비스 전체 몫) · 'guest'(게스트 전체 몫) · 'ip'(이 주소의 게스트 몫)
// lost(로그인했지만 지금 확인이 안 되는 사람)는 게스트 몫을 쓰되, 같은 학교 학생끼리 막히지 않게 주소 한도를 따로 넉넉하게 세요
function allow(who, cap, ip = null, lost = false) {
  // 하루는 한국 시각 기준(밤 12시에 새로 세요). 화면이 "오늘 밤 12시에 다시"라고 알려 주는 것과 맞춰요
  const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  if (box.day !== d) { box.day = d; box.all = box.guest = 0; box.by.clear(); box.tries.clear(); box.ip.clear(); }
  const n = box.by.get(who) || 0, t = box.tries.get(who) || 0, guest = ip !== null, at = lost ? 'lost ' + ip : ip, a = guest ? box.ip.get(at) || 0 : 0;
  if (box.all >= DAILY_CAP) return 'all';
  if (n >= cap) return 'user';
  if (t >= cap * TRY_TIMES) return 'fail';
  if (guest && AUTH_ON && box.guest >= Math.ceil(DAILY_CAP / 2)) return lost ? 'lost' : 'guest';
  if (guest && a >= (lost ? Math.max(PER_IP, Math.ceil(DAILY_CAP / 3)) : PER_IP)) return lost ? 'lost' : 'ip';
  box.by.set(who, n + 1); box.tries.set(who, t + 1); box.all++;
  if (guest) { box.ip.set(at, a + 1); box.guest++; }
  return '';
}
// 실패한 요청은 그 사람의 하루 몫에서 빼요. AI 쪽이 고장 나 답을 못 받은 것(down)이면 전체 몫도 돌려줘요.
// 주소·시도 횟수는 그대로 둬서, 고장 중에 계속 누르는 것은 막아요
function refund(who, down, guest) {
  const n = box.by.get(who) || 0; if (n > 0) box.by.set(who, n - 1);
  if (down && box.all > 0) box.all--;
  if (down && guest && box.guest > 0) box.guest--;
}
const BLOCKED = {
  all: '오늘은 AI 이용자가 많아 전체 한도에 도달했습니다. 내일 다시 이용해 주세요',
  user: '오늘 AI 사용 횟수를 모두 사용했습니다. 내일 다시 이용해 주세요',
  fail: '오늘은 답변하지 못한 요청이 많아 더 사용할 수 없습니다. 내일 다시 이용해 주세요',
  guest: '오늘은 로그인하지 않은 이용자가 많습니다. 로그인한 뒤 다시 눌러 주세요',
  lost: '지금 로그인을 확인할 수 없습니다. 잠시 뒤 다시 눌러 주세요',
  ip: '지금 인터넷 연결에서 오늘 사용할 수 있는 횟수를 모두 사용했습니다. 로그인한 뒤 다시 눌러 주세요',
};

// 재시험 풀이에 "문제를 바꿔/수정" 같은 말이 있으면 문항과 풀이가 서로 안 맞는 것이라 빼요(실제 호출에서 나온 경우)
const MIDFIX = /수정하거나|수정합니다|수정하겠|변경합니다|변경하겠|단순화하여|(문제|문항)(을|를) (바꿔|바꾸겠|바꿉니다|고쳐|고치겠|고칩니다)|(문제|문항)로 (수정|변경|바꿔|바꾸|고쳐)/;
const j = v => clip(JSON.stringify(v ?? null), 1500);
// 사진은 JPG·PNG만, 원본 1.5MB(base64 약 2MB)까지. 파일 머리 바이트로도 확인해요
const IMG_MAX = 2_000_000;
const mimeOf = p => (p.mime === 'image/png' ? 'image/png' : 'image/jpeg');
function badImage(p) {
  if (!p.image) return '';
  if (p.mime != null && p.mime !== 'image/jpeg' && p.mime !== 'image/png') return 'JPG 또는 PNG 사진만 보낼 수 있습니다';
  if (typeof p.image !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(p.image)) return '사진을 읽을 수 없습니다';
  if (p.image.length > IMG_MAX) return '사진이 너무 커요. 1.5MB 이하로 보내 주세요';
  if (!(mimeOf(p) === 'image/png' ? p.image.startsWith('iVBORw0KGgo') : p.image.startsWith('/9j/'))) return 'JPG 또는 PNG 사진만 보낼 수 있습니다';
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
  if (f.length > SCAN_IMGS + 1) return SCAN_BIG;
  if (p.questionFileCount != null && (!Number.isInteger(p.questionFileCount) || p.questionFileCount < 1 || p.questionFileCount > f.length || !!p.keyFiles !== (p.questionFileCount < f.length))) return '시험지와 정답지 파일 구분을 확인해 주세요';
  let imgs = 0, pdfs = 0, total = 0;
  for (const x of f) {
    if (!x || typeof x !== 'object' || !Object.hasOwn(MAGIC, x.mime)) return 'JPG·PNG 사진 또는 PDF만 올릴 수 있습니다';
    if (typeof x.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(x.data)) return '파일을 읽을 수 없습니다';
    if (!x.data.startsWith(MAGIC[x.mime])) return 'JPG·PNG 사진 또는 PDF만 올릴 수 있습니다';
    if (x.mime === 'application/pdf') { pdfs++; if (x.data.length > SCAN_PDF) return SCAN_BIG; } else imgs++;
    total += x.data.length;
  }
  if (imgs > SCAN_IMGS || pdfs > 1 || total > SCAN_MAX) return SCAN_BIG;
  return '';
}
// 본문 전체 6MB(사진·PDF 합계 3.5~4MB + 글), 사진·파일을 뺀 글 부분은 합계 120KB까지.
// 앱은 글을 대부분 수백~수천 자로 줄여 보내서 정상 사용은 닿지 않아요. AI를 부르기 전에 걸러요.
const BODY_MAX = 6_000_000, TEXT_MAX = 120_000;
function tooBig(req, p) {
  const len = +req.headers?.['content-length'];
  if (len > BODY_MAX) return SCAN_BIG;
  let n = 0;
  const walk = (v, d) => {
    if (n > TEXT_MAX || d > 8) { n = TEXT_MAX + 1; return; }
    n++; // 숫자·빈 배열·빈 객체가 수십만 개여도 텍스트 한도를 피할 수 없습니다.
    if (typeof v === 'string') n += v.length;
    else if (typeof v === 'number' || typeof v === 'boolean') n += String(v).length;
    else if (Array.isArray(v)) { for (const x of v) { walk(x, d + 1); if (n > TEXT_MAX) break; } }
    else if (v && typeof v === 'object') for (const k of Object.keys(v)) { n += k.length; walk(v[k], d + 1); if (n > TEXT_MAX) break; }
  };
  for (const k of Object.keys(p)) {
    n += k.length;
    if (k !== 'image' && k !== 'files') walk(p[k], 0);
    if (n > TEXT_MAX) break;
  }
  if (Array.isArray(p.files)) for (const f of p.files) {
    n++;
    if (f && typeof f === 'object') for (const k of Object.keys(f)) if (k !== 'data') { n += k.length; walk(f[k], 1); if (n > TEXT_MAX) break; }
    if (n > TEXT_MAX) break;
  }
  return n > TEXT_MAX ? '보내는 내용이 너무 길어요. 줄여서 다시 눌러 주세요' : '';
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
// AI가 준 구조를 믿지 않고 다시 확인해요: 최대 100문항, 선지 4·5개, 배점 0~1000점·소수 둘째 자리
export function cleanScan(o) {
  const qs = new Map();
  for (const x of (Array.isArray(o?.questions) ? o.questions : []).slice(0, 300)) {
    const n = ['string','number'].includes(typeof x?.n) ? +x.n : NaN;
    if (!Number.isInteger(n) || n < 1 || n > 100) continue;
    const type = x?.type === 'short' ? 'short' : 'mc';
    const choices = type === 'mc' ? (x?.choices === 4 || x?.choices === '4' ? 4 : 5) : null;
    let unsure = !!x?.unsure || !['mc','short'].includes(x?.type), answer = clip(x?.answer, 20).trim().replace(/[①-⑤]/g, c => '①②③④⑤'.indexOf(c) + 1);
    if (type === 'mc') { if (!/^[1-5]$/.test(answer) || +answer > choices) { answer = ''; unsure = true; } }
    else if (!/^\d{1,3}$/.test(answer)) { answer = ''; unsure = true; } else answer = String(+answer);
    const pt = clip(x?.points, 20).trim();
    const points = /^\d+(?:\.\d{1,2})?$/.test(pt) && +pt <= 1000 ? +pt : null;
    if (points == null && x?.points != null && x.points !== '') unsure = true;
    if (qs.has(n)) { const old = qs.get(n); old.unsure = true; if (old.answer !== answer || old.type !== type) old.answer = ''; if (old.points !== points) old.points = null; continue; }
    qs.set(n, { n, type, choices, points, answer, unsure });
  }
  const questions = [...qs.values()].sort((a, b) => a.n - b.n);
  const m = ['number','string'].includes(typeof o?.minutes) ? Math.round(+o.minutes) : NaN;
  return { subject: clip(o?.subject, 20).trim(), minutes: Number.isFinite(m) && m >= 5 && m <= 300 ? m : null, questions };
}


// ───────── 실전쌤 학습 도구 (개념 퀴즈·영단어·시간 배분·시험 불안·서술형 첨삭·요약 노트) ─────────
const SAFE = `실제 기출 문제나 교재 문장을 그대로 베끼지 마세요. 확실하지 않은 사실은 지어내지 말고 모른다고 하세요.`;
export const CRISIS_RE = /자살|자해|죽고\s*싶|죽어\s*버리|죽을\s*래|죽을까|살기\s*싫|살고\s*싶지\s*않|사라지고\s*싶|없어지고\s*싶|목숨|극단적|손목|뛰어내리|유서|목을\s*매/;
export const CRISIS_NOTE = '**지금 많이 힘들다면 혼자 견디지 말아 주세요.** 자살예방상담전화 **109**나 청소년상담 **1388**에 전화하면 상담 선생님과 바로 이야기할 수 있어요. 위급하면 **112**나 **119**에 연락하고, 곁에 있는 어른에게도 꼭 알려 주세요.';
const S = (type, extra = {}) => ({ type, ...extra });
const AI_SCHEMA = {
  // 재시험: 풀이(work) → 나온 값(value) → 보기 번호(answer) 차례로 쓰게 해서 정답이 틀리는 일을 줄여요. AI는 이 차례대로 써요. 개념 퀴즈는 _quiz.js
  vocab: S('OBJECT', { properties: { words: S('ARRAY', { items: S('OBJECT', { properties: { word: S('STRING'), meaning: S('STRING'), example: S('STRING'), exampleKo: S('STRING') }, required: ['word', 'meaning', 'example', 'exampleKo'] }) }) }, required: ['words'] }),
  essay: S('OBJECT', { properties: { criteria: S('ARRAY', { items: S('OBJECT', { properties: { name: S('STRING'), level: S('STRING', { enum: ['좋음', '보통', '부족'] }), comment: S('STRING') }, required: ['name', 'level', 'comment'] }) }), good: S('ARRAY', { items: S('STRING') }), fix: S('ARRAY', { items: S('STRING') }), rewrite: S('STRING') }, required: ['criteria', 'good', 'fix', 'rewrite'] }),
  summary: S('OBJECT', { properties: { title: S('STRING'), points: S('ARRAY', { items: S('STRING') }), traps: S('ARRAY', { items: S('STRING') }) }, required: ['title', 'points', 'traps'] }),
  retest: S('OBJECT', { properties: { questions: S('ARRAY', { items: S('OBJECT', { properties: { q: S('STRING'), choices: S('ARRAY', { items: S('STRING') }), work: S('STRING'), value: S('STRING'), answer: S('INTEGER') }, required: ['q', 'choices', 'work', 'value', 'answer'] }) }) }, required: ['questions'] }),
};
const strs = (a, max, n) => (Array.isArray(a) ? a : []).map(x => line(x, n)).filter(Boolean).slice(0, max);
// 풀이에서 나온 값과 고른 보기 번호를 견줘요. 값이 다른 보기와 같으면 번호를 잘못 옮긴 것이라 그 번호로 고치고, 보기에 없는 값이거나 같은 보기가 둘이면 0(버릴 문항)
const fixPick = (value, choices, n) => { const c = pickCheck(clip(value, 120), choices, n); return c.why === 'other' ? c.at : c.why === 'none' || c.why === 'dup' ? 0 : n; };
// AI가 준 JSON을 그대로 믿지 않고 모양을 다시 확인해요. 문제가 있으면 { error } 를 돌려줘요
export function cleanAI(kind, o, p = {}) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { error: 'AI 답변 형식이 올바르지 않습니다. 다시 눌러 주세요' };
  if (kind === 'vocab') {
    // 지문을 붙여 넣었으면 그 지문에 나온 단어만 남겨요(파생어를 더해 오는 일이 있어요)
    const seen = new Set(), words = [], from = isPassage(p.text) ? clip(p.text, 2000) : '';
    for (const x of Array.isArray(o.words) ? o.words : []) {
      const word = line(x?.word, 40), key = word.toLowerCase();
      if (!/^[A-Za-z][A-Za-z' -]*[A-Za-z]$/.test(word) || seen.has(key) || (from && !inPassage(word, from))) continue;
      const w = { word, meaning: line(x?.meaning, 80), example: line(x?.example, 200), exampleKo: line(x?.exampleKo, 200) };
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

// 시간은 서버가 분으로 바꿔 보내요. 초로 보내면 "2700초를 2100초로"처럼 답해요
const TIME_RULE = '시간은 "45분", "1분 30초"처럼 말하고, 전체를 초로 바꿔 쓰지 않아요.';
const paceText = o => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).slice(0, 12).map(([k, v]) => [k, Number.isFinite(+v) ? minText(v) : '-'])) : null);
function buildTools(kind, p) {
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
${SAFE}
JSON으로만 답하세요: {"words":[{"word":"","meaning":"","example":"","exampleKo":""}]}` }],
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

// "41~45번 20%" 같은 구간 이름에서 마지막 문항 번호
// 시험까지 남은 날(0~365). 날짜가 없으면 null
const daysOf = p => (p.days != null && p.days !== '' && Number.isFinite(+p.days) ? Math.max(0, Math.min(365, Math.round(+p.days))) : null);
// 오개념 풀이(misread)에 담을 내용. 답에 그대로 옮겨 쓰면 지워요
const MISREAD = [
  '첫 칸에는 학생이 어떤 개념이나 조건을 잘못 봤을지 한두 가지를 문항의 식이나 낱말을 들어 써요',
  '확실하지 않은 일이니 "~로 본 것 같습니다"처럼 추측으로 써요',
  '둘째 칸에는 선생님이 칠판에 그대로 옮겨 적을 수 있는 식이나 문장을 한두 줄로 써요',
  '셋째 칸에는 같은 오해가 있으면 틀리는 새 객관식 문항 하나를 보기 ①~⑤까지 써요. 원래 문항은 베끼지 않아요',
  '셋째 칸의 문항은 쓰기 전에 직접 풀어서 맞는 보기가 정확히 하나인지 확인해요',
];
const lastQ = bins => Math.max(0, ...(Array.isArray(bins) ? bins : []).map(b => +(/~\s*(\d+)번/.exec(String(b))?.[1] || 0)));
// 풀이를 다 쓴 뒤 나온 값을 적고, 그다음 정답을 고르게 해요. 검산·보기 줄은 서버가 견준 뒤 지워요(_answer.js의 checkSolve)
const CHECK = '검산: (풀이 끝에 나온 값이나 답의 내용만. 보기 번호는 쓰지 말아요)';
const SHOWN = '보기: (객관식이면 사진의 보기를 ① … ② … ③ … ④ … ⑤ … 한 줄로 그대로. 단답형이면 이 줄은 빼요)';
const FORM = { mc: '①~⑤ 중 하나', short: '숫자 하나' };
const NEWQ = (m, form = '') => `연습 문제의 풀이를 짧게 먼저 쓰고, ${m ? '"검산: (나온 값만)" 줄을 쓴 다음, ' : ''}맨 끝 줄에 "정답: (${FORM[form] || '객관식이면 ①~⑤ 중 하나, 단답형이면 숫자 하나'})"를 써요. 풀이에는 식이나 근거를 써요. 연습 문제는 쓰기 전에 끝까지 풀어 보고 답이 보기에 정확히 하나 있는지 확인한 것만 내요. 풀이 도중에 문제나 보기를 바꾸지 않아요.`;
export function build(kind, p) {
  if (Object.hasOwn(MORE_EMPTY, kind)) return buildMore(kind, p);
  if (Object.hasOwn(AI_EMPTY, kind)) return buildTools(kind, p);
  if (kind === 'omrscan') {
    const parts = p.files.map(x => ({ inline_data: { mime_type: x.mime, data: x.data } }));
    const kt = clip(p.keyText, 3000).trim();
    const count = p.questionFileCount, split = Number.isInteger(count) && count >= 1 && count <= p.files.length ? `\n파일 순서: 앞 ${count}개는 시험지, 나머지 ${p.files.length - count}개는 정답지입니다.` : '';
    parts.push({ text: `첨부한 파일은 학생이 직접 올린 시험지${p.keyFiles ? '와 정답지' : ''}예요.${split}${kt ? `\n학생이 적은 정답:\n${kt}` : ''}
이 시험의 답안지(OMR)를 만들 수 있게 구조만 읽어 주세요. 문제를 풀지 말고, 정답은 정답지나 학생이 적은 정답에서만 가져오세요.
- subject: 과목 이름 추정(20자 이내)
- minutes: 시험지에 시험 시간이 적혀 있으면 분, 없으면 null
- questions: 문항마다 n(번호), type('mc' 객관식 또는 'short' 단답형·서답형 숫자), choices(객관식 선지 수 4 또는 5), points(문항 옆 배점이 인쇄돼 있으면 그 숫자, 없으면 null), answer(객관식은 1~5 숫자 하나, 단답형은 0~999 정수; 모르면 빈 문자열), unsure(번호·유형·정답을 확실히 읽지 못했으면 true)
최대 100문항. 지어내지 말고, 읽을 수 없는 것은 비우고 unsure를 true로 하세요.
JSON으로만 답하세요: {"subject":"","minutes":null,"questions":[{"n":1,"type":"mc","choices":5,"points":null,"answer":"3","unsure":false}]}` });
    return { parts, max: 8000, json: true, schema: SCAN_SCHEMA, temp: 0.1, copy: true };
  }
  if (kind === 'explain') {
    const m = isMath(p.subject);
    const t = `${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''} ${+p.q || '?'}번 문항을 틀렸어요.
내 답: ${clip(p.mine, 10)} / 정답: ${clip(p.answer, 10)}${p.unit ? ` / 단원: ${clip(p.unit, 30)}` : ''}${p.memo ? `\n내 메모: ${clip(p.memo, 400)}` : ''}
${p.image ? `첨부한 사진이 그 문제예요. 먼저 직접 풀어 보고 아래 순서와 제목 그대로 써 주세요. 풀이에서 나온 답이 위의 정답과 다르면 억지로 맞추지 말고 나온 그대로 써요.
**1. 단계별 풀이**: 풀이를 1), 2), 3)… 단계로.
${m ? `${CHECK}\n${SHOWN}\n` : ''}정답: (객관식이면 ①~⑤ 중 하나, 단답형이면 숫자 하나만)
**2. 핵심 개념**: 이 문제가 묻는 개념 한두 줄.
**3. 함정**: 내 답(${clip(p.mine, 10)})이 나오기 쉬운 이유와 출제자가 판 함정.
**4. 비슷한 연습 문제**: 같은 개념, 숫자와 상황을 바꾼 새 문제 1개(기출 베끼기 금지).
그다음 줄에 --- 만 쓰고, 그 아래에 ${NEWQ(false)} 800자 안팎.` : '문제 사진은 없어요. 이 정보로 틀린 이유로 흔한 경우와, 다시 풀 때 점검할 것을 알려 주세요.\n마지막에 비슷한 실수를 막는 습관 한 가지를 적어 주세요. 400자 안팎.'}`;
    const parts = [{ text: t }];
    if (p.image) parts.unshift({ inline_data: { mime_type: mimeOf(p), data: p.image } });
    return { parts, max: p.image ? 1800 : 900, think: p.image && m ? 'low' : '' };
  }
  if (kind === 'diagnose') {
    return { parts: [{ text: `과목: ${clip(p.subject, 30)}\n최근 점수(날짜 점수 소요시간): ${j(p.scores)}\n목표 점수: ${j(p.target)}\n문항 구간별 오답률: ${j(p.bins)}\n오답노트 약한 단원(단원, 개수): ${j(p.units)}\n이번 주 순공: ${clip(p.study, 20)}\n${areaNote(p.subject, lastQ(p.bins))}\n\n이 기록으로 지금 약점을 3가지 이내로 진단하고, 다음 일주일 동안 할 일을 구체적으로 3개 제안해 주세요. ${TIME_RULE} 350자 안팎.` }], max: 800 };
  }
  if (kind === 'similar') {
    const t = `${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''}${p.unit ? ` · 단원 ${clip(p.unit, 30)}` : ''}에서 ${+p.q || '?'}번을 틀렸어요(정답 ${clip(p.answer, 10)}).
${p.image ? '첨부한 사진의 문제와 같은 개념·비슷한 난이도로' : '이 단원의 수능형으로'} 새 연습 문제 1개를 만들어 주세요. 실제 기출을 그대로 베끼지 말고 숫자와 상황을 바꿔 주세요.
${p.short ? '답이 자연수 하나인 단답형으로.' : '①~⑤ 다섯 선택지 객관식으로.'}
형식: 먼저 문제만 쓰고, 그다음 줄에 --- 만 쓰고, 그 아래에 ${NEWQ(isMath(p.subject), p.short ? 'short' : 'mc')}`;
    const parts = [{ text: t }];
    if (p.image) parts.unshift({ inline_data: { mime_type: mimeOf(p), data: p.image } });
    return { parts, max: 1100, think: isMath(p.subject) ? 'low' : '' };
  }
  // 문제 사진 풀이 (#28): 처음엔 수학 한 과목만. 사진은 이 요청에만 쓰고 어디에도 남기지 않아요(캐시 키도 해시만)
  // 비슷한 문제는 similar와 같은 형식(문제 → --- → 정답과 풀이)이라 오답노트에서 같은 모양으로 보여요
  if (kind === 'photosolve') {
    if (!p.image) return null;
    const t = `첨부한 사진은 학생이 찍은 고등 수학 문제예요(수능·내신 범위).${p.mine ? ` 학생이 고른 답: ${clip(p.mine, 10)}` : ''}
아래 형식과 제목 그대로 써 주세요. 수식은 LaTeX 말고 x^2, √, ∫, ≤ 같은 보통 글자로 써요. 학생이 고른 답이 있어도 그 답에 맞추지 말고 직접 풀어요.
문제: (사진 속 문제의 핵심을 40자 안쪽 한 줄로)
**1. 단계별 풀이**: 1), 2), 3)… 단계로. 계산을 건너뛰지 말아요.
**2. 핵심 개념**: 이 문제가 묻는 개념 한두 줄.
${CHECK}
${SHOWN}
**정답**: 객관식이면 ①~⑤ 중 하나, 단답형이면 숫자 하나만.
그다음 줄에 === 만 쓰고, 그 아래에 같은 개념·비슷한 난이도의 새 연습 문제 1개를 써요. 기출을 그대로 베끼지 말고 숫자와 상황을 바꿔요. 원래 문제가 객관식이면 ①~⑤ 다섯 선택지 객관식, 단답형이면 답이 자연수 하나인 단답형으로.
연습 문제 다음 줄에 --- 만 쓰고, 그 아래에 ${NEWQ(true)}
사진이 수학 문제가 아니거나 문제를 읽을 수 없으면 다른 말 없이 "수학 문제를 읽지 못했습니다" 한 줄만 써요. 모두 합쳐 1000자 안쪽.`;
    return { parts: [{ inline_data: { mime_type: mimeOf(p), data: p.image } }, { text: t }], max: 2200, temp: 0.3, think: 'low' };
  }
  if (kind === 'review') {
    const wrong = (Array.isArray(p.wrong) ? p.wrong : []).slice(0, 45).map(w => clip(w, 40)), total = Math.max(0, Math.min(200, Math.round(+p.total) || 0)), bins = {};
    for (const w of wrong) { const q = parseInt(w, 10), s = Math.floor((q - 1) / 10) * 10; if (q > 0) { const k = `${s + 1}~${Math.min(s + 10, total || s + 10)}번`; bins[k] = (bins[k] || 0) + 1; } }
    const redo = wrong.slice(0, 2).map(w => parseInt(w, 10)).filter(q => q > 0).map(q => `${q}번`).join(', ');
    return { parts: [{ text: `방금 본 모의고사 결과예요.\n과목: ${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''}\n점수: ${+p.score || 0}/${+p.max || 100}, 맞은 문항 ${+p.right || 0}/${+p.total || 0}\n걸린 시간: ${clip(p.used, 10)}${p.limit ? ` / 제한 ${clip(p.limit, 10)}` : ''}(분:초), 답 고친 횟수 ${+p.edits || 0}\n틀린 문항: ${j(wrong)}\n10문항 구간별 틀린 수: ${j(bins)}\n구간별 걸린 시간(분:초): ${j(p.pace)}\n지난번 점수: ${clip(p.prev, 15) || '없음'}, 목표: ${clip(p.target, 10) || '없음'}\n${areaNote(p.subject, total, clip(p.choice, 20))}\n\n위 숫자만 근거로 총평을 써 주세요: 잘한 점 1개, 틀린 번호가 몰린 구간으로 본 약점, 시간 운영 조언, 다음 시험 전까지 할 일 3개. 문항 내용은 모르니 틀린 까닭을 단정하지 말고, 할 일은 ${redo ? `"${redo} 시간을 재지 않고 다시 풀기"처럼 ` : ''}바로 할 수 있게 써요. ${TIME_RULE} 300자 안팎.` }], max: 700 };
  }
  if (kind === 'ask') {
    const t = `과목: ${clip(p.subject, 20)}\n질문: ${clip(p.question, 600) || '(사진 속 문제를 풀어 주세요)'}\n${p.image ? '첨부 사진은 학생이 보낸 문제나 필기예요. 정답만 주지 말고 단계별로 풀이해 주세요.' : '개념을 고등학생 눈높이로 예시와 함께 설명해 주세요. 정의나 결론부터 쓰고, 예시는 숫자나 문장을 넣어 하나만 들어요.'} 500자 안팎.`;
    const parts = [{ text: t }];
    if (p.image) parts.unshift({ inline_data: { mime_type: mimeOf(p), data: p.image } });
    return { parts, max: 1200, think: p.image || isMath(p.subject) ? 'low' : '' };
  }
  if (kind === 'plan') {
    return {
      parts: [{ text: `D-day: ${clip(p.dday, 30)}\n목표 점수: ${j(p.targets)}\n최근 점수: ${j(p.latest)}\n아직 못 푼 오답(과목·단원, 개수): ${j(p.weak)}\n지난 7일 과목별 공부(분): ${j(p.week)}\n오늘 이미 적은 할 일: ${j(p.done)}\n\n오늘 할 공부를 3~6개 짜 주세요. 이미 적은 할 일과 겹치지 않게, 약한 곳과 덜 공부한 과목을 먼저 넣고, 각 항목은 30자 이내의 구체적인 행동으로, 명사형으로 끝내요(예: 수학 오답 5문항 다시 풀기). note는 왜 이 순서인지 해요체 한두 문장으로 쓰고, 인사나 응원은 넣지 않아요.\nJSON으로만 답하세요: {"items":[{"t":"할 일","min":분}],"note":""}` }],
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
    return { parts: [{ text: `오답노트 기록이에요 (개인 정보 없음).\n틀린 이유별 문항 수: ${j(p.tags)}\n과목별 틀린 번호(최근 시험): ${j(p.wrong)}\n최근 점수: ${j(p.scores)}\n\n자주 반복되는 오답 원인을 가장 중요한 것부터 3개 골라 주세요. 각각 1) 원인 2) 왜 그렇게 보는지(위 숫자 근거) 3) 바로 할 수 있는 구체적인 고치는 법 하나를 써 주세요. 기록에 없는 사실은 지어내지 마세요. ${areaNote('', 0)} 300자 안팎.` }], max: 800 };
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
    const D = planDays(daysOf(p)), known = Object.entries(p.bins && typeof p.bins === 'object' ? p.bins : {}).slice(0, 8).map(([k, v]) => [clip(k, 20), areaNote(k, lastQ(v))]).filter(([, t]) => t.startsWith('문항 구간'));
    return { parts: [{ text: `과목별 최근 점수와 흐름: ${j(p.subjects)}\n10문항 구간별 오답률: ${j(p.bins)}\n${daysOf(p) != null && p.exam ? `다음 시험: ${clip(p.exam, 30)}\n` : ''}${D.note}\n${known.length ? known.map(([k, t]) => `${k} ${t}`).join('\n') + '\n나머지 과목은 ' : ''}${areaNote('', 0)}\n\n1) 가장 약한 과목·구간을 약한 순서로 3개까지 쓰고 근거를 한 줄씩 붙여 주세요. 번호는 1, 2, 3으로만 써요.\n2) 날짜별 계획을 하루에 한 줄씩 써 주세요. 줄 머리는 이 이름을 그대로 써요: ${D.label.join(', ')}. 날마다 약한 곳을 먼저 넣고, 무엇을 몇 문항 또는 몇 분 할지 적어요.\n400자 안팎.` }], max: 1000 };
  }
  if (kind === 'coach') {
    const n = (v, hi) => Math.max(0, Math.min(hi, Math.round(+v || 0)));
    const arr = (a, k) => (Array.isArray(a) ? a : []).slice(0, k);
    const pace = arr(p.pace, 12).map(x => ({ from: n(x?.s, 200), to: n(x?.e, 200), time: x?.sec == null ? null : minText(n(x.sec, 36000)) }));
    const sum = {
      subject: clip(p.subject, 20), score: n(p.score, 1000), max: n(p.max, 1000) || 100, grade: n(p.grade, 9) || null, used: minText(n(p.used, 36000)), limit: n(p.limit, 36000) ? minText(n(p.limit, 36000)) : null, medianPerQuestion: n(p.median, 3600) ? minText(n(p.median, 3600)) : null,
      wrong: arr(p.wrong, 40).map(q => n(q, 200)).filter(Boolean),
      timeTraps: arr(p.trap, 5).map(x => ({ q: n(x?.q, 200), time: minText(n(x?.sec, 3600)) })).filter(x => x.q),
      slow: arr(p.slow, 5).map(x => ({ q: n(x?.q, 200), time: minText(n(x?.sec, 3600)), correct: !!x?.ok })).filter(x => x.q),
      pace, mistakeTypes: arr(p.tags, 20).map(t => clip(t, 12)),
    };
    return { parts: [{ text: `방금 본 시험 요약이에요 (개인 정보 없음).\n${JSON.stringify(sum)}\n(used 걸린 시간, limit 제한 시간, medianPerQuestion 한 문항에 보통 쓴 시간, timeTraps 틀렸는데 오래 걸린 문항, slow 오래 걸린 문항, pace 구간별 걸린 시간)\n${areaNote(sum.subject, pace.at(-1)?.to)}\n\n이 숫자만 근거로 다음 세 가지를 써 주세요. 1) 이번 시험 한 줄 진단 2) 다음 시험 시간 전략 3가지(몇 분, 몇 번 문항처럼 구체적으로) 3) 복습 우선순위 3개. 영어로 된 이름(timeTraps 등)은 답에 쓰지 않아요. ${TIME_RULE} 마크다운 기호 없이 번호만 쓰고, 400자 안팎으로 짧게. 없는 사실은 지어내지 마세요.` }], max: 700 };
  }
  const arr = (a, k) => (Array.isArray(a) ? a : []).slice(0, k);
  // 학원 시험지 분석: 문항 글을 받아 문항마다 유형(단원·개념) 이름을 붙여요. 결과는 "번호|유형" 줄로
  if (kind === 'qtag') {
    const qs = arr(p.qs, 100).map(x => ({ n: Math.max(1, Math.min(100, Math.round(+x?.n || 0))), t: clip(x?.t, 260) })).filter(x => x.t);
    const known = arr(p.known, 20).map(t => clip(t, 16)).filter(Boolean);
    // 스캔한 시험지(글자 없는 PDF): 한 페이지 사진에서 문항 번호·유형·문항 핵심을 읽어요
    if (p.image) return { parts: [{ inline_data: { mime_type: mimeOf(p), data: p.image } }, { text: `과목: ${clip(p.subject, 20) || '모름'}\n첨부한 사진은 학원 자체 시험지의 한 페이지예요. 문제를 풀지 말고, 이 페이지에 보이는 문항마다 유형 이름을 붙여 주세요. 유형은 단원이나 핵심 개념으로 2~10자 한국어(예: 이차함수 최대최소, 관계대명사, 빈칸 추론). 비슷한 문항은 같은 이름을 써요.${known.length ? ` 이미 쓰는 유형: ${known.join(', ')}. 맞으면 이 이름을 그대로 써요.` : ''}\n다른 말 없이 한 줄에 하나씩 "번호|유형|문항 핵심" 형식으로만 써 주세요. 문항 핵심은 문제 글을 60자 안쪽으로 그대로 옮겨요. 번호가 안 보이는 문항은 빼요.` }], max: 2400, temp: 0.2, copy: true };
    if (!qs.length) return null;
    return { parts: [{ text: `과목: ${clip(p.subject, 20) || '모름'}\n학원 자체 시험지의 문항들이에요.\n${qs.map(q => `[${q.n}] ${q.t}`).join('\n')}\n\n문항마다 유형 이름을 하나씩 붙여 주세요. 유형은 단원이나 핵심 개념으로 2~10자 한국어(예: 이차함수 최대최소, 관계대명사, 빈칸 추론). 비슷한 문항은 같은 이름을 써서 유형이 8개를 넘지 않게 해 주세요.${known.length ? ` 이미 쓰는 유형: ${known.join(', ')}. 맞으면 이 이름을 그대로 써요.` : ''}\n다른 말 없이 한 줄에 하나씩 "번호|유형" 형식으로만 써 주세요.` }], max: 2400, temp: 0.2, copy: true };
  }
  // 학원: 반 학생 여럿이 같은 오답을 고른 문항. 왜 그 답에 끌렸을지, 수업에서 짚을 말, 오해를 가려낼 확인 문항 1개
  if (kind === 'misread') {
    const q = clip(p.q, 700).trim(), pick = Math.round(+p.pick), right = Math.round(+p.right), C = '①②③④⑤';
    if (q.length < 8 || !(pick >= 1 && pick <= 5) || !(right >= 1 && right <= 5) || pick === right) return null;
    const n = Math.max(0, Math.min(999, Math.round(+p.n) || 0)), k = Math.max(0, Math.min(n, Math.round(+p.k) || 0));
    return { parts: [{ text: `과목: ${clip(p.subject, 20) || '모름'}, 학년: ${clip(p.grade, 10) || '모름'}${p.type ? `, 유형: ${clip(p.type, 16)}` : ''}\n학원 시험 문항이에요(보기가 잘려 있을 수 있어요).\n${q}\n\n정답은 ${C[right - 1]}번인데 반 ${n}명 중 ${k}명이 ${C[pick - 1]}번을 골랐어요. 선생님이 다음 수업에서 짚어 줄 수 있게 선생님에게 쓰는 글이에요.

담을 내용(이 설명은 답에 옮겨 쓰지 않아요)
${MISREAD.map(t => `- ${t}`).join('\n')}

답은 아래 틀에 내용만 채워서 쓰고, 제목은 그대로 둬요. 인사말 없이 1번 제목부터 시작해요. 수식은 LaTeX 없이 글자로(1/9, x^2), 그리스 문자는 α, β 기호로, 굵은 글씨 없이 500자 안팎.
1. 왜 ${C[pick - 1]}번에 끌렸을까:
2. 수업에서 짚을 말:
3. 확인 문항:
---
(확인 문항의 한 줄 풀이)
${isMath(p.subject) ? '검산: (나온 값만)\n' : ''}정답: (①~⑤ 중 하나)` }], max: 1300, temp: 0.4, think: isMath(p.subject) ? 'low' : '' };
  }
  // 학원 학생 맞춤 재시험: 약한 유형의 비슷한 새 문항 5개
  if (kind === 'retest') {
    const types = arr(p.types, 3).map(t => clip(t, 16)).filter(Boolean);
    if (!types.length) return null;
    const samples = arr(p.samples, 4).map(t => clip(t, 260)).filter(Boolean);
    const v = Math.min(9, Math.max(0, parseInt(p.v, 10) || 0)); // 다시 만들기 횟수
    // 앞 세트 문항 첫 줄들. AI는 앞 세트를 기억하지 못해서, 겹치지 않게 하려면 직접 보여 줘야 해요
    const avoid = v ? arr(p.avoid, 10).map(t => clip(t, 160).replace(/\s+/g, ' ').trim()).filter(Boolean) : [];
    return { parts: [{ text: `과목: ${clip(p.subject, 20) || '모름'}, 학년: ${clip(p.grade, 10) || '모름'}\n학원 선생님이 나눠 줄 재시험지를 만들어요. 학생에게 말을 걸지 말고 시험지 문장(~하시오, ~은?)으로만 써요.\n이 학생이 약했던 유형: ${types.join(', ')}\n${samples.length ? `학생이 틀린 원래 문항(참고만, 그대로 베끼지 말 것):\n${samples.map((t, i) => `${i + 1}) ${t}`).join('\n')}\n` : ''}\n이 유형을 다시 연습할 새 객관식 문항 5개를 만들어 주세요. 원래 문항과 같은 개념·비슷한 난이도로, 숫자와 상황은 바꿔요. 5문항은 서로 다른 상황·물음으로 내요(같은 문장에 숫자만 바꾸지 않기).${v ? ` 이번이 ${v + 1}번째 세트라 앞에 만든 세트와 겹치지 않게 다른 상황·숫자·물음으로 내요.` : ''}${avoid.length ? `\n앞 세트 문항(같은 식·같은 물음을 다시 쓰지 말고, 이 유형의 다른 물음으로):\n${avoid.map(t => `- ${t}`).join('\n')}\n\n지킬 것:` : ''}\n- 문항마다 보기 5개(①~⑤ 기호 없이 내용만), 정답은 정확히 하나.\n- work에 먼저 직접 풀어 본 계산을 2~3줄로 쓰고, value에 거기서 나온 답을 보기에 적은 내용과 똑같이 쓴 다음(번호 말고), value와 같은 보기 번호(1~5)를 answer로 골라요. 맞는 보기가 없으면 문항을 고쳐요.\n- 수식은 LaTeX($, \\frac) 없이 1/9, x^2 처럼 글자로 써요. 그리스 문자는 α, β처럼 기호로 쓰고 한글로 풀어 쓰지 않아요. 굵은 글씨·꾸밈 말 없이.` }], max: 3600, json: true, schema: AI_SCHEMA.retest, temp: v ? 0.7 : 0.4, think: isMath(p.subject) ? 'low' : '' };
  }

  // 고교학점제 과목 선택(#course): 화면이 만든 과목 조합 2~3안을 보고 어떤 안이 맞을지 조언해요. 대학 권장 과목은 화면이 준 것만 써요
  if (kind === 'course') {
    const list = (a, k, n) => arr(a, k).map(t => clip(t, n).replace(/\s+/g, ' ').trim()).filter(Boolean);
    const plans = arr(p.plans, 3).map(x => ({ title: clip(x?.title, 20), sems: arr(x?.sems, 4).map(s => `${clip(s?.s, 5)}: ${list(s?.l, 8, 20).join(', ')}`), pros: list(x?.pros, 5, 120), cons: list(x?.cons, 5, 120) })).filter(x => x.title && x.sems.length);
    if (!plans.length) return null;
    const g = Math.max(1, Math.min(3, Math.round(+p.grade) || 1)), track = p.track === 'nat' ? '자연·공학·의약' : p.track === 'hum' ? '인문·사회·상경' : '아직 모름';
    const scores = Object.entries(p.scores && typeof p.scores === 'object' ? p.scores : {}).slice(0, 3).map(([k, v]) => `${clip(k, 4)} ${Math.max(0, Math.min(100, Math.round(+v) || 0))}%`).join(', ');
    const reco = list(p.reco, 8, 200), missing = list(p.missing, 12, 20);
    return { parts: [{ text: `고등학교 ${g}학년 학생의 고교학점제 과목 선택이에요 (개인 정보 없음, 2028 수능 대상).\n희망 계열: ${track}, 희망 학과: ${clip(p.major, 30) || '아직 모름'}${p.group ? `(${clip(p.group, 20)})` : ''}\n수능실전 모의고사 최근 평균: ${scores || '기록 없음'}${p.weak ? `, 가장 약한 영역: ${clip(p.weak, 4)}` : ''}\n앱이 만든 과목 조합:\n${plans.map((x, i) => `${i + 1}안 ${x.title}\n  ${x.sems.join('\n  ')}\n  장점: ${x.pros.join(' / ') || '-'}\n  단점: ${x.cons.join(' / ') || '-'}`).join('\n')}\n확인된 대학 권장 과목: ${reco.length ? reco.join(' | ') : '확인된 자료 없음(미확인)'}\n학교에 없는 권장 과목: ${missing.join(', ') || '없음'}\n\n이 학생에게 어떤 안이 맞을지 골라 이유를 2~3줄, 그 안에서 바꿔 볼 만한 과목 1~2개, 학교 진로 선생님에게 물어볼 질문 2개를 써 주세요. 위에 없는 대학 권장 과목이나 입시 규칙은 지어내지 말고, 모르면 확인이 필요하다고 써요. 2028 수능은 선택과목이 없고 미적분Ⅱ·기하는 수능 범위가 아니에요. 쉬운 해요체로, 마크다운 기호 없이 번호만, 400자 안팎.` }], max: 800, temp: 0.4 };
  }

  return null;
}

const JSON_ERR = { ...AI_JSON_ERR, omrscan: 'AI가 읽은 결과를 이해하지 못했습니다. 다시 눌러 주세요', cards: 'AI 카드를 읽을 수 없습니다. 다시 눌러 주세요', reflect: 'AI 복기 질문을 읽을 수 없습니다. 다시 눌러 주세요', plan: 'AI 계획을 읽을 수 없습니다. 다시 눌러 주세요', retest: 'AI가 문항을 만들지 못했습니다. 다시 눌러 주세요', lesson: 'AI 수업 메모를 읽을 수 없습니다. 다시 눌러 주세요' };
const END_ERR = {
  blocked: 'AI가 안전 기준 때문에 답변하지 않았습니다. 표현이나 사진을 바꿔 다시 시도해 주세요',
  copy: '이미 있는 글과 너무 비슷한 답이 나와 멈췄습니다. 내용을 조금 바꿔 다시 눌러 주세요',
  cut: '답변이 길어 끝까지 받지 못했습니다. 내용을 나눠서 다시 눌러 주세요',
  empty: 'AI가 빈 답변을 보냈습니다. 다시 눌러 주세요',
};
// JSON으로 받은 답을 kind마다 화면이 쓰는 모양으로 바꿔요. { out } 또는 { error }
function shape(kind, o, p) {
  if (kind === 'omrscan') { const out = cleanScan(o); return out.questions.length ? { out } : { error: 'AI가 문항을 찾지 못했습니다. 더 선명한 사진으로 다시 올려 주세요' }; }
  if (kind === 'lesson') return cleanLesson(o, p);
  if (kind === 'reflect') {
    const questions = (Array.isArray(o.questions) ? o.questions : []).slice(0, 3).map(x => ({ q: Math.max(0, Math.round(+x?.q || 0)), ask: clip(x?.ask, 160).trim() })).filter(x => x.ask);
    return questions.length ? { out: { questions } } : { error: 'AI가 복기 질문을 만들지 못했습니다. 다시 눌러 주세요' };
  }
  if (kind === 'cards') {
    const cards = (Array.isArray(o.cards) ? o.cards : []).slice(0, 15).map(x => ({ front: clip(x?.front, 120).trim(), back: clip(x?.back, 300).trim() })).filter(x => x.front && x.back);
    return cards.length ? { out: { cards } } : { error: 'AI가 카드를 만들지 못했습니다. 내용을 조금 더 붙여 주세요' };
  }
  if (kind === 'retest') {
    const C = '①②③④⑤', qs = (Array.isArray(o.questions) ? o.questions : []).slice(0, 5).map(x => {
      const ch = (Array.isArray(x?.choices) ? x.choices : []).slice(0, 5).map(c => clip(c, 80).replace(/^[①-⑤]\s*|\\/g, '').trim());
      return { q: clip(x?.q, 400).replace(/\\/g, '').trim(), ch, a: fixPick(x?.value, ch, Math.round(+x?.answer || 0)), w: clip(x?.work, 300).replace(/\\/g, '').replace(/\s+/g, ' ').trim() };
    }).filter(x => x.q && x.ch.length === 5 && x.ch.every(Boolean) && x.a >= 1 && x.a <= 5 && !MIDFIX.test(x.w));
    // 수학이면 한글로 풀어 쓴 알파·베타를 기호로 바꿔요(모델이 시킨 대로 안 할 때가 있어요)
    if (/수학/.test(String(p.subject))) for (const x of qs) { const g = t => t.replace(/알파(?!벳)/g, 'α').replace(/베타/g, 'β'); x.q = g(x.q); x.ch = x.ch.map(g); x.w = g(x.w); }
    if (qs.length < 3) return { error: JSON_ERR.retest };
    return { out: { text: qs.map((x, i) => `${i + 1}. ${x.q}\n${x.ch.map((c, k) => `${C[k]} ${c}`).join('\n')}`).join('\n\n') + '\n---\n' + qs.map((x, i) => `${i + 1}번 정답 ${C[x.a - 1]}  ${x.w}`).join('\n') } };
  }
  if (kind === 'quiz') { const questions = cleanQuiz(o, p).slice(0, 5); return questions.length ? { out: { questions, check: 'unchecked' } } : { error: QUIZ_ERR }; }
  if (Object.hasOwn(AI_JSON_ERR, kind)) return cleanAI(kind, o, p);
  return { out: { items: (Array.isArray(o.items) ? o.items : []).slice(0, 8).map(x => ({ t: clip(x?.t, 60), min: Math.max(0, Math.min(240, +x?.min || 0)) })).filter(x => x.t), note: ordinal(trimVoice(clip(o.note, 300))) } };
}
// 화면에 보낼 글자 수 한도. 넘으면 끝난 문장까지만 보내고 잘렸다고 적어요. coach는 화면(exam/coach.js)이 2000자까지 저장해요
const TEXT_LIMIT = { photosolve: 4500, explain: 4000, qtag: 6000, coach: 1900 }, SOLVE = new Set(['photosolve', 'explain', 'similar']);
// 말투와 표기 다듬기: 앞뒤 인사·응원, 옮겨 쓴 지시문, 초로 쓴 시험 시간, 영어 서수, 계획의 날짜 이름
const TIMED = new Set(['coach', 'pacecoach', 'review', 'diagnose', 'weakplan', 'mistakes']);
function polish(kind, text, p) {
  let t = kind === 'mental' ? text : trimVoice(dropEcho(text, kind === 'misread' ? MISREAD.flatMap(x => x.split('. ')) : []));
  if (TIMED.has(kind)) t = ordinal(secToMin(t));
  return kind === 'weakplan' ? fixPlanDays(t, daysOf(p)) : t;
}
// AI 답 하나를 정리해요: { out } 보낼 답 · { error, code } 실패 · again 다시 부르면 나아질 답 · why 풀이와 정답이 어긋난 까닭 · ans 풀이의 정답
export function settle(kind, a, p, job) {
  const cut = a.end === 'cut';
  if (!a.text) return { error: END_ERR[a.end] || END_ERR.empty, code: a.end === 'blocked' ? 422 : 502, again: cut || a.end === 'copy' };
  if (job.json) {
    // 시험지 OMR은 뒤쪽 문항이 조용히 빠지면 안 돼서 잘린 답을 쓰지 않아요
    const o = cut && kind === 'omrscan' ? null : readJson(a.text, cut), r = o ? shape(kind, o, p) : { error: cut ? END_ERR.cut : JSON_ERR[kind] };
    return r.error ? { error: r.error, code: 502, again: !o || ['retest', 'lesson'].includes(kind) } : { out: r.out };
  }
  if (kind === 'qtag') return { out: { text: cut || a.text.length > TEXT_LIMIT.qtag ? a.text.slice(0, TEXT_LIMIT.qtag).replace(/\n[^\n]*$/, '') : a.text } }; // 줄마다 읽는 답이라 끊긴 줄만 버려요
  const solve = SOLVE.has(kind) && (kind !== 'explain' || !!p.image), t = trimText(polish(kind, plainText(a.text), p), TEXT_LIMIT[kind] || 2400, cut);
  const c = solve ? checkSolve(kind, t.text, p.answer) : kind === 'misread' ? { ...checkSolve('similar', t.text), again: false } : { text: t.text, why: '' };
  if (c.why === 'open') { if (kind === 'similar') return { error: '문제를 끝까지 만들지 못했습니다. 다시 눌러 주세요', code: 502, again: true }; c.why = ''; }
  return { out: { text: c.text, ...(t.cut ? { cut: true } : {}), ...(c.why ? { check: c.why } : {}) }, why: c.why, ans: c.ans, again: solve && (t.cut || !!c.why) };
}
// Google의 하루 한도는 미국 태평양 시각 밤 12시에 새로 세요. 한국 시각으로 몇 시인지 알려 줘요(여름 오후 4시, 겨울 오후 5시)
export function resetAt(now = new Date()) {
  const la = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(now), kr = new Date(+now + 9 * 3600e3).getUTCHours(), at = (kr - la + 24) % 24;
  return `${kr >= at ? '내일' : '오늘'} 오후 ${at - 12}시`;
}
// 생각(thinking)에 쓴 토큰도 출력 한도에서 빠져요. 그만큼 한도를 더 줘서 답이 잘리지 않게 해요
const ROOM = { '': 800, low: 3000, medium: 6000 };

export default async function handler(req, res) {
  const t0 = Date.now(); // 로그인 확인까지 넣어 28초쯤에 끝내요. 앱은 30초에 기다리기를 멈춰요
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST 요청만 사용할 수 있습니다' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: '지금은 실전쌤을 사용할 수 없습니다. 잠시 뒤 다시 눌러 주세요' });

  let body = req.body;
  if (typeof body === 'string' && body.length > BODY_MAX) return res.status(413).json({ error: SCAN_BIG });
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: '요청을 읽을 수 없습니다' });
  const { kind, uid = '' } = body;
  if (typeof kind !== 'string' || !/^[a-z][a-z0-9-]{0,29}$/.test(kind)) return res.status(400).json({ error: '알 수 없는 요청입니다' });
  const payload = body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload) ? body.payload : {};
  if ((kind !== 'omrscan' && payload.files != null) || (kind === 'omrscan' && payload.image != null)) return res.status(400).json({ error: '요청 형식에 맞지 않는 파일입니다' });
  const bad = tooBig(req, payload) || (kind === 'omrscan' ? badScan(payload) : badImage(payload));
  if (bad) return res.status(bad === SCAN_BIG || bad.startsWith('보내는 내용') ? 413 : 400).json({ error: bad });
  let job;
  try { job = build(kind, payload); } catch { return res.status(400).json({ error: '요청을 읽을 수 없습니다' }); }
  if (!job) return res.status(400).json({ error: kind === 'reflect' ? '복기할 틀린 문항이 없습니다' : Object.hasOwn(AI_EMPTY, kind) ? AI_EMPTY[kind] : Object.hasOwn(MORE_EMPTY, kind) ? MORE_EMPTY[kind] : '알 수 없는 요청입니다' });

  // 캐시 키에는 사진 원본 대신 사진의 해시만 넣어요 (메모리 절약)
  // 시험지 파일도 원본이 아니라 해시만 캐시 키에 넣어요. 파일 바이트는 어디에도 남기지 않아요
  const scanKey = kind === 'omrscan' ? { files: payload.files.map(x => x.mime + ':' + createHash('sha256').update(x.data).digest('hex')), keyText: clip(payload.keyText, 3000), keyFiles: !!payload.keyFiles, questionFileCount: payload.questionFileCount ?? null } : null;
  const keyPayload = scanKey || (payload.image ? { ...payload, image: createHash('sha256').update(payload.image).digest('hex') } : payload);
  // 상담 문구와 답변은 사람 사이에서 공유하는 서버 메모에 넣지 않아요.
  const ck = kind === 'mental' ? null : createHash('sha256').update(MODEL + '|' + kind + '|' + JSON.stringify(keyPayload)).digest('hex');
  const cached = memoGet(ck);
  if (cached) return res.status(200).json({ ...cached, cached: true });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const me = await whoIs(req), userCap = me.pro ? PLUS_PER_USER : PER_USER, who = me.id ? `u:${me.id}` : `g:${clip(uid, 20)}|${ip}`;
  const blocked = allow(who, userCap, me.id ? null : ip, me.lost), day0 = box.day;
  // 위기 신호가 보이는 상담 글에는 횟수가 끝났거나 AI가 답을 못 해도 오류 대신 상담 연락처를 보내요(횟수는 세지 않아요)
  const sos = job.crisis ? { text: CRISIS_NOTE, crisis: true, cached: true } : null;
  if (blocked && sos) return res.status(200).json(sos);
  if (blocked) return res.status(429).json({ error: BLOCKED[blocked], reason: blocked, ...(blocked === 'user' ? { cap: userCap } : {}) });

  // 여기서부터 실패 응답(4xx·5xx)을 보내면 그 사람의 하루 몫을 되돌려요
  let refunded = false, down = false;
  const send = res.status.bind(res), giveBack = () => { if (refunded) return; refunded = true; if (box.day === day0) refund(who, down, !me.id); };
  res.status = c => { if (c >= 400) giveBack(); if (c >= 400 && sos) { const r = send(200); return { json: () => r.json(sos) }; } return send(c); };

  const left = () => 28000 - (Date.now() - t0);
  let calls = 0;
  const mkBody = (m, o, job) => {
    const v3 = /gemini-(?:[3-9]|\d\d)/.test(m), gc = { maxOutputTokens: Math.round(job.max * (o.more ? 1.5 : 1)) + ROOM[o.think] };
    // 3.x는 temperature를 보내지 말라는 공식 안내를 따라요. 글자를 그대로 옮기는 일(copy)만 낮게 둬요
    if (!v3 || job.copy) gc.temperature = job.temp ?? 0.5;
    if (job.json) gc.responseMimeType = 'application/json';
    if (job.schema) gc.responseSchema = job.schema;
    if (/2\.5/.test(m)) gc.thinkingConfig = { thinkingBudget: 0 }; else if (v3 && o.think) gc.thinkingConfig = { thinkingLevel: o.think };
    return JSON.stringify({ system_instruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: job.parts }], generationConfig: gc });
  };
  // 모델 하나를 불러 { status, text, end } 로 정리해요. gone 이 모델을 쓸 수 없음 · daily 하루 한도
  const read = async (m, o, j = job) => {
    calls++;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: mkBody(m, o, j), signal: AbortSignal.timeout(Math.max(3000, Math.min(25000, left()))),
    });
    if (r.ok) return { status: 200, m, ...readAnswer(await r.json()) };
    let t = ''; try { t = typeof r.text === 'function' ? await r.text() : JSON.stringify(await r.json()); } catch {}
    if (r.status === 400 && o.think && /thinking/i.test(t)) return read(m, { ...o, think: '' }, j); // 생각 단계를 고를 수 없는 모델
    return { status: r.status, m, gone: r.status === 404 || ([400, 403].includes(r.status) && /not found|not supported|is not available|unsupported model/i.test(t)), daily: /PerDay/i.test(t) };
  };
  // 무료 한도는 모델마다 따로 세요. 기본 모델이 한도(429)에 닿았거나, 없거나, 붐비면(500·503) 대체 모델로 한 번 더 불러요
  const answer = async (o, j) => {
    const a = await read(MODEL, o, j);
    if (a.status === 200 || MODEL === FALLBACK || !(a.gone || [429, 500, 503].includes(a.status))) return { ...a, limit: a.status === 429 };
    const b = await read(FALLBACK, o, j), full = [a, b].filter(x => x.status === 429);
    return { ...b, limit: b.status !== 200 && full.length > 0 && [a, b].every(x => x.gone || x.status === 429), daily: full.length > 0 && full.every(x => x.daily) };
  };

  try {
    const a = await answer({ think: job.think || '' });
    down = a.status !== 200;
    if (a.limit) return res.status(429).json({ error: a.daily ? `오늘 쓸 수 있는 AI 무료 한도를 모두 사용했습니다. ${resetAt()} 이후 다시 이용해 주세요` : '지금 AI 무료 한도에 도달했습니다. 잠시 뒤에 다시 시도해 주세요', reason: 'all' });
    if (a.status === 400 || a.status === 401 || a.status === 403) return res.status(502).json({ error: 'AI 설정에 문제가 있습니다. 잠시 뒤에 다시 시도해 주세요' });
    if (down) return res.status(502).json({ error: 'AI가 지금 답변하지 못했습니다. 잠시 뒤 다시 눌러 주세요' });
    // 상담 글이 안전 기준에 걸렸으면 위기일 수 있어서 오류 대신 상담 연락처를 보내요
    if (kind === 'mental' && a.end === 'blocked') { giveBack(); return send(200).json({ text: CRISIS_NOTE, crisis: true, cached: true }); }
    // 시험 불안 상담에서 위기 신호가 보이면, AI 답과 상관없이 상담 연락처를 맨 앞에 붙여요
    if (job.crisis && a.text) return res.status(200).json({ text: CRISIS_NOTE + '\n\n' + trimText(plainText(a.text), 1600, a.end === 'cut').text, crisis: true });
    // 개념 퀴즈는 다시 풀어 답이 맞는 문항만 남겨요. 더 부른 만큼 전체 몫에도 세요
    const extra = async j => { if (box.day === day0) box.all++; const b = await answer({ think: j.think || '' }, j).catch(() => null); return b?.status === 200 ? b : null; };
    const quiz = kind === 'quiz' && a.text ? await runQuiz(payload, a, extra, left) : null;
    let r = quiz ? { ...quiz, code: 502 } : settle(kind, a, payload, job);
    // 잘렸거나 풀이와 정답이 어긋나면, 시간이 남을 때 더 생각하게 해서 한 번만 다시 불러요. 전체 몫에도 한 번 더 세요
    if (r.again && left() > 10000) {
      if (box.day === day0) box.all++;
      const b = await answer({ think: job.think ? 'medium' : '', more: a.end === 'cut' }).catch(() => null), s = b?.status === 200 ? settle(kind, b, payload, job) : null;
      if (s?.out && (!s.again || !r.out || !!r.why)) {
        if (s.why === 'key' && r.why === 'key' && JSON.stringify(s.ans) === JSON.stringify(r.ans)) s.out.text = s.out.text.replace('다릅니다. 정답표', '다릅니다. 다시 풀어도 같은 답이 나왔습니다. 정답표');
        r = s;
      }
    }
    res.setHeader('X-AI', `${a.m} calls=${calls} end=${a.end}${quiz ? ` quiz=${quiz.log}` : ''}`); // 배포 확인용. 개인 정보 없음
    if (!r.out) return res.status(r.code).json({ error: r.error });
    if (!r.why && !r.out.cut && !r.out.check) memoSet(ck, r.out); // 확인이 필요한 답과 잘린 답은 저장하지 않아요
    return res.status(200).json(r.out);
  } catch (e) {
    down = true;
    return res.status(502).json({ error: e?.name === 'TimeoutError' ? 'AI 답변이 오래 걸려 중단했습니다. 내용을 줄이거나 잠시 뒤 다시 눌러 주세요' : 'AI에 연결할 수 없습니다. 잠시 뒤 다시 눌러 주세요' });
  }
}
