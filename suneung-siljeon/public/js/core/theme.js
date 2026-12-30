// 화면 테마: 시스템(기본) · 밝게 · 어둡게
// 다크 스타일은 모두 @media (prefers-color-scheme:dark) 안에 있으니, 고른 값에 맞춰 그 조건만 켜고 끈다.
import { store } from './store.js';

export const THEMES = [['auto', '시스템'], ['light', '밝게'], ['dark', '어둡게']];
const orig = new WeakMap();

export const themeOf = () => { const t = store.get('theme', 'auto'); return THEMES.some(([k]) => k === t) ? t : 'auto'; };

function eachDarkRule(fn) {
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (!(r instanceof CSSMediaRule)) continue;
      if (!orig.has(r)) orig.set(r, r.media.mediaText);
      if (/prefers-color-scheme:\s*dark/.test(orig.get(r))) fn(r, orig.get(r));
    }
  }
}

export function applyTheme(t = themeOf()) {
  eachDarkRule((r, text) => {
    const media = t === 'dark' ? 'all' : t === 'light' ? 'not all' : text;
    if (r.media.mediaText !== media) r.media.mediaText = media;
  });
  const root = document.documentElement;
  root.dataset.themeMode = t;
  root.style.colorScheme = t === 'auto' ? '' : t;
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    if (!m.dataset.media) m.dataset.media = m.getAttribute('media') || '';
    const dark = m.dataset.media.includes('dark');
    m.setAttribute('media', t === 'auto' ? m.dataset.media : (t === 'dark') === dark ? 'all' : 'not all');
  }
}

export function setTheme(t) { store.set('theme', t); applyTheme(t); }
