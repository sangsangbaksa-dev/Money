import { workbookData } from '../domain/workbook.js';
import { icon } from '../core/ui.js';
import { esc, today } from '../core/util.js';
import { recentReturns } from '../lib/workbook-return.js';

// 홈과 오답노트에서 올린 문항으로 바로 돌아갑니다. 기존 모의고사 개수와는 구분합니다.
export function workbookEntry(from='home') {
  const {items,wrong,due,invalid}=workbookData();
  const lead=from==='notes' && wrong.length ? '다시 풀 문제 ' + wrong.length + '개' : '내 문제집';
  const { checks, firstRight, retry } = recentReturns(items,today());
  const text=invalid?'기록 확인하기':retry.length ? `다른 날에도 틀린 ${retry.length}문제를 다시 풀어 보세요.` :
    wrong.length ? '틀린 문제를 맞힐 때까지 다시 풀어요' :
    checks.length && !due.length ? `최근 7일 오답 복습 · 한 번에 맞힌 문제 ${firstRight}/${checks.length}` :
    due.length ? '오늘 풀 문제 ' + due.length + '개' : items.length ? '저장한 문제 '+items.length+'개' :
      '문제지 PDF를 올려 틀린 문제만 다시 풀어 보세요.';
  return `<button class="wb-entry" type="button" data-go="workbook">
    ${icon('notes')}<span><strong>${lead}</strong><small>${esc(text)}</small></span>
    <b>${items.length||invalid?'열기':'PDF 올리기'}</b></button>`;
}
