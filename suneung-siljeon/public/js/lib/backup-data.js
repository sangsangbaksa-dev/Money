import { validBook } from './workbook.js';
import { validDay } from './calendar-day.js';
import {recordScoreEvidence} from './exam-record.js';
// 백업 파일은 브라우저에서 읽지만 파일의 형식까지 믿지는 않습니다.
// 중첩 깊이와 전체 항목을 제한해 잘못 만들어진 JSON이 화면·동기화 계산을 멈추지 않게 합니다.
const numeric = v => ['string','number'].includes(typeof v) && v !== '' && Number.isFinite(+v);
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const LIST = new Set(['md.records', 'md.study', 'md.exams', 'md.photoNotes', 'md.customExams', 'md.blank', 'md.st.pomo']);
const MAP = new Set(['md.notes', 'md.goals', 'md.todos', 'md.cfg', 'md.cuts']);
export function safeBackupTree(value, maxNodes = 1_000_000) {
  let n = 0;
  const walk = (v, d) => {
    if (++n > maxNodes || d > 64) return false;
    if (!v || typeof v !== 'object') return true;
    for (const x of Array.isArray(v) ? v : Object.values(v)) if (!walk(x, d + 1)) return false;
    return true;
  };
  return walk(value, 0);
}
export function validBackupEntry(key, value) {
  if (!safeBackupTree(value)) return false;
  if (key === 'md.workbook') return validBook(value);
  if (key === 'md.bookRepeat') return typeof value === 'boolean';
  if (LIST.has(key) && !Array.isArray(value)) return false;
  if (MAP.has(key) && !object(value)) return false;
  // 옛 백업에서 카드 목록을 배열로 내보낸 경우도 보존합니다.
  if (key === 'md.cards' && !object(value) && !Array.isArray(value)) return false;
  // 덮어쓰는 전체 백업에서 시험 목록 자체가 깨졌으면 일부를 몰래 지우지 않아요.
  if (key === 'md.records' && value.some(r => !object(r) || !(typeof r.id === 'string' && r.id || typeof r.id === 'number' && Number.isFinite(r.id)) ||
    (r.date != null && r.date !== '' && !validDay(r.date)) || recordScoreEvidence(r).status==='invalid')) return false;
  if (key === 'md.study' && value.some(r => !object(r) || !validDay(r.date) || !numeric(r.sec) || +r.sec <= 0)) return false;
  if (key === 'md.exams' && value.some(r => !object(r) || !validDay(r.date) || typeof r.name !== 'string' || !r.name.trim())) return false;
  if (key === 'md.goals' && object(value.dday) && value.dday.date != null && value.dday.date !== '' && !validDay(value.dday.date)) return false;
  return true;
}
