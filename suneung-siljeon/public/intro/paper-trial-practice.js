import { SUBJECTS28 } from '../js/domain/data.js';

// 체험 자료를 받지 않는다. 시험 설정으로 넘기는 값은 고른 한 과목과 PDF 방식뿐이다.
export function practicePicker() {
  const template = document.querySelector('#practice-template');
  if (!template) return null; // 이전 버전의 HTML에서도 채점과 오답 복습은 그대로 연다.
  const block = template.content.firstElementChild.cloneNode(true);
  const select = block.querySelector('select'), link = block.querySelector('a');
  for (const [key, { name, q, min }] of Object.entries(SUBJECTS28)) {
    select.add(new Option(name + ' · ' + q + '문항 · ' + min + '분', key));
  }
  const update = () => {
    const key = select.value;
    if (!Object.hasOwn(SUBJECTS28, key)) {
      link.removeAttribute('href');
      link.setAttribute('aria-disabled', 'true');
      return;
    }
    link.setAttribute('href', './?practice=' + key + '&omr=pdf#setup');
    link.removeAttribute('aria-disabled');
  };
  select.addEventListener('change', update);
  update();
  return block;
}
