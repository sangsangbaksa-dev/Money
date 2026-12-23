// 인적사항은 응시 중 임시 답안에만 둡니다. 성명·수험번호를 점수 기록이나 AI에 보내지 않습니다.
export const eightDigits = s => String(s ?? '').normalize('NFKC').replace(/[^0-9]/g, '').slice(0, 8);
export function writtenDigits(sess) {
  const a = Array.isArray(sess.idText) ? sess.idText : [];
  return Array.from({ length: 8 }, (_, k) => /^[0-9]$/.test(String(a[k] ?? '')) ? String(a[k]) : '');
}
export function candidateIssues(sess) {
  const issues = [], text = writtenDigits(sess);
  if (!String(sess.name ?? '').trim()) issues.push({ field: 'nm', text: '성명을 기재하세요' });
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
  if (!String(sess.hw ?? '').trim()) issues.push({ field: 'hw', text: '필적확인란에 문구를 기재하세요' });
  return issues;
}
export const hasForm = sess => ['kor', 'math', 'eng', 'hist'].includes(sess.key);
// 작성란과 마킹란은 독립적입니다. 붙여넣기는 기재 숫자만 채웁니다.
export function bindWrittenId(el, sess, save) {
  const inputs = [...el.querySelectorAll('[data-id-text]')];
  if (inputs.length !== 8) return;
  const write = (k, raw) => {
    const digits = eightDigits(raw), a = writtenDigits(sess);
    if (!digits) a[k] = '';
    else [...digits].forEach((d, i) => { if (k + i < 8) a[k + i] = d; });
    sess.idText = a;
    inputs.forEach((input, i) => { input.value = a[i]; });
    if (digits && k + digits.length < 8) inputs[k + digits.length].focus();
    save();
  };
  inputs.forEach((input, k) => {
    input.onfocus = () => input.select();
    input.oninput = () => write(k, input.value);
    input.onpaste = e => { e.preventDefault(); write(k, e.clipboardData?.getData('text') || ''); };
    input.onkeydown = e => { if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return; if (e.key === 'Backspace' && !input.value && k > 0) { e.preventDefault(); inputs[k - 1].focus(); } };
  });
}
