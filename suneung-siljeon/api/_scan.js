// 사진·시험지 파일과 요청 크기 검사, 시험지 → OMR 읽기 (api/ai.js가 씀)
import { clip } from './_kinds.js';

// 사진은 JPG·PNG만, 원본 1.5MB(base64 약 2MB)까지. 파일 머리 바이트로도 확인해요
const IMG_MAX = 2_000_000;
export const mimeOf = p => (p.mime === 'image/png' ? 'image/png' : 'image/jpeg');
export function badImage(p) {
  if (!p.image) return '';
  if (p.mime != null && p.mime !== 'image/jpeg' && p.mime !== 'image/png') return 'JPG 또는 PNG 사진만 보낼 수 있습니다';
  if (typeof p.image !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(p.image)) return '사진을 읽을 수 없습니다';
  if (p.image.length > IMG_MAX) return '사진 용량이 너무 큽니다. 1.5MB 이하 사진으로 다시 올려 주세요';
  if (!(mimeOf(p) === 'image/png' ? p.image.startsWith('iVBORw0KGgo') : p.image.startsWith('/9j/'))) return 'JPG 또는 PNG 사진만 보낼 수 있습니다';
  return '';
}

// 시험지 → OMR: JPG·PNG 사진 최대 6장 또는 PDF 1개(3MB 미만), PDF 단독 base64 약 4MB, 혼합·사진 합계 약 3.5MB까지.
// 파일은 이번 요청에만 Gemini로 보내고 서버에는 남기지 않아요 (캐시 키에는 해시만).
const SCAN_MAX = 3_500_000, SCAN_PDF = 4_000_000, SCAN_PDF_BYTES = 3_000_000, SCAN_IMGS = 6;
export const SCAN_BIG = '파일 용량이 너무 큽니다. 페이지나 사진 수를 줄여서 다시 올려 주세요';
const MAGIC = { 'image/jpeg': '/9j/', 'image/png': 'iVBORw0KGgo', 'application/pdf': 'JVBER' };
export function badScan(p) {
  const f = p.files;
  if (!Array.isArray(f) || !f.length) return '시험지 파일을 올려 주세요';
  if (f.length > SCAN_IMGS + 1) return SCAN_BIG;
  if (p.questionFileCount != null && (!Number.isInteger(p.questionFileCount) || p.questionFileCount < 1 || p.questionFileCount > f.length || !!p.keyFiles !== (p.questionFileCount < f.length))) return '시험지와 정답지 파일 구분을 확인해 주세요';
  let imgs = 0, pdfs = 0, total = 0;
  for (const x of f) {
    if (!x || typeof x !== 'object' || !Object.hasOwn(MAGIC, x.mime)) return 'JPG·PNG 사진 또는 PDF만 올릴 수 있습니다';
    if (typeof x.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(x.data)) return '파일을 읽을 수 없습니다';
    if (!x.data.startsWith(MAGIC[x.mime])) return 'JPG·PNG 사진 또는 PDF만 올릴 수 있습니다';
    if (x.mime === 'application/pdf') { pdfs++; if (x.data.length > SCAN_PDF || Buffer.byteLength(x.data, 'base64') >= SCAN_PDF_BYTES) return SCAN_BIG; } else imgs++;
    total += x.data.length;
  }
  const limit = f.length === 1 && pdfs === 1 ? SCAN_PDF : SCAN_MAX;
  if (imgs > SCAN_IMGS || pdfs > 1 || total > limit) return SCAN_BIG;
  return '';
}
// 본문 전체 6MB(사진·PDF 합계 3.5~4MB + 글), 사진·파일을 뺀 글 부분은 합계 120KB까지.
// 앱은 글을 대부분 수백~수천 자로 줄여 보내서 정상 사용은 닿지 않아요. AI를 부르기 전에 걸러요.
export const BODY_MAX = 6_000_000;
const TEXT_MAX = 120_000;
export function tooBig(req, p) {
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
  return n > TEXT_MAX ? '보내는 내용이 너무 깁니다. 줄여서 다시 눌러 주세요' : '';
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
// 채점용 정답표만 읽을 때 받는 값. 과목 이름은 짧게, 번호는 범위 안의 것만 받아요
export function keyScan(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const q = Number.isInteger(x.q) && x.q >= 1 && x.q <= 100 ? x.q : 0;
  if (!q) return null;
  const name = v => clip(v, 20).replace(/[\r\n]+/g, ' ').trim();
  return { subject: name(x.subject) || '이', choice: name(x.choice), q, short: (Array.isArray(x.short) ? x.short : []).slice(0, 100).filter(n => Number.isInteger(n) && n >= 1 && n <= q) };
}
// AI가 준 구조를 믿지 않고 다시 확인해요: 최대 100문항, 선지 4·5개, 배점 0~1000점·소수 둘째 자리
export function cleanScan(o, keyOnly) {
  const only = keyScan(keyOnly), max = only ? only.q : 100;
  const qs = new Map();
  for (const x of (Array.isArray(o?.questions) ? o.questions : []).slice(0, 300)) {
    const n = ['string','number'].includes(typeof x?.n) ? +x.n : NaN;
    if (!Number.isInteger(n) || n < 1 || n > max) continue;
    // 정답표만 읽을 때: 답이 1~5가 아닌 수면 유형을 객관식으로 적었어도 단답형으로 읽어요. 앱이 고른 배열이 틀렸는지(layoutCheck) 보려면 적힌 답이 남아 있어야 해요
    const kind = only && x?.type === 'mc' && /^\s*(?:\d{2,3}|[06-9])\s*$/.test(clip(x?.answer, 20)) ? 'short' : x?.type, type = kind === 'short' ? 'short' : 'mc';
    const choices = type === 'mc' ? (x?.choices === 4 || x?.choices === '4' ? 4 : 5) : null;
    let unsure = !!x?.unsure || !['mc','short'].includes(kind), answer = clip(x?.answer, 20).trim().replace(/[①-⑤]/g, c => '①②③④⑤'.indexOf(c) + 1);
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
export function scanJob(p) {
  const parts = p.files.map(x => ({ inline_data: { mime_type: x.mime, data: x.data } }));
  const only = keyScan(p.keyOnly);
  if (only) {
    parts.push({ text: `첨부한 파일은 학생이 직접 올린 정답표예요. ${only.subject} 시험${only.choice && only.choice !== only.subject ? `(선택과목: ${only.choice})` : ''} 1~${only.q}번의 정답과 배점을 그대로 옮겨 적어 주세요.${only.short.length ? ` 단답형은 ${only.short.join(', ')}번이에요.` : ' 모두 객관식이에요.'}
- 문제를 풀지 말고 파일에 적힌 정답만 가져오세요. 여러 과목이나 여러 유형이 있으면 이 시험의 칸만 읽으세요. 홀수형과 짝수형이 나뉘어 있으면 홀수형을 읽으세요.
- questions: 문항마다 n(번호), type('mc' 또는 'short'), choices(객관식은 5), points(배점이 적혀 있으면 그 숫자, 없으면 null), answer(객관식은 1~5 숫자 하나, 단답형은 0~999 정수), unsure(확실히 읽지 못했거나 정답이 둘 이상이면 true)
읽을 수 없는 번호는 answer를 빈 문자열로 두고 unsure를 true로 하세요. 지어내지 마세요.
JSON으로만 답하세요: {"questions":[{"n":1,"type":"mc","choices":5,"points":2,"answer":"3","unsure":false}]}` });
    return { parts, max: 8000, json: true, schema: SCAN_SCHEMA, temp: 0, copy: true };
  }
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
