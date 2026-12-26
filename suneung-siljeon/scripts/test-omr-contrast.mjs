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

// 답안지 칸 좌표: 제목·인적사항·답란이 서로 겹치거나 용지 밖으로 나가지 않고, 인쇄하면 A4 가로 한 쪽(190mm)에 들어갑니다.
// 브라우저 없이 답안지 HTML만 만들려고 화면 객체는 아무 일도 하지 않는 대역을 씁니다.
const noop=()=>{},fake=()=>({innerHTML:'',textContent:'',value:'',classList:{add:noop,remove:noop,toggle:noop,contains:()=>false},style:{},dataset:{},setAttribute:noop,removeAttribute:noop,append:noop,remove:noop,insertAdjacentHTML:noop,addEventListener:noop,removeEventListener:noop,querySelector:()=>fake(),querySelectorAll:()=>[],closest:()=>null});
const put=(k,v)=>Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});
put('document',{...fake(),getElementById:fake,createElement:fake,body:fake(),documentElement:fake(),head:fake(),visibilityState:'visible'});put('window',globalThis);put('addEventListener',noop);put('removeEventListener',noop);put('matchMedia',()=>({matches:false,addEventListener:noop}));
put('localStorage',{getItem:()=>null,setItem:noop,removeItem:noop,key:()=>null,length:0});put('location',{hash:'',search:'',pathname:'/',hostname:'localhost',href:'http://localhost/',origin:'http://localhost'});
const {renderOMR}=await import('../public/js/exam/omr.js'),{subjectSpec,naesinSpec}=await import('../public/js/domain/data.js');
const draw=(sess,mode)=>{const el={id:'sheet',querySelector:()=>null,querySelectorAll:()=>[]};renderOMR(el,{marks:{},edits:0,choice:null,title:sess.spec.name,...sess},mode);return el.innerHTML;};
const fixedHeight=c=>/\b(col|sq|sh1|namebox|hwbox|idbox|sign|sbox|ngwrap|sfoot|supervisor)\b/.test(c);
const inspect=(label,html,questions)=>{
 const H=+html.match(/aspect-ratio:737\/(\d+)/)?.[1],width=+html.match(/--print-width:([\d.]+)mm/)?.[1],real=!H;
 const boxes=[...html.matchAll(/class="sx ([^"]*)" style="--x:([\d.]+);--y:([\d.]+);--w:([\d.]+);--h:([\d.]+);/g)].map(m=>({c:m[1],x:+m[2],y:+m[3],w:+m[4],h:+m[5]})).filter(b=>fixedHeight(b.c));
 for(const b of boxes)assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=(real?1382:737)&&b.y+b.h<=(real?1065:H),`${label}: ${b.c} 용지 밖`);
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j],w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);assert.ok(w<=0||h<=0,`${label}: ${a.c} / ${b.c} 겹침 ${w}×${h}`);}
 if(!real)assert.ok(width*H/737<=192.5,`${label}: 인쇄 높이 ${width*H/737}mm`);
 const nums=[...html.matchAll(/<span class="n">(\d+)<\/span>/g)].map(m=>+m[1]).sort((a,b)=>a-b);
 assert.deepEqual(nums,Array.from({length:questions},(_,i)=>i+1),`${label}: 문항 누락`);
};
let sheets=0;
for(const sys of ['y28','y27'])for(const key of ['kor','math','eng','hist','tam1','tam2','lang2'])for(const layout of key==='math'&&sys==='y28'?['sample28','practice']:['practice']){
 const spec=subjectSpec(sys,key,layout),pts=Array.from({length:spec.q},(_,i)=>spec.defaultPts(i+1)).reduce((a,b)=>a+b,0);
 assert.equal(pts,spec.max,`${sys}/${key}/${layout}: 배점 합계`);
 inspect(`${sys}/${key}/${layout}`,draw({key,sys,spec},'suneung'),spec.q);sheets++;
}
for(const q of [5,20,25,30,40]){inspect('내신 '+q,draw({key:'naesin',spec:naesinSpec({q})},'naesin'),q);sheets++;}
// 맞춤 시험지: 객관식·단답형 수가 어떤 조합이어도 겹치지 않습니다.
for(const q of [10,25,30,45,60,80,100])for(const n of [0,1,3,5,9,12]){if(n>=q)continue;
 for(const short of [Array.from({length:n},(_,i)=>q-n+1+i),Array.from({length:n},(_,i)=>1+i*Math.max(1,Math.floor(q/n)))]){inspect(`맞춤 ${q}/${short}`,draw({key:'custom',spec:{name:'맞춤 시험지 이름',q,min:50,max:100,short,nch:{},naesin:true}},'naesin'),q);sheets++;}
}
console.log(`OMR CONTRAST OK · 답안지 ${sheets}장 좌표`);
process.exit(0); // 앱 모듈이 켜 둔 타이머 때문에 끝나지 않는 것을 막습니다
