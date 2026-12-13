// 마킹데이 서비스 워커: 한 번 열면 인터넷 없이도 시험·공부·오답노트가 돌아가요.
// 캐싱 규칙
// · 앱 파일(FILES): 저장본으로 바로 띄우고 뒤에서 확인. 하나라도 바뀌었으면 전부 한꺼번에 새로 받아 바꿔요
//   (app.js만 새것이고 data.js는 옛것인 식으로 섞이면 화면이 통째로 멈출 수 있어서).
// · 페이지 이동: 새 버전 먼저, 안 되면 저장본. 앱 화면(./, index.html)일 때만 저장본을 바꿔요.
// · 그 밖의 같은 사이트 파일(pdf 등): 저장본 먼저, 뒤에서 새로 받기. 최근 40개만 보관.
// · 시험지 도구(vendor/pdfjs): pdf.js 버전별 따로 보관, 저장본 먼저. 앱 파일과 섞지 않아 앱 업데이트 때 다시 받지 않아요.
//   설치 때 본체·한국어 cmap만 미리 받아 두고(실패해도 설치는 계속), 나머지(글꼴·wasm)는 쓸 때 저장.
// · 글꼴(jsDelivr pretendard): 주소에 버전이 있어 한 번 받으면 계속 씀. 정상 응답(200)만 저장.
const V = 'markingday-v19', CORE = V + '-core', RUN = V + '-run', FONT = 'markingday-font-1', PDFJS = 'markingday-pdfjs-6.5.438';
const PDFJS_PRE = ['pdf.min.mjs', 'pdf.worker.min.mjs', 'cmaps/UniKS-UCS2-H.bcmap', 'cmaps/UniKS-UTF16-H.bcmap', 'cmaps/KSCms-UHC-H.bcmap', 'cmaps/Adobe-Korea1-UCS2.bcmap', 'cmaps/Adobe-Korea1-2.bcmap'].map(f => 'vendor/pdfjs/' + f);
const FILES = ['index.html', 'styles.css', 'js/app.js', 'js/data.js', 'js/noise.js', 'js/stats.js', 'js/account.js', 'js/config.js', 'js/broadcast.js', 'js/paper.js', 'css/exam.css', 'css/stats.css', 'manifest.webmanifest', 'icons/logo.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'sounds/chair1.mp3', 'sounds/click1.mp3', 'sounds/click2.mp3', 'sounds/clock1.mp3', 'sounds/cough1.mp3', 'sounds/cough2.mp3', 'sounds/cough3.mp3', 'sounds/knock1.mp3', 'sounds/knock2.mp3', 'sounds/page1.mp3', 'sounds/page2.mp3', 'sounds/page3.mp3', 'sounds/page4.mp3', 'sounds/pencil1.mp3', 'sounds/pencil2.mp3', 'sounds/pencil3.mp3', 'sounds/pencil4.mp3', 'sounds/pencil5.mp3', 'sounds/room1.mp3', 'sounds/room2.mp3', 'sounds/sniff1.mp3', 'sounds/step1.mp3', 'sounds/step2.mp3', 'sounds/step3.mp3', 'sounds/step4.mp3', 'sounds/step5.mp3', 'sounds/step6.mp3', 'sounds/step7.mp3', 'sounds/step8.mp3'];
const abs = f => new URL(f, location).href;
const CORE_URLS = new Set(FILES.map(abs)), SHELL = abs('index.html'), ROOT = new URL('./', location).pathname;
const fresh = f => new Request(abs(f), { cache: 'reload' });
// 200만 저장: 오류·불투명(opaque)·부분(206) 응답은 저장하면 굳어 버리거나 put이 실패해요.
const good = r => !!r && r.status === 200 && r.type !== 'opaque';
const save = (name, key, res) => {
  if (!good(res)) return Promise.resolve();
  const cp = res.clone();
  return caches.open(name).then(c => c.put(key, cp)).then(() => (name === RUN ? trim(name, 40) : 0)).catch(() => {});
};
const trim = (name, max) => caches.open(name).then(c => c.keys().then(ks => Promise.all(ks.slice(0, Math.max(0, ks.length - max)).map(k => c.delete(k)))));
const isHTML = r => /text\/html/.test(r.headers?.get?.('content-type') || '');
// 바뀌었는지: ETag/Last-Modified가 있으면 그것으로, 없으면 내용으로 비교
async function same(a, b) {
  for (const h of ['etag', 'last-modified']) { const x = a.headers?.get?.(h), y = b.headers?.get?.(h); if (x && y) return x === y; }
  try { return (await a.text()) === (await b.text()); } catch { return true; }
}
// 앱 파일 전체를 새로 받아, 모두 정상일 때만 한꺼번에 바꿔 넣어요.
let updating = null;
function refreshAll() {
  if (!updating) updating = Promise.all(FILES.map(f => fetch(fresh(f))))
    .then(rs => (rs.every(good) ? caches.open(CORE).then(c => Promise.all(rs.map((r, i) => c.put(abs(FILES[i]), r)))).then(notify) : 0))
    .catch(() => {}).finally(() => { updating = null; });
  return updating;
}
// 새 버전을 다 받으면 열린 화면에 알려서 바로 새로고침하게 해요(시험 중이면 시험이 끝난 뒤).
const notify = () => self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => c.postMessage({ type: 'md-updated' }))).catch(() => {});
// 리다이렉트를 거친 저장본은 페이지 이동 응답으로 쓰면 브라우저가 거부해서 새 응답으로 감싸요.
const plain = r => (r && r.redirected && typeof Response === 'function' ? new Response(r.body, { status: r.status, statusText: r.statusText, headers: r.headers }) : r);

