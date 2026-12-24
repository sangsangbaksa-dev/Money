// 주소는 바뀌어도 브라우저의 기기 저장값은 출처별로 분리됩니다.
const OLD = 'markingday.vercel.app';
export const NEW = 'https://suneungsiljeon.vercel.app';
export const isOldOrigin = location => location.hostname === OLD;
export function originDestination(location) {
  // 인증 링크의 code·access_token·refresh_token 등은 다른 출처로 보내지 않습니다.
  const out = new URL('/', NEW), src = new URL(location.href);
  for (const k of ['practice', 'omr', 'start', 'room']) if (src.searchParams.has(k)) {
    const v = src.searchParams.get(k);
    if (v.length <= 32 && /^[a-zA-Z0-9:_-]+$/.test(v)) out.searchParams.set(k, v);
  }
  if (/^#[a-z][a-z0-9-]{0,40}$/.test(src.hash)) out.hash = src.hash;
  return out.href;
}
// 확인 이후에도 계정·화면·진행 중인 데이터가 바뀌지 않았을 때만 이동합니다.
export function createOriginMover({ location, busy, actor, stable, confirm, sync, notify, migrate, retry }) {
  let working = false, stopped = false;
  return async function move() {
    if (!isOldOrigin(location) || stopped || working) return;
    if (busy()) { retry(move, 60000); return; }
    const uid = actor(), current = stable();
    working = true;
    try {
      const ok = await confirm(uid);
      if (!ok) { stopped = true; return; }
      if (!current() || actor() !== uid || busy()) { stopped = true; notify('화면이나 계정이 바뀌어 이동하지 않았습니다.'); return; }
      if (uid && !(await sync())) { stopped = true; notify('계정 동기화가 끝나지 않았습니다. 이 주소에서 자료를 확인해 주세요.'); return; }
      if (!current() || actor() !== uid || busy()) { stopped = true; notify('화면이나 계정이 바뀌어 이동하지 않았습니다.'); return; }
      stopped = true;
      migrate(originDestination(location));
    } catch { stopped = true; notify('새 주소로 이동하지 못했습니다. 기존 자료는 그대로 있습니다.'); }
    finally { working = false; }
  };
}
