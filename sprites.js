// All the pixel art, drawn in code. One hold square is 16 x 16 art pixels.
import { SHAPES, cellsOf, partsOf, spun } from './logic.js';

export const Q = 16;
const PAL = { // [fill, light edge, dark edge, slat]
  nose:   ['#f0876b', '#ffb798', '#a8443a', '#dc7059'],
  body:   ['#e9dfc8', '#fffaf0', '#9a8a86', '#d3c6ad'],
  engine: ['#3f86c9', '#7cc0ee', '#234a80', '#3273b4'],
  junk:   ['#8a6a48', '#b18f63', '#4f3a2c', '#735638'],
};

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const rect = (x, c, a, b, w, h) => { x.fillStyle = c; x.fillRect(a, b, w, h); };

const ART = { // each draws facing up in a 16 x 16 box
  tip(x) {
    const half = [1,1,2,2,3,3,4,4,5,5,5,6,6,6,6,6];
    half.forEach((h, y) => { rect(x, '#5c1a22', 8 - h - 1, y, h * 2 + 2, 1); rect(x, '#e0503c', 8 - h, y, h * 2, 1); rect(x, '#a8352f', 8 + Math.ceil(h / 2), y, Math.floor(h / 2), 1); });
    rect(x, '#5c1a22', 7, 0, 2, 1); rect(x, '#ffd23f', 7, 1, 2, 2);
  },
  collar(x) {
    tube(x, '#5c1a22', '#e0503c', '#a8352f'); rect(x, '#2a1f2d', 2, 11, 12, 3); rect(x, '#ffd23f', 3, 12, 10, 1);
  },
  cap(x) { // the whole nose in one square
    [2,3,3,4,4,5,5,5,6,6,6,6].forEach((h, y) => { rect(x, '#5c1a22', 8 - h - 1, y, h * 2 + 2, 1); rect(x, '#e0503c', 8 - h, y, h * 2, 1); rect(x, '#a8352f', 8 + Math.ceil(h / 2), y, Math.floor(h / 2), 1); });
    rect(x, '#5c1a22', 6, 0, 4, 1); rect(x, '#ffd23f', 7, 1, 2, 2); rect(x, '#2a1f2d', 2, 12, 12, 4); rect(x, '#ffd23f', 3, 13, 10, 2);
  },
  red(x) { tube(x, '#5c1a22', '#e0503c', '#a8352f'); rect(x, '#ff8a66', 4, 0, 2, 16); },
  tank(x) { tube(x, '#16233f', '#cfe6f2', '#8fb4cf'); rect(x, '#3273b4', 3, 4, 10, 2); rect(x, '#3273b4', 3, 10, 10, 2); rect(x, '#234a80', 10, 4, 3, 2); rect(x, '#234a80', 10, 10, 3, 2); },
  elbow(x) { // in from the top, out to the right
    rect(x, '#6b5c62', 2, 0, 12, 14); rect(x, '#6b5c62', 2, 2, 14, 12); rect(x, '#ffffff', 3, 0, 10, 13); rect(x, '#ffffff', 3, 3, 13, 10);
    rect(x, '#c6bab4', 3, 10, 13, 3); rect(x, '#e0503c', 3, 3, 3, 10); rect(x, '#a8352f', 3, 10, 10, 3); rect(x, '#8a7b80', 11, 4, 1, 1);
  },
  tube(x) {
    tube(x, '#6b5c62', '#ffffff', '#c6bab4'); rect(x, '#e0503c', 3, 6, 10, 3); rect(x, '#a8352f', 10, 6, 3, 3);
    rect(x, '#8a7b80', 4, 2, 1, 1); rect(x, '#8a7b80', 4, 13, 1, 1);
  },
  bell(x) {
    rect(x, '#16233f', 3, 0, 10, 5); rect(x, '#cfe6f2', 4, 0, 8, 4); rect(x, '#8fb4cf', 9, 0, 3, 4);
    [4,4,5,5,6,6].forEach((h, i) => { rect(x, '#16233f', 8 - h - 1, 5 + i, h * 2 + 2, 1); rect(x, '#3b4460', 8 - h, 5 + i, h * 2, 1); });
    rect(x, '#ff7a2f', 3, 11, 10, 2); rect(x, '#ffd23f', 5, 11, 6, 3); rect(x, '#fff4dc', 7, 11, 2, 2);
  },
};
function tube(x, edge, fill, shade) { rect(x, edge, 2, 0, 12, 16); rect(x, fill, 3, 0, 10, 16); rect(x, shade, 10, 0, 3, 16); }

