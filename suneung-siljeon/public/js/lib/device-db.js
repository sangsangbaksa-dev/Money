// 기존 기기는 대용량 파일을 복제하지 않고 원래 DB를 계속 사용합니다.
// DB 목록을 지원하지 않는 브라우저에서는 기존 자료 접근을 우선합니다.
export async function deviceDatabase(suffix = '') {
  const legacy = 'markingday' + suffix;
  try {
    const databases = await indexedDB.databases();
    if (!databases.some(db => db.name === legacy)) return 'suneung-siljeon' + suffix;
  } catch {}
  return legacy;
}
