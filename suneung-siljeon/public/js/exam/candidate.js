// 인적사항은 응시 중 임시 답안에만 둡니다. 성명·수험번호를 점수 기록이나 AI에 보내지 않습니다.
const digitsOnly = s => String(s ?? '').normalize('NFKC').replace(/[^0-9]/g, '');
export const eightDigits = s => digitsOnly(s).slice(0, 8);
const digit = v => typeof v === 'string' && /^[0-9]$/.test(v) || typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 9 ? String(v) : '';
const hasText = v => typeof v === 'string' && !!v.replace(/[\s\p{Cf}]/gu, '');
export function writtenDigits(sess) {
  const a = Array.isArray(sess.idText) ? sess.idText : [];
  return Array.from({ length: 8 }, (_, k) => digit(a[k]));
}
// The 2027 elective printed in setup determines which answer key is used.
export function candidateChoiceIssue(sess) {
  const choices=sess.spec?.choices;
  if(!Array.isArray(choices)||!choices.length)return null;
  const expected=choices.indexOf(sess.choice)+1, marks=sess.marks?.choice;
  if(expected<1)return {field:'choice',text:'시험 설정에서 선택한 과목을 확인할 수 없습니다'};
  if(!Array.isArray(marks)||marks.length!==1||!Number.isInteger(marks[0])||marks[0]<1||marks[0]>choices.length)
    return {field:'choice',text:'선택과목을 한 개 정확히 마킹하세요'};
  if(marks[0]!==expected)return {field:'choice',text:`설정한 선택과목(${sess.choice})과 마킹한 과목(${choices[marks[0]-1]})이 다릅니다`};
  return null;
}
export function candidateIssues(sess) {
  const issues = [], text = writtenDigits(sess);
  if (!hasText(sess.name)) issues.push({ field: 'nm', text: '성명을 기재하세요' });
  const firstEmpty = text.indexOf('');
  if (firstEmpty !== -1) issues.push({ field: 'wid' + firstEmpty, text: '수험번호 8자리를 모두 기재하세요' });
  const marks = Array.from({ length: 8 }, (_, k) => {
    const m = sess.marks?.[`id${k}`];
    return Array.isArray(m) && m.length === 1 && Number.isInteger(m[0]) && m[0] >= 0 && m[0] <= 9 ? String(m[0]) : '';
  });
  const firstMark = marks.indexOf('');
  if (firstMark !== -1) issues.push({ field: 'id' + firstMark, text: '수험번호 8자리를 모두 마킹하세요' });
  if (firstEmpty === -1 && firstMark === -1 && text.join('') !== marks.join('')) {
    issues.push({ field: 'wid' + text.findIndex((v, k) => v !== marks[k]), text: '기재한 수험번호와 마킹한 번호가 다릅니다' });
  }
  if (!hasText(sess.hw)) issues.push({ field: 'hw', text: '필적확인란에 문구를 기재하세요' });
  const choice=candidateChoiceIssue(sess);if(choice)issues.push(choice);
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
  if (damaged) sess.candidateRecoveryWarning = true;
}
export const hasForm = sess => ['kor', 'math', 'eng', 'hist'].includes(sess.key);
// 작성란과 마킹란은 독립적입니다. 붙여넣기는 기재 숫자만 채웁니다.
export function bindWrittenId(el, sess, save, notify = () => {}) {
  const inputs = [...el.querySelectorAll('[data-id-text]')];
  if (inputs.length !== 8) return;
  const write = (k, raw) => {
    const digits = digitsOnly(raw), a = writtenDigits(sess);
    // 8자리 번호를 어느 칸에 붙여넣어도 첫 칸부터 채웁니다.
    // 학년도 등 다른 숫자가 섞여 있거나 남은 칸을 넘치면 잘못된 번호로 잘라 넣지 않습니다.
    const start = digits.length === 8 ? 0 : k;
    if (digits.length > 8 - start) {
      inputs[k].value = a[k]; notify('수험번호는 8자리입니다. 번호만 붙여 넣어 주세요.'); return;
    }
    if (!digits) {
      if (raw) { inputs[k].value = a[k]; return; }
      a[k] = '';
    } else [...digits].forEach((d, i) => { a[start + i] = d; });
    sess.idText = a;
    inputs.forEach((input, i) => { input.value = a[i]; });
    if (digits && start + digits.length < 8) inputs[start + digits.length].focus();
    save();
  };
  inputs.forEach((input, k) => {
    input.onfocus = () => input.select();
    input.oninput = () => write(k, input.value);
    input.onpaste = e => { e.preventDefault(); const text = e.clipboardData?.getData('text'); if (text) write(k, text); };
    input.onkeydown = e => { if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return; if (e.key === 'Backspace' && !input.value && k > 0) { e.preventDefault(); inputs[k - 1].focus(); } };
  });
}
