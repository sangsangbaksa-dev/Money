// 운영 빌드에서만 모델 정보 조회 권한을 확인한다. 질문·파일·사용자 정보·생성 요청은 보내지 않는다.
import { chatModel } from '../suneung-siljeon/api/_openai.js';

async function checkModel(model) {
  if (process.env.VERCEL_ENV !== 'production') return 'skipped';
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return 'not configured';
  try {
    const r = await fetch('https://api.openai.com/v1/models/' + encodeURIComponent(model), {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(6000),
      headers: { authorization: 'Bearer ' + key },
    });
    if (r.ok && (await r.json()).id === model) return 'confirmed';
    // 생성 전용으로 권한이 제한된 키는 목록 조회가 거부될 수 있다.
    if (r.status === 401) return 'authentication rejected';
    return 'unconfirmed';
  } catch { return 'unconfirmed'; }
}
const targets = new Set([chatModel('readset'), chatModel('tutor')]);
await Promise.all([...targets].map(async model => {
  console.log('AI model metadata: ' + await checkModel(model) + ' ' + model);
}));
