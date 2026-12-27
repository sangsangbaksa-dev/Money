// 시험 한 번의 결과를 학부모에게 보낼 문자 (화면 없음, 순수 함수)
// 학원에서 시험마다 보내는 "오늘 시험 결과" 문자: 점수, 반 평균, 틀린 문항. 엑셀로 받아 쓰던 문자 서비스에 올려요.
import { missOf, noKeyOf, PENDING_KEY, r1, smsBytes, smsKind, tidyTel, wrongOf } from './academy.js';

// x: 시험, s: 학생, r: 결과, S: classStats 결과, opt: { org, teacher }
export function examSmsText(x, s, r, S, opt = {}) {
  // 정답을 넣지 않은 문항(서술형 등)은 채점에서 모두 오답으로 남아요. 학부모께는 정답 있는 문항만 알려요(반 공지와 같게)
  const all = wrongOf(r), w = missOf(x, r), head = opt.org ? `[${opt.org}] ` : '';
  const L = [`${head}${s.name} 학생 ${x.title} 결과입니다.`];
  const missing = noKeyOf(x).length;
  if (missing && missing === +x.n) return L[0] + '\n' + PENDING_KEY;
  if (missing) L.push(`정답 미입력 ${missing}문항은 0점으로 계산했습니다.`);
  L.push(`점수 ${r1(+r.score || 0)}점 / ${r1(+r.max || 0)}점` + (S.got.length >= 3 ? ` (반 평균 ${S.avg}점)` : ''));
  L.push(w.length ? `틀린 문항: ${w.slice(0, 12).join(', ')}번${w.length > 12 ? ` 외 ${w.length - 12}개` : ''}` : all.length ? '정답이 입력된 문항은 모두 맞혔습니다.' : '모두 맞혔습니다.');
  if (opt.teacher) L.push(`- ${opt.teacher} 드림`);
  return L.join('\n');
}

// 문자 파일 줄: 채점한 학생만, 연락처가 없으면 빈칸으로 두고 끝에 표시해요
export function examSmsRows(x, st, byR, S, opt = {}) {
  const rows = (st || []).filter(s => byR[s.id]).map(s => {
    const t = examSmsText(x, s, byR[s.id], S, opt), b = smsBytes(t), tel = tidyTel(s.parent_contact || '');
    return [s.name, tel, t, `${b}byte ${smsKind(b)}${tel ? '' : ' · 연락처 없음'}`];
  });
  return [['이름', '학부모 연락처', '문자 내용', '문자 길이'], ...rows];
}
