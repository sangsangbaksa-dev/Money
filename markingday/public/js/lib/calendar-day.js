// 실제 그레고리력 날짜만 허용합니다. 날짜 모양이 맞아도 평년 2월 29일 등은 존재하지 않습니다.
export function validDay(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y,m,d] = s.split('-').map(Number);
  if (y < 1 || m < 1 || m > 12 || d < 1) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return d <= [31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31][m - 1];
}
