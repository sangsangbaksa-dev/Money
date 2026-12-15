// 도구 모음: 기능 모듈(views/feat/*.js)이 addTool로 올린 도구를 묶음별로 보여 줘요
import { store } from '../core/store.js';
import { I, icon, pageTitle } from '../core/ui.js';
import { $$, app, esc } from '../core/util.js';

const GROUPS = [['study', '공부 관리'], ['exam', '실전·성적'], ['ai', '마킹쌤 AI'], ['life', '마음·생활']];
const TOOLS = [];
export const addTool = t => { if (t && t.view && !TOOLS.some(x => x.id === t.id)) TOOLS.push(t); };

// 최근 연 도구 4개를 맨 위에 보여 줘요 (store 'toolsRecent' = [id, ...])
const recent = () => { const l = store.get('toolsRecent', []); return (Array.isArray(l) ? l : []).map(id => TOOLS.find(t => t.id === id)).filter(Boolean).slice(0, 4); };
const card = t => `<button class="qa" data-go="${esc(t.view)}" data-tool="${esc(t.id)}">${icon(t.icon in I ? t.icon : 'spark')}<b>${esc(t.title)}</b><span>${esc(t.sub || '')}</span></button>`;

export function tools() {
  const R = recent();
  app.innerHTML = pageTitle('도구 모음', `시험 준비에 필요한 도구 ${TOOLS.length}가지를 한곳에 모았어요`) +
    (R.length ? `<section class="toolsec"><h2>최근에 쓴 도구</h2><div class="quick tools">${R.map(card).join('')}</div></section>` : '') +
    GROUPS.map(([g, label]) => {
      const l = TOOLS.filter(t => t.group === g); if (!l.length) return '';
      return `<section class="toolsec"><h2>${label}</h2><div class="quick tools">${l.map(card).join('')}</div></section>`;
    }).join('');
  $$('[data-tool]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.tool, l = store.get('toolsRecent', []);
    store.set('toolsRecent', [id, ...(Array.isArray(l) ? l : []).filter(x => x !== id)].slice(0, 8));
  }));
}
