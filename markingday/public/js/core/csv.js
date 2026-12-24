// 엑셀에서 바로 열리는 CSV 만들기·받기. BOM을 붙여야 한글이 안 깨지고,
// =,+,-,@로 시작하는 칸은 엑셀이 수식으로 읽지 않게 앞에 '를 붙여요.
export const csvCell = v => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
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
