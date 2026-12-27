// Local prompt construction only; no handler, provider, account or network.
import assert from 'node:assert/strict';
import {build} from '../api/ai.js';
const make=(right,total)=>build('review',{subject:'수학',score:95,max:100,right,total,wrong:['7번'],used:'60:00'}).parts[0].text;
for(const right of [null,undefined,true,false,3.5,-1,45,'0x10','1e1','3.0','',{},[]]){
 const text=make(right,30);assert.match(text,/맞은 문항 확인 필요 \(전체 30문항\)/);assert.match(text,/점수: 95\/100/);
}
for(const total of [null,undefined,true,3.5,0,201,'0x20','3e1'])assert.match(make(1,total),/맞은 문항 확인 필요\n/);
assert.match(make(0,30),/맞은 문항 0\/30\n/);assert.match(make('29','30'),/맞은 문항 29\/30\n/);
console.log('REVIEW COUNT PROMPT OK · explicit zero, known total and unconfirmed count distinct');
