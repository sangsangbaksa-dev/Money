import { go } from '../core/router.js';
import { S } from '../core/state.js';
import { closeDlg, toast } from '../core/ui.js';
import { $, fmt } from '../core/util.js';
import { setLevel, stopNoise } from '../lib/noise.js';
import { exam } from './session.js';

// ───────── 시험장 시계 · 화면 꺼짐 방지 · 화면 이탈 · 돌발 상황 ─────────
export function anaClock() {
  const r2 = n => Math.round(n * 100) / 100;
  const ticks = [...Array(60)].map((_, i) => { const a = i * 6 * Math.PI / 180, r1 = i % 5 ? 44 : 40;
    return `<line x1="${r2(50 + r1 * Math.sin(a))}" y1="${r2(50 - r1 * Math.cos(a))}" x2="${r2(50 + 47 * Math.sin(a))}" y2="${r2(50 - 47 * Math.cos(a))}" stroke-width="${i % 5 ? .6 : 1.6}"/>`; }).join('');
  const nums = [...Array(12)].map((_, i) => { const a = (i + 1) * 30 * Math.PI / 180; return `<text x="${r2(50 + 33 * Math.sin(a))}" y="${r2(50 - 33 * Math.cos(a) + 3.5)}">${i + 1}</text>`; }).join('');
  return `<svg class="ana" viewBox="0 0 100 100" role="img" aria-label="시험장 시계"><circle cx="50" cy="50" r="48"/>${ticks}${nums}
    <line id="hh" x1="50" y1="50" x2="50" y2="27" stroke-width="3.2"/><line id="mh" x1="50" y1="50" x2="50" y2="14" stroke-width="2"/><line id="sh" class="sec" x1="50" y1="56" x2="50" y2="10" stroke-width=".8"/><circle cx="50" cy="50" r="2" class="pin"/></svg>`;
}
export function setHands(sec) {
  const set = (id, deg) => { const e = document.getElementById(id); if (e) e.setAttribute('transform', `rotate(${Math.round(deg * 10) / 10} 50 50)`); };
  set('hh', (sec / 120) % 360); set('mh', (sec / 10) % 360); set('sh', (Math.floor(sec) % 60) * 6);
}
// 답을 고른 문항 수 (옮겨 적기 전에는 시험지 띠 기준)
export const answered = sess => { const s = new Set(Object.entries(sess.marks).filter(([k, v]) => /^\d+(_\d)?$/.test(k) && v.length).map(([k]) => k.split('_')[0])); Object.entries(sess.strip || {}).forEach(([k, v]) => v !== '' && v != null && s.add(String(k))); return s.size; };
export const examSess = () => { const s = S.run && S.tick && document.body.dataset.view === 'exam' && S.run.queue[S.run.i]; return s && !s.brk && s.away ? s : null; };
export function awayBack(s, quiet) {
  if (!s?.awayAt) return;
  const sec = Math.max(1, Math.round((Date.now() - s.awayAt) / 1000)); s.awayAt = null; s.away.n++; s.away.sec += sec;
  if (!quiet) toast(`시험 중에 화면을 ${fmt(sec)} 벗어났습니다 · 실제 시험장에서는 휴대폰을 볼 수 없습니다`);
}
document.addEventListener('visibilitychange', () => {
  const s = examSess();
  if (document.visibilityState === 'hidden') { if (s && Date.now() >= s.t0 && !s.awayAt) s.awayAt = Date.now(); return; }
  awayBack(s);
});
document.addEventListener('keydown', e => {
  if (document.body.dataset.view !== 'exam' || e.target.matches?.('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.dlg')) return;
  if (/^[lLㅣ]$/.test(e.key) && !e.repeat) { e.preventDefault(); $('#lap')?.click(); }
  else if (e.key === '?' && !e.repeat) { e.preventDefault(); showKeys(); }
});
export const EXAM_KEYS = [['1 ~ 5', '지금 문항에 마킹하고 다음 문항으로'], ['↓ · Enter', '다음 문항'], ['↑', '이전 문항'], ['Backspace · Delete · 0', '지금 문항의 마킹 지우기'], ['N', '다음 빈 문항으로 이동'], ['C', '헷갈림 체크 ☆ 켜고 끄기'], ['L', '랩 기록 (구간 시간)'], ['?', '이 단축키 표 열기']];
export function showKeys() {
  if (document.querySelector('.dlg')) return;
  const d = document.createElement('div'); d.className = 'dlg';
  d.innerHTML = `<div class="dlgbox keysheet" role="dialog" aria-modal="true" aria-labelledby="keysh"><h3 id="keysh">시험 중 단축키</h3><dl class="keys">${EXAM_KEYS.map(([k, t]) => `<dt><kbd>${k}</kbd></dt><dd>${t}</dd>`).join('')}</dl><small class="muted">입력 칸에 글을 쓰는 중에는 단축키가 동작하지 않습니다</small><div class="dlgact"><button class="btn pri" data-a="1">닫기</button></div></div>`;
  d.onclick = e => { if (e.target.closest('[data-a]') || e.target === d) d.remove(); };
  d.onkeydown = e => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); d.remove(); } };
  document.body.append(d); $('[data-a="1"]', d).focus();
}
export const EVENTS = [
  { msg: '감독관이 본인 확인을 하고 있습니다. 그대로 계속 푸세요', snd: ['steps'] },
  { msg: '옆자리에서 기침 소리가 이어집니다', snd: ['cough'] },
  { msg: '뒷자리에서 의자 끄는 소리가 납니다', snd: ['chair'] },
  { msg: '앞자리에서 시험지를 크게 넘기는 소리가 납니다', snd: ['paper'] },
  { msg: '감독관이 교실 앞을 가로질러 지나갑니다', snd: ['steps'] },
];
let eventT = 0;
export function suddenEvent(sess, loud) {
  const ev = EVENTS[Math.floor(Math.random() * EVENTS.length)];
  sess.events++;
  const b = $('#banner');
  if (b) { b.textContent = ev.msg; b.hidden = false; b.classList.add('event'); clearTimeout(eventT); eventT = setTimeout(() => { b.hidden = true; b.classList.remove('event'); }, 5000); }
  if (!loud || !S.run?.noise) return;
  const lv = S.run.noise; // 잠깐 크게 냈다가 4초 뒤 원래 세기로
  ev.snd.forEach(n => setLevel(n, Math.min(1, (+lv[n] || 0) * 2 + .35)));
  setTimeout(() => { if (S.run?.noise === lv && !S.run.muted && S.run.queue[S.run.i] === sess && document.body.dataset.view === 'exam') ev.snd.forEach(n => setLevel(n, +lv[n] || 0)); }, 4000);
}
// 새로고침·앱 꺼짐에 대비해 보던 시험을 이 기기에 남겨 둬요. 키가 Run으로 끝나 계정 동기화에서는 빠져요.
// 남은 교시가 없으면(다 봤거나 그만뒀으면) 지워요. 되살리기는 main.js의 resumeRun.
let lastSave = 0;
export function saveRun(force) {
  const now = Date.now(); if (!force && now - lastSave < 2000) return; lastSave = now;
  const r = S.run, live = !!r && r.queue.slice(r.i).some(x => !x.brk);
  try { localStorage.setItem('md.examRun', JSON.stringify(live ? { at: now, run: { ...r, speaking: false } } : null)); } catch {}
}
export function finishSession() {
  clearInterval(S.tick); S.tick = null; stopNoise(); closeDlg();
  if (!S.run) return;
  const sess = S.run.queue[S.run.i]; if (!sess || sess.brk || S.run.done.includes(sess)) return;
  awayBack(sess, true);
  sess.used = Math.min(sess.spec.min * 60, Math.max(0, (Date.now() - sess.t0) / 1000));
  if (sess.tr) sess.transfer = sess.tx ? Math.round(Math.max(0, Date.now() - sess.tx) / 1000) : null;
  S.run.done.push(sess); S.run.i++; saveRun(true);
  if (S.run.queue.slice(S.run.i).some(x => !x.brk)) exam(); else go('score');
}
