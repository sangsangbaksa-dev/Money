import { SUBJECTS28, validClock } from '../domain/data.js';

// 소개에서 고른 연습만 같은 탭에서 이어 줍니다. 임의의 URL이나 시험 시작 동작은 받지 않습니다.
const destinations = new Set(['setup', 'drill', 'academy', 'ai', 'room', 'challenge', 'course', 'tools', 'plus', 'print', 'records', 'notes']);
const groups = { day: '1~4교시', day5: '1~5교시', fourth: '4교시 연속' };
let next = '';

export function practiceLabel() {
  const key = new URLSearchParams(location.search).get('practice');
  if (Object.hasOwn(SUBJECTS28, key)) return SUBJECTS28[key].name;
  return Object.hasOwn(groups, key) ? groups[key] : '';
}

// 저장된 세션을 확인하는 사이에 설정 화면이 주소를 이미 소비할 수 있습니다.
// 확인이 실패한 경우 최초 링크의 공개 과목과 답안지 종류만 한 번 복원합니다.
const initial = (() => {
  if (location.hash !== '#setup' || !practiceLabel()) return null;
  const p = new URLSearchParams(location.search);
  const subject = p.get('practice'), start = p.get('start');
  return { subject, transfer: p.get('omr') === 'transfer', start: Object.hasOwn(groups, subject) && validClock(start) ? start : null };
})();
export function restorePractice() {
  if (!initial || location.hash !== '#setup') return;
  const url = new URL(location.href);
  url.searchParams.set('practice', initial.subject);
  if (initial.transfer) url.searchParams.set('omr', 'transfer');
  if (initial.start) url.searchParams.set('start', initial.start);
  history.replaceState(history.state, '', url);
}

export function rememberAccess(view) {
  if (view === 'account' && next) return;
  next = destinations.has(view) ? view : (practiceLabel() ? 'setup' : 'home');
}
export const accessView = () => next;

export function takeAccess(kind) {
  const target = next;
  next = '';
  if (kind === 'academy') return 'academy';
  if (kind === 'student' && target === 'academy') return 'home';
  return target || 'home';
}
