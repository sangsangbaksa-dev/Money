// 로컬 확인용 서버: 정적 파일 + /api/judge (Vercel 함수와 같은 모양으로 불러요). 배포용 아님.
// 실행: node bake-coach/scripts/dev.mjs [--mock] [--port 5181]
//   --mock: 실제 AI 대신 samples/example.json 과 같은 가짜 답을 돌려줘요. 올린 사진과는 상관없어요.
//   실제 AI: GEMINI_API_KEY=... node bake-coach/scripts/dev.mjs
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from '../api/judge.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const PORT = +(args[args.indexOf('--port') + 1] || 0) || 5181;

export const MOCK_REPLY = { isBread: true, seen: 13, countSure: true, shape: 'ok', color: 'uneven', size: 'uneven', defects: 1, retake: false,
  tips: ['반죽을 나눌 때 저울로 하나씩 재서 무게를 맞춰 보세요.', '팬 가운데와 가장자리 색이 달라요. 굽는 중간에 팬 방향을 한 번 돌려 보세요.'] };
export const geminiReply = o => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] });

if (args.includes('--mock')) {
  process.env.GEMINI_API_KEY ||= 'mock';
  globalThis.fetch = async () => new Response(JSON.stringify(geminiReply(MOCK_REPLY)), { status: 200, headers: { 'content-type': 'application/json' } });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const STATIC = /^\/(index\.html|app\.html|css\/[\w.-]+\.css|js\/[\w.-]+\.js|samples\/[\w.-]+\.json)$/;

if (process.argv[1] === fileURLToPath(import.meta.url)) http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/judge') {
    const chunks = []; for await (const c of req) chunks.push(c);
    let body = Buffer.concat(chunks).toString('utf8');
    try { body = JSON.parse(body); } catch {}
    const r = { setHeader: (k, v) => res.setHeader(k, v), status(c) { res.statusCode = c; return r; }, json(o) { res.setHeader('content-type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); } };
    return handler({ method: req.method, body, headers: req.headers }, r);
  }
  const p = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!STATIC.test(p)) { res.statusCode = 404; return res.end('not found'); }
  try {
    const data = await readFile(path.join(ROOT, p));
    res.setHeader('content-type', TYPES[path.extname(p)] || 'application/octet-stream');
    res.end(data);
  } catch { res.statusCode = 404; res.end('not found'); }
}).listen(PORT, '127.0.0.1', () => console.log(`제빵 실기 코치 http://127.0.0.1:${PORT}/`));
