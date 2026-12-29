// Netlify Functions의 웹 요청을 기존 AI 처리기에 연결한다. 모델·인증·사용량 정책은 공통 코드를 쓴다.
import { isIP } from 'node:net';
import handleAI from '../../../api/ai.js';
import { BODY_MAX, SCAN_BIG } from '../../../api/_scan.js';

export const config = { path: '/api/ai' };

function failure(method, status, error, reason) {
  const init = { status, headers: { 'Cache-Control': 'no-store' } };
  if (method === 'HEAD') return new Response(null, init);
  return Response.json(reason ? { error, reason } : { error }, init);
}

// Content-Length 없는 요청이나 실제보다 작은 선언도 같은 바이트 한도를 적용한다.
async function readBody(request) {
  if (Number(request.headers.get('content-length')) > BODY_MAX) {
    void request.body?.cancel().catch(() => {});
    return null;
  }
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > BODY_MAX) {
        void reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

async function invoke(method, headers, body) {
  const output = new Headers({ 'Cache-Control': 'no-store' });
  let status = 200, response;
  // 공통 처리기는 실패 시 사용량을 되돌리기 위해 status를 감싼다. 응답 객체는 요청마다 만든다.
  const res = {
    setHeader(key, value) { output.set(key, value); },
    status(code) { status = code; return res; },
    json(value) { response = Response.json(value, { status, headers: output }); },
    end() { response = new Response(null, { status, headers: output }); }
  };
  await handleAI({ method, headers, body }, res);
  return response ?? failure(method, 500, '응답을 만들 수 없습니다.');
}

export default async function ai(request, context) {
  const { method } = request;
  if (new URL(request.url).pathname !== config.path) return failure(method, 404, '요청 주소를 찾을 수 없습니다.');
  try {
    if (method !== 'HEAD' && method !== 'POST') return await invoke(method, {});
    // 공통 모듈을 불러올 때 고정된 예산 모드와 현재 설정이 모두 일치해야 한다.
    // HEAD는 본문·인증·모델 호출 없이 가용 상태만 확인한다.
    const head = await invoke('HEAD', {});
    const shared = process.env.AI_SHARED_BUDGET === '1' && head.headers.get('X-MD-Budget') === 'shared';
    if (!shared) head.headers.set('X-MD-AI', 'off');
    if (method === 'HEAD') return head;
    if (!shared) {
      return failure(method, 503, '실전쌤은 지금 점검 중입니다. 채점과 오답노트는 그대로 쓸 수 있습니다.', 'off');
    }

    let body;
    try { body = await readBody(request); }
    catch { return failure(method, 400, '요청을 읽을 수 없습니다'); }
    if (body === null) return failure(method, 413, SCAN_BIG);
    const ip = context?.ip;
    return await invoke('POST', {
      authorization: request.headers.get('authorization') ?? '',
      'x-md-ai': request.headers.get('x-md-ai') ?? '',
      'x-forwarded-for': typeof ip === 'string' && isIP(ip) ? ip : ''
    }, body);
  } catch {
    return failure(method, 500, 'AI 요청을 처리할 수 없습니다.');
  }
}
