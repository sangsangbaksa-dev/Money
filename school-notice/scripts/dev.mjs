// 로컬 확인용 서버: 정적 파일 + /api/notice (Vercel 함수와 같은 모양으로 불러요). 배포용 아님.
// 실행: node school-notice/scripts/dev.mjs [--mock] [--port 5180]
//   --mock: 실제 AI 대신 가짜 응답(samples/mock)을 돌려줘요. 키 없이 화면을 볼 때 써요.
//           고른 언어로 가짜 응답을 골라요(vi → 가상 통신문 1, zh → 2, en → 3). 올린 사진 내용과는 상관없어요.
//   실제 AI: GEMINI_API_KEY=... node school-notice/scripts/dev.mjs
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import handler from '../api/notice.js';
import { ROOT, mockFetch, pickByLang } from './mock.mjs';

const args = process.argv.slice(2);
const MOCK = args.includes('--mock');
const PORT = +(args[args.indexOf('--port') + 1] || 0) || 5180;
if (MOCK) { globalThis.fetch = mockFetch(pickByLang); process.env.GEMINI_API_KEY ||= 'mock'; }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };
const STATIC = /^\/(index\.html|app\.html|css\/[\w.-]+\.css|js\/[\w.-]+\.js|samples\/[\w.-]+\.(png|json))$/;

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/notice') {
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
}).listen(PORT, '127.0.0.1', () => console.log(`가정통신문 코치 http://127.0.0.1:${PORT}/ ${MOCK ? '(가짜 AI)' : ''}`));
