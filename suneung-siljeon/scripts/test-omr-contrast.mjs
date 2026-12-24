// 실제 답안지의 작은 글씨, 과목별 제목 색, 암기카드·성적 배지 색이 다시 흐려지지 않게 확인합니다.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const css=await readFile(new URL('../public/css/exam.css',import.meta.url),'utf8');
const styles=await readFile(new URL('../public/styles.css',import.meta.url),'utf8');
const rgb=s=>s.replace('#','').match(/../g).map(x=>parseInt(x,16)/255);
const luminance=c=>c.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>{const [lo,hi]=[luminance(a),luminance(b)].sort((x,y)=>x-y);return (hi+.05)/(lo+.05);};
const verify=(label,a,b)=>{const c=contrast(rgb(a),rgb(b));assert.ok(c>=4.5,`${label} ${c.toFixed(2)}:1`);console.log(label,c.toFixed(2)+':1');};
const palette=[...css.matchAll(/\.omr\.sheet\[data-sub=([^\]]+)\][^{]*\{--omr:(#[\da-f]{6});--omrbg:(#[\da-f]{6});/gi)];
assert.equal(palette.length,8,'과목별 OMR 색 정의 누락');
for(const [,name,fg,bg] of palette){
 verify(name,fg,bg);
 const tint=rgb(fg).map(v=>Math.round((v*.09+.91)*255).toString(16).padStart(2,'0')).join('');
 verify(name+' 제목',fg,'#'+tint);
}
assert.match(css,/--tint:color-mix\(in srgb,var\(--omr\) 9%,#fff\)/);
verify('미표기 숫자',css.match(/--ob:(#[\da-f]{6})/i)[1],'#ffffff');
const tokens=styles.match(/:root\s*\{([^}]+)\}/)[1];
const color=key=>tokens.match(new RegExp('--'+key+':(#[\\da-f]{6})','i'))[1];
for(const k of ['ok','warn','bad'])verify('상태 '+k,color(k),color(k+'soft'));
assert.match(styles,/\.fcbtns small\{[^}]*color:inherit[^}]*\}/,'복습 버튼의 작은 글씨도 원래 색으로 표시');
console.log('OMR CONTRAST OK');
