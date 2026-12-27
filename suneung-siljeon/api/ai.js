// 수능실전 AI 서버 함수 (Vercel). 구글 Gemini API 무료 등급을 씁니다.
// 키는 Vercel 환경 변수 GEMINI_API_KEY 에만 둡니다. 페이지 코드에는 절대 넣지 않아요.
import { createHash } from 'node:crypto';
import {isIP} from 'node:net';
import { MISREAD, RETEST_ERR, academyJob, runRetest } from './_academy.js';
import { checkSolve, deep, piSign, plainText, readAnswer, readJson, trimText } from './_answer.js';
import { MORE_EMPTY, buildMore, cleanLesson, clip, isMath, j } from './_kinds.js';
import { LONE, practiceJob, prove, redo } from './_practice.js';
import { QUIZ_ERR, runQuiz } from './_quiz.js';
import { BODY_MAX, SCAN_BIG, badImage, badScan, cleanScan, mimeOf, scanJob, tooBig, keyScan } from './_scan.js';
import { AI_EMPTY, AI_JSON_ERR, CRISIS_NOTE, buildTools, cleanAI } from './_tools.js';
import { SYSTEM, TIME_RULE, areaNote, dropEcho, fixEnd, fixPlanDays, minText, ordinal, planDays, secToMin, trimVoice } from './_voice.js';
export { cleanScan } from './_scan.js';
export { CRISIS_RE } from './_tools.js';
// 선택 환경 변수: GEMINI_MODEL(기본 gemini-3.5-flash-lite, 없으면 gemini-3.1-flash-lite로 한 번 다시 시도), AI_PER_USER(사람당 하루, 기본 10), AI_DAILY_CAP(전체 하루 요청 수, 기본 300), AI_MORE_CAP(검산·다시 만들기로 더 부르는 하루 횟수, 기본 AI_DAILY_CAP과 같음), AI_PLUS_PER_USER(플러스 사람당 하루, 기본 40), AI_PER_IP(로그인 확인이 안 된 요청의 인터넷 주소당 하루, 기본 60), SUPABASE_URL·SUPABASE_ANON_KEY(로그인·구독 확인, 없으면 public/js/config.js 값), AI_STUDENT_OFF('1'이면 학원용이 아닌 AI를 모두 끔)

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const FALLBACK = 'gemini-3.1-flash-lite';
const PER_USER = +process.env.AI_PER_USER || 10;
const DAILY_CAP = +process.env.AI_DAILY_CAP || 300;
// 학생이 누른 요청과 서버가 더 부르는 검산을 따로 세요. 검산 때문에 학생들의 전체 몫이 빨리 줄지 않고, 검산 몫이 다 차면 검산 없이 답해요
const MORE_CAP = +process.env.AI_MORE_CAP || DAILY_CAP;
const PLUS_PER_USER = +process.env.AI_PLUS_PER_USER || 40;
const PER_IP = +process.env.AI_PER_IP || 60;
// 학생이 쓰는 AI를 끄는 스위치. '1'일 때만 끄고, 값이 없으면 아무것도 달라지지 않아요.
// 토큰 속 계정 종류(user_metadata.kind)는 본인이 고를 수 있어 믿지 않아요. 학원 화면에서만 보내는 요청이고 로그인이 확인된 것만 열어 둬요
const STUDENT_OFF = (process.env.AI_STUDENT_OFF || '').trim() === '1', ACADEMY = new Set(['qtag', 'misread', 'retest', 'lesson']);
// Exam records, uploaded files and personalized study content are not
// globally reusable answers. Keep the existing generic concept/quiz memo.
const PRIVATE = new Set([...ACADEMY,'omrscan','photosolve','explain','similar','follow','review','diagnose','coach','pacecoach','mistakes','weakplan','plan','reflect','essay','summary','cards','course','vocab']);
const OFF_MSG = '실전쌤은 지금 점검 중입니다. 채점과 오답노트는 그대로 쓸 수 있습니다.';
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
    const pro = await r.json();
    if(typeof pro!=='boolean')return lost;
    const { sub } = JSON.parse(Buffer.from(m[1].split('.')[1] || '', 'base64url').toString('utf8'));
    return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(sub)) ? { id: String(sub).toLowerCase(), pro } : guest;
  } catch { return lost; }
}