// A crate's picture at one of its four turns. ox, oy: where its own (0,0) square sits in the picture.
const cache = new Map();
export function sprite(shape, r) {
  const id = shape + r;
  if (cache.has(id)) return cache.get(id);
  const s = SHAPES[shape], cells = cellsOf({ shape, r });
  const minX = Math.min(...cells.map(c => c[0])), minY = Math.min(...cells.map(c => c[1]));
  const maxX = Math.max(...cells.map(c => c[0])), maxY = Math.max(...cells.map(c => c[1]));
  const img = canvas((maxX - minX + 1) * Q, (maxY - minY + 1) * Q), x = img.getContext('2d');
  const has = (a, b) => cells.some(c => c[0] === a && c[1] === b);
  const [fill, light, dark, slat] = PAL[s.kind];
  for (const [a, b] of cells) {
    const X = (a - minX) * Q, Y = (b - minY) * Q;
    rect(x, fill, X, Y, Q, Q);
    for (let i = 3; i < Q; i += 5) rect(x, slat, X, Y + i, Q, 1);
    const L = !has(a - 1, b), R = !has(a + 1, b), T = !has(a, b - 1), B = !has(a, b + 1);
    if (T) rect(x, light, X, Y + 1, Q, 2);
    if (L) rect(x, light, X + 1, Y, 2, Q);
    if (B) rect(x, dark, X, Y + 13, Q, 2);
    if (R) rect(x, dark, X + 13, Y, 2, Q);
    const ink = '#2a1f2d';
    if (T) rect(x, ink, X, Y, Q, 1); if (B) rect(x, ink, X, Y + 15, Q, 1);
    if (L) rect(x, ink, X, Y, 1, Q); if (R) rect(x, ink, X + 15, Y, 1, Q);
    if (!s.spine.some(([p, q]) => { const v = spun([p, q], r); return v[0] === a && v[1] === b; })) {
      if (s.kind === 'junk') { rect(x, dark, X + 5, Y + 7, 6, 1); rect(x, light, X + 4, Y + 4, 2, 2); rect(x, dark, X + 10, Y + 10, 2, 2); }
      else { rect(x, dark, X + 5, Y + 5, 6, 6); rect(x, light, X + 6, Y + 6, 4, 4); rect(x, fill, X + 7, Y + 7, 3, 3); }
    }
  }
  for (const [p, q, art, rot = 0] of s.spine) {
    const [a, b] = spun([p, q], r);
    x.save(); x.translate((a - minX) * Q + Q / 2, (b - minY) * Q + Q / 2); x.rotate((r + rot) * Math.PI / 2); x.translate(-Q / 2, -Q / 2);
    ART[art](x); x.restore();
  }
  const out = { img, ox: -minX * Q, oy: -minY * Q };
  cache.set(id, out);
  return out;
}

// Draw a crate or a whole rocket with its own (0,0) square at the origin. z: size of an art pixel.
export function paint(ctx, p, z = 1) {
  for (const q of partsOf(p)) {
    const s = sprite(q.shape, (q.r + p.r) & 3), [x, y] = spun([q.x, q.y], p.r);
    ctx.drawImage(s.img, (x * Q - s.ox) * z, (y * Q - s.oy) * z, s.img.width * z, s.img.height * z);
  }
}

// A missile in flight, as long as it is strong.
const flying = [];
export function rocket(damage) {
  const n = Math.max(2, Math.min(7, Math.round(Math.sqrt(damage)) + 1));
  return flying[n] ||= (() => {
    const c = canvas(Q, Q * n), x = c.getContext('2d');
    for (let i = 0; i < n; i++) { x.save(); x.translate(0, i * Q); ART[i === 0 ? 'tip' : i === n - 1 ? 'bell' : 'tube'](x); x.restore(); }
    return c;
  })();
}

// The other ship, with a cutaway window (30 x 30 at MINI) that shows its hold.
export const MINI = { x: 30, y: 1, size: 30 };
export const enemy = (() => {
  const c = canvas(86, 36), x = c.getContext('2d'), ink = '#2b2350';
  [[10,'#d86a8a',9],[18,'#58a08c',6]].forEach(([a, col, y]) => { rect(x, ink, a - 1, y - 1, 9, 22 - y); rect(x, col, a, y, 7, 20 - y); rect(x, '#0002', a + 5, y, 2, 20 - y); });
  rect(x, ink, 65, 5, 13, 15); rect(x, '#f3e6d0', 66, 6, 11, 14); rect(x, ink, 67, 8, 9, 3); rect(x, '#8fd3d6', 68, 9, 3, 1);
  rect(x, ink, 68, 0, 6, 6); rect(x, '#d86a8a', 69, 1, 4, 5);
  for (let y = 0; y < 17; y++) { const a = Math.floor(y * .6); rect(x, ink, 2 + a, 19 + y, 82 - a * 1.5, 1); rect(x, y < 2 ? '#7a63bd' : y > 12 ? '#3a2c6b' : '#4b3a86', 3 + a, 19 + y, 80 - a * 1.5, 1); }
  rect(x, ink, MINI.x - 2, MINI.y - 1, MINI.size + 4, MINI.size + 3); rect(x, '#3a2c3e', MINI.x, MINI.y, MINI.size, MINI.size);
  return c;
})();

