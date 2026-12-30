import { parseKey, keyNote } from '../domain/answer-key.js';
import { esc } from '../core/util.js';
import { askDiscard } from '../core/ui.js';

const digits = text => text.replace(/[０-９]/g,c=>String(c.charCodeAt(0)-0xff10))
  .replace(/[①-⑤]/g,c=>String('①②③④⑤'.indexOf(c)+1)).replaceAll('：',':');
const blank = value => /^[-?xX]$/.test(value);
const few = numbers => numbers.slice(0,6).join(', ')+(numbers.length>6?' 외 '+(numbers.length-6)+'개':'');
const layout = rows => rows.map(r=>[String(r.n),r.type,r.type==='mc'?r.choices:null]);
const signature = (rows,text) => JSON.stringify([text.trim(),layout(rows)]);

// 번호를 적은 답안은 번호로만 맞춥니다. 중간 번호가 빠져도 다음 정답이 당겨지지 않아야 합니다.
function numbered(lines) {
  const key={}, at={};
  for (const [index,line] of lines.entries()) {
    if (!line.trim()) continue;
    const parts=line.trim().replace(/[,，;；]$/,'').split(/[,，;；]\s*|\s+(?=\d{1,3}\s*(?:번|:))/);
    for (const part of parts) {
      const pair=part.trim().match(/^(\d{1,3})\s*(?:번\s*:?\s*|:\s*)(\d{1,3}|[-?xX])$/);
      if (!pair) return {error:(index+1)+'행에서 번호와 답을 구분할 수 없습니다. 예) 1번 3, 2번 5'};
      const n=+pair[1];
      if (Object.hasOwn(key,n)) return {error:(index+1)+'행에 '+n+'번 답이 두 번 나옵니다. 번호를 확인하세요.'};
      key[n]=pair[2];
      at[n]=index+1;
    }
  }
  return {key,at};
}

function ordered(text,spec) {
  const lines=text.split('\n');
  if (/\d\s*(?:번|:)/.test(text)) return numbered(lines);
  const unknown=lines.findIndex(line=>/[^0-9\s,，.?\-xX]/.test(line.replace(/문항번호|번호|정답|배점/g,'')));
  if (unknown!==-1) return {error:(unknown+1)+'행에 정답 이외의 내용이 있습니다. 정답만 입력하세요.'};
  if (/(^|[,，])\s*[,，]|[,，]\s*$/.test(text)) return {error:'빈 답은 ?로 표시해 주세요. 예) 2, ?, 5'};
  const parsed=parseKey(text,spec);
  if (parsed.why) return {error:parsed.why};
  if (parsed.table) {
    if (parsed.multi?.length || parsed.over?.length || parsed.extra) return {error:keyNote(parsed,spec.q)};
    return {key:parsed.key,points:Object.keys(parsed.pts).length>0};
  }
  // 번호 없는 단답형은 띄어쓰기 하나가 문항 경계입니다. 객관식으로 추정해 숫자를 쪼개지 않습니다.
  const tokens=text.split(/[\s,，]+/);
  if (!tokens.every(t=>/^\d+$/.test(t)||blank(t))) return {error:'정답을 순서대로 적거나 문항 번호와 답을 함께 입력하세요.'};
  const values=spec.short.length ? tokens : tokens.join('').split('');
  if (values.length!==spec.q) return {error:'표는 '+spec.q+'문항이고 입력한 답은 '+values.length+'개로 읽힙니다. '+
    (spec.short.length?'단답형이 있는 시험은 모든 답을 한 문제씩 띄어 쓰세요.':'문항 수와 정답 수를 맞추고, 단답형이 있으면 먼저 표에서 유형을 바꾸세요.')};
  return {key:Object.fromEntries(values.map((v,i)=>[i+1,v]))};
}

export function manualAnswers(rows,raw) {
  const text=digits(raw.trim().replace(/\r\n?/g,'\n'));
  if (!text) return {key:{}};
  const byNumber=new Map(), short=[], nch={};
  for (const row of rows) {
    const n=Number(row.n);
    if (!/^\d{1,3}$/.test(String(row.n)) || n<1 || n>rows.length || byNumber.has(n))
      return {error:'표의 문항 번호를 1번부터 빠짐없이 한 번씩 입력하세요.'};
    byNumber.set(n,row);
    if (row.type==='short') short.push(n);
    else nch[n]=row.choices;
  }
  const result=ordered(text,{q:rows.length,short,nch});
  if (result.error) return result;
  const key={};
  for (const [num,value] of Object.entries(result.key)) {
    const prefix=(result.at?.[num]?result.at[num]+'행의 ':'')+num+'번', row=byNumber.get(+num);
    if (!row) return {error:prefix+' 문항이 표에 없습니다. 문항 수를 확인하세요.'};
    if (value===''||blank(value)) { key[num]=''; continue; }
    if (row.type==='short') {
      if (!/^\d{1,3}$/.test(value)) return {error:prefix+' 단답형은 0~999의 정수로 입력하세요.'};
    } else if (!/^[1-5]$/.test(value) || +value>row.choices) {
      return {error:prefix+'은 1~'+row.choices+' 중 하나를 골라야 합니다. 단답형이면 표에서 유형을 바꾸세요.'};
    }
    key[num]=String(+value);
  }
  return Object.values(key).some(Boolean) ? {key,points:!!result.points} : {error:'입력한 내용에서 적용할 정답을 찾지 못했습니다.'};
}