// Caller-token RLS provides the membership evidence. Self-editable account
// metadata is not proof of an academy owner/teacher role.
async function memberOfAcademy(req,id){
  const m=/^Bearer ([\w.-]{20,4000})$/.exec(String(req.headers.authorization||''));
  if(!AUTH_ON||!id||!m)return null;
  try{
    const url=new URL(SB_URL+'/rest/v1/ac_members');
    url.searchParams.set('select','user_id,role');
    url.searchParams.set('user_id','eq.'+id);
    url.searchParams.set('role','in.(owner,teacher)');
    url.searchParams.set('limit','1');
    const r=await fetch(url.href,{headers:{apikey:SB_KEY,authorization:'Bearer '+m[1]},signal:AbortSignal.timeout(3000)});
    if(!r.ok)return null;
    const rows=await r.json();
    if(!Array.isArray(rows)||rows.some(x=>!x||typeof x.user_id!=='string'||x.user_id.toLowerCase()!==id||!['owner','teacher'].includes(x.role)))return null;
    return rows.length>0;
  }catch{return null;}
}

// 서버가 켜져 있는 동안만 세는 간단한 카운터예요. 무료 한도를 지키는 1차 방어선이고,
// 진짜 상한은 Google AI Studio 쪽 무료 한도가 막아 줍니다.
// all 전체 요청 · more 검산과 다시 만들기로 더 부른 횟수 · guest 게스트 전체 · by 사람마다 성공한 횟수 · tries 사람마다 실패까지 더한 횟수 · ip 게스트의 인터넷 주소마다
const box = { day: '', all: 0, more: 0, guest: 0, by: new Map(), tries: new Map(), ip: new Map() };
// 같은 질문에는 저장해 둔 답을 돌려줘요. Gemini를 다시 부르지 않고, 하루 횟수도 쓰지 않아요.
const memo = new Map(), MEMO_MAX = 300, MEMO_MS = 7 * 864e5;
const memoGet = k => { const v = memo.get(k); if (!v) return null; if (Date.now() - v.at > MEMO_MS) { memo.delete(k); return null; } memo.delete(k); memo.set(k, v); return v.out; };
const memoSet = (k, out) => { if (!k) return; memo.set(k, { at: Date.now(), out }); while (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value); };
// A network address may be displayed in expanded/compressed IPv6 or
// IPv4-mapped form. Equivalent valid representations share one local quota.
function canonicalAddress(value){
  if(isIP(value)!==6)return value;
  try{
    const canonical=new URL('http://['+value+']/').hostname.slice(1,-1);
    const mapped=/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(canonical);
    if(mapped){const a=parseInt(mapped[1],16),b=parseInt(mapped[2],16);return [a>>8,a&255,b>>8,b&255].join('.');}
    return canonical;
  }catch{return value;}
}
const kstDay=()=>new Date(Date.now()+9*3600e3).toISOString().slice(0,10);
// 로그인한 사람은 계정 id로만 세요. 같은 학교 와이파이를 쓰는 학생끼리 서로 막지 않게 주소는 보지 않아요.
// 게스트(로그인이 끊긴 학생, 예전 버전 앱)도 쓸 수 있지만 주소당 하루 몫이 있고, 게스트를 모두 합쳐 전체 몫의 절반까지만 써요.
// 쓸 수 있으면 ''를, 막히면 이유를 돌려줘요: 'user'(이 사람의 하루 몫) · 'fail'(실패가 너무 많음) · 'all'(서비스 전체 몫) · 'guest'(게스트 전체 몫) · 'ip'(이 주소의 게스트 몫)
// lost(로그인했지만 지금 확인이 안 되는 사람)는 게스트 몫을 쓰되, 같은 학교 학생끼리 막히지 않게 주소 한도를 따로 넉넉하게 세요
function allow(who, cap, ip = null, lost = false) {
  // 하루는 한국 시각 기준(밤 12시에 새로 세요). 화면이 "오늘 밤 12시에 다시"라고 알려 주는 것과 맞춰요
  const d=kstDay();
  if (box.day !== d) { box.day = d; box.all = box.more = box.guest = 0; box.by.clear(); box.tries.clear(); box.ip.clear(); }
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
  all: '오늘은 AI 이용이 많아 준비한 횟수가 모두 사용되었습니다. 밤 12시 이후 다시 눌러 주세요. 채점과 오답 노트는 그대로 사용할 수 있습니다',
  user: '오늘 AI 사용 횟수를 모두 사용했습니다. 밤 12시 이후 다시 사용할 수 있습니다',
  fail: '오늘은 답변하지 못한 요청이 많아 잠시 막아 두었습니다. 밤 12시 이후 다시 눌러 주세요',
  guest: '오늘은 로그인하지 않은 이용자가 많습니다. 로그인한 뒤 다시 눌러 주세요',
  lost: '지금 로그인을 확인할 수 없습니다. 잠시 뒤 다시 눌러 주세요',
  ip: '지금 인터넷 연결에서 오늘 사용할 수 있는 횟수를 모두 사용했습니다. 로그인한 뒤 다시 눌러 주세요',
};

