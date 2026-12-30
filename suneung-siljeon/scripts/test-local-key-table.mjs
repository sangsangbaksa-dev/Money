// 합성 PDF의 글자 위치, 문형, 배점, 단답형 배열이 채점 결과와 일치하는지 검사합니다.
import assert from 'node:assert/strict';
import { preparePdfKey } from '../public/js/exam/local-key.js';
import { parseKey } from '../public/js/domain/answer-key.js';

const make = (rows, direction=0) => rows.flatMap((cells,i)=>cells.map((str,j)=>{
  const x=30+j*75,y=800-20*i;
  return {str:String(str),transform:direction?[0,12,-12,0,900-y,x]:[12,0,0,12,x,y],height:12,width:34};
})).reverse();
const args={spec:{q:45,max:100},title:'국어',form:[1]};
let count=0;
for (const q of [6,20,25,30,45]) for (const withPts of [0,1,2]) for (const columns of [1,2,3,5]) {
  if (q%columns) continue;
  for (const rotate of [0,1]) for(const circled of [0,1]) {
    const config={...args,spec:{q,max:100}};
    const cols = cells => !withPts? cells.slice(0,2):withPts===1?cells:[cells[0],cells[2],cells[1]];
    const rows=[[ '국어 영역 정답 및 배점 (홀수형)' ],Array.from({length:columns},()=>cols(['문항','정답','배점'])).flat()];
    for(let i=1;i<=q/columns;i++) rows.push(Array.from({length:columns},(_,j)=>{
      const n=i+j*(q/columns), value=(3*n+2)%5+1;
      return cols([n,circled?'①②③④⑤'[value-1]:value,1+(n%3)]);
    }).flat());
    const result=preparePdfKey(make(rows,rotate),config);
    assert.ok(!result.error,result.error);
    assert.equal(result.expected,'홀수형');
    const parsed=parseKey(result.text,config.spec);
    for(let n=1;n<=q;n++){
      assert.equal(Number(parsed.key[n]),(3*n+2)%5+1);
      assert.equal(parsed.pts[n],withPts?1+(n%3):undefined);
    }
    count++;
  }
}
const horizontal=[['문항',1,2,3,4,5,6],['배점',3,2,2,2,3,2],['정답','①','④','②','⑤','①','③']];
assert.equal(preparePdfKey(make(horizontal),args).total,14);
assert.equal(preparePdfKey(make([horizontal[0],horizontal[2],horizontal[1]]),args).total,14);
for(const rows of [
  [horizontal[0],horizontal[1],horizontal[2],horizontal[1]],
  [horizontal[0],['정답',1,4,2,5,1]], [horizontal[0],['정답',1,4,0,5,1,3]],
  [horizontal[0],['정답',1,4,6,5,1,3]], [horizontal[0],['정답',1,4,3,5,1,'?']],
  [['영어 영역'],...horizontal], [['국어 영역 (짝수형)'],...horizontal],
  [['국어 영역'],['영어 영역'],...horizontal], [['홀수형'],['짝수형'],...horizontal],
  [['문항',1,2,3,4,5,46],horizontal[2]],[['문항',1,2,3,4,5,6],horizontal[2],['배점',2,3,2,3,2,3],['문항',7,8],['정답',1,3]]
]) assert.ok(preparePdfKey(make(rows),args).error,JSON.stringify(rows));
const sheet = make(horizontal);
const digit=sheet.find(item=>item.str==='④');
digit.transform[4]+=33; // 열 간격 75의 44%는 같은 열
assert.equal(preparePdfKey(sheet,args).rows[1].answer,'4');
digit.transform[4]+=1;
assert.ok(preparePdfKey(sheet,args).error);
const nums=[['번호',1,2,3,4,5,6,7,8],['정답',2,4,1,3,4,'123',0,42]];
const math={title:'수학',spec:{q:8,short:[6,7,8]},other:{q:8,short:[7,8]}};
assert.equal(preparePdfKey(make(nums),math).rows[6].answer,'0');
assert.match(preparePdfKey(make(nums),{...math,spec:math.other,other:math.spec}).error,/단답형/);
assert.ok(preparePdfKey(make([nums[0],['정답',2,4,1,3,4,'①',0,42]]),math).error);
console.log('통과 · 정답표 '+count+'종, 가로 표·문형·답안 불일치·단답형·잘못된 배점 거절');
