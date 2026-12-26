// 실제 개인정보가 아닌 고정된 가상 성명·수험번호로 시험 제출 전 필수란을 채웁니다.
export function fillCandidateInPage() {
  if (!document.querySelector('#hw')) return;
  const fill = (el, value) => { if (!el) return; el.value=value; el.dispatchEvent(new Event('input',{bubbles:true})); };
  fill(document.querySelector('#nm'),'가상수험생');fill(document.querySelector('#hw'),'가상 필적확인 문구');
  // 실제 답안지에 있는 숫자만 씁니다(일곱째 자리는 0~2).
  const number='12345618';
  for (let i=0;i<8;i++) {
    fill(document.querySelector(`#wid${i}`), number[i]);
    const b=document.querySelector(`#omr .b[data-q="id${i}"][data-v="${number[i]}"]`);
    if (b&&!b.classList.contains('on')) b.click();
  }
  if (!document.querySelector('#omr .b.on[data-q="form"]')) document.querySelector('#omr .b[data-q="form"][data-v="2"]')?.click();
}
// 인적사항 연습을 하지 않는 학생: 제출할 때 묻는 자동 기입에 '아니요'로 답합니다(시험마다 한 번).
export const declineFill = async page => { await page.waitForSelector('.dlg'); if (await page.locator('#askm').count() && /자동 기입/.test(await page.locator('#askm').innerText())) await page.locator('.dlg [data-a="0"]').click(); };
export const fillCandidate = page => page.evaluate(fillCandidateInPage);
