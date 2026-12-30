// 종이 교재용 답안 쪽지입니다. 인쇄 창과 양식의 생명주기는 호출한 화면에서 관리합니다.
const list = (value, limit) => Array.isArray(value) && value.length > 0 && value.length <= limit &&
  Reflect.ownKeys(value).length === value.length + 1;
const invalid = () => new Error('배부 번호와 원문 번호를 다시 확인해 주세요.');

export function renderPacketSlips(host, personal) {
  if (host?.id !== 'packet-slips') throw invalid();
  // 다시 그리다 실패하더라도 앞의 학생이나 이전 수업의 쪽지가 남지 않게 합니다.
  host.replaceChildren();
  if (!list(personal, 100)) throw invalid();
  const slips = [], items = new Set();
  let previous = 0;
  for (const row of personal) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || Reflect.ownKeys(row).length !== 2 ||
        !Object.hasOwn(row, 'seat') || !Object.hasOwn(row, 'numbers')) throw invalid();
    const { seat, numbers } = row;
    if (!Number.isInteger(seat) || seat <= previous || seat > 5000 || !list(numbers, 25)) throw invalid();
    previous = seat;
    const cells = [];
    let last = 0;
    for (const number of numbers) {
      if (!Number.isInteger(number) || number <= last || number > 9999) throw invalid();
      last = number;
      items.add(number);
      if (items.size > 25) throw invalid();
      cells.push(`<li><span>${number}번</span><i></i></li>`);
    }
    slips.push(`<article class="packet-slip">
      <div class="packet-slip-head"><strong class="packet-slip-seat">배부 ${seat}번</strong>
        <span>원문 번호 옆에 답을 숫자(1~5)로 적으세요.</span></div>
      <ol class="packet-slip-items">${cells.join('')}</ol>
    </article>`);
  }
  host.innerHTML = slips.join('');
}
