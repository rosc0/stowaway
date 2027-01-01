// The enemy. It plays its own hold through the same rules as you, one action at a time.
import * as L from './logic.js';

export const DELAY = [0, 4.2, 3, 2.1, 1.4, 0.9]; // seconds between actions at each skill
const junk = p => L.has(p, 'junk');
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
export function value(g, goal = g.goal || 0) {
  const n = g.rules.size, full = new Set(g.holes.map(h => h[0] + h[1] * 100));
  for (const p of g.pieces) for (const [x, y] of L.absCells(p)) full.add(x + y * 100);
  const room = ([x, y, dx, dy], want) => {
    let run = 0;
    while (run < want) { x += dx; y += dy; if (x < 0 || y < 0 || x >= n || y >= n || full.has(x + y * 100)) break; run++; }
    return run;
  };
  let v = 0;
  // keep a lane open: two squares wide from the dock down the right-hand side to the chute
  for (const p of g.pieces) for (const [x, y] of L.absCells(p)) {
    if (x >= n - L.CHUTE) v -= y >= n - 2 ? 8 : 5;
    else if (y === 0) v -= 7;
    else if (y === 1) v -= 2;
  }
  for (const p of g.pieces) {
    if (inDock(p)) v -= 25;
    if (junk(p)) { v -= 6; continue; }
    const long = L.cellsOf(p).length, open = L.portsOf(p), rocket = L.isRocket(p);
    if (rocket && !open.length) { v += long >= goal ? 60 + 2 * L.powerOf(g, p) : 2; continue; } // finished too soon is a waste
    if (rocket) v += 12 * (p.parts.length - 1) + 2 * long;
    for (const port of open) { const got = room(port, 3); v += got ? got * (rocket ? 2 : 1) : rocket ? -9 : -5; }
  }
  return v;
}

// What the hold would be worth with p put down there, locked to whatever it touches.
function worth(g, p, [x, y, r], goal) {
  const q = { ...p, x, y, r }, h = { ...g, pieces: g.pieces.map(o => o === p ? q : o) };
  L.bond(h, q);
  return value(h, goal) + Math.abs(x - g.rules.size / 2 + .5) * .2;
}
function bestSpot(g, p, spots, goal) {
  let best = null, top = -Infinity;
  for (const s of spots) { const v = worth(g, p, s, goal); if (v > top) { top = v; best = s; } }
  return { best, top };
}
const put = (g, p, [x, y, r]) => { Object.assign(p, { x, y, r }); return { moved: p.id, joined: L.bond(g, p) }; };

const scrap = (g, p) => { // carry it to the chute: same pay, same rules
  p.y = g.rules.size - Math.min(...L.cellsOf(p).map(c => c[1]));
  p.x = g.rules.size - L.CHUTE - Math.min(...L.cellsOf(p).map(c => c[0]));
  return L.dropIntoChute(g, p);
};
const without = (g, p, goal) => value({ ...g, pieces: g.pieces.filter(q => q !== p) }, goal);
const GOALS = [2, 3, 4, 5, 6, 8, 11]; // how long a rocket it fancies building next

// Take one action. Returns what it did, for the sake of the picture and the tests.
export function act(g, target, skill = 3) {
  if (L.missiles(g).length) { g.goal = 0; return { launched: L.launch(g, target) }; }
  g.goal ||= !g.stats.launched ? 3 : GOALS[Math.floor(L.rand(g) * GOALS.length)];

  if (!L.dockBusy(g) && g.coins >= g.rules.repairCost && g.holes.length) { // patch where the most floor is still whole
    const whole = ([x, y]) => [[1,0],[-1,0],[0,1],[0,-1]].filter(([a, b]) => !L.isHole(g, x + a, y + b) && x + a >= 0 && x + a < g.rules.size && y + b >= 0 && y + b < g.rules.size).length;
    const spot = [...g.holes].sort((a, b) => whole(b) - whole(a))[0];
    L.repair(g, ...spot);
    return { patched: spot };
  }

  const used = g.holes.length + g.pieces.reduce((s, p) => s + L.cellsOf(p).length, 0);
  const free = g.rules.size ** 2 - used, crowded = free < 18 || (L.dockBusy(g) && g.wait > .5);
  const goal = crowded ? 0 : g.goal;
  const order = [...g.pieces].sort((a, b) => inDock(b) - inDock(a) || junk(b) - junk(a));
  const now = value(g, goal);
  let worst = null, move = null;
  for (const p of order) {
    const { spots, chute } = reach(g, p), docked = inDock(p);
    if (junk(p)) { if (chute) { scrap(g, p); return { scrapped: p.shape }; } }
    const { best, top } = bestSpot(g, p, spots, goal), gone = without(g, p, goal);
    if (docked && best && !(chute && top < gone + (crowded ? 12 : free < 24 ? 0 : -6))) return put(g, p, best);
    if (docked && chute) { scrap(g, p); return { scrapped: p.shape }; }
    if (best && top > now + 4 && (!move || top > move.top)) move = { p, best, top };
    if (chute && (!worst || gone > worst.gone)) worst = { p, gone };
  }
  if (move) return put(g, move.p, move.best);
  if (worst && (crowded || L.dockBusy(g))) { scrap(g, worst.p); return { scrapped: worst.p.shape }; }
  if (skill >= 3 && !L.dockBusy(g) && free > 32 - 3 * skill && g.wait < .6) return { hurried: L.deliver(g) };
  const stuck = g.pieces.find(inDock);
  if (stuck && g.wait > .4) { // walled in: blast the smallest thing that frees the dock
    const opens = q => { const { spots, chute } = reach({ ...g, pieces: g.pieces.filter(o => o !== q) }, stuck); return chute || spots.length; };
    const q = g.pieces.filter(o => o !== stuck && opens(o)).sort((a, b) => L.cellsOf(a).length - L.cellsOf(b).length)[0] || stuck;
    L.eject(g, q);
    return { ejected: q.id };
  }
  return {};
}
