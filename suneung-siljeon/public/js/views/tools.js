// 도구 모음: 기능 모듈(views/feat/*.js)이 addTool로 올린 도구를 묶음별로 보여 줘요
import { store } from '../core/store.js';
import { I, icon, pageTitle } from '../core/ui.js';
import { $$, app, esc } from '../core/util.js';

const GROUPS = [['study', '공부 관리'], ['exam', '실전·성적'], ['ai', '실전쌤 AI'], ['life', '마음·생활']];
const TOOLS = [];
const secondary = new Set(['lf-mood','lf-sleep','lf-breath','lf-diary','lf-share','st-reflect','st-streak','ai-mental','course','st-words']);
export const toolCount = () => TOOLS.length;
export const addTool = t => { if (t && t.view && !secondary.has(t.view) && !TOOLS.some(x => x.id === t.id)) TOOLS.push(t); };

// 최근 연 도구 4개를 맨 위에 보여 줘요 (store 'toolsRecent' = [id, ...])
const recent = () => { const l = store.get('toolsRecent', []); return (Array.isArray(l) ? l : []).map(id => TOOLS.find(t => t.id === id)).filter(Boolean).slice(0, 4); };
const card = t => `<button class="qa" data-q="${esc((t.title + ' ' + (t.sub || '') + ' ' + ((GROUPS.find(([g]) => g === t.group) || [])[1] || '')).toLowerCase())}" data-go="${esc(t.view)}" data-tool="${esc(t.id)}">${icon(t.icon in I ? t.icon : 'spark')}<b>${esc(t.title)}</b><span>${esc(t.sub || '')}</span></button>`;

export function tools() {
  const R = recent();
  app.innerHTML = pageTitle('도구 모음', `시험 준비에 필요한 도구 ${TOOLS.length}가지를 한곳에 모았습니다`) +
    `<input class="toolsearch" type="search" placeholder="도구 찾기 (예: 시간, 오답) · Enter로 열기" aria-label="도구 찾기">` +
    (R.length ? `<section class="toolsec"><h2>최근에 쓴 도구</h2><div class="quick tools">${R.map(card).join('')}</div></section>` : '') +
    GROUPS.map(([g, label]) => {
      const l = TOOLS.filter(t => t.group === g); if (!l.length) return '';
      return `<section class="toolsec" data-g><h2>${label}</h2><div class="quick tools">${l.map(card).join('')}</div></section>`;
    }).join('') + `<div class="toolnone" hidden><p class="muted" id="toolnonemsg"></p><button type="button" class="btn ghost" id="toolclear">검색어 지우기</button></div>`;
  const q = app.querySelector('.toolsearch');
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') { const f = app.querySelector('.toolsec[data-g]:not([hidden]) [data-q]:not([hidden])'); if (f && q.value.trim()) { e.preventDefault(); f.click(); } }
    else if (e.key === 'Escape' && q.value) { q.value = ''; q.dispatchEvent(new Event('input')); }
  });
  q.addEventListener('input', () => {
    const v = q.value.trim().toLowerCase(); let n = 0;
    $$('.toolsec').forEach(sec => {
      if (!sec.hasAttribute('data-g')) { sec.hidden = !!v; return; }
      let k = 0; sec.querySelectorAll('[data-q]').forEach(b => { const on = !v || b.dataset.q.includes(v); b.hidden = !on; if (on) k++; });
      sec.hidden = !k; n += k;
    });
    app.querySelector('.toolnone').hidden = n > 0;
    if (!n) app.querySelector('#toolnonemsg').innerHTML = `'${esc(q.value.trim())}'에 맞는 도구가 없습니다.`;
  });
  app.querySelector('#toolclear').onclick = () => { q.value = ''; q.dispatchEvent(new Event('input')); q.focus(); };
  $$('[data-tool]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.tool, l = store.get('toolsRecent', []);
    store.set('toolsRecent', [id, ...(Array.isArray(l) ? l : []).filter(x => x !== id)].slice(0, 8));
  }));
}
