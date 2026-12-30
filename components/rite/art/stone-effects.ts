import { placeOf, type Cell } from '@/lib/puzzles/boards/mask';

// The selected Night Rite effects use 100 drawing units per square.
// Local effects follow the cell grid. Circular effects fit its shorter side.
export const durations = {
  'souls-switch': 710,
  'souls-soul': 480,
  'souls-grave': 530,
  'souls-gap': 380,
  'souls-cross': 380,
  'souls-link': 1060,
  'souls-cancel': 420,
  'souls-reset': 540,
  'souls-win': 2000,
  'seal-switch': 710,
  'seal-stone': 420,
  'seal-step': 250,
  'seal-back': 290,
  'seal-cancel': 390,
  'seal-gap': 380,
  'seal-link': 1140,
  'seal-lift': 670,
  'seal-reset': 525,
  'seal-win': 2000,
};
export type Effect = keyof typeof durations;
type Point = [number, number];
const tau = Math.PI * 2,
  cream = '#fff7d4',
  gold = '#ffcd70';
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - (1 - clamp(x)) ** 3;
const spin = ([x, y]: Point, a: number, r: number): Point => [
  x + r * Math.cos(a),
  y + r * Math.sin(a),
];
const point = (cell: Cell): Point => {
  const { x, y } = placeOf(cell);
  return [100 * x + 50, 100 * y + 50];
};