export const hole = (() => { // sea where the floor used to be
  const c = canvas(Q, Q), x = c.getContext('2d');
  rect(x, '#1c1420', 0, 0, Q, Q); rect(x, '#14636b', 2, 3, 12, 11); rect(x, '#14636b', 4, 2, 7, 13); rect(x, '#0d4249', 3, 3, 10, 2);
  rect(x, '#5fb9b6', 4, 8, 4, 1); rect(x, '#2b8a8f', 8, 11, 4, 1); rect(x, '#2b8a8f', 9, 7, 3, 1);
  [[0,0,4,2],[12,0,4,3],[0,12,3,4],[13,13,3,3],[7,0,3,2],[0,6,2,3],[14,7,2,3]].forEach(a => rect(x, '#6f5873', ...a));
  return c;
})();

// The still parts of the scene: hull, belt housing, dock, hold and chute. n: hold size.
export function backdrop(n, G) {
  const c = canvas(G.w, G.h), x = c.getContext('2d'), W = n * Q, hull = '#b23a2e', lit = '#d8604a', deep = '#7c2428', ink = '#2a1f2d';
  // hull with a stepped deck line
  rect(x, ink, 0, G.belt - 3, G.w, G.h); rect(x, hull, 1, G.belt - 2, G.w - 2, G.h); rect(x, lit, 1, G.belt - 2, G.w - 2, 2);
  rect(x, deep, G.w - 4, G.belt, 3, G.h); rect(x, lit, 1, G.belt, 2, G.h);
  for (let y = G.hold + 6; y < G.h; y += 14) for (const a of [5, G.w - 8]) { rect(x, deep, a, y, 3, 3); rect(x, lit, a, y, 2, 2); }
  // belt
  rect(x, ink, 4, G.belt + 1, G.w - 8, G.dock - G.belt - 1); rect(x, '#4d4351', 5, G.belt + 2, G.w - 10, 15);
  // dock: open to the air, hazard edge
  rect(x, ink, G.x - 1, G.dock, W + 2, 2 * Q + 1); rect(x, '#5f4a63', G.x, G.dock, W, 2 * Q);
  x.save(); x.beginPath(); x.rect(G.x, G.dock, W, 2 * Q); x.clip();
  for (let i = -16; i < W; i += 8) { x.fillStyle = '#6f5873'; x.beginPath(); x.moveTo(G.x + i, G.dock + 32); x.lineTo(G.x + i + 4, G.dock + 32); x.lineTo(G.x + i + 20, G.dock); x.lineTo(G.x + i + 16, G.dock); x.fill(); }
  x.restore();
  rect(x, hull, 1, G.dock, G.x - 2, 2 * Q); rect(x, lit, 1, G.dock, 2, 2 * Q); rect(x, hull, G.x + W + 1, G.dock, G.w - G.x - W - 5, 2 * Q);
  // hold
  rect(x, ink, G.x - 2, G.hold, W + 4, W + 2);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { rect(x, (a + b) % 2 ? '#3a2c3e' : '#413246', G.x + a * Q, G.hold + b * Q, Q, Q); rect(x, '#4d3c52', G.x + a * Q + 7, G.hold + b * Q + 7, 2, 2); }
  for (let a = 0; a < W; a += 8) rect(x, a % 16 ? ink : '#ffd23f', G.x + a, G.hold - 1, 8, 2);
  // chute
  const cx = G.x + (n - 2) * Q;
  rect(x, ink, cx - 2, G.chute, 2 * Q + 4, Q + 4); rect(x, '#150f18', cx, G.chute, 2 * Q, Q + 1);
  for (let i = 0; i < 4; i++) { rect(x, '#8b8392', cx + i * 8 + 1, G.chute + 10, 6, 2); rect(x, '#c9c2cf', cx + i * 8 + 2, G.chute + 8, 4, 2); rect(x, '#c9c2cf', cx + i * 8 + 3, G.chute + 6, 2, 2); rect(x, '#8b8392', cx + i * 8, G.chute + 12, 8, 4); }
  return c;
}
