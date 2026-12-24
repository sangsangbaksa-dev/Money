// 동시에 너무 많은 요청을 보내지 않게, 한 번에 limit개씩만 fn을 돌려요. 결과 순서는 items 순서 그대로예요.
export async function mapLimit(items, limit, fn) {
  const list = Array.from(items || []), out = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit | 0), list.length) }, worker));
  return out;
}
