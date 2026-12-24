import { store } from '../core/store.js';
import { NOISE_PRESETS } from './data.js';
import { isDay, isObj } from './model.js';

// 예전 수능실전(같은 주소의 이전 버전)에 쌓인 기록을 이 버전 형식으로 한 번만 옮겨요. 원래 값은 지우지 않아요.
export function migrateOld() {
  if (store.get('mig', 0) >= 1) return;
  // 단계마다 따로 감싸서, 하나가 깨져도 나머지는 옮겨요
  const step = f => { try { f(); } catch (e) { console.warn('migrate', e); } };
  // 저장 공간이 가득 차 기기에 못 쓰면 이번 실행에서만 쓰고, 표시를 남기지 않아 다음에 다시 옮겨요
  let saved = true;
  const put = (k, v) => { if (store.set(k, v, { durable: true }) === false) { saved = false; store.set(k, v); } };
  step(() => {
    const dd = store.get('dday', null), g = store.get('goals', null);
    if (isObj(dd) && isDay(dd.date) && !(isObj(g) && isObj(g.dday) && g.dday.date)) {
      // 이름이 글자가 아니면(깨진 값) '[object Object]' 대신 기본 이름을 써요
      const nm = typeof dd.name === 'string' || typeof dd.name === 'number' ? String(dd.name).trim() : '';
      put('goals', { dday: { label: (nm || '수능').slice(0, 16), date: dd.date }, targets: isObj(g) && isObj(g.targets) ? g.targets : {} });
    }
  });
  step(() => {
    const nt = store.get('notes', {});
    if (isObj(nt)) {
      // 앞에서부터 찾아요. '실수'는 '마킹 실수'에도 들어 있으니 맨 끝에 둬야 마킹 실수가 계산 실수로 바뀌지 않아요
      const CAUSE = { '개념': '개념 부족', '계산': '계산 실수', '시간': '시간 부족', '마킹': '마킹 실수', '찍음': '찍음', '문제': '문제 잘못 읽음', '실수': '계산 실수' };
      let ch = false;
      for (const v of Object.values(nt)) {
        if (!isObj(v) || v.status) continue;
        if (!('stage' in v || 'next' in v || 'done' in v || 'cause' in v)) continue;
        v.status = v.done ? 'done' : 'open';
        if (isDay(v.next)) v.due = v.next;
        const c = typeof v.cause === 'string' ? Object.entries(CAUSE).find(([k]) => v.cause.includes(k)) : null;
        if (c && !Array.isArray(v.tags)) v.tags = [c[1]];
        v.tries = Math.max(0, Math.round(+v.stage || 0)); ch = true;
      }
      if (ch) put('notes', nt);
    }
  });
  step(() => {
    const R = store.get('records', []);
    if (Array.isArray(R)) { let ch = false; for (const r of R) if (isObj(r) && isObj(r.conf) && !Array.isArray(r.flag)) { r.flag = Object.keys(r.conf).filter(q => r.conf[q]).map(Number).filter(Number.isFinite); ch = true; } if (ch) put('records', R); }
  });
  step(() => {
    const c = store.get('cfg', null);
    // hasOwn으로 봐야 'constructor' 같은 값이 프리셋으로 잘못 통과하지 않아요
    if (isObj(c) && c.noise && !['off', 'custom'].includes(c.noise) && !Object.hasOwn(NOISE_PRESETS, c.noise)) { c.noise = c.noise === 'winter' ? 'loud' : 'normal'; put('cfg', c); }
  });
  if (saved) store.set('mig', 1);
}
