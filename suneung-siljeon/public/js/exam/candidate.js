// 인적사항은 응시 중 임시 답안에만 둡니다. 성명·수험번호를 점수 기록이나 AI에 보내지 않습니다.
const foldDigits=s=>s.replace(/[０-９]/g,c=>String(c.charCodeAt(0)-0xff10));
// Exact single number token. A separator is accepted only for the explicit
// four-four full-number form; mixed labels or longer raw input are never mined
// for digits. A partial entry is accepted only as contiguous digits.
const idToken=raw=>{
  if(typeof raw!=='string')return null;
  if(/^[0-9０-９]{0,8}$/.test(raw))return foldDigits(raw);
  if(/^[0-9０-９]{4}[-－][0-9０-９]{4}$/.test(raw))return foldDigits(raw).replace(/[-－]/,'');
  return null;
};
export const eightDigits=s=>{const v=idToken(typeof s==='number'&&Number.isSafeInteger(s)?String(s):s);return v?.length===8?v:'';};
const digit=v=>typeof v==='string'&&/^[0-9０-９]$/.test(v)?foldDigits(v):typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=9?String(v):'';
const hasText = v => typeof v === 'string' && !!v.replace(/[\s\p{Cf}]/gu, '');
export function writtenDigits(sess) {
  const a = Array.isArray(sess.idText) ? sess.idText : [];
  return Array.from({ length: 8 }, (_, k) => digit(a[k]));
}
// 실제 답안지의 수험번호 자리마다 인쇄된 숫자. 없는 숫자는 마킹할 수 없습니다.
export const ID_DIGITS = ['123456789', '0123456789', '012345', '0123456789', '0123456789', '0123456789', '012', '0123456789'];
// 성명과 필적은 자판으로 적거나 손글씨로 쓸 수 있습니다.
const filled = (sess, k) => hasText(sess[k]) || !!sess.idInk?.[k === 'name' ? 'nm' : 'hw']?.length;
// 성명·필적·수험번호·문형 중 하나라도 손댔는지. 안 했으면 인적사항 연습을 안 하는 학생이에요
export function practicedIdentity(sess) {
  return filled(sess, 'name') || filled(sess, 'hw') || writtenDigits(sess).some(Boolean)
    || Object.entries(sess.marks || {}).some(([k, v]) => /^(id[0-7]|form)$/.test(k) && v?.length);
}
export function candidateIssues(sess) {
  const issues = [], text = writtenDigits(sess);
  if (!filled(sess, 'name')) issues.push({ field: 'nm', text: '성명을 기재하세요' });
  const firstEmpty = text.indexOf(''), absent = text.findIndex((d, k) => d && !ID_DIGITS[k].includes(d));
  if (firstEmpty !== -1) issues.push({ field: 'wid' + firstEmpty, text: '수험번호 8자리를 모두 기재하세요' });
  const marks = Array.from({ length: 8 }, (_, k) => {
    const m = sess.marks?.[`id${k}`];
    return Array.isArray(m) && m.length === 1 && Number.isInteger(m[0]) && ID_DIGITS[k].includes(String(m[0])) ? String(m[0]) : '';
  });
  const firstMark = marks.indexOf('');
  if (absent !== -1) issues.push({ field: 'wid' + absent, text: `수험번호 ${absent + 1}번째 자리의 숫자를 확인하세요. 답안지에는 ${ID_DIGITS[absent][0]}~${ID_DIGITS[absent].at(-1)}만 있습니다` });
  else if (firstMark !== -1) issues.push({ field: 'id' + firstMark, text: '수험번호 8자리를 모두 마킹하세요' });
  if (firstEmpty === -1 && firstMark === -1 && text.join('') !== marks.join('')) {
    issues.push({ field: 'wid' + text.findIndex((v, k) => v !== marks[k]), text: '기재한 수험번호와 마킹한 번호가 다릅니다' });
  }
  if (!filled(sess, 'hw')) issues.push({ field: 'hw', text: '필적확인란에 문구를 기재하세요' });
  return issues;
}
// 손상된 개인정보를 문자로 강제 변환하지 않습니다. 정상 기재 숫자·마킹과
// 시험 답안은 유지하고, 손상된 칸만 다시 작성할 수 있도록 비웁니다.
export function inspectCandidate(sess) {
  let damaged = false;
  for (const k of ['name','hw','school']) if (sess[k] != null && typeof sess[k] !== 'string') {
    sess[k] = ''; damaged = true;
  }
  if (sess.idText != null) {
    const a = sess.idText;
    if (!Array.isArray(a) || a.length > 8 || a.some(v => v != null && v !== '' && !digit(v))) damaged = true;
    sess.idText = writtenDigits(sess);
  }
  const ink=sess.idInk,object=v=>v&&typeof v==='object'&&!Array.isArray(v),line=p=>Array.isArray(p)&&p.length>=2&&p.length%2===0&&p.every(Number.isFinite);
  // Recover each proven stroke separately. An unreadable stroke in the
  // handwriting field must not delete a valid name or other handwriting.
  // Preserve unrenderable input locally for explicit recovery/export.
  if(ink!=null){
    const valid={},recovery=object(sess.idInkRecovery)?{...sess.idInkRecovery}:sess.idInkRecovery!=null?{earlier:sess.idInkRecovery}:{};
    if(!object(ink)){recovery.source=ink;damaged=true;}
    else for(const [k,v] of Object.entries(ink)){
      if(!/^(hw|nm)$/.test(k)||!Array.isArray(v)){Object.defineProperty(recovery,'field:'+k,{value:v,enumerable:true,writable:true,configurable:true});damaged=true;continue;}
      const good=v.filter(line),bad=v.filter(x=>!line(x));if(good.length)valid[k]=good;
      if(bad.length){recovery[k]=[...(Array.isArray(recovery[k])?recovery[k]:recovery[k]==null?[]:[recovery[k]]),...bad];damaged=true;}
    }
    if(Object.keys(valid).length)sess.idInk=valid;else delete sess.idInk;
    if(damaged&&Object.keys(recovery).length)sess.idInkRecovery=recovery;
  }
  if (damaged) sess.candidateRecoveryWarning = true;
}
// 제출할 때 '자동 기입'을 고르면 빈 인적사항만 채웁니다. 이미 적거나 칠한 칸은 틀렸더라도 그대로 두고, 제출 전 점검에서 알려 줍니다.
const marked = (sess, k) => { const m = sess.marks?.[k]; return Array.isArray(m) && m.length > 0; };
const markedDigit = (sess, k) => { const m = sess.marks?.[`id${k}`]; return Array.isArray(m) && m.length === 1 ? digit(m[0]) : ''; };
export function identityGaps(sess) {
  const id = Array.from({ length: 8 }, (_, k) => k);
  return [!filled(sess, 'name') && '성명', writtenDigits(sess).some(d => !d) && '수험번호', id.some(k => !marked(sess, `id${k}`)) && '수험번호 마킹',
    hasForm(sess) && !marked(sess, 'form') && '문형', !filled(sess, 'hw') && '필적 확인란'].filter(Boolean).join(', ');
}
export function fillCandidate(sess, { name = '', hand = '', number = '' } = {}, random = Math.random) {
  if (!filled(sess, 'name')) sess.name = String(name).trim().slice(0, 10) || '수험생';
  const text = writtenDigits(sess), given = eightDigits(number);
  // 수험번호를 하나도 적지 않았으면 같은 날 앞 교시에 쓴 번호를 이어서 씁니다.
  const reuse = given.length === 8 && [...given].every((d,k)=>ID_DIGITS[k].includes(d)) && !text.some((d, k) => d || marked(sess, `id${k}`));
  sess.idText = text.map((d, k) => d || markedDigit(sess, k) || (reuse ? given[k] : ID_DIGITS[k][Math.floor(random() * ID_DIGITS[k].length)]));
  sess.marks ||= {};
  sess.idText.forEach((d, k) => { if (!marked(sess, `id${k}`) && ID_DIGITS[k].includes(d)) sess.marks[`id${k}`] = [+d]; });
  if (!filled(sess, 'hw')) sess.hw = hand;
  if (hasForm(sess) && !marked(sess, 'form')) sess.marks.form = [+sess.idText[7] % 2 ? 1 : 2];
  return sess.idText.join('');
}
export const hasForm = sess => ['kor', 'math', 'eng', 'hist'].includes(sess.key);
// 작성란과 마킹란은 독립적입니다. 붙여넣기는 기재 숫자만 채웁니다.
export function bindWrittenId(el, sess, save, notify = () => {}) {
  const inputs = [...el.querySelectorAll('[data-id-text]')];
  if (inputs.length !== 8) return;
  const write = (k, raw) => {
    const digits=idToken(raw),a=writtenDigits(sess);
    const reject=()=>{inputs[k].value=a[k];notify('수험번호는 8자리입니다. 숫자만 입력하거나 4-4 형식의 전체 번호를 붙여 넣어 주세요.');};
    // Eight complete digits can be pasted into any field; only a valid exact
    // token can replace other columns. All other mixed/oversized inputs leave
    // the displayed and saved number untouched.
    if(digits===null)return reject();
    const start=digits.length===8?0:k;
    if(digits.length>8-start)return reject();
    if(!digits)a[k]='';else [...digits].forEach((d,i)=>{a[start+i]=d;});
    sess.idText=a;inputs.forEach((input,i)=>{input.value=a[i];});
    if(digits&&start+digits.length<8)inputs[start+digits.length].focus();
    save();
  };
  inputs.forEach((input,k)=>{
    let composing=false,completed=null;
    input.onfocus=()=>{completed=null;input.select();};
    input.addEventListener('compositionstart',()=>{composing=true;completed=null;});
    input.addEventListener('compositionend',()=>{composing=false;write(k,input.value);completed=input.value;});
    input.oninput=e=>{
      if(composing||e.isComposing)return;
      const duplicate=completed!==null&&input.value===completed;completed=null;
      if(!duplicate)write(k,input.value);
    };
    input.onpaste=e=>{e.preventDefault();if(composing)return;const text=e.clipboardData?.getData('text');if(text)write(k,text.trim()||text);};
    input.onkeydown=e=>{if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||composing)return;if(e.key==='Backspace'&&!input.value&&k>0){e.preventDefault();inputs[k-1].focus();}};
  });
}
