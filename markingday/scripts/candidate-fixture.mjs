// 실제 개인정보가 아닌 고정된 가상 성명·수험번호로 시험 제출 전 필수란을 채웁니다.
export function fillCandidateInPage() {
  if (!document.querySelector('#hw')) return;
  const fill = (el, value) => { if (!el) return; el.value=value; el.dispatchEvent(new Event('input',{bubbles:true})); };
  fill(document.querySelector('#nm'),'가상수험생');fill(document.querySelector('#hw'),'가상 필적확인 문구');
  for (let i=0;i<8;i++) {
    fill(document.querySelector(`#wid${i}`), String(i+1));
    const b=document.querySelector(`#omr .b[data-q="id${i}"][data-v="${i+1}"]`);
    if (b&&!b.classList.contains('on')) b.click();
  }
}
export const fillCandidate = page => page.evaluate(fillCandidateInPage);
