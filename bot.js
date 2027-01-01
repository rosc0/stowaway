// The enemy. It plays its own hold through the same rules as you, one action at a time.
import * as L from './logic.js';

export const DELAY = [0, 4.2, 3, 2.1, 1.4, 0.9]; // seconds between actions at each skill
const kind = p => L.SHAPES[p.shape].kind;
const inDock = p => L.absCells(p).some(c => c[1] < 0);

// Everywhere a crate can be carried to, and whether it can reach the chute.
export function reach(g, p) {
  const n = g.rules.size, taken = new Set();
  for (const q of g.pieces) if (q !== p) for (const [x, y] of L.absCells(q)) taken.add(x + y * 100);
  const turns = [0, 1, 2, 3].map(r => L.cellsOf(p, r));
  let chute = false;
  const free = (x, y, r) => {
    let low = false;
    for (const [a, b] of turns[r]) {
      const X = a + x, Y = b + y;
      if (X < 0 || X >= n || Y < -L.DOCK || Y > n || (Y === n && X < n - L.CHUTE) || taken.has(X + Y * 100)) return false;
      if (Y === n) low = true;
    }
    if (low) chute = true;
    return !low;
  };
  const seen = new Set(), spots = [], queue = [[p.x, p.y, p.r]];
  const visit = (x, y, r) => { const k = (x + 20) * 4000 + (y + 20) * 10 + r; if (!seen.has(k)) { seen.add(k); if (free(x, y, r)) queue.push([x, y, r]); } };
  for (const [x, y, r] of queue) {
    if (!L.overHole(g, p, x, y, r) && turns[r].every(c => c[1] + y >= 0)) spots.push([x, y, r]);
    visit(x + 1, y, r); visit(x - 1, y, r); visit(x, y + 1, r); visit(x, y - 1, r);
    turns[r].forEach(([a, b], i) => { const [c, d] = turns[(r + 1) & 3][i]; visit(x + a - c, y + b - d, (r + 1) & 3); });
  }
  return { spots, chute };
}

// How good a hold looks: finished missiles, then half-built ones with room to grow.
export function value(g) {
  const n = g.rules.size, full = new Set(g.holes.map(h => h[0] + h[1] * 100));
  for (const p of g.pieces) for (const [x, y] of L.absCells(p)) full.add(x + y * 100);
  const room = ([x, y, dx, dy], want) => {
    let run = 0;
    while (run < want) { x += dx; y += dy; if (x < 0 || y < 0 || x >= n || y >= n || full.has(x + y * 100)) break; run++; }
    return run;
  };
  let v = L.missiles(g).reduce((s, m) => s + 80 + 4 * m.damage, 0);
  // keep a lane open: two squares wide from the dock down the right-hand side to the chute
  for (const p of g.pieces) for (const [x, y] of L.absCells(p)) {
    if (x >= n - L.CHUTE) v -= y >= n - 2 ? 6 : 3;
    else if (y === 0) v -= 3;
  }
  for (const p of g.pieces) {
    if (inDock(p)) v -= 25;
    const k = kind(p);
    if (k === 'junk') { v -= 6; continue; }
    if (k === 'body') { v += 1.2 * L.portsOf(p).reduce((s, port) => s + room(port, 2), 0); continue; }
    const c = L.chainFrom(g, p);
    if (c.end === k || (c.end !== 'open' && c.parts.length < 3)) { v -= 20; continue; } // nose to nose goes nowhere
    v += 15 * (c.parts.length - 1);
    if (c.end === 'open') { const want = (k === 'nose' ? 1 : 2) + (c.parts.length > 1 ? 0 : 2), got = room(c.port, want); v += 2 * got - (got < want ? 8 : 0); }
  }
  return v;
}

function bestSpot(g, p, spots) {
  const was = [p.x, p.y, p.r];
  let best = null, top = -Infinity;
  for (const s of spots) {
    [p.x, p.y, p.r] = s;
    const v = value(g) + Math.abs(s[0] - g.rules.size / 2 + .5) * .2;
    if (v > top) { top = v; best = s; }
  }
  [p.x, p.y, p.r] = was;
  return { best, top };
}

const scrap = (g, p) => { // carry it to the chute: same pay, same rules
  p.y = g.rules.size - Math.min(...L.cellsOf(p).map(c => c[1]));
  p.x = g.rules.size - L.CHUTE - Math.min(...L.cellsOf(p).map(c => c[0]));
  return L.dropIntoChute(g, p);
};
const without = (g, p) => value({ ...g, pieces: g.pieces.filter(q => q !== p) });

// Take one action. Returns what it did, for the sake of the picture and the tests.
export function act(g, target, skill = 3) {
  if (L.missiles(g).length) return { launched: L.launch(g, target) };

  if (!L.dockBusy(g) && g.coins >= g.rules.repairCost && g.holes.length) { // patch where the most floor is still whole
    const whole = ([x, y]) => [[1,0],[-1,0],[0,1],[0,-1]].filter(([a, b]) => !L.isHole(g, x + a, y + b) && x + a >= 0 && x + a < g.rules.size && y + b >= 0 && y + b < g.rules.size).length;
    const spot = [...g.holes].sort((a, b) => whole(b) - whole(a))[0];
    L.repair(g, ...spot);
    return { patched: spot };
  }

  const used = g.holes.length + g.pieces.reduce((s, p) => s + L.cellsOf(p).length, 0);
  const crowded = g.rules.size ** 2 - used < 17;
  const order = [...g.pieces].sort((a, b) => inDock(b) - inDock(a) || (kind(b) === 'junk') - (kind(a) === 'junk'));
  const now = value(g);
  let worst = null, move = null;
  for (const p of order) {
    const { spots, chute } = reach(g, p), docked = inDock(p);
    if (kind(p) === 'junk') { if (chute) { scrap(g, p); return { scrapped: p.shape }; } }
    const { best, top } = bestSpot(g, p, spots), gone = without(g, p);
    if (docked && best && !(crowded && chute && top < gone + 12)) { [p.x, p.y, p.r] = best; return { moved: p.id }; }
    if (docked && chute) { scrap(g, p); return { scrapped: p.shape }; }
    if (best && top > now + 4 && (!move || top > move.top)) move = { p, best, top };
    if (chute && (!worst || gone > worst.gone)) worst = { p, gone };
  }
  if (move) { [move.p.x, move.p.y, move.p.r] = move.best; return { moved: move.p.id }; }
  if (worst && (crowded || L.dockBusy(g))) { scrap(g, worst.p); return { scrapped: worst.p.shape }; }
  if (skill >= 3 && !L.dockBusy(g) && !crowded) return { hurried: L.deliver(g) };
  return {};
}
