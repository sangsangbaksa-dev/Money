import { createRequire } from 'node:module';
import { packetExample } from './academy-review-pdf.mjs';

const browser = await createRequire(import.meta.url)('playwright').chromium.launch();
try {
  await packetExample(browser, true);
  console.log('예시 반 3주차 개인별 12문제, 여백 비교, 6쪽 A4 인쇄와 재편집 검증 통과');
} finally { await browser.close(); }
