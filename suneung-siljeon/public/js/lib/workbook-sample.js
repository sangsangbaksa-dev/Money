import { practiceItems, practiceChanges } from './practice-items.js';

// 파일 이름 대신, 앱에 함께 넣은 두 쪽짜리 원본의 식별값과 대조한다.
const id='wb-a9510fc051ae1347e9e99ee92ffa60263d99042144fea3ff';
export const samplePDF='handouts/math-practice.pdf';

export function printedItems(doc) {
  if(doc.id!==id || doc.rec.pages!==2) return null;
  return practiceItems;
}

function same(q,prepared) {
  return !!q && !!prepared && q.prompt===prepared.prompt && q.answer===prepared.answer &&
    JSON.stringify(q.choices)===JSON.stringify(prepared.choices);
}

export function printedVariant(item) {
  const p=item?.paper;
  if(!p || p.id!==id || p.pages!==2)return null;
  const base=practiceItems[p.n-1];
  if(!same(item,base) || p.page!==base.page)return null;
  return {...practiceChanges[p.n-1],concept:base.concept};
}

// 배포한 정수 문항 외에는 코드, 단위, 소수의 앞자리를 임의로 고치지 않는다.
export function printedAnswer(item, parent, answer) {
  if(item.choices.length || typeof answer!=='string' || !/^0\d{1,79}$/.test(answer.trim()))return answer;
  if(!printedVariant(item) && !same(item,printedVariant(parent)))return answer;
  return answer.trim().replace(/^0+(?=\d)/,'');
}

export function savedVariant(items,parent,prepared) {
  return items.find(q=>q.parentId===parent.id && same(q,prepared));
}
