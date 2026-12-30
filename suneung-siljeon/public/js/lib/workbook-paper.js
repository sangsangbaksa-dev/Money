import { pager, readPaperFiles } from './paper.js';

// 전체 PDF는 기기에만 보관합니다. 같은 자료를 다시 연결할 때만 이 식별값을 씁니다.
export async function openWorkbookPdf(file) {
  if (!file || file.type!=='application/pdf' && !/\.pdf$/i.test(file.name))throw new Error('문제지 PDF 한 개를 선택해 주세요.');
  const rec=await readPaperFiles([file]);
  if (rec.kind!=='pdf' || !rec.pages)throw new Error('문제지에 읽을 수 있는 쪽이 없습니다.');
  const hash=await crypto.subtle.digest('SHA-256',rec.buf);
  const id='wb-'+Array.from(new Uint8Array(hash,0,24),x=>x.toString(16).padStart(2,'0')).join('');
  rec.name='문제지.pdf';
  return {id,rec};
}

async function pageImage(pg, page, pixels, stop) {
  const cv=document.createElement('canvas');
  try {
    const {w,h}=await pg.size(page-1);
    if (!(w>0&&h>0&&Number.isFinite(w+h)))throw new Error('문제지 크기를 확인해 주세요.');
    const width=Math.max(1,Math.round(pixels*w/Math.max(w,h)));
    if(stop())throw new DOMException('취소','AbortError');
    await pg.draw(page-1,cv,width,1);
    return cv;
  } catch(e) { cv.width=cv.height=0; throw e; }
}

export async function pageFiles(pg, first, last, stopped=()=>false) {
  const files=[], budget=Math.floor(3380000/(last-first+1));
  if (first<1 || last>pg.n || last<first || last-first>=5) throw new Error('보낼 쪽을 확인해 주세요.');
  for(let i=first;i<=last;i++){
    let data;
    for (const pixels of [1940,1520,1200]) {
      const cv=await pageImage(pg,i,pixels,stopped);
      try {
        if(stopped())throw new DOMException('취소','AbortError');
        for (const quality of [.86,.75,.62]) {
          const encoded=cv.toDataURL('image/jpeg',quality);
          if(encoded.startsWith('data:image/jpeg;base64,') && encoded.length<=budget){
            data=encoded.slice(encoded.indexOf(',')+1);
            break;
          }
        }
      } finally {cv.width=cv.height=0;}
      if(data)break;
    }
    if(!data)throw new Error(`${i}쪽의 그림이 너무 큽니다. 읽을 쪽을 한 쪽씩 지정해 주세요.`);
    files.push({mime:'image/jpeg',data});
  }
  return files;
}

export async function imageOfQuestion(rec, page, stopped, before=false) {
  const pg=await pager(rec);
  try {return await pageFiles(pg,before?Math.max(1,page-1):page,page,stopped);}
  finally {pg.destroy();}
}

// ①·전각 숫자·㎝는 일반 글자로 바꾸되 x²·㎠·½은 그대로 둡니다. 통째로 바꾸면 x²의 정답이 x2로 저장됩니다.
const plain=s=>s.replace(/[^¹²³¼-¾⁰-₟⅐-⅟㎟-㎦㎨㎯]+/gu,part=>part.normalize('NFKC'));

// 공백과 줄바꿈을 허용합니다. 번호가 빠진 시험지에서는 순차 입력으로 답이 밀리지 않게 합니다.
export function answerKey(source, items) {
  const tokens=plain(source.trim()).split(/[\s,;]+/u).filter(Boolean);
  const byNumber=tokens.some(t=>t.includes(':'));
  if(!tokens.length)return {error:'정답을 순서대로 입력해 주세요.'};
  if(new Set(items.map(q=>q.n)).size!==items.length)return {error:'겹치는 문항 번호부터 고쳐 주세요.'};
  if (!byNumber && tokens.length===1 && items.length>1 && items.every(q=>q.choices.length) && /^[1-5]+$/.test(tokens[0])){
    tokens.splice(0,1,...tokens[0]);
  }
  const numbers=new Set(items.map(q=>q.n)); // 빠진 문항을 나중에 넣으면 목록 순서와 번호 순서가 다릅니다.
  if (!byNumber && (tokens.length!==items.length || items.some((_,i)=>!numbers.has(i+1)))) {
    return {error:'1번부터 빠짐없이 정답을 넣거나 문항 번호와 함께 적어 주세요. 예) 3:1 5:4'};
  }
  const byId=new Map(items.map(q=>[q.n,q])), result=new Map();
  for(const [i,t] of tokens.entries()) {
    const m=byNumber?t.match(/^(\d{1,3}):([^:]+)$/):null;
    if(byNumber&&!m)return {error:'각 답에 문제 번호를 붙여 주세요. 예) 3:1 5:4'};
    const n=m?Number(m[1]):i+1, answer=m?m[2]:t, q=byId.get(n);
    if(!q||result.has(n))return {error:`문제지의 ${n}번을 확인해 주세요. 없거나 두 번 입력했습니다.`};
    if(answer.length>80 || (q.choices.length && (!/^[1-5]$/.test(answer)||Number(answer)>q.choices.length)))
      return {error:`${n}번 정답을 확인해 주세요.`};
    result.set(n,answer);
  }
  return {result};
}