// 시험까지 남은 날(0~365). 날짜가 없으면 null
const daysOf = p => (p.days != null && p.days !== '' && Number.isFinite(+p.days) ? Math.max(0, Math.min(365, Math.round(+p.days))) : null);
// "41~45번 20%" 같은 구간 이름에서 마지막 문항 번호
const lastQ = bins => Math.max(0, ...(Array.isArray(bins) ? bins : []).map(b => +(/~\s*(\d+)번/.exec(String(b))?.[1] || 0)));
export function build(kind, p) {
  if (Object.hasOwn(MORE_EMPTY, kind)) return buildMore(kind, p);
  if (Object.hasOwn(AI_EMPTY, kind)) return buildTools(kind, p);
  if (kind === 'omrscan') return scanJob(p);
  if (kind === 'explain' || kind === 'similar' || kind === 'photosolve') return practiceJob(kind, p);
  if (kind === 'qtag' || kind === 'misread' || kind === 'retest') return academyJob(kind, p);
  if (kind === 'diagnose') {
    return { parts: [{ text: `과목: ${clip(p.subject, 30)}\n최근 점수(날짜 점수 소요시간): ${j(p.scores)}\n목표 점수: ${j(p.target)}\n문항 구간별 오답률: ${j(p.bins)}\n오답노트 약한 단원(단원, 개수): ${j(p.units)}\n이번 주 순공: ${clip(p.study, 20)}\n${areaNote(p.subject, lastQ(p.bins))}\n\n이 기록으로 지금 약점을 3가지 이내로 진단하고, 다음 일주일 동안 할 일을 구체적으로 3개 제안해 주세요. ${TIME_RULE} 350자 안팎.` }], max: 800 };
  }
  if (kind === 'review') {
    const count=v=>(typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v.trim()))&&Number.isSafeInteger(+v)?+v:null;
    const n=count(p.total),right=count(p.right),total=n!==null&&n>=1&&n<=200?n:0;
    const rightText=total&&right!==null&&right>=0&&right<=total?`${right}/${total}`:total?`확인 필요 (전체 ${total}문항)`:'확인 필요';
    const wrong = (Array.isArray(p.wrong) ? p.wrong : []).slice(0, 45).map(w => clip(w, 40)), bins = {};
    for (const w of wrong) { const q = parseInt(w, 10), s = Math.floor((q - 1) / 10) * 10; if (q > 0) { const k = `${s + 1}~${Math.min(s + 10, total || s + 10)}번`; bins[k] = (bins[k] || 0) + 1; } }
    const redo = wrong.slice(0, 2).map(w => parseInt(w, 10)).filter(q => q > 0).map(q => `${q}번`).join(', ');
    return { parts: [{ text: `방금 본 모의고사 결과예요.\n과목: ${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''}\n점수: ${+p.score || 0}/${+p.max || 100}, 맞은 문항 ${rightText}\n걸린 시간: ${clip(p.used, 10)}${p.limit ? ` / 제한 ${clip(p.limit, 10)}` : ''}(분:초), 답 고친 횟수 ${+p.edits || 0}\n틀린 문항: ${j(wrong)}\n10문항 구간별 틀린 수: ${j(bins)}\n구간별 걸린 시간(분:초): ${j(p.pace)}\n지난번 점수: ${clip(p.prev, 15) || '없음'}, 목표: ${clip(p.target, 10) || '없음'}\n${areaNote(p.subject, total, clip(p.choice, 20))}\n\n위 숫자만 근거로 총평을 써 주세요: 잘한 점 1개, 틀린 번호가 몰린 구간으로 본 약점, 시간 운영 조언, 다음 시험 전까지 할 일 3개. 문항 내용은 모르니 틀린 까닭을 단정하지 말고, 할 일은 ${redo ? `"${redo} 시간을 재지 않고 다시 풀기"처럼 ` : ''}바로 할 수 있게 써요. ${TIME_RULE} 300자 안팎.` }], max: 700 };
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
      parts: [{ text: `방금 본 시험에서 틀린 문항이에요 (개인 정보 없음).\n과목: ${clip(p.subject, 20)}${p.choice ? `(${clip(p.choice, 20)})` : ''}, 점수 ${+p.score || 0}/${+p.max || 100}\n틀린 문항(번호·내 답·정답·학생이 고른 이유, 빈 값은 입력하지 않은 것): ${j(wrong)}\n\n학생이 스스로 틀린 이유를 깨닫도록 소크라테스식 복기 질문을 꼭 3개 만들어 주세요. 정답이나 풀이를 알려 주지 말고, 그 순간 무엇을 보고 왜 그 답을 골랐는지 되돌아보게 묻는 질문이어야 해요. 각 질문은 위 틀린 번호 하나에 붙이고, 80자 이내로 쓰세요.\nJSON으로만 답하세요: {"questions":[{"q":번호,"ask":"질문"}]}` }],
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

const JSON_ERR = { ...AI_JSON_ERR, omrscan: 'AI가 읽은 결과를 이해하지 못했습니다. 다시 눌러 주세요', cards: 'AI 카드를 읽을 수 없습니다. 다시 눌러 주세요', reflect: 'AI 복기 질문을 읽을 수 없습니다. 다시 눌러 주세요', plan: 'AI 계획을 읽을 수 없습니다. 다시 눌러 주세요', quiz: QUIZ_ERR, retest: RETEST_ERR, lesson: 'AI 수업 메모를 읽을 수 없습니다. 다시 눌러 주세요' };
const END_ERR = {
  blocked: 'AI가 안전 기준 때문에 답변하지 않았습니다. 표현이나 사진을 바꿔 다시 시도해 주세요',
  copy: '이미 있는 글과 너무 비슷한 답이 나와 멈췄습니다. 내용을 조금 바꿔 다시 눌러 주세요',
  cut: '답변이 길어 끝까지 받지 못했습니다. 내용을 나눠서 다시 눌러 주세요',
  empty: 'AI가 빈 답변을 보냈습니다. 다시 눌러 주세요',
};
// JSON으로 받은 답을 kind마다 화면이 쓰는 모양으로 바꿔요. { out } 또는 { error }
function shape(kind, o, p) {
  if (kind === 'omrscan') { const out = cleanScan(o, p.keyOnly); return out.questions.length ? { out } : { error: 'AI가 문항을 찾지 못했습니다. 더 선명한 사진으로 다시 올려 주세요' }; }
  if (kind === 'lesson') return cleanLesson(o, p);
  if (kind === 'reflect') {
    const questions = (Array.isArray(o.questions) ? o.questions : []).slice(0, 3).map(x => ({ q: Math.max(0, Math.round(+x?.q || 0)), ask: clip(x?.ask, 160).trim() })).filter(x => x.ask);
    return questions.length ? { out: { questions } } : { error: 'AI가 복기 질문을 만들지 못했습니다. 다시 눌러 주세요' };
  }
  if (kind === 'cards') {
    const cards = (Array.isArray(o.cards) ? o.cards : []).slice(0, 15).map(x => ({ front: clip(x?.front, 120).trim(), back: clip(x?.back, 300).trim() })).filter(x => x.front && x.back);
    return cards.length ? { out: { cards } } : { error: 'AI가 카드를 만들지 못했습니다. 내용을 조금 더 붙여 주세요' };
  }
  if (Object.hasOwn(AI_JSON_ERR, kind)) return cleanAI(kind, o, p);
  return { out: { items: (Array.isArray(o.items) ? o.items : []).slice(0, 8).map(x => ({ t: clip(x?.t, 60), min: Math.max(0, Math.min(240, +x?.min || 0)) })).filter(x => x.t), note: ordinal(trimVoice(clip(o.note, 300))) } };
}
// 화면에 보낼 글자 수 한도. 넘으면 끝난 문장까지만 보내고 잘렸다고 적어요. coach는 화면(exam/coach.js)이 2000자까지 저장해요
const TEXT_LIMIT = { photosolve: 4500, explain: 4000, qtag: 6000, coach: 1900 }, SOLVE = new Set(['photosolve', 'explain', 'similar', 'misread']);
// 문항을 여러 개 만드는 일. 검산과 다시 만들기까지 스스로 해요
const SETS = { quiz: runQuiz, retest: runRetest };
// 말투와 표기 다듬기: 앞뒤 인사·응원, 옮겨 쓴 지시문, 초로 쓴 시험 시간, 영어 서수, 계획의 날짜 이름
const TIMED = new Set(['coach', 'pacecoach', 'review', 'diagnose', 'weakplan', 'mistakes']);
function polish(kind, text, p) {
  let t = kind === 'mental' ? text : trimVoice(dropEcho(text, kind === 'misread' ? MISREAD.flatMap(x => x.split('. ')) : []));
  if (TIMED.has(kind)) t = ordinal(secToMin(t));
  if (kind === 'photosolve' || isMath(p.subject)) t = piSign(t);
  if (!SOLVE.has(kind) || !/국어|언어/.test(String(p.subject))) t = fixEnd(t); // 국어 문항은 일부러 틀리게 쓴 말을 묻기도 해요
  return kind === 'weakplan' ? fixPlanDays(t, daysOf(p)) : t;
}
// AI 답 하나를 정리해요: { out } 보낼 답 · { error, code } 실패 · again 다시 부르면 나아질 답 · why 풀이와 정답이 어긋난 까닭 · ans 풀이의 정답 · item 검산할 연습 문제(_practice.js의 prove)
export function settle(kind, a, p, job) {
  const cut = a.end === 'cut';
  if (!a.text) return { error: END_ERR[a.end] || END_ERR.empty, code: a.end === 'blocked' ? 422 : 502, again: cut || a.end === 'copy' };
  if (job.json) {
    // 시험지 OMR은 뒤쪽 문항이 조용히 빠지면 안 돼서 잘린 답을 쓰지 않아요
    const o = cut && kind === 'omrscan' ? null : readJson(a.text, cut), r = o ? shape(kind, o, p) : { error: cut ? END_ERR.cut : JSON_ERR[kind] };
    return r.error ? { error: r.error, code: 502, again: !o || kind === 'lesson' } : { out: kind === 'cards' || kind === 'omrscan' ? r.out : deep(r.out, fixEnd) };
  }
  if (kind === 'qtag') return { out: { text: cut || a.text.length > TEXT_LIMIT.qtag ? a.text.slice(0, TEXT_LIMIT.qtag).replace(/\n[^\n]*$/, '') : a.text } }; // 줄마다 읽는 답이라 끊긴 줄만 버려요
  const solve = SOLVE.has(kind) && (kind !== 'explain' || !!p.image), t = trimText(polish(kind, plainText(a.text), p), TEXT_LIMIT[kind] || 2400, cut);
  if (!solve) return { out: { text: t.text, ...(t.cut ? { cut: true } : {}) }, why: '' };
  const lone = LONE.has(kind), c = checkSolve(lone ? 'similar' : kind, t.text, p.answer), why = lone ? '' : c.why; // 연습 문제의 어긋남은 prove가 다시 만들거나 빼요
  if (kind === 'similar' && c.why === 'open') return { error: '문제를 끝까지 만들지 못했습니다. 다시 눌러 주세요', code: 502, again: true };
  return { out: { text: c.text, ...(t.cut ? { cut: true } : {}), ...(why ? { check: why } : {}) }, why, ans: c.ans, item: c.item, again: kind !== 'misread' && (t.cut || !!why) };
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
  // 위기 신호가 보이는 상담 글에는 횟수가 끝났거나 AI가 답을 못 하거나 꺼져 있어도 오류 대신 상담 연락처를 보내요(횟수는 세지 않아요)
  const sos = job.crisis ? { text: CRISIS_NOTE, crisis: true, cached: true } : null;
  const off = () => (sos ? res.status(200).json(sos) : res.status(503).json({ error: OFF_MSG, reason: 'off' }));
  if (STUDENT_OFF && !ACADEMY.has(kind)) return off();
  let me=null;
  // Verify the current membership before cache, quota, or AI use. A
  // revoked membership or an unavailable check cannot reuse a prior memo.
  if(ACADEMY.has(kind)){
    me=await whoIs(req);
    if(!AUTH_ON||!me.id){
      if(STUDENT_OFF)return off();
      return res.status(!AUTH_ON||me.lost?503:401).json({error:!AUTH_ON?'계정이 연결된 버전에서만 학원 기능을 이용할 수 있습니다.':me.lost?'지금 로그인을 확인할 수 없습니다. 잠시 뒤 다시 눌러 주세요':'로그인 후 학원 기능을 이용해 주세요',reason:!AUTH_ON?'off':me.lost?'lost':'auth'});
    }
    const member=await memberOfAcademy(req,me.id);
    if(member!==true){
      if(STUDENT_OFF)return off();
      return res.status(member===null?503:403).json({error:member===null?'지금 학원 소속을 확인할 수 없습니다. 잠시 뒤 다시 눌러 주세요':'등록된 학원의 원장 또는 담당 선생님만 이 기능을 이용할 수 있습니다.',reason:member===null?'lost':'academy'});
    }
  }

  // 캐시 키에는 사진 원본 대신 사진의 해시만 넣어요 (메모리 절약)
  // 시험지 파일도 원본이 아니라 해시만 캐시 키에 넣어요. 파일 바이트는 어디에도 남기지 않아요
  const scanKey = kind === 'omrscan' ? { files: payload.files.map(x => x.mime + ':' + createHash('sha256').update(x.data).digest('hex')), keyText: clip(payload.keyText, 3000), keyFiles: !!payload.keyFiles, questionFileCount: payload.questionFileCount ?? null, keyOnly: keyScan(payload.keyOnly) } : null;
  const keyPayload = scanKey || (payload.image ? { ...payload, image: createHash('sha256').update(payload.image).digest('hex') } : payload);
  const ip=canonicalAddress(String(req.headers['x-forwarded-for']||'').split(',')[0].trim());
  const privateInput=PRIVATE.has(kind)||!!payload.image;
  // Verify current account evidence before private memo lookup. Guest
  // sessions may reuse exact replies only within their own bounded device
  // identity/address; an unavailable account check is never cache evidence.
  if(privateInput)me??=await whoIs(req);
  const guestId=typeof uid==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(uid)?uid:null;
  const scope=privateInput?(me?.id?['user',me.id]:!me?.lost&&guestId&&isIP(ip)?['guest',guestId,ip]:null):null;
  const ck=kind==='mental'||privateInput&&!scope?null:createHash('sha256').update(JSON.stringify([MODEL,kind,scope,keyPayload])).digest('hex');
  const cached = memoGet(ck);
  if (cached) return res.status(200).json({ ...cached, cached: true });
  me??=await whoIs(req);
  const userCap = me.pro ? PLUS_PER_USER : PER_USER, who = me.id ? `u:${me.id}` : `g:${clip(uid, 20)}|${ip}`;
  const blocked = allow(who, userCap, me.id ? null : ip, me.lost), day0 = box.day;
  if (blocked && sos) return res.status(200).json(sos);
  if (blocked) return res.status(429).json({ error: BLOCKED[blocked], reason: blocked, ...(blocked === 'user' ? { cap: userCap } : {}) });

  // 여기서부터 실패 응답(4xx·5xx)을 보내면 그 사람의 하루 몫을 되돌려요
  let refunded = false, down = false;
  const send = res.status.bind(res), giveBack = () => { if (refunded) return; refunded = true; if (box.day === day0) refund(who, down, !me.id); };
  res.status = c => { if (c >= 400) giveBack(); if (c >= 400 && sos) { const r = send(200); return { json: () => r.json(sos) }; } return send(c); };

  const left = () => 28000 - (Date.now() - t0);
  // The first request reserved yesterday may finish today, but must not
  // start another provider call or take today's verification allowance.
  const sameDay=()=>box.day===day0&&kstDay()===day0;
  // 원가 계산용으로 이 요청이 쓴 토큰을 더해요. out에는 생각에 쓴 토큰도 들어가요(값을 같이 받아요)
  let calls = 0;
  const tok = { in: 0, out: 0, m: new Set() };
  const count = (m, u) => { const n = v => Math.max(0, Math.round(+v) || 0); if (!u || typeof u !== 'object') return; tok.in += n(u.promptTokenCount) + n(u.toolUsePromptTokenCount); tok.out += n(u.candidatesTokenCount) + n(u.thoughtsTokenCount); tok.m.add(m); };
  const mkBody = (m, o, job) => {
    const v3 = /gemini-(?:[3-9]|\d\d)/.test(m), gc = { maxOutputTokens: Math.round(job.max * (o.more ? 1.5 : 1)) + ROOM[o.think] };
    // 3.x는 temperature를 보내지 말라는 공식 안내를 따라요. 글자를 그대로 옮기는 일(copy)만 낮게 둬요
    if (!v3 || job.copy) gc.temperature = job.temp ?? 0.5;
    if (job.json) gc.responseMimeType = 'application/json';
    if (job.schema) gc.responseSchema = job.schema;
    if (/2\.5/.test(m)) gc.thinkingConfig = { thinkingBudget: 0 }; else if (v3 && o.think) gc.thinkingConfig = { thinkingLevel: o.think };
    return JSON.stringify({ system_instruction: { parts: [{ text: job.sys || SYSTEM }] }, contents: [{ role: 'user', parts: job.parts }], generationConfig: gc });
  };
  // 모델 하나를 불러 { status, text, end } 로 정리해요. gone 이 모델을 쓸 수 없음 · daily 하루 한도
  const read = async (m, o, j = job) => {
    if(!sameDay())return {status:503,m,unsent:true};
    calls++;
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: mkBody(m, o, j), signal: AbortSignal.timeout(Math.max(3000, Math.min(25000, left()))),
    });
    if (r.ok) { const d = await r.json(); count(m, d?.usageMetadata); return { status: 200, m, ...readAnswer(d) }; }
    let t = ''; try { t = typeof r.text === 'function' ? await r.text() : JSON.stringify(await r.json()); } catch {}
    if (r.status === 400 && o.think && /thinking/i.test(t) && sameDay()) return read(m, { ...o, think: '' }, j); // 생각 단계를 고를 수 없는 모델
    return { status: r.status, m, gone: r.status === 404 || ([400, 403].includes(r.status) && /not found|not supported|is not available|unsupported model/i.test(t)), daily: /PerDay/i.test(t) };
  };
  // 무료 한도는 모델마다 따로 세요. 기본 모델이 한도(429)에 닿았거나, 없거나, 붐비면(500·503) 대체 모델로 한 번 더 불러요
  const answer = async (o, j) => {
    const a = await read(MODEL, o, j);
    if (a.status === 200 || MODEL === FALLBACK || !sameDay() || (j && left() < 3000) || !(a.gone || [429, 500, 503].includes(a.status))) return { ...a, limit: a.status === 429 };
    const b = await read(FALLBACK, o, j), full = [a, b].filter(x => x.status === 429);
    return { ...b, limit: b.status !== 200 && full.length > 0 && [a, b].every(x => x.gone || x.status === 429), daily: full.length > 0 && full.every(x => x.daily) };
  };

  try {
    const a = await answer({ think: job.think || '' });
    down = a.status !== 200;
    if (a.limit) return res.status(429).json({ error: a.daily ? `오늘 서비스 전체에서 쓸 수 있는 AI 사용량이 모두 소진되었습니다. ${resetAt()} 이후 다시 눌러 주세요. 내 사용 횟수는 줄지 않았습니다` : '지금 AI 요청이 몰려 답변하지 못했습니다. 잠시 뒤에 다시 눌러 주세요. 사용 횟수는 줄지 않았습니다', reason: 'all' });
    if (a.status === 400 || a.status === 401 || a.status === 403) return res.status(502).json({ error: '서비스의 AI 연결 설정에 문제가 있어 답변하지 못했습니다. 잠시 뒤 다시 눌러 주세요. 사용 횟수는 줄지 않았습니다' });
    if (down) return res.status(502).json({ error: 'AI가 지금 답변하지 못했습니다. 잠시 뒤 다시 눌러 주세요' });
    // 상담 글이 안전 기준에 걸렸으면 위기일 수 있어서 오류 대신 상담 연락처를 보내요
    if (kind === 'mental' && a.end === 'blocked') { giveBack(); return send(200).json({ text: CRISIS_NOTE, crisis: true, cached: true }); }
    // 시험 불안 상담에서 위기 신호가 보이면, AI 답과 상관없이 상담 연락처를 맨 앞에 붙여요
    if (job.crisis && a.text) return res.status(200).json({ text: CRISIS_NOTE + '\n\n' + trimText(plainText(a.text), 1600, a.end === 'cut').text, crisis: true });
    // 검산과 다시 만들기. 못 부르면 null. 전체 몫(all)과 따로 세서, 다 차면 검산 없이 답해요
    const extra = async (j, o = {}) => { if (!sameDay()||box.more >= MORE_CAP) return null; box.more++; const b = await answer({ think: j.think || '', ...o }, j).catch(() => null); return b?.status === 200 ? b : null; };
    const run = async x => (Object.hasOwn(SETS, kind) && x.text ? { ...await SETS[kind](payload, x, extra, left), code: 502 } : settle(kind, x, payload, job));
    let r = await run(a), again = false;
    // 잘렸거나 풀이와 정답이 어긋나면, 시간이 남을 때 더 생각하게 해서 한 번만 다시 불러요
    if (r.again && left() > 10000) {
      again = true; const b = await extra(job, { think: job.think ? 'medium' : '', more: a.end === 'cut' }), s = b && await run(b);
      if (s?.out && (!s.again || !r.out || !!r.why)) {
        if (s.why === 'key' && r.why === 'key' && JSON.stringify(s.ans) === JSON.stringify(r.ans)) s.out.text = s.out.text.replace('다릅니다. 정답표', '다릅니다. 다시 풀어도 같은 답이 나왔습니다. 정답표');
        r = s;
      }
    }
    // 새로 만든 연습 문제는 답을 가리고 다시 풀어 봐요. 어긋나면 한 번 다시 만들고(그 문제가 답의 알맹이일 때만), 그래도 어긋나면 빼요
    const remake = async q => { const b = await extra({ ...job, parts: [...job.parts.slice(0, -1), { text: redo(q) + job.parts.at(-1).text }] }); return b && settle(kind, b, payload, job); };
    if (r.item !== undefined) r = await prove(kind, payload, r, again || !LONE.has(kind) ? null : remake, extra, left);
    res.setHeader('X-AI', `${a.m} calls=${calls} end=${a.end}${r.log ? ` check=${r.log}` : ''} tok=${tok.in}/${tok.out}`); // 배포 확인용(check 남긴 문항/만든 문항, tok 입력/출력 토큰). 개인 정보 없음
    if (!r.out) return res.status(r.code).json({ error: r.error });
    if (!r.why && !r.out.cut && !r.out.check) memoSet(ck, r.out); // 확인이 필요한 답과 잘린 답은 저장하지 않아요
    return res.status(200).json(r.out);
  } catch (e) {
    down = true;
    return res.status(502).json({ error: e?.name === 'TimeoutError' ? 'AI 답변이 오래 걸려 중단했습니다. 내용을 줄이거나 잠시 뒤 다시 눌러 주세요' : 'AI에 연결할 수 없습니다. 잠시 뒤 다시 눌러 주세요' });
  } finally {
    // 요청 하나에 한 줄. 문제·답·아이디·주소는 넣지 않아요
    if (calls) console.log(JSON.stringify({ kind, model: [...tok.m].join('+') || MODEL, calls, in: tok.in, out: tok.out }));
  }
}
