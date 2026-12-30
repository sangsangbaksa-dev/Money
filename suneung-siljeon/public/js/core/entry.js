import { SYSTEMS, validClock } from '../domain/data.js';

// 소개에서 고른 연습만 같은 탭에서 이어 줍니다. 임의의 URL이나 시험 시작 동작은 받지 않습니다.
const destinations = new Set(['setup', 'academy', 'ai', 'course', 'tools', 'plus', 'print', 'records', 'notes', 'workbook',
  'omrscan', 'cards', 'study', 'goals', 'exams', 'report']);
const groups = { day: '1~4교시', day5: '1~5교시', fourth: '4교시 연속' };
let next = '';

// 인쇄 페이지의 학년도는 한 과목에만 적용합니다. 단체 시간표와 일반 과목 링크는 기존 설정을 유지합니다.
function readPractice() {
  const p = new URLSearchParams(location.search), pick = p.get('practice'), many = Object.hasOwn(groups, pick);
  if (!many && !Object.hasOwn(SYSTEMS.y28.SUBJECTS, pick)) return null;
  const omr = p.get('omr'), start = p.get('start');
  const paper = !many && (omr === 'paper28' || omr === 'paper27');
  const sys = paper && omr === 'paper27' ? 'y27' : 'y28';
  return { pick, sys, many, paper, start: many && (start === 'now' || validClock(start)) ? start : null };
}

export function practiceLabel() {
  const p = readPractice();
  if (!p) return '';
  const name = p.many ? groups[p.pick] : SYSTEMS[p.sys].SUBJECTS[p.pick].name;
  return `${p.sys === 'y27' ? '2027' : '2028'} ${name}${p.paper ? ' 종이' : ''} 연습`;
}

// 로그인 전에 먼저 열린 설정이 주소를 소비했다면 원래 고른 값만 한 번 복원합니다.
const initial = typeof location !== 'undefined' && location.hash === '#setup' && readPractice();
export function restorePractice() {
  if (!initial || location.hash !== '#setup') return;
  const url = new URL(location.href);
  url.searchParams.set('practice', initial.pick);
  if (initial.start) url.searchParams.set('start', initial.start);
  if (initial.paper) url.searchParams.set('omr', initial.sys === 'y27' ? 'paper27' : 'paper28');
  history.replaceState(history.state, '', url);
}
export function takePractice() {
  const p = readPractice();
  if (!p) return null;
  const url = new URL(location.href);
  for (const key of ['start', 'omr', 'practice']) url.searchParams.delete(key);
  history.replaceState(history.state, '', url);
  return p;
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
