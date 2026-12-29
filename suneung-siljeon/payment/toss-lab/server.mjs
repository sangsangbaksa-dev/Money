// localhost 전용 시험대. 기본 실행에서는 외부 SDK와 결제사 모듈을 불러오지 않는다.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createOrder } from './order.mjs';

const host = '127.0.0.1';
const assets = new Map([
  ['/', ['index.html','text/html']],
  ['/screen.css', ['screen.css','text/css']],
  ['/screen.js', ['screen.js','text/javascript']]
]);

export async function startLab(options = {}) {
  const order = createOrder(options);
  const demo = !order.read().store;
  const files = new Map();
  for (const [route, [name, type]] of assets) {
    files.set(route, { type, data:await readFile(new URL(name,import.meta.url)) });
  }
  let origin, authority, session;
  async function handle(req,res) {
    const reply = (code, message = '', type = 'text/plain') => {
      res.writeHead(code, { 'Content-Type':type+'; charset=utf-8' });
      res.end(message);
    };
    const json = (code,value) => reply(code,JSON.stringify(value),'application/json');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    const local = "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; ";
    const sdk = "script-src 'self' https://js.tosspayments.com; connect-src 'self' https://*.tosspayments.com; "+
      "frame-src https://*.tosspayments.com; style-src 'self' 'unsafe-inline'; img-src 'self' https://*.tosspayments.com data:;";
    res.setHeader('Content-Security-Policy',local+(demo ? "form-action 'none';" : sdk));
    if (req.headers.host !== authority || req.socket.remoteAddress !== host ||
        !req.url.startsWith('/') || req.url.startsWith('//') || req.url.length > 3200) return reply(403);
    const url = new URL(req.url,origin);
    if (url.origin !== origin) return reply(403);
    const path = url.pathname;
    const get = req.method === 'GET';
    const name = 'md_lab_'+server.address().port;
    if (get && path === '/' && !url.search && !session) {
      session = name+'='+randomUUID();
      res.setHeader('Set-Cookie',session+'; Path=/; HttpOnly; SameSite=Lax');
    } else if (!session || !(req.headers.cookie || '').split(/;\s*/).includes(session)) {
      return reply(403,'이 시험은 처음 연 브라우저에서만 진행할 수 있습니다.');
    }
    if (get && path.startsWith('/back/')) {
      order.receive(path,url.searchParams);
      res.setHeader('Location','/');
      return reply(303);
    }
    if (url.search) return reply(400);
    if (get && files.has(path)) {
      const file = files.get(path);
      return reply(200,file.data,file.type);
    }
    if (get && path === '/order') return json(200,order.read());
    if (get && path === '/favicon.ico') return reply(204);
    if (path !== '/act' || req.method !== 'POST') return reply(404);
    if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json' ||
        req.headers['x-md-lab'] !== '1' || req.headers['transfer-encoding'] ||
        !(Number(req.headers['content-length']) <= 300)) return reply(403);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reply(400); }
    if (!body || typeof body.action !== 'string' || typeof body.version !== 'string' ||
        Object.keys(body).length !== 2) return reply(400);
    try {
      const state = await order.act(body.action,body.version,origin);
      return json(200,state);
    } catch {
      return json(409,order.read());
    }
  }

  const server = createServer({requestTimeout:10_000,headersTimeout:8_000},(req,res)=>{
    handle(req,res).catch(()=>{
      if (!res.headersSent) res.writeHead(400);
      res.end();
    });
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,host,()=>{
      authority = host+':'+server.address().port;
      origin = 'http://'+authority;
      resolve();
    });
  });
  const close = () => new Promise(resolve=>{server.close(resolve);server.closeIdleConnections();});
  return { origin, close };
}

async function launch(args) {
  if (!args.length) return startLab();
  if (args.length !== 1 || args[0] !== '--test-store') throw new Error('ARGUMENT');
  const { MD_TOSS_TEST_CLIENT:clientKey, MD_TOSS_TEST_SECRET:secretKey, MD_TOSS_TEST_MID:mid } = process.env;
  if (!/^test_ck_[a-zA-Z0-9_-]{1,480}$/.test(clientKey || '') ||
      !/^test_sk_[a-zA-Z0-9_-]{1,480}$/.test(secretKey || '') || !/^[a-zA-Z0-9_-]{1,64}$/.test(mid || '')) {
    throw new Error('CONFIG');
  }
  const { createTestProvider } = await import('./provider.mjs');
  return startLab({ clientKey, provider:createTestProvider({ secretKey, mid }) });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { origin } = await launch(process.argv.slice(2));
    console.log((process.argv.length===2?'로컬 모의 결제':'토스페이먼츠 테스트 상점')+' · '+origin);
    console.log('이 컴퓨터에서만 열립니다. 종료하려면 Ctrl+C를 누르세요.');
  } catch {
    console.error('결제 연습을 시작하지 못했습니다. 실행 옵션과 테스트 상점 설정을 확인하세요.');
    process.exitCode = 1;
  }
}
