// 엑셀에서 바로 열리는 CSV 만들기·받기. BOM을 붙여야 한글이 안 깨지고,
// =,+,-,@로 시작하는 칸은 엑셀이 수식으로 읽지 않게 앞에 '를 붙여요.
// 숫자 자료는 숫자로 남기고, 문자열의 앞쪽 공백·제어문자·전각 수식 기호도 확인합니다.
// CSV를 다른 프로그램에서 다시 저장할 때의 수식 해석까지 모든 프로그램에서 보장할 수는 없습니다.
export const csvCell = v => {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  let t = String(v ?? '');
  const unsafe = /^[\t\r\n]|^[\s\u200B]*[=+\-@＝＋－＠]/u.test(t);
  if (unsafe) t = "'" + t;
  return unsafe || /[",;\t\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
export const csvText = rows => '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
export const safeName = s => String(s).replace(/[\\/:*?"<>|\s]+/g, '_');

// 파일을 내려받아요. 막힌 화면(일부 앱 안 브라우저)이면 false
export function saveCsv(rows, name) {
  try {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csvText(rows)], { type: 'text/csv;charset=utf-8' }));
    a.download = safeName(name); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return true;
  } catch { return false; }
}
