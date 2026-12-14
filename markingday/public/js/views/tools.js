// 도구 모음: 기능 모듈(views/feat/*.js)이 addTool로 올린 도구를 묶음별로 보여 줘요
import { I, icon, pageTitle } from '../core/ui.js';
import { app, esc } from '../core/util.js';

const GROUPS = [['study', '공부 관리'], ['exam', '실전·성적'], ['ai', '마킹쌤 AI'], ['life', '마음·생활']];
const TOOLS = [];
export const addTool = t => { if (t && t.view && !TOOLS.some(x => x.id === t.id)) TOOLS.push(t); };

export function tools() {
  app.innerHTML = pageTitle('도구 모음', '시험 준비에 필요한 걸 한곳에 모았어요') + GROUPS.map(([g, label]) => {
    const l = TOOLS.filter(t => t.group === g); if (!l.length) return '';
    return `<section class="toolsec"><h2>${label}</h2><div class="quick tools">${l.map(t => `<button class="qa" data-go="${esc(t.view)}">${icon(t.icon in I ? t.icon : 'spark')}<b>${esc(t.title)}</b><span>${esc(t.sub || '')}</span></button>`).join('')}</div></section>`;
  }).join('');
}
