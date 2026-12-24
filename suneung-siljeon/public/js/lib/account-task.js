// 비동기 파일 읽기·AI 요청을 시작한 계정과 끝날 때의 계정이 같은지 확인합니다.
// 같은 계정으로 다시 로그인하더라도 그사이 닫힌 요청은 되살리지 않습니다.
let epoch = 0;
for (const name of ['md-user', 'md-wipe']) globalThis.addEventListener?.(name, () => { epoch++; });
export const accountOwnerTag = () => { try { return globalThis.localStorage?.getItem('md.owner') ?? null; } catch { return null; } };
export function accountGuard() {
  const start = epoch, id = accountOwnerTag();
  return () => epoch === start && accountOwnerTag() === id;
}
