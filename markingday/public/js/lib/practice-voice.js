// 수능 연습용 안내. 본령이 울리는 동안 과목별 녹음을 미리 읽어 둡니다.
// 시간표와 화면 문구는 broadcast.js가, 기기에서 가져온 녹음은 exam-recordings.js가 맡습니다.
const cues = new Set(['pre', 'ready', 'start', 'end']);
const subjects = new Set(['kor', 'math', 'eng', 'hist', 'tam1', 'tam2', 'lang2']);

export function practiceName(key, entry) {
  const id = entry.id;
  if (id === 'w5' || id === 'w10') return 'common-' + id;
  if (id === 'in' && ['kor', 'math', 'eng', 'hist', 'lang2'].includes(key)) return key + '-in';
  if (key === 'eng' && id === 'lis') return 'eng-lis';
  if (!cues.has(id) || (key === 'eng' && id === 'start')) return null;
  if (!subjects.has(key)) return id === 'pre' ? null : 'school-' + id;
  let group = key;
  if (key === 'tam1' || key === 'tam2') group = entry.integrated ? (key === 'tam1' ? 'social' : 'science') : 'choice';
  return group + '-' + id;
}

export function practiceURL(key, entry) {
  const name = practiceName(key, entry);
  return name && new URL('../../sounds/practice/' + name + '.mp3', import.meta.url).href;
}

// 본령 뒤에는 종이를 넘기는 시간이므로 말을 덧붙이지 않습니다.
export function followURL(key, entry) {
  if (!subjects.has(key) || !['pre', 'ready', 'end'].includes(entry.id)) return null;
  return new URL('../../sounds/practice/after-' + entry.id + '.mp3', import.meta.url).href;
}

// 예비령은 길게 한 번, 짧게 한 번을 네 차례 반복합니다. 시간 단위는 초입니다.
const signals = {
  pre: Array.from({ length: 4 }, (_, i) => [[2.62 * i, 1.31], [2.62 * i + 1.74, .425]]).flat(),
  ready: Array.from({ length: 4 }, (_, i) => [[2 * i, .415], [2 * i + .61, .415]]).flat(),
  start: [[0, 3.43]],
  end: Array.from({ length: 8 }, (_, i) => [i * .632, .414]),
  warn: [[0, .24], [.46, .24]],
};

// 고음만 도드라지지 않도록 기본음과 배음을 섞고, 처음과 끝은 짧게 감쇠합니다.
// 각 신호를 한 번 합성한 뒤 같은 오디오 컨텍스트에서 다시 씁니다.
let owner;
const rings = new Map();
const harmonics = [.49, 1, .48, .35, .18, .095, .052, .031, .018];
export function signal(ctx, entry, bellOnly = false) {
  if (!entry.bell || (entry.bell === 'warn' && !bellOnly)) return null;
  const key = signals[entry.id] ? entry.id : entry.bell;
  if (owner !== ctx) { rings.clear(); owner = ctx; }
  if (rings.has(key)) return rings.get(key);
  const seq = signals[key];
  if (!seq) return null;
  const rate = ctx.sampleRate, [t, d] = seq.at(-1);
  const buf = ctx.createBuffer(1, Math.ceil((t + d + .04) * rate), rate);
  const out = buf.getChannelData(0);
  // 한 주기를 표로 만들어 휴대폰도 첫 탭 직후에 긴 예비령을 재생할 수 있게 합니다.
  const wave = new Float32Array(4096);
  for (let i = 0; i < wave.length; i++) {
    const phase = 2 * Math.PI * i / wave.length;
    for (let j = 0; j < harmonics.length; j++) wave[i] += Math.sin(phase * (j + 1)) * harmonics[j] * .097;
  }
  for (const [at, dur] of seq) {
    const offset = Math.round(at * rate);
    for (let i = 0; i < dur * rate; i++) {
      const s = i / rate, drift = Math.sin(s * 31.4);
      const phase = 523.1 * s + .013 * drift - .022 * Math.min(1, s / .045);
      const edge = Math.min(1, s / .016, (dur - s) / .036);
      out[offset + i] = wave[Math.floor(phase * wave.length) & 4095] * edge * (.99 + .01 * drift);
    }
  }
  rings.set(key, buf);
  return buf;
}
