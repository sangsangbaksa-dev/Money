import {recordCountEvidence} from './exam-record.js';
// 시험 결과 카드: 1080x1350 PNG를 그려서 공유하거나 저장해요 (의존성 없음)
// shareCard({ subject, title, choice, score, max, right, total, used, date })
// 돌려주는 값: 'shared' | 'saved' | 'cancel' | 'fail'
const W = 1080, H = 1350;
const C = { bg: '#f4f1ea', ink: '#1a1a1a', ink2: '#5c5a55', line: '#d9d3c7', acc: '#d93a2b' };
const FONT = '"Pretendard Variable", "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
const pad = n => String(n).padStart(2, '0');
const mmss = s => { s = Math.max(0, Math.round(+s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}시간 ${m}분` : `${m}분 ${pad(s % 60)}초`; };
const ymd = d => { let t = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00`) : new Date(d || Date.now()); if (Number.isNaN(+t)) t = new Date(); return `${t.getFullYear()}. ${t.getMonth() + 1}. ${t.getDate()}.`; };
const txt = v => (v == null ? '' : String(v)).replace(/\s+/g, ' ').trim();
const numOr = (v, dash = '-') => { const n = typeof v === 'string' && v.trim() === '' ? NaN : +v; return v == null || !Number.isFinite(n) ? dash : String(Math.round(n * 100) / 100); };

// 글자 크기를 min까지 줄여 보고, 그래도 넘치면 끝을 …로 잘라요
function fit(x, text, max, size, weight, min = 28) {
  let s = size;
  for (;;) { x.font = `${weight} ${s}px ${FONT}`; if (x.measureText(text).width <= max || s - 4 < min) break; s -= 4; }
  if (x.measureText(text).width <= max) return text;
  const ch = [...text];
  while (ch.length && x.measureText(ch.join('') + '…').width > max) ch.pop();
  return ch.join('').trimEnd() + '…';
}

function draw(cv, d) {
  const x = cv.getContext('2d'); if (!x) throw new Error('canvas 2d');
  const L = 96, R = W - 96;
  x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
  x.textBaseline = 'alphabetic'; x.textAlign = 'left';

  // 머리: 앱 이름 + 날짜
  x.fillStyle = C.acc; x.fillRect(L, 120, 16, 56);
  x.fillStyle = C.ink; x.font = `800 52px ${FONT}`; x.fillText('수능실전', L + 36, 170);
  x.fillStyle = C.ink2; x.font = `500 34px ${FONT}`; x.textAlign = 'right'; x.fillText(ymd(d.date), R, 166);
  x.textAlign = 'left';
  x.fillStyle = C.ink; x.fillRect(L, 228, R - L, 4);

  // 과목 · 교시
  const subject = txt(d.subject), title = txt(d.title);
  const sub = [subject, txt(d.choice)].filter(Boolean).join(' · ') || '실전 연습';
  x.fillStyle = C.ink; x.fillText(fit(x, sub, R - L, 64, 800, 40), L, 340);
  if (title && title !== subject) { x.fillStyle = C.ink2; x.fillText(fit(x, title, R - L, 38, 500, 28), L, 400); }

  // 점수
  const sc = numOr(d.score), mx = numOr(d.max), tail = +mx > 0 ? `/ ${mx}점` : '점';
  x.font = `600 64px ${FONT}`; const tw = x.measureText(tail).width;
  x.fillStyle = C.ink; const scT = fit(x, sc, R - L - tw - 24, 260, 800, 120); x.fillText(scT, L - 8, 720);
  const sw = x.measureText(scT).width;
  x.fillStyle = C.ink2; x.font = `600 64px ${FONT}`; x.fillText(tail, L + sw + 16, 720);
  x.fillStyle = C.acc; x.fillRect(L, 760, 120, 10);

  // 정보 줄
  const count=recordCountEvidence(d);
  const rows = [['맞힌 문항', count.right===null?'확인 필요':`${count.right} / ${count.total}문항`], ['걸린 시간', +d.used > 0 && Number.isFinite(+d.used) ? mmss(d.used) : null]].filter(r => r[1]);
  let y = 880;
  for (const [k, v] of rows) {
    x.fillStyle = C.line; x.fillRect(L, y - 66, R - L, 2);
    x.fillStyle = C.ink2; x.font = `500 38px ${FONT}`; x.textAlign = 'left'; x.fillText(k, L, y);
    x.fillStyle = C.ink; x.font = `700 46px ${FONT}`; x.textAlign = 'right'; x.fillText(v, R, y);
    y += 120;
  }
  x.textAlign = 'left';
  if (rows.length) { x.fillStyle = C.line; x.fillRect(L, y - 66, R - L, 2); }

  // 꼬리
  x.fillStyle = C.ink; x.fillRect(L, H - 190, R - L, 4);
  x.fillStyle = C.ink2; x.font = `500 36px ${FONT}`; x.fillText('수능실전으로 실전 연습했습니다', L, H - 112);
}

function download(blob, name) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}

// 웹폰트(Pretendard 동적 서브셋)는 캔버스가 쓰기 전에 필요한 글자만큼 불러 둬요. 최대 1.5초만 기다려요
async function loadFonts(d) {
  const f = document.fonts; if (!f?.load) return;
  const sample = ['수능실전으로 실전 연습했습니다 맞힌 문항 걸린 시간 분초점 0123456789/·…', d.subject, d.choice, d.title].map(txt).join(' ');
  const jobs = [500, 600, 700, 800].map(w => f.load(`${w} 40px "Pretendard Variable"`, sample).catch(() => {}));
  await Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 1500))]);
}

export async function shareCard(data) {
  data = data && typeof data === 'object' ? data : {};
  try { await loadFonts(data); } catch { /* 글꼴 없이도 그려요 */ }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  try { draw(cv, data); } catch (e) { console.warn('sharecard', e); return 'fail'; }
  const blob = await new Promise(res => { try { cv.toBlob(res, 'image/png'); } catch { res(null); } });
  if (!blob) return 'fail';
  const name = `suneungsiljeon-result-${String(data.date || '').replace(/[^\d-]/g, '').slice(0, 10) || Date.now()}.png`;
  let file = null;
  try { file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null; } catch { /* 옛 브라우저 */ }
  let can = false;
  try { can = !!(file && navigator.share && navigator.canShare?.({ files: [file] })); } catch { /* 저장으로 넘어가요 */ }
  if (can) {
    try { await navigator.share({ files: [file], title: '수능실전 시험 결과' }); return 'shared'; }
    catch (e) { if (e?.name === 'AbortError') return 'cancel'; /* NotAllowedError 등은 저장으로 넘어가요 */ }
  }
  try { download(blob, name); return 'saved'; } catch { return 'fail'; }
}
