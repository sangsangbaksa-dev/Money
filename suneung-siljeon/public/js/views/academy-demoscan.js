// 예시 반의 "사진 채점": 가상 답안지 3장을 캔버스에 그려 책상에 놓고 찍은 것처럼 만든 뒤, 실제 사진 채점으로 읽어요.
// 읽은 결과를 미리 적어 두지 않아요. 무엇이 확인 목록에 오르는지는 readSheet가 정해요.
import { SHEET, codeBits, layout } from '../lib/omrsheet.js';
import { wireScan } from './academy-sheet.js';

const S = 5; // 1mm당 픽셀
const RED = '#c0392b', INK = 'rgba(22,22,28,.94)';

function drawSheet(org, cls, x, s, answers, extra) {
  const L = layout(x.n, x.choices), c = document.createElement('canvas'); c.width = SHEET.W * S; c.height = SHEET.H * S;
  const g = c.getContext('2d'), { MK, BW, BH, CS } = SHEET;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.scale(S, S);
  const sq = (cx, cy, size) => g.fillRect(cx - size / 2, cy - size / 2, size, size);
  const oval = (cx, cy, w, h) => { g.beginPath(); g.ellipse(cx, cy, w / 2, h / 2, 0, 0, 7); };
  const say = (t, x0, y, size, color = '#111', align = 'left', weight = 600) => { g.fillStyle = color; g.font = `${weight} ${size}px sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, x0, y); };
  g.fillStyle = '#000'; L.marks.forEach(([a, b]) => sq(a, b, MK));
  L.code.forEach(([a, b], i) => { if (codeBits(s.id, x.id)[i]) sq(a, b, CS); });
  say(`${org.name} ${cls.name}`, 14, 13, 3.2, '#444'); say(x.title, 14, 21, 5.5); say(`${x.subject} ${x.n}문항`, 14, 29, 3.2, '#444');
  g.fillRect(14, 43, 162, .5); g.strokeStyle = '#111'; g.lineWidth = .4; g.strokeRect(130, 11, 46, 20); say('이름', 133, 15, 3, '#555'); say(s.name, 133, 24, 6);
  for (const q of L.q) {
    say(String(q.n), q.lx + 8, q.y, 3.2, RED, 'right', 700);
    q.b.forEach(([bx, by], v) => { g.strokeStyle = RED; g.lineWidth = .3; oval(bx, by, BW, BH); g.stroke(); say(String(v + 1), bx, by, 2.6, RED, 'center', 400); });
  }
  const paint = (q, v, color) => { const [bx, by] = L.q[q - 1].b[v - 1]; g.fillStyle = color; oval(bx, by, BW - .5, BH - .7); g.fill(); };
  const soft = new Map(extra.soft || []);
  answers.forEach((v, i) => { if (v && !soft.has(i + 1)) paint(i + 1, v, INK); });
  soft.forEach((alpha, q) => paint(q, answers[q - 1], `rgba(22,22,28,${alpha})`));
  (extra.twice || []).forEach(q => paint(q, answers[q - 1] % x.choices + 1, INK));
  say('컴퓨터용 사인펜으로 칸을 꽉 채워 칠하세요', 95, 262.5, 2.6, RED, 'center', 400);
  return c;
}

// 어두운 책상 위에 살짝 비뚤게 놓고 찍은 모양
function onDesk(sheet, turn) {
  const c = document.createElement('canvas'); c.width = sheet.width + 120; c.height = sheet.height + 140;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#6b6259'; g.fillRect(0, 0, c.width, c.height);
  g.translate(c.width / 2, c.height / 2); g.rotate(turn * Math.PI / 180); g.drawImage(sheet, -sheet.width / 2, -sheet.height / 2);
  return g.getImageData(0, 0, c.width, c.height);
}

export function demoScan({ org, cls, roster, data }) {
  const x = data.exams[0], got = data.results[x.id];
  // 잘 칠한 한 장, 8번을 아주 흐리게 칠하고 15번을 비운 한 장, 12번에 두 칸을 칠한 한 장
  const cases = [[roster[0], 1.2, {}], [roster[1], -1.6, { soft: [[8, .25]], blank: [15] }], [roster[2], .7, { twice: [12] }]];
  const shots = cases.map(([s, turn, extra], i) => {
    const answers = got[s.id].answers.map((v, k) => (extra.blank?.includes(k + 1) ? 0 : v));
    return { name: `예시 답안지 ${i + 1}`, pixels: async () => onDesk(drawSheet(org, cls, x, s, answers, extra), turn) };
  });
  wireScan({}, x, roster, {}, () => {}, { demo: true, shots });
}
