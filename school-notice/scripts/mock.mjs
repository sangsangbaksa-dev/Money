// 가짜 AI(테스트·로컬 확인용). 실제 Gemini 대신 samples/mock/ 의 가짜 응답을 돌려줘요.
// 로컬 모의 모드에서는 언어로 가짜 응답을 골라요: vi → 통신문 1, zh → 통신문 2, en → 통신문 3
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SAMPLES = [
  { img: 'notice-1.png', lang: 'vi', mock: 'notice-1.vi.json' },
  { img: 'notice-2.png', lang: 'zh', mock: 'notice-2.zh.json' },
  { img: 'notice-3.png', lang: 'en', mock: 'notice-3.en.json' },
];
export const mockText = name => readFileSync(path.join(ROOT, 'samples/mock', name), 'utf8');
export const sampleB64 = name => readFileSync(path.join(ROOT, 'samples', name)).toString('base64');
// Gemini generateContent 응답 모양으로 감싸요
export const geminiReply = text => ({ candidates: [{ content: { parts: [{ text }] } }] });
export const jsonResponse = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });

export function mockFetch(pick) {
  return async (url, init) => {
    if (!String(url).startsWith('https://generativelanguage.googleapis.com/')) throw new Error('모의 모드: 외부 호출 막음 ' + url);
    const body = JSON.parse(init.body);
    return jsonResponse(geminiReply(pick(body)));
  };
}
// 요청 글에 적힌 대상 언어로 가짜 응답을 골라요
const LANG_WORD = { vi: 'Vietnamese', zh: 'Chinese', en: 'English' };
export const pickByLang = body => {
  const t = body.contents[0].parts.map(p => p.text || '').join(' ');
  return mockText((SAMPLES.find(x => t.includes(LANG_WORD[x.lang])) || SAMPLES[0]).mock);
};
