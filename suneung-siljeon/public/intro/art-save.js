// 화면에 아직 쓰지 않은 글자는 글꼴 조각을 늦게 받습니다. 받기 전에 그리면 한 줄 안에서 글꼴이 섞입니다.
// 글꼴 기능이 없는 브라우저는 기다리지 않고, 오프라인이거나 느리면 0.8초 뒤 기본 글꼴로 저장합니다.
const FONT = '700 40px "Pretendard Variable"';
function artReady(sample, images) {
  if (images.some(image => image && !image.complete)) return false;
  try { return !document.fonts?.load || document.fonts.check(FONT, sample); } catch { return true; }
}
function artLoad(sample, images) {
  const tasks = images.filter(image => image && !image.complete).map(image => image.decode?.().catch(() => {}));
  if (document.fonts?.load) tasks.push(document.fonts.load(FONT, sample).catch(() => {}));
  return Promise.race([Promise.all(tasks), new Promise(resolve => setTimeout(resolve, 800))]);
}
// 준비돼 있으면 바로 저장합니다(실패하면 오류). 기다려야 하면 성공 여부를 Promise로 돌려줍니다.
// 기다리는 동안 같은 이미지를 다시 누르면 새로 저장하지 않고 진행 중인 저장을 돌려줘, 파일이 두 번 받아지지 않습니다.
const waiting = new Map();
export function artSave(key, sample, images, paint, save) {
  if (waiting.has(key)) return waiting.get(key);
  if (artReady(sample, images)) return save();
  const job = artLoad(sample, images)
    .then(() => { paint(); save(); return true; })
    .catch(() => false)
    .finally(() => waiting.delete(key));
  waiting.set(key, job);
  return job;
}