function setAnswers(d,result) {
  for (const row of d.rows) {
    const answer=result.key[+row.n];
    if (answer!==undefined) row.answer=answer;
  }
  d.manual.confirmed=signature(d.rows,d.manual.text);
  d.manual.points=result.points;
  d.manual.useTable=false;
}

export function beginManual(d,text) {
  d.manual={text};
  const result=manualAnswers(d.rows,text);
  if (!result.error) setAnswers(d,result);
}

export function needsManualCheck(d) {
  return !!d.manual?.text.trim() && d.manual.confirmed!==signature(d.rows,d.manual.text);
}

// 1차 작성 때만 자동 적용합니다. 이후의 글 수정·행 순서 변경·문항 추가는 표를 덮기 전에 확인합니다.
export function showManual(d,host,redraw) {
  if (!d?.manual || !host) return;
  const field=document.getElementById('scant'), state=d.manual;
  state.text=field.value;
  const pending=needsManualCheck(d), text=state.text;
  const result=pending?manualAnswers(d.rows,text):null;
  const count=d.rows.filter(row=>row.answer!=='').length;
  const changes=pending&&!result.error?d.rows.filter(row=>row.answer!==''&&result.key[+row.n]!==undefined&&row.answer!==result.key[+row.n]).map(row=>row.n):[];
  let note='표에 정답 '+count+'개 입력 · 빈칸 '+(d.rows.length-count)+'개';
  if (!pending && state.useTable) note+=' · 직접 고친 표를 사용합니다.';
  else if (!pending && state.points) note+=' · 정답만 반영했습니다. 배점은 표에서 확인하세요.';
  if (!pending && host.nextElementSibling?.scrollWidth>host.nextElementSibling?.clientWidth)
    note+=' · 표를 옆으로 밀면 배점을 볼 수 있습니다.';
  if (pending&&!result.error) note='입력한 정답 '+Object.values(result.key).filter(Boolean).length+'개를 적용할 수 있습니다.'+
    (Object.keys(result.key).length<d.rows.length?' 적지 않은 번호는 기존 답을 유지합니다.':'')+
    (changes.length?' '+few(changes)+'번은 표에 적은 답과 다릅니다.':'');
  host.innerHTML='<p class="'+(result?.error?'unsuretx':'muted')+'" role="status">'+esc(result?.error||note)+'</p>';
  if (!pending) return;
  const source=text.split(/\r\n?|\n/).map((line,i)=>(i+1)+'행  '+line).join('\n');
  host.insertAdjacentHTML('beforeend','<details '+(result.error?'open':'')+'><summary>직접 입력한 정답 확인</summary>'+
    '<textarea aria-label="정답 원문과 줄 번호" rows="'+Math.min(5,source.split('\n').length+1)+'" readonly>'+esc(source)+'</textarea></details>'+
    '<div class="row">'+(result.error?'':'<button type="button" class="btn" data-scapply>정답 적용</button>')+
    '<button type="button" class="link" data-scedit>정답 수정</button>'+
    '<button type="button" class="link" data-sctable>현재 표만 사용</button></div>');
  host.querySelector('[data-scedit]').onclick=()=>field.focus();
  host.querySelector('[data-sctable]').onclick=()=>{
    state.confirmed=signature(d.rows,text);
    state.useTable=true;
    showManual(d,host,redraw);
  };
  const apply=host.querySelector('[data-scapply]');
  if (apply) apply.onclick=async()=>{
    const before=JSON.stringify([text,d.rows]);
    if (changes.length&&!await askDiscard(few(changes)+'번의 정답을 바꿀까요? 그 외에 직접 입력한 답은 유지합니다.','정답 바꾸기','취소')) return;
    if (!apply.isConnected || before!==JSON.stringify([field.value,d.rows])) return;
    setAnswers(d,result);
    redraw();
    document.getElementById('scmanual')?.focus();
  };
}
