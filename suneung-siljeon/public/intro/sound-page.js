// 수능 타종 소리 페이지의 재생. 배포한 연습 음원만 쓰고 계정, 가져온 녹음, 저장한 음량은 읽지 않습니다.
import { ac, previewSound, stopPreview } from '../js/lib/noise.js';
import { roomIR } from '../js/lib/noise-synth.js';
import { followURL, practiceURL, signal } from '../js/lib/practice-voice.js';
import { publicPage } from './public-page.js';
import { playTrialAudio, stopTrialAudio } from './trial-audio.js';

const BELLS = ['pre', 'ready', 'start', 'end'];
const FAIL = '소리를 재생하지 못했습니다. 인터넷 연결과 음량을 확인한 뒤 다시 눌러 주세요.';

// data-play 값: bell:pre(종만), kor:pre(교시의 종과 안내), room:paper(주변 소리)
export function cueOf(value) {
  const [group, id] = String(value).split(':');
  if (group === 'room') return { room: id };
  const entry = { id, bell: BELLS.includes(id) ? id : null, integrated: true };
  return { subject: group === 'bell' ? null : group, entry, urls: group === 'bell' ? [] : [practiceURL(group, entry), followURL(group, entry)].filter(Boolean) };
}

let speaker;
// 체험(trial-audio.js)과 같은 교실 스피커: 낮은 소리와 높은 소리를 깎고 짧은 울림을 더합니다.
function output(ctx) {
  if (speaker?.ctx === ctx) return speaker.front;
  const front = ctx.createBiquadFilter(), air = ctx.createBiquadFilter(), out = ctx.createGain(), room = ctx.createConvolver(), tail = ctx.createGain();
  front.type = 'highpass'; front.frequency.value = 165; air.type = 'lowpass'; air.frequency.value = 6650;
  out.gain.value = .61; tail.gain.value = .24; room.buffer = roomIR(ctx, .64);
  front.connect(air); air.connect(out); air.connect(room); room.connect(tail); tail.connect(out); out.connect(ctx.destination);
  speaker = { ctx, front };
  return front;
}

let job;
export function stopAll() {
  stopTrialAudio(); stopPreview();
  if (!job) return;
  const old = job; job = null;
  old.request?.abort(); clearTimeout(old.timer);
  for (const s of old.sources) { s.onended = null; try { s.stop(); } catch {} s.disconnect(); }
}

async function playCue(cue, onEnd) {
  const ctx = ac();
  if (!ctx) return onEnd('이 브라우저에서는 소리를 재생할 수 없습니다.');
  const me = job = { sources: new Set(), request: new AbortController() }, front = output(ctx);
  const end = text => { if (job === me) { stopAll(); onEnd(text); } };
  const emit = (buffer, at, last) => {
    const s = ctx.createBufferSource();
    s.buffer = buffer; s.connect(front); me.sources.add(s);
    s.onended = () => { s.disconnect(); me.sources.delete(s); if (last) end(''); };
    s.start(at);
  };
  try {
    const ring = signal(ctx, cue.entry), now = ctx.currentTime + .05;
    if (ring) emit(ring, now, !cue.urls.length);
    let at = now + (ring ? ring.duration + .9 : .1);
    me.timer = setTimeout(() => me.request.abort(), 9000);
    const clips = await Promise.all(cue.urls.map(async u => {
      const r = await fetch(u, { signal: me.request.signal });
      if (!r.ok) throw new Error('audio');
      return ctx.decodeAudioData(await r.arrayBuffer());
    }));
    if (job !== me) return;
    clearTimeout(me.timer);
    at = Math.max(at, ctx.currentTime + .05);
    clips.forEach((b, i) => { emit(b, at, i === clips.length - 1); at += b.duration + .86; });
    // 재생이 막혀 끝났다는 신호가 오지 않아도 버튼을 되돌립니다.
    me.timer = setTimeout(() => end(FAIL), (at - ctx.currentTime + 3) * 1000);
  } catch { end(FAIL); }
}

export function wireSounds(doc = document) {
  const note = doc.getElementById('now'), idle = note.textContent;
  let on;
  const reset = text => { on?.setAttribute('aria-pressed', 'false'); on = null; note.textContent = text || idle; };
  const stop = () => { stopAll(); reset(''); };
  doc.addEventListener('click', e => {
    const b = e.target.closest?.('[data-play]');
    if (!b) return;
    const again = b === on;
    stop();
    if (again) return;
    on = b; b.setAttribute('aria-pressed', 'true');
    note.textContent = `재생 중: ${b.dataset.name}`;
    const cue = cueOf(b.dataset.play), done = text => { if (on === b) reset(text); };
    if (cue.room) previewSound(cue.room, .9, 7).then(ok => { if (ok !== undefined) done(ok ? '' : FAIL); }, () => done(FAIL));
    else if (cue.subject && cue.entry.id === 'start') playTrialAudio(cue.subject, false, done); // 본령 뒤에 첫 장을 넘깁니다
    else playCue(cue, done);
  });
  window.addEventListener('pagehide', stop);
  return { busy: () => !!on };
}

if (typeof document !== 'undefined' && document.querySelector('[data-play]')) { const s = wireSounds(); publicPage(s.busy); }
