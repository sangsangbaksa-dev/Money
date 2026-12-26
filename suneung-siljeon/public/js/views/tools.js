// 도구 모음: 기능 모듈(views/feat/*.js)이 addTool로 올린 도구를 학생이 하려는 일별로 보여 줘요
import { store } from '../core/store.js';
import { I, icon, pageTitle } from '../core/ui.js';
import { app, esc } from '../core/util.js';

// 묶음과 순서. 여기에 없는 도구는 '계획과 기록'에 붙고, 데이터 관리는 맨 아래에 따로 둬요
const GROUPS = [
  ['복습과 암기', ['syllabus', 'st-blank', 'ai-quiz', 'ai-vocab', 'ai-summary', 'ai-essay']],
  ['계획과 기록', ['st-plan', 'st-report', 'st-sets', 'st-pomo']],
  ['시험 준비', ['ex-pace', 'ai-pacecoach', 'ex-dday', 'ai-mental']],
  ['성적 분석', ['ex-compare', 'ex-mistake', 'ex-target', 'ex-grade']],
];
const DATA = 'lf-backup';
const TOOLS = [];
const secondary = new Set(['lf-mood','lf-sleep','lf-breath','lf-diary','lf-share','st-reflect','st-streak','course','st-words']);
export const addTool = t => { if (t && t.view && !secondary.has(t.view) && !TOOLS.some(x => x.id === t.id)) TOOLS.push(t); };

// 다른 화면과 겹쳐서 목록에서 뺀 도구예요. 그 화면에 남긴 기록이 있는 학생에게만 계속 보여 줘요
const filled = v => !!v && typeof v === 'object' && Object.keys(v).length > 0;
const RETIRED = {
  'st-pomo': () => filled(store.get('st.pomo', null)),
};
const row = t => `<button class="qa" data-go="${esc(t.view)}" data-tool="${esc(t.id)}">${icon(t.icon in I ? t.icon : 'grid')}<b>${esc(t.title)}</b><span>${esc(t.sub || '')}</span></button>`;

export function tools() {
  const shown = TOOLS.filter(t => !RETIRED[t.view] || RETIRED[t.view]());
  const known = new Set(GROUPS.flatMap(g => g[1]).concat(DATA));
  const data = shown.find(t => t.view === DATA);
  app.innerHTML = pageTitle('도구 모음') + GROUPS.map(([label, ids], i) => {
    const l = ids.map(id => shown.find(t => t.view === id)).filter(Boolean).concat(i === 1 ? shown.filter(t => !known.has(t.view)) : []);
    return l.length ? `<section class="toolsec"><h2>${label}</h2><div class="quick tools">${l.map(row).join('')}</div></section>` : '';
  }).join('') + (data ? `<section class="toolsec tooldata"><div class="quick tools">${row(data)}</div></section>` : '');
}