function brushes(g: CanvasRenderingContext2D) {
  function line(pts: Point[], color: string, width: number, alpha = 1) {
    g.globalAlpha = alpha;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
  function arc(
    [x, y]: Point,
    r: number,
    color: string,
    width: number,
    alpha = 1,
    start = 0,
    sweep = tau,
  ) {
    g.globalAlpha = alpha;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(x, y, r, start, start + sweep);
    g.stroke();
  }
  function glow(
    [x, y]: Point,
    r: number,
    color: string,
    alpha: number,
    core?: string,
  ) {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    if (core) grad.addColorStop(0, core);
    grad.addColorStop(core ? 0.23 : 0, color);
    grad.addColorStop(1, 'transparent');
    g.globalAlpha = alpha;
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function star(p: Point, r: number, color: string, a = 0, n = 4) {
    g.globalAlpha = 1;
    g.fillStyle = color;
    g.beginPath();
    for (let j = 0; j < n * 2; j++)
      g.lineTo(...spin(p, a + (j * Math.PI) / n, j % 2 ? r * 0.24 : r));
    g.fill();
  }
  function glint(p: Point, r: number, a: number) {
    for (const angle of [a, a + tau / 4])
      line(
        [spin(p, angle, r), spin(p, angle, -r)],
        cream,
        Math.max(1, r * 0.24),
      );
    glow(p, 1.7 * r, cream, 0.77);
  }
  return { g, arc, glow, line, star, glint };
}
type Brush = ReturnType<typeof brushes>;

function reveal(
  { g, arc, glow, line }: Brush,
  t: number,
  w: number,
  h: number,
  ward: boolean,
) {
  const bg = g.createRadialGradient(
    w / 2,
    h / 2,
    5,
    w / 2,
    h / 2,
    Math.max(w, h) * 0.775,
  );
  bg.addColorStop(0, ward ? '#342639' : '#20343a');
  bg.addColorStop(1, ward ? '#100b18' : '#070e14');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  const light = '#ffe2a1';
  for (let x = 0; x < w; x += 100) {
    if (!ward) {
      const delay = w === 100 ? 0 : 1 - x / (w - 100);
      const u = clamp((t - 0.42 * delay) / 0.58),
        y = h * u * u * (3 - 2 * u);
      g.clearRect(x - 0.1, 0, 100.2, y);
      if (!u || u === 1) continue;
      const p: Point = [x + 50, y],
        a = Math.min(1, u * 8, (1 - u) * 8);
      line(
        [
          [x, y],
          [x + 100, y],
        ],
        light,
        2.5,
        a,
      );
      glow(p, 50, '#a0f6ff', a * 0.8, '#fffced');
      line(
        [
          [x + 50, y - 17],
          [x + 59, y],
          [x + 50, y + 17],
          [x + 41, y],
          [x + 50, y - 17],
        ],
        '#fff3c4',
        2,
        a,
      );
      glow(p, 15, light, a, '#fffced');
    } else
      for (let y = 0; y < h; y += 100) {
        const delay = (x + y) / Math.max(1, w + h - 200);
        const u = clamp((t - 0.62 * delay) / 0.38),
          s = 1 - (1 - u) ** 2;
        g.clearRect(x - 0.3, y - 0.3, 100.6 * s, 100.6);
        if (!u || u === 1) continue;
        const p: Point = [x + 50, y + 50],
          a = Math.sin(Math.PI * u);
        arc(p, 42 * s, light, 2.5, a);
        glow(p, 48, light, 0.64 * a, '#fffced');
      }
  }
}

function ascension(
  { g, glow, star, arc }: Brush,
  t: number,
  w: number,
  h: number,
  graves: Point[],
  colors: string[],
) {
  g.fillStyle = '#061420';
  g.globalAlpha = 0.5;
  g.fillRect(0, 0, w, h);
  graves.forEach(([x, y], i) => {
    const f = clamp(t * 1.5 - i * 0.055),
      dy = y - (y + 55) * f,
      dx = x + 26 * Math.sin(7 * f + i),
      c = colors[i];
    for (let j = 0; j < 16; j++)
      glow(
        [dx + 12 * Math.sin(f * 7 - j * 0.16), dy + j * 5],
        18 - j * 0.55,
        c,
        0.22 * (1 - j / 16),
      );
    glow([dx, dy], 36, c, 0.85);
    star([dx, dy], 18, '#fff', 0, 5);
    arc([x, y], 42 * ease(f), c, 3, 1 - f);
  });
}
function halo({ g, arc }: Brush, t: number, w: number, h: number) {
  const center: Point = [w / 2, h / 2],
    c = Math.min(...center);
  const k = clamp(t * 1.47),
    u = k * k * (3 - 2 * k),
    r = c * (0.88 - 0.34 * u);
  const white = '#fff4c1',
    amber = '#ffcf75';
  g.globalAlpha = 0.27;
  g.fillStyle = '#0b0614';
  g.fillRect(0, 0, w, h);
  g.shadowBlur = 10;
  g.shadowColor = amber;
  for (let j = 0; j < 2; j++) {
    const start = -tau / 4 + j * Math.PI + (u * tau) / 4,
      sweep = Math.max(0.001, Math.PI * u - 0.035);
    arc(center, r, amber, 3.7, 0.97, start, sweep);
    g.beginPath();
    g.arc(...spin(center, start + sweep, r), 5.2, 0, tau);
    g.fillStyle = white;
    g.fill();
  }
  arc(center, r * 0.73, white, 2, 0.85, -tau / 4, tau * u);
  const f = clamp((u - 0.62) / 0.38);
  const grad = g.createRadialGradient(...center, 0, ...center, c * 0.54);
  grad.addColorStop(0, '#fff9ce');
  grad.addColorStop(0.19, '#ffd476a0');
  grad.addColorStop(1, '#ffce7300');
  g.globalAlpha = f;
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  arc(center, 13 + 12 * (1 - f), white, 2, f);
}
function reset(
  { g, glint, line, arc, star, glow }: Brush,
  t: number,
  center: Point,
  ward: boolean,
) {
  const c = Math.min(...center);
  if (ward) {
    for (let j = 0; j < 5; j++) {
      const b = (j * tau) / 5 + t * 3,
        r = c * (1 - t);
      arc(center, r, j % 2 ? gold : '#cb9efa', 4, 0.9, b, 1);
      glint(spin(center, b, r), 11, 0);
    }
    return;
  }
  g.globalCompositeOperation = 'lighter';
  const colors = ['#7bedff', '#ffdb90', '#c5a6ff', '#8cfee2'],
    rot = tau * (t * 0.92 + t * t * 0.46);
  for (const [i, color] of colors.entries()) {
    const pts = Array.from({ length: 51 }, (_, j) => {
      const q = j / 50,
        b = (tau * i) / 4 + rot - q * 2.7,
        p = spin(center, b, c * (1 - t * t) * (0.055 + 0.91 * q));
      if (j % 10 === 0) star(p, 8, color, b);
      return p;
    });
    line(pts, color, 13, 0.12);
    line(pts, color, 3.8, 0.76);
  }
  glow(center, c * (0.14 + 0.28 * t), colors[0], t, '#fffcea');
}
function stitch({ line, glint, glow, arc }: Brush, t: number, pts: Point[]) {
  const f = clamp(t * 1.25);
  for (const tail of [1, 0.14]) {
    const part = Array.from({ length: 45 }, (_, j): Point => {
      const pos = clamp(f - tail * (1 - j / 44)) * (pts.length - 1),
        i = Math.floor(pos);
      const [x, y] = pts[i],
        [a, b] = pts[i + 1] ?? pts[i];
      return [x + (a - x) * (pos - i), y + (b - y) * (pos - i)];
    });
    const width = tail === 1 ? 5 : 2,
      c = tail === 1 ? gold : cream;
    line(part, c, width + 10, 0.22);
    line(part, c, width);
    glint(part[44], 9, t);
  }
  const end = pts[pts.length - 1];
  glow(end, 68, gold, f * 0.7);
  arc(end, 33 * ease((t - 0.47) * 2), gold, 3, 0.9);
}

function local(
  { line, arc, glow, star }: Brush,
  id: Effect,
  t: number,
  pts: Point[],
  ink: string,
) {
  const p = pts[0],
    [x, y] = p;
  if (id === 'souls-gap' || id === 'seal-gap' || id === 'souls-cross') {
    const dx = 9 * Math.sin(21 * t) * (1 - t);
    for (const side of [-1, 1])
      line(
        [
          [x + 18 * side + dx, y - 27],
          [x + 37 * side + dx, y],
          [x + 18 * side + dx, y + 27],
        ],
        '#ff8067',
        5,
      );
    glow(p, 44, '#ff8067', 0.5);
    return;
  }
  if (id === 'seal-link' || id === 'seal-lift') {
    const f = id === 'seal-link' ? t : 1 - t;
    pts.forEach((pt, j) => {
      const k = clamp(f * 1.4 - (j * 0.34) / Math.max(4, pts.length - 1));
      arc(pt, 31 * k, gold, 2.7, 1 - k * 0.68);
      glow(pt, 44, gold, k * 0.36);
    });
    return;
  }
  if (id === 'souls-cancel' || id === 'seal-cancel') {
    const seed = id === 'seal-cancel' ? 4 * 0.63 + 1.22 : 6 * 0.63;
    const radius = 45 + 4 * Math.sin(seed);
    pts.forEach((pt, i) => {
      const f = clamp(
        ((1 - t) * 1.4 - ((pts.length - 1 - i) * 0.4) / pts.length) / 1.03,
      );
      arc(pt, radius * ease(f), ink, 4, 1 - f * 0.61);
      glow(pt, radius * 1.24, ink, 0.43 * (1 - f * 0.55));
      arc(pt, radius * 0.67 * f, '#fff7cd', 1.8);
    });
    return;
  }
  if (id === 'seal-back') {
    pts.forEach((pt, i) => {
      const r = 39 * (1 - clamp(t * 1.28 - (i / pts.length) * 0.26)) + 3;
      arc(pt, r, ink, 3);
      arc(pt, r * 0.67, cream, 1.8, 0.8);
      glow(pt, r, ink, 0.42);
    });
    return;
  }
  const seed =
    (id === 'souls-grave' || id === 'seal-step' ? 1.26 : 0.63) +
    (id.startsWith('seal') ? 1.22 : 0);
  const r = (45 + 4 * Math.sin(seed)) * 0.85;
  pts.forEach((pt, i) => {
    for (const angle of [0, Math.PI]) {
      const a = t * 5.5 + angle + seed + i * 0.4,
        end = spin(pt, a, r);
      arc(pt, r, ink, 2.5, 0.8, a - 1.6, 1.6);
      star(end, 12, '#fff4c6', a);
      glow(end, 18, ink, 0.6);
    }
  });
  if (id === 'souls-grave') {
    arc([x, y - 2], 23, gold, 3, 1, Math.PI, Math.PI);
    line(
      [
        [x - 23, y - 2],
        [x - 23, y + 20],
        [x + 23, y + 20],
        [x + 23, y - 2],
      ],
      gold,
      3,
    );
  } else if (id === 'souls-soul')
    for (const j of [-1, 1])
      star([x + j * 17, y - 25 - 19 * t + 6 * j], 7, '#fffbea', t);
}

export function paintEffect(
  g: CanvasRenderingContext2D,
  id: Effect,
  t: number,
  w: number,
  h: number,
  cells: readonly Cell[],
  colors: string[],
) {
  const b = brushes(g),
    points = cells.map(point);
  switch (id) {
    case 'souls-switch':
    case 'seal-switch':
      return reveal(b, t, w, h, id === 'seal-switch');
    case 'souls-win':
      return ascension(b, t, w, h, points, colors);
    case 'seal-win':
      return halo(b, t, w, h);
    case 'souls-reset':
    case 'seal-reset':
      return reset(b, t, [w / 2, h / 2], id === 'seal-reset');
    case 'souls-link':
      if (points.length) stitch(b, t, points);
      return;
    default:
      if (points.length) local(b, id, t, points, colors[0] ?? '#ffdb85');
  }
}
