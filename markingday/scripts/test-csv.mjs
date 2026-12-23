import assert from 'node:assert/strict';
import { csvCell, csvText } from '../public/js/core/csv.js';
for(const value of ['=1+2','  =1+2','\t@x','\r-2','\n+2','\ufeff＝1','\u200b＠x','＋2','－3']) {
  assert.equal(csvCell(value),'"\''+value+'"',JSON.stringify(value));
}
assert.equal(csvCell(-12.25),'-12.25');
assert.equal(csvCell('정상;내용'),'"정상;내용"');
assert.equal(csvCell('a,"b"'),'"a,""b"""');
assert.equal(csvCell('=1+2";=1+2'),'"\'=1+2"";=1+2"');
assert.equal(csvText([['과목','점수'],['수학',82.25]]),'\ufeff과목,점수\r\n수학,82.25');
console.log('CSV OK · 수식 문자, 전각·공백, 구분자·따옴표, 실제 숫자');