const prePdf = () => caches.open(PDFJS).then(c => Promise.all(PDFJS_PRE.map(f => c.match(abs(f)).then(hit => hit || fetch(abs(f)).then(r => good(r) && c.put(abs(f), r)))))).catch(() => {});
self.addEventListener('install', e => e.waitUntil(Promise.all([caches.open(CORE).then(c => c.addAll(FILES.map(fresh))), prePdf()]).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => ![CORE, RUN, FONT, PDFJS].includes(x)).map(x => caches.delete(x)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET') return;
  // 글꼴: CORS로 받아야 상태 코드를 볼 수 있어요(불투명 응답은 오류여도 구별이 안 돼서 저장하면 굳어 버림).
  if (u.hostname === 'cdn.jsdelivr.net' && u.pathname.includes('/pretendard@')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(new Request(req.url, { mode: 'cors', credentials: 'omit' }))
      .then(res => { if (good(res)) e.waitUntil(save(FONT, req.url, res)); return res; })
      .catch(() => fetch(req))));
    return;
  }
  if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (u.pathname.includes('/vendor/pdfjs/')) {
    e.respondWith(caches.match(req, { cacheName: PDFJS }).then(hit => hit || fetch(req).then(res => { if (good(res)) e.waitUntil(save(PDFJS, req, res)); return res; })));
    return;
  }
  // 페이지 이동: 새 버전 먼저. pdf 같은 다른 문서로 이동해도 index.html 저장본을 덮어쓰지 않아요.
  if (req.mode === 'navigate') {
    const shell = u.pathname === ROOT || u.href.split(/[?#]/)[0] === SHELL;
    e.respondWith(fetch(req).then(res => { if (shell && isHTML(res)) e.waitUntil(save(CORE, SHELL, res)); return res; })
      .catch(() => (shell ? caches.match(SHELL) : caches.match(req)).then(r => plain(r) || caches.match(SHELL).then(plain))));
    return;
  }
  const core = CORE_URLS.has(u.href.split(/[?#]/)[0]);
  e.respondWith(caches.match(req).then(hit => {
    const old = hit && core ? hit.clone() : null;
    const net = fetch(req).then(async res => {
      if (!good(res)) return hit || res;
      if (old) { if (!(await same(old, res.clone()))) await refreshAll(); }
      else await save(core ? CORE : RUN, req, res);
      return res;
    }).catch(() => hit);
    if (hit) { e.waitUntil(net); return hit; }
    return net;
  }));
});
