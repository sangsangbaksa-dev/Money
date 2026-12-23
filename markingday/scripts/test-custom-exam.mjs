import assert from 'node:assert/strict';
import { customPoints, customSpec } from '../public/js/lib/custom-exam.js';
import { cleanScan } from '../api/ai.js';
for(let q=1;q<=100;q++){
  const spec=customSpec({q,pts:{}});
  assert.equal(spec.max,100);
  assert.equal(Array.from({length:q},(_,i)=>Math.round(spec.defaultPts(i+1)*100)).reduce((a,b)=>a+b,0),10000);
}
assert.deepEqual(customPoints([{n:1,points:'12.25'},{n:2,points:''},{n:3,points:'0.5'}]),{1:12.25,2:6.38,3:.5});
const scan=cleanScan({subject:'내신',minutes:45,questions:[
  {n:1,type:'mc',choices:5,points:12.25,answer:'3'},
  {n:2,type:'short',points:0,answer:'0'},
  {n:3,type:'mc',choices:4,points:2000,answer:'5'},
  {n:4,type:'mc',choices:5,points:3,answer:'1'},
  {n:4,type:'mc',choices:5,points:4,answer:'2'},
  {n:4.5,type:'mc',answer:'1'},
  {n:5,type:'mc',points:'1e2',answer:'2'},
]});
assert.deepEqual(scan.questions.map(r=>[r.n,r.points,r.answer,r.unsure]),[[1,12.25,'3',false],[2,0,'0',false],[3,null,'',true],[4,null,'',true],[5,null,'2',true]]);
console.log('CUSTOM EXAM OK · 1~100문항 정확 균등 배점, 소수 배점, 스캔 결과 검사');
