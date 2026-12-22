import { onNavigate } from '../core/router.js';
import { toast } from '../core/ui.js';
import { scriptFor } from '../lib/broadcast.js';
import { announce, silence } from '../lib/exam-audio.js';
import { ARCHIVES, importRecordings, installed, hasRecording, prepareRecordings, recordingFor } from '../lib/exam-recordings.js';
import { setMaster, warmPages } from '../lib/noise.js';
import { stepGain } from '../domain/data.js';
import { examLevels } from './sound.js';

const labels = { start: '본령', pre: '예비령', ready: '준비령', w10: '종료 10분 전', w5: '종료 5분 전', end: '종료령', pages: '첫 장 넘김' };
const names = { kor: '국어', math: '수학', eng: '영어', hist: '한국사', tam1: '통합사회', tam2: '통합과학', lang2: '제2외국어/한문', naesin: '내신' };
const source = 'https://jinhak.gne.go.kr/board.do?act=read&bbsid=notice&bbsidx=414&page=1';
const download = id => 'https://jinhak.gne.go.kr/filedown.do?bbsid=notice&bbsidx=414&fileidx=' + id;
let release;
onNavigate(() => release?.());

export function mountBroadcast(root, { levels, form, mode = 'suneung' }) {
  release?.();
  const school = mode === 'naesin';
  root.className = 'bc-panel';
  root.innerHTML = `
    <div class="bc-player">
      <button type="button" class="bc-play" aria-label="미리듣기" aria-pressed="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5.8a1 1 0 0 1 1.5-.87L20 11.14a1 1 0 0 1 0 1.72L8.5 19.07A1 1 0 0 1 7 18.2Z"/><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
      </button>
      <div class="bc-track"><b></b><small role="status"></small></div>
      <select class="bc-cue" aria-label="미리 들을 소리"></select>
    </div>
    ${school ? '' : `<details class="bc-pack">
      <summary>실제 수능 방송 불러오기</summary>
      <p><a href="${source}" target="_blank" rel="noopener noreferrer">경남교육청 2021학년도 수능 방송</a>에서 선택한 시험에 맞는 타종과 성우 안내만 재생합니다.</p>
      <p>아래에서 ZIP을 받은 뒤 압축을 풀지 않고 선택하세요. 녹음은 이 기기에만 저장됩니다.</p>
      <div class="bc-files">${ARCHIVES.map(a => `<a href="${download(a.id)}" rel="noreferrer" target="_blank">${a.label} ZIP ↓</a>`).join('')}
      <input type="file" accept=".zip,application/zip" hidden multiple>
      <button type="button" class="btn">파일 선택</button></div>
      <small role="status"></small>
    </details>`}
  `;
  const q = s => root.querySelector(s);
  const play = q('.bc-play'), menu = q('.bc-cue'), status = q('.bc-track small');
  const field = k => form?.elements.namedItem(k)?.value;
  let playing, key, script;
  const end = () => {
    if (!playing) return;
    playing = null;
    play.setAttribute('aria-pressed', 'false');
    root.classList.remove('is-playing');
    paint();
  };
  const stop = () => { if (playing) { silence(); end(); } };
  const config = () => {
    const id = menu.value, entry = script.find(x => x.id === (id === 'pages' ? 'start' : id));
    const paper = (levels?.() || examLevels({ noise: field('noise') }))?.paper || 0;
    const voice = id === 'pages' ? 'off' : field('voice') || 'on';
    const recorded = hasRecording(recordingFor(key, id));
    const noClip = !school && installed(key === 'lang2' ? 36922 : 36921) && !recorded;
    const silent = voice === 'off' || noClip || (voice === 'bell' && !entry?.bell);
    const pages = key !== 'eng' && (id === 'pages' || id === 'start') && !!paper;
    return { entry, paper, voice, recorded, silent, pages };
  };
  function paint() {
    const { voice, recorded, silent, pages } = config();
    const what = labels[menu.value];
    const name = field('sys') === 'y27' && key.startsWith('tam') ? '탐구 ' + key.slice(-1) : names[key];
    const text = silent ? pages ? '시험지 넘김' : '화면 안내만' : recorded ? '실제 녹음 · 2021학년도' : voice === 'bell' ? '연습 타종' : '연습 방송 · 합성 음성';
    q('.bc-track b').textContent = playing ? name + ' · ' + what : name + ' 미리듣기';
    status.textContent = text;
    play.disabled = silent && !pages;
    play.setAttribute('aria-label', playing ? '미리듣기 정지' : name + ' ' + what + ' 미리듣기');
    if (!school) {
      const have = ARCHIVES.filter(a => installed(a.id)).map(a => a.label);
      q('summary').textContent = have.length ? '수능 녹음 적용 중 · ' + have.join(' · ') : '실제 수능 방송 불러오기';
    }
  }
  function sync() {
    stop();
    key = school ? 'naesin' : field('scope') === 'one' ? field('subject') : 'kor';
    script = scriptFor(key, field('sys'));
    const ids = Object.keys(labels).filter(id => id === 'pages' ? key !== 'eng' : script.some(x => x.id === id));
    const prev = menu.value;
    menu.innerHTML = ids.map(id => `<option value="${id}">${key === 'eng' && id === 'start' ? '듣기 안내' : labels[id]}</option>`).join('');
    if (ids.includes(prev)) menu.value = prev;
    paint();
  }
  const paperInput = document.getElementById('ss-paper');
  paperInput?.addEventListener('input', paint);
  menu.onchange = () => { stop(); paint(); };
  const change = e => {
    if (['scope', 'subject', 'noise', 'voice'].includes(e.target.name)) sync();
  };
  form?.addEventListener('change', change);
  play.onclick = async () => {
    if (playing) return stop();
    const { entry, paper, voice } = config();
    setMaster(stepGain());
    const now = playing = announce(key, entry, { voice, paper });
    play.setAttribute('aria-pressed', 'true');
    root.classList.add('is-playing'); paint();
    await now;
    if (playing === now) end();
  };
  if (!school) {
    const file = q('input'), choose = q('.bc-files button'), info = q('.bc-pack small');
    choose.onclick = () => file.click();
    file.onchange = async () => {
      if (!file.files.length) return;
      stop(); choose.disabled = true; info.textContent = '방송 녹음을 확인하고 있습니다.';
      try {
        await importRecordings([...file.files]);
        info.textContent = '교시별 녹음을 저장했습니다. 미리듣기로 확인하세요.';
        if (root.isConnected) { sync(); toast('수능 방송 녹음을 적용했습니다.'); }
      } catch (e) {
        info.textContent = e.name === 'Error' ? e.message : '파일을 저장하지 못했습니다. 브라우저와 저장 공간을 확인해 주세요.';
      } finally { choose.disabled = false; file.value = ''; }
    };
  }
  sync();
  // 첫 터치부터 종이 소리를 준비해 느린 연결에서도 본령에 맞춥니다.
  const prime = () => { if (config().paper) warmPages(); };
  (form || root).addEventListener('pointerdown', prime, { once: true });
  prepareRecordings().then(() => { if (root.isConnected) paint(); });
  const hide = () => { if (document.hidden) stop(); };
  document.addEventListener('visibilitychange', hide);
  return release = () => {
    (form || root).removeEventListener('pointerdown', prime);
    stop(); paperInput?.removeEventListener('input', paint); form?.removeEventListener('change', change);
    document.removeEventListener('visibilitychange', hide); release = null;
  };
}
